/**
 * Mending a seam after the cut (docs/design/DRAG_A_SEAM.md): the seam of a finished joint shows its points, one is dragged, and on letting go only that joint
 * is cut again. What cuts is in `model.ts` (`reopenPlan`, `keepPlanLine`, `recutPlan`); this puts it into one movement.
 */
import { create } from 'zustand';
import { splitterDefaults } from '@charm-studio/defaults';
import { toast } from '../state/app';
import { unfold } from '../ui/Section';
import { cameOff, cutPlanOf, dotsDone, editPlanLine, handJointsNow, handPlan, holdsDot, keepPlanLine, snapToEdges, letGo, partsOf, recutPlan, reopenPlan, seamHeld, seamLeft, stopDots, useModel, type ModelState } from './model';

/** A joint whose seam can be moved. `part`: what came off there, `id`: its place in the plan. */
export interface SeamJoint { id: string; name: string; part: string; /** Why its seam cannot be moved now. */ not?: string; /** Cut without a plan. */ hand?: Awaited<ReturnType<typeof handJointsNow>>[number] }
interface SeamDragState { /** The seam that is shown with its points. */ name: string | null; /** A point was let go: it is cut in a moment. */ soon: boolean }
/** Whether the line goes to the edges beside a point that is dragged. Kept from one seam to the next. */
export const useSeamSnap = create<{ on: boolean }>(() => ({ on: true }));
export function setSeamSnap(on: boolean): void {
  useSeamSnap.setState({ on });
  if (dragged()) snapToEdges(on);
}
const CLOSED: SeamDragState = { name: null, soon: false };
export const useSeamDrag = create<SeamDragState>(() => CLOSED);
const { getState: get, setState: set } = useSeamDrag;

type Of = Pick<ModelState, 'now' | 'plan' | 'busy' | 'locks' | 'names'>;
/** The joints of the parts there are whose seam can be dragged. */
export function seamJoints(s: Of): SeamJoint[] {
  const cut = cutPlanOf(s);
  return cut?.steps.flatMap((q): SeamJoint[] => {
    const item = cut.plan.items.find((i) => i.id === q.id), part = partsOf(cut.steps, q, s.now.parts)[0];
    // A rim goes with the line of what it lies round, and what came loose by itself has no cut of its own.
    if (!item || !part || item.band || item.kind === 'plane' || q.pieces.includes(q.at)) return [];
    const name = s.names[part.key] || item.name || 'This part';
    return [{ id: q.id, name, part: part.key, ...(part.key in s.locks && { not: 'It is locked. Unlock it to move its seam.' }), ...(cut.draft && { not: 'Corrections wait under “Go over the parts”. Cut them or drop them first.' }) }];
  }) ?? [];
}

/** The same, also for cuts without a plan: by hand, or in a file that was opened again. */
export async function allSeamJoints(): Promise<SeamJoint[]> {
  const s = useModel.getState();
  if (cutPlanOf(s)) return seamJoints(s);
  const { now } = s, found = await handJointsNow();
  if (useModel.getState().now !== now) return [];
  return found.map((hand, i): SeamJoint => { const [piece, body] = cameOff(hand, now.parts), called = (p: typeof piece): string => s.names[p.key] || `Part ${p.number}`; return { id: `hand ${i}`, name: found.some((o) => o !== hand && cameOff(o, now.parts)[0] === piece) ? `${called(piece)}, at ${called(body)}` : called(piece), part: piece.key, hand, ...(hand.not && { not: hand.not }) }; });
}

let timer: ReturnType<typeof setTimeout> | undefined;
const calm = (): void => { clearTimeout(timer); if (get().soon) set({ soon: false }); };
const dragged = (): boolean => !!useModel.getState().dots?.plan?.drag;
/** Whether the line is another than the one that was cut. */
export const seamChanged = (s: Pick<ModelState, 'dots'>): boolean => { const d = s.dots, was = d?.plan?.start.points; return !!d && !!was && (d.points.length !== was.length || d.points.some((p, i) => p !== was[i])); };

/** How many joints hold by a peg, a pin or a taper; null while that is worked out. */
const holding = ({ joined, now }: Pick<ModelState, 'joined' | 'now'>): number | null => (joined?.now === now ? joined.joints.filter((j) => j.pegs || j.built).length : null);
/** Once the connectors of the parts as they are now are worked out: said when fewer fit than before the seam was moved. */
function tellFewer(name: string, had: number | null): void {
  const { now } = useModel.getState();
  if (!had) return;
  const stop = useModel.subscribe((s) => {
    const has = s.now === now ? holding(s) : null;
    if (s.now === now && has === null) return;
    stop();
    if (has !== null && has < had) toast(`The seam of “${name}” is moved, and fewer connectors fit now. Look under Join, or press Undo.`, 'warning', 10000);
  });
}

let last: SeamJoint | null = null, held: number | null = null;
/** Shows the two parts of this joint together, with the points on their seam. `edge`: which one, of a part with several. */
export async function openSeam(joint: SeamJoint, edge = 0): Promise<void> {
  if (joint.not) return useModel.setState({ problem: joint.not });
  const { now, busy } = useModel.getState();
  if (busy) return;
  last = joint;
  held = holding(useModel.getState());
  set({ name: joint.name, soon: false });
  let of: Awaited<ReturnType<typeof handPlan>> | undefined;
  if (joint.hand) try {
    useModel.setState({ finding: 'Finding the seam…', problem: null });
    of = await handPlan(joint.hand);
  } catch (e) { of = undefined; if (useModel.getState().now === now) useModel.setState({ problem: e instanceof Error ? e.message : String(e) }); } finally { useModel.setState({ finding: null }); }
  if (useModel.getState().now !== now || (joint.hand && !of) || !reopenPlan(of, true)) return set(CLOSED);
  const { items } = useModel.getState().plan!, index = of ? 0 : items.findIndex((i) => i.id === joint.id);
  try { await editPlanLine(index, edge, true); } catch (e) { useModel.setState({ problem: e instanceof Error ? e.message : String(e) }); }
  if (dragged()) {
    if (!useSeamSnap.getState().on) snapToEdges(false);
    return void checkSeam(items[index]!.id);
  }
  const { problem } = useModel.getState();
  leaveSeam();
  if (problem) useModel.setState({ problem });
}
/** While its points are dragged it is found out whether the parts beside the seam can stay. When not, it is said at once, not after the cut. */
async function checkSeam(id: string): Promise<void> {
  const of = last, why = await seamHeld(id).catch(() => null);
  // Once it is being cut, the cut says so itself.
  if (!why || last !== of || !dragged() || useModel.getState().busy) return;
  leaveSeam();
  useModel.setState({ problem: why });
}
/** Of a part with several edges, the points of the next one. */
export async function nextEdge(): Promise<void> {
  const joint = last, { edge = 0, edges = 1 } = useModel.getState().dots?.plan ?? {};
  if (!joint || !dragged() || edges < 2) return;
  leaveSeam();
  await openSeam(joint, (edge + 1) % edges);
}
/** The parts as they were; nothing is cut. */
export function leaveSeam(): void {
  calm();
  set(CLOSED);
  seamLeft();
  if (dragged()) stopDots(); else if (useModel.getState().plan?.cut) useModel.setState({ plan: null });
}
/** Cuts the joint again along the line as it is now. */
export async function cutSeam(): Promise<void> {
  calm();
  await dotsDone();
  const { name } = get();
  if (!dragged() || holdsDot() || name === null || useModel.getState().busy) return;
  if (!seamChanged(useModel.getState())) return leaveSeam();
  const { index } = useModel.getState().dots!.plan!;
  await keepPlanLine();
  // A line that cannot be used stays, to be dragged on.
  const { plan } = useModel.getState();
  if (!plan?.cut) return;
  set(CLOSED);
  const had = held, { past } = useModel.getState();
  await recutPlan(name, plan.items[index]?.id);
  if (useModel.getState().past.length > past.length) tellFewer(name, had);
  // The next seam can be chosen where this one was.
  unfold('model-seam');
}
letGo.now = () => {
  if (!dragged()) return;
  clearTimeout(timer);
  set({ soon: true });
  timer = setTimeout(() => void cutSeam(), splitterDefaults.seamDrag.waitMs);
};
// Another point taken hold of, or Undo: the cut waits. The seam left some other way (Escape, another model): nothing is shown of it any more.
useModel.subscribe((s, was) => {
  if (s.dots === was.dots) return;
  if (get().soon && s.dots?.points !== was.dots?.points) calm();
  if (get().name !== null && !s.dots && !s.plan && !s.busy) { calm(); set(CLOSED); seamLeft(); }
});
