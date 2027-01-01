/**
 * Two hands that have grown together (docs/design/PART_HANDS.md), a part of the tool Pose: click the hand that lies on top, look at what the app takes
 * for which hand, and part them. The good hand is made whole, and the other arm gets its mirror image.
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { partHandsDefaults as D, poseDefaults } from '@charm-studio/defaults';
import { rootOf, type MeshNode, type NodeId } from '@charm-studio/document';
import { PoseJoint } from '@charm-studio/mesh';
import { colourPosed, setPosed, turnPosed } from '@charm-studio/render';
import { docStore, toast, useApp, viewportRef } from '../state/app';
import { arrive } from '../state/arriving';
import { inPart, matrixOf, nextPose, shownNow, usePose, whyNoPose } from './pose';
import { SEAM, useSeam } from './seam';
import { partsBeside, standAgain, upIn } from './place';
import type { HandMark, HandsApi, HandsFound } from './hands.worker';

export interface HandsState {
  busy: 'finding' | 'parting' | null;
  /** The hands are found and shown in colors. */
  nodeId: NodeId | null;
  /** The hand that stays. */
  good: 1 | 2;
  /** Some skin belongs to neither hand and is made new. */
  made: boolean;
  why: string | null;
  brush: 'keep' | 'copy' | 'made' | null;
  brushMm: number;
  painted: boolean;
}
const CLOSED: HandsState = { busy: null, nodeId: null, good: 1, made: false, why: null, brush: null, brushMm: D.brushMm.usual, painted: false };
export const useHands = create<HandsState>(() => CLOSED);
const get = useHands.getState, set = useHands.setState;

const WHY = {
  one: 'Two arms could not be found around this place. Click the back of the hand that lies on top. If the hands have grown to the dress as well, split the model first.',
  none: 'This place could not be read. Click the back of the hand that lies on top.',
} as const;

let worker: { it: Worker; api: Comlink.Remote<HandsApi> } | null = null;
const working = (): Comlink.Remote<HandsApi> => { if (!worker) { const it = new Worker(new URL('./hands.worker.ts', import.meta.url), { type: 'module', name: 'hands' }); worker = { it, api: Comlink.wrap<HandsApi>(it) }; } return worker.api; };
/** Goes up when what was asked is not wanted any more. */
let job = 0, node: MeshNode | null = null;

/** Lets go of the hands, also in the middle of the work. */
export function closeHands(): void {
  job++;
  worker?.it.terminate();
  worker = null;
  if (node && viewportRef.current) setPosed(viewportRef.current, null);
  node = null;
  set({ ...CLOSED, brushMm: get().brushMm });
}

/** A click on the view, while the tool asks for the hand. */
export function handsPick(ev: { clientX: number; clientY: number }): boolean {
  if (get().busy || get().nodeId) return true;
  const mine = ++job;
  void shownNow().then(async () => {
    if (mine !== job || usePose.getState().step !== 'hands') return;
    const hit = viewportRef.current?.pick(ev);
    if (!hit || hit.inner) return toast('Click on the hand that lies on top.', 'info');
    const p = docStore.project, id = rootOf(p, hit.id), no = whyNoPose(p, id);
    if (no) return toast(no, 'info', 6000);
    const part = p.nodes[id] as MeshNode;
    set({ busy: 'finding', why: null });
    let found: HandsFound | { why: keyof typeof WHY };
    try { found = await working().find(part, inPart(id, hit.point)); } catch (e) { console.warn('The hands could not be found:', e); found = { why: 'none' }; }
    if (mine !== job) return;
    if (docStore.project.nodes[id] !== part) return closeHands();
    if ('why' in found) return set({ busy: null, why: WHY[found.why] });
    node = part;
    const vp = viewportRef.current;
    if (vp) { setPosed(vp, { ...found.shape, id }); turnPosed(vp, { ...new PoseJoint(poseDefaults.sizes).table([0, 0, 0], 1), show: 0, matrix: matrixOf(id) }); }
    set({ busy: null, nodeId: id, good: found.good, made: found.made, painted: false });
  });
  return true;
}

/** Jobs of the brush, one after the other. */
let coat: Promise<unknown> = Promise.resolve();
function recolour(ask: (api: Comlink.Remote<HandsApi>) => Promise<Uint8Array>): void {
  const mine = job;
  coat = coat.catch(() => undefined).then(async () => { if (mine !== job) return; const c = await ask(working()); if (mine === job && viewportRef.current) colourPosed(viewportRef.current, c); });
}
/** The other hand stays instead. */
export function otherHand(): void {
  const good = get().good === 1 ? 2 : 1;
  set({ good });
  recolour((api) => api.keep(good));
}
export function brushHands(ev: { clientX: number; clientY: number }): void {
  const { brush, brushMm, good, nodeId, busy } = get();
  if (!brush || busy || !nodeId) return;
  const hit = viewportRef.current?.pick(ev, false, nodeId);
  if (!hit || hit.inner) return;
  const what: HandMark = brush === 'made' ? 3 : brush === 'keep' ? good : good === 1 ? 2 : 1, at = inPart(nodeId, hit.point);
  set({ painted: true });
  recolour((api) => api.paint(at, brushMm / 2, what));
}
export function clearHands(): void { set({ painted: false }); recolour((api) => api.clear()); }
export const setHandsBrush = (brush: HandsState['brush']): void => set({ brush });
export const setHandsBrushMm = (brushMm: number): void => set({ brushMm });
/** Another place: the first click again. */
export const handsAgain = (): void => closeHands();

/** Parts them. The new shape is one step to undo, and Pose goes on. */
export async function partThem(): Promise<void> {
  const part = node, mine = job;
  if (!part || get().busy) return;
  set({ busy: 'parting', brush: null, why: null });
  await coat.catch(() => undefined);
  // The arms are not turned into the parts beside them, as far as there is room.
  let r: Awaited<ReturnType<HandsApi['part']>>;
  try { r = await working().part(partsBeside(docStore.project, part.id), upIn(matrixOf(part.id))); } catch (e) { console.warn('The hands could not be parted:', e); r = { why: 'The hands could not be parted here, so nothing was changed.' }; }
  if (mine !== job) return;
  if (docStore.project.nodes[part.id] !== part) return closeHands();
  if ('why' in r) return set({ busy: null, why: get().painted ? `With these colors it did not work: ${r.why} Look at the colors first: one whole hand blue, the other one orange.` : r.why });
  const { positions, indices, of, touches, seam, low } = r;
  if (seam) useSeam.setState({ turned: { id: part.id, was: part.positions } });
  arrive(() => docStore.transact('Part two hands', (d) => {
    const n = d.nodes[part.id] as MeshNode;
    n.positions = positions; n.indices = indices;
    if (n.paint && of) n.paint.of = of;
    standAgain(d, part.id, ...low);
    // The letters on it are part of the figure from now on.
    delete n.texts;
  }));
  // The screen keeps the colors until the new shape is there.
  await shownNow();
  if (mine !== job) return;
  nextPose();
  if (seam) toast(`The hands are apart. ${SEAM}`, 'warning', 20_000);
  else if (touches) toast('The hands are apart, but there was little room: an arm touches something now. Move it with Pose.', 'warning', 9000);
  else toast('The hands are apart. The arms can be posed now.', 'success');
}

// The part changed under it, by Undo for one: look again.
docStore.subscribe((p) => { if (node && get().busy !== 'parting' && p.nodes[node.id] !== node) closeHands(); });
useApp.subscribe((s, was) => { if (node && s.project !== was.project && !s.project.nodes[node.id]) closeHands(); });
