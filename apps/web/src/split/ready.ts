/** Get your model ready (CX-62): what the model in view needs, looked for whenever it is whole and nothing else is going on. */
import { create } from 'zustand';
import type { ReadyJob } from '@charm-studio/mesh';
import { lookModel, readyModel, showReady, sinceSize, uncut, useModel, type ModelPart, type ModelState } from './model';
import type { Found } from './readyJob';
import { useTouch } from './touch';
import { READY_BUTTONS, readyToDo, type NearShells, type ReadyButton } from './readyWords';

/** `of`: the model the look is of. `failed`: it could not be looked over. `was`: the model before is shown in place of the one now. */
interface ReadyState { of: ModelPart | null; look: Found | null; failed: boolean; was: boolean }
export const useReady = create<ReadyState>(() => ({ of: null, look: null, failed: false, was: false }));
/** Undo brings the same model back: it is not looked over twice. */
const known = new WeakMap<ModelPart, Found>();
/** The look that is on its way. */
let coming: { of: ModelPart; look: Promise<Found | null> } | null = null;

const wholeOf = (s: ModelState): ModelPart | null => (s.phase === 'open' && s.health && !s.busy && uncut(s) ? s.now.parts[0]! : null);
/** The look at the model as it is now; null while it is looked over, or once it is cut. */
export const lookNow = (s: ModelState, r: ReadyState): Found | null => (r.of && r.of === s.now.parts[0] && uncut(s) ? r.look : null);

/** Not while colours are touched up: the model changes with each click, and is looked over once that is done. */
function lookOver(s: ModelState): void {
  const of = useTouch.getState().open ? null : wholeOf(s);
  if (of && useReady.getState().of !== of) {
    const look = known.get(of) ?? null;
    useReady.setState({ of, look, failed: false });
    if (!look) (coming = { of, look: lookModel(of.key) }).look.then((l) => {
      if (l) known.set(of, l);
      if (useReady.getState().of === of) useReady.setState(l ? { look: l } : { of: null });
    }, () => { if (useReady.getState().of === of) useReady.setState({ failed: true }); });
  }
}
useTouch.subscribe((t, p) => { if (p.open && !t.open) lookOver(useModel.getState()); });
useModel.subscribe((s, p) => {
  lookOver(s);
  // The model before is only looked at: anything else that begins, begins on the model as it is.
  if (useReady.getState().was && (s.now !== p.now || s.busy || s.choosing || s.plan || s.plane || s.spots || s.dots || s.base || s.mend || s.dividing || s.marking || s.onPlate || s.phase !== 'open')) useReady.setState({ was: false });
  if (s.phase === 'none' && useReady.getState().of) useReady.setState({ of: null, look: null, failed: false, was: false });
});

/** The model before anything was done to make it ready. */
export function modelBefore(s: ModelState): ModelPart | null {
  const i = s.now.cuts.findIndex((c) => 'ready' in c || 'touch' in c || 'sculpt' in c || 'even' in c || 'free' in c || 'shift' in c || ('smooth' in c && c.smooth.fresh));
  return i < 0 || s.now.parts.length !== 1 ? null : sinceSize(s.past).find((p) => !p.choices && !p.paint && p.cuts.length === i && p.parts.length === 1)?.parts[0] ?? null;
}
export const showBefore = (was: boolean): void => {
  const s = useModel.getState();
  if (s.busy || (was && !modelBefore(s))) return;
  if (was) useModel.setState({ marking: null, places: null, plane: null, choosing: false, choice: null, spots: null, base: null });
  useReady.setState({ was });
};

/** Does all the model needs, as one step. */
export async function readyAll(): Promise<void> {
  const s = useModel.getState(), of = wholeOf(s), look = of && known.get(of);
  if (!of) return;
  // Pressed before the look is done: the same look is waited for, so that it does the same as when it is pressed later.
  await readyModel(look ? readyToDo(look, s.now.cuts) : (coming?.of === of ? coming.look : lookModel(of.key)).then((l) => { if (!l) throw new Error('The model could not be looked over, so nothing was changed.'); return readyToDo(l, s.now.cuts); }), true);
}
/** Does the job of one button, as one step. */
export async function readyOne(id: ReadyButton): Promise<void> {
  await readyModel([...READY_BUTTONS.find((b) => b.id === id)!.jobs], false);
}
/** Two surfaces that nearly touch: one, or each closed by itself. The rest of what the model needs is looked for after it. */
export async function readyNear(shells: NearShells): Promise<void> {
  await readyModel(['repair', 'through'], false, shells);
}
/** Only the repair, for faulty edges: nothing is smoothed. */
export async function readyMend(): Promise<void> {
  await readyModel(['repair', 'through'], false);
}
/** Shows in red where a job would work, or hides it again. */
export function showWhere(id: ReadyButton): void {
  const places = lookNow(useModel.getState(), useReady.getState())?.places, jobs: readonly ReadyJob[] = READY_BUTTONS.find((b) => b.id === id)!.jobs;
  if (places) showReady(id, jobs.flatMap((j) => places[j] ?? []).map((p, i) => ({ ...p, id: i })));
}
