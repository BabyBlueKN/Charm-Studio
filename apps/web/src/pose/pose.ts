/**
 * Pose, a tool of Edit (docs/design/POSE_TOOL.md): click where the movement starts, click what should move, and drag it. While the pointer moves the
 * graphics card bends the figure; when it lets go the worker makes the exact shape, which goes into the design as one step to undo.
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { mat4, type Vec3 } from '@charm-studio/core';
import { poseDefaults as D } from '@charm-studio/defaults';
import { hasFixedPrintPart, isEffectivelyLocked, NotNow, rootOf, worldMatrix, type MeshNode, type NodeId, type Project } from '@charm-studio/document';
import { PoseJoint, skinTurns } from '@charm-studio/mesh';
import { followPosed, setPosed, turnPosed, wearPosed, type PickHit, type PosedSkin } from '@charm-studio/render';
import { finish as finishHole, stopPlacing as stopHole, useHoles } from '../mechanical/holes';
import { slotsOf } from '../printing/printing';
import { docStore, toast, useApp, viewportRef } from '../state/app';
import { arrive } from '../state/arriving';
import { canPoseWhole, wholeInEdit, wholeLeft, wholePosed, wholeToPose } from '../state/sharedModel';
import { typing, useTextEdit } from '../state/textEdit';
import { finish as finishText, stopPlacing as stopText, useModelText } from '../state/modelText';
import { closeHands, handsPick } from './hands';
import { standAgain, upIn } from './place';
import type { HeldBy, LeftPieces, PoseApi, PoseFound } from './pose.worker';

export type PoseBrush = 1 | -1;
export interface PoseState {
  /** What is asked for next; null while the tool is closed. `hands`: two hands are parted (`hands.ts`). */
  step: 'start' | 'end' | 'move' | 'hands' | null;
  nodeId: NodeId | null;
  /** The first click, in the part's own coordinates. */
  start: Vec3 | null;
  /** Looking for what goes along. */
  finding: boolean;
  /** Why the two clicks did not work. `grown`: grown together with the rest. */
  why: 'grown' | 'apart' | 'near' | 'failed' | null;
  /** `grown` or `pulls`: what holds it and where, in the part's own coordinates; null when that place was not found. */
  held: HeldBy | null;
  /** It has grown to something and moves all the same: the skin there is pulled along. */
  pulls: boolean;
  /** How it is turned now: about an axis, by its length in radians. */
  turn: Vec3;
  /** How soft the joint is, 0 to 1; null as it comes. */
  soft: number | null;
  /** The exact shape is being made, also after Done. */
  making: boolean;
  /** It did not go as far as it was dragged: the inside would fold, or it would go through something. */
  stopped: 'fold' | 'through' | null;
  dragging: boolean;
  brush: PoseBrush | null;
  brushMm: number;
  painted: boolean;
  /** Loose pieces beside the limb that stay although they may belong to it, and that no stroke of the brush has touched. */
  left: LeftPieces | null;
}
const CLOSED: PoseState = { step: null, nodeId: null, start: null, finding: false, why: null, held: null, pulls: false, turn: [0, 0, 0], soft: null, making: false, stopped: null, dragging: false, brush: null, brushMm: D.brushMm.usual, painted: false, left: null };
export const usePose = create<PoseState>(() => CLOSED);
const get = usePose.getState, set = usePose.setState;

let worker: { it: Worker; api: Comlink.Remote<PoseApi> } | null = null;
const working = (): Comlink.Remote<PoseApi> => { if (!worker) { const it = new Worker(new URL('./pose.worker.ts', import.meta.url), { type: 'module', name: 'pose' }); worker = { it, api: Comlink.wrap<PoseApi>(it) }; } return worker.api; };
/** The joint that is open, the part as it was before, and each shape of it that is in the design or was, for Undo and Redo. */
let joint: PoseJoint | null = null, known = new Map<string, Was>(), part: MeshNode | null = null;
interface Was { positions: string; turn: Vec3; soft: number | null; /** What was painted then, by the worker's number. */ paint: number }
/** The same by the step of Undo that made it: straight again, the figure has the points from before, but perhaps something else painted. `first`: when the joint was opened. */
let steps = new Map<object, Was>(), first: Was | null = null;
/** How the part in the design was made, if it is a shape of this joint. */
function wasNow(): Was | undefined {
  const n = part && docStore.project.nodes[part.id], all = docStore.steps().undo;
  if (n?.kind !== 'mesh') return undefined;
  for (let i = all.length - 1; i >= 0; i--) { const was = steps.get(all[i]!); if (was) return was.positions === n.positions ? was : known.get(n.positions); }
  return first?.positions === n.positions ? first : known.get(n.positions);
}
/** Keeps how the part in the design is made now. */
function keep(was: Was): void {
  known.set(was.positions, was);
  const all = docStore.steps().undo, step = [...all].reverse().find((s) => steps.has(s));
  if (step) steps.set(step, was); else first = was;
}
/** Goes up when what the worker was asked is not wanted any more. */
let job = 0, opened = 0;
/** A stroke that is not let go yet, and how many that are let go are still worked in. */
let stroking = false, ending = 0;
/** The tool as it was when it was left: a stroke that was still on its way goes into the shape with that. */
let left: { opened: number; was: PoseState } | null = null;
/** What is painted now, by the worker's number; whether a stroke came after that; and how often Undo or Redo was used, which ends a stroke that is still on its way. */
let paint = 0, stroked = false, backs = 0, /** The screen still shows another painting. */ behind = false, painting: Promise<unknown> = Promise.resolve();
/** A shoulder: the softness of the skin on the screen, and whether another is on its way. The worker makes it anew, so the screen follows the slider a little later. */
let worn: number | null = null, wearing = false;
/** The pose at the start of a drag of a slider. The slider works from there, so what it takes away on the way out is there again on the way back. */
let origin: { by: 'turn' | 'soft'; turn: Vec3 } | null = null;
const since = (by: 'turn' | 'soft'): Vec3 => (origin?.by === by ? origin : (origin = { by, turn: get().turn })).turn;

export const matrixOf = (id: NodeId): number[] => worldMatrix(docStore.project, id);
export const inPart = (id: NodeId, p: Vec3): Vec3 => mat4.transformPoint(mat4.invertRigid(matrixOf(id)), p);
export const inWorld = (p: Vec3): Vec3 => mat4.transformPoint(matrixOf(get().nodeId!), p);

/** Whether a design has a model that can be posed. */
export const hasModel = (p: Project): boolean => Object.values(p.nodes).some((n) => n.kind === 'mesh');
/** Why this part cannot be posed; null when it can. */
export function whyNoPose(p: Project, id: NodeId): string | null {
  const n = p.nodes[id];
  if (!n) return 'Click the figure.';
  if (hasFixedPrintPart(p, id)) return 'Parts of a cookie set keep their shape.';
  if (n.kind === 'group') return 'This is a group. Split it up first, then pose the figure.';
  if (n.kind !== 'mesh') return 'Pose is for a 3D model opened from a file.';
  if (n.role === 'hole') return 'This is a hole. Pose works on a solid part.';
  if (isEffectivelyLocked(p, id)) return 'This part is locked. Unlock it in the list of parts first.';
  if (n.holes || n.solid || n.features?.some((f) => !f.suppressed)) return 'This part has holes for screws or extra shaping. Pose the figure first and add those after.';
  return null;
}

/** The part on the screen is the one in the design: a click lands where it is seen. */
export const shownNow = (): Promise<void> => new Promise((ok) => {
  const now = (): boolean => { const s = useApp.getState(); return s.resultsProject === s.project || s.kernelStatus === 'error'; };
  if (now()) return ok();
  const off = useApp.subscribe(() => { if (now()) { off(); requestAnimationFrame(() => ok()); } });
});

export function startPose(): void {
  if (get().step) return closePose();
  finishText(); stopText(); finishHole(); stopHole();
  useApp.setState({ tool: 'select', selection: [] });
  fromTheStart();
  // The only model there is can be read already.
  const read = (): void => { const one = Object.values(docStore.project.nodes).filter((n) => n.kind === 'mesh'); if (get().step && one.length === 1) void working().ready(one[0] as MeshNode).catch(() => undefined); };
  // Of a split model the whole figure is posed, and its cuts go along.
  if (canPoseWhole()) void wholeToPose(endPose).then(read); else read();
}
/** The cuts that are being made again after Done. */
let cutting: Promise<void> = Promise.resolve();
const endPose = async (): Promise<void> => { closePose(); await cutting; };
/** Done. What is still being made goes into the design first. */
export function closePose(): void {
  if (!get().step) return;
  closeHands();
  const { nodeId } = get(), wait = leave({}), mine = opened;
  const whole = !!wholeInEdit();
  // Opened again meanwhile, it goes on with the same figure.
  if (whole) cutting = wait.then(() => (get().step ? undefined : wholePosed())).catch((e: unknown) => { console.warn('The cuts could not go along:', e); });
  void wait.then(shownNow).then(() => {
    if (mine !== opened) return;
    letGoOfJoint();
    worker?.it.terminate();
    worker = null;
    if (!whole && nodeId && docStore.project.nodes[nodeId] && !useApp.getState().selection.length) arrive(() => useApp.setState({ selection: [nodeId] }));
  });
}
/** Leaves the joint. `all`: what was moved by keys a moment ago and a stroke that is still worked in count as well. Resolves once what counts is in the design. */
function leave(next: Partial<PoseState>, all = true): Promise<void> {
  if (all && get().dragging) letGo();
  if (all && stroking) paintDone();
  if (all && get().step === 'move') left = { opened, was: get() };
  opened++;
  set({ ...CLOSED, brushMm: get().brushMm, making: get().making || ending > 0, ...next });
  return settled();
}
const settled = async (): Promise<void> => { await painting.catch(() => undefined); await made.catch(() => undefined); };
function letGoOfJoint(): void {
  job++;
  steps = new Map(); first = left = null; stroking = false;
  joint = null; part = null; known = new Map(); paint = 0; worn = null; wearing = false; stroked = behind = false; painting = Promise.resolve(); origin = null;
  if (get().making) set({ making: false });
  if (viewportRef.current) setPosed(viewportRef.current, null);
}
/** Another place of the figure. */
export function nextPose(): void { fromTheStart(); }
/** Asks for the first click. The joint before is let go once its last shape is in the design, also when Pose is opened again right after Done. */
function fromTheStart(all = true): void {
  closeHands();
  const wait = leave({ step: 'start' }, all), mine = opened;
  void wait.then(shownNow).then(() => { if (mine === opened) letGoOfJoint(); });
}

/** Two hands that have grown together are parted first; Pose goes on after that. */
export function startHands(): void {
  fromTheStart();
  set({ step: 'hands' });
}

/** A click on the view. True when it was for this tool. */
export function posePick(hit: PickHit | null, ev: { clientX: number; clientY: number }): boolean {
  const { step, finding } = get();
  if (!step) return false;
  if (step === 'hands') return handsPick(ev);
  if (step === 'move' || finding) return true;
  const mine = opened;
  void settled().then(shownNow).then(() => {
    if (mine !== opened || get().step !== step) return;
    const now = viewportRef.current?.pick(ev) ?? hit;
    if (!now || now.inner) return toast(step === 'start' ? 'Click on the figure, where the movement starts.' : 'Click on the figure, at the end that should move.', 'info');
    const id = rootOf(docStore.project, now.id), why = whyNoPose(docStore.project, id);
    if (why) return toast(why, 'info', 6000);
    if (step === 'end' && id !== get().nodeId) return toast('Click on the same part as before.', 'info');
    if (step === 'start') { letGoOfJoint(); set({ nodeId: id, start: inPart(id, now.point), step: 'end', why: null, held: null }); } else void find(inPart(id, now.point));
  });
  return true;
}
async function find(end: Vec3): Promise<void> {
  const { nodeId, start } = get(), mine = opened, p = docStore.project, node = p.nodes[nodeId!] as MeshNode, slots = slotsOf(p, node.id);
  set({ finding: true, why: null, held: null, pulls: false });
  let found: PoseFound | { why: 'grown' | 'apart' | 'near' | 'failed'; held: HeldBy | null };
  const up = upIn(matrixOf(node.id));
  try { found = await working().find(node, node.paint?.colours.map((c, i) => slots[i]?.hex ?? c.hex), start!, end, up); } catch (e) { console.warn('What goes along could not be found:', e); found = { why: 'failed', held: null }; }
  if (mine !== opened || docStore.project.nodes[node.id] !== node) { if (mine === opened) nextPose(); return; }
  if ('why' in found) return set({ finding: false, why: found.why, held: found.held, step: 'start', start: null });
  joint = new PoseJoint(D.sizes, found.joint);
  part = node; worn = null;
  first = { positions: node.positions, turn: [0, 0, 0], soft: null, paint: 0 };
  known = new Map([[node.positions, first]]);
  steps = new Map();
  const since = docStore.steps().undo.at(-1);
  if (since) steps.set(since, first);
  if (viewportRef.current) setPosed(viewportRef.current, { ...found.shape, id: node.id });
  set({ finding: false, step: 'move', turn: [0, 0, 0], pulls: !!found.pulls, held: found.pulls?.held ?? null, left: found.left });
  draw();
}
/** Back to the first click. */
export function firstAgain(): void { opened++; set({ step: 'start', start: null, finding: false, why: null, held: null }); }

/** Shows the figure as it is turned now. */
export function draw(): void {
  const { step, nodeId, turn, soft, brush } = get(), vp = viewportRef.current;
  if (!vp || !joint || step !== 'move' || !docStore.project.nodes[nodeId!]) return;
  const still = turn.every((v) => v === 0), shoulder = joint.bodyMm > 0;
  turnPosed(vp, { ...joint.table(turn, joint.reach(turn, shoulder ? worn : soft)), ...(shoulder && { skinTurns: skinTurns(turn) }), show: brush ? 0.6 : still ? 0.35 : 0, matrix: matrixOf(nodeId!) });
}
/** The skin of a shoulder with the softness that is asked for now. */
function wear(): void {
  const { soft } = get(), mine = opened;
  if (!joint?.bodyMm || wearing || soft === worn) return;
  wearing = true;
  void working().skin(soft).then((r) => {
    if (mine !== opened) return;
    wearing = false;
    takeSkin(r, soft);
    // Stiffer than before, it may stop sooner than where it is now; softer again, it goes back to where it was.
    const { turn, held } = joint!.allowed(origin?.by === 'soft' ? origin.turn : get().turn);
    if (get().step === 'move' && !same(turn, get().turn)) { set({ turn, stopped: held ? 'fold' : null }); draw(); }
    wear();
  }, () => { wearing = false; });
}
/** A shoulder: its skin and where it stops, as the worker made them for a softness. */
function takeSkin({ skin, stops }: { skin: PosedSkin | undefined; stops: number[] }, soft: number | null): void {
  if (!skin || !joint || !viewportRef.current) return;
  wearPosed(viewportRef.current, skin);
  joint.takeStops(stops);
  worn = soft;
  draw();
}
/** Where the end that moves is, and the hinge, in the world. */
export function placesNow(): { end: Vec3; hinge: Vec3 } | null {
  const { step, turn, soft, nodeId } = get();
  if (!joint || step !== 'move' || !docStore.project.nodes[nodeId!]) return null;
  const softMm = joint.reach(turn, soft);
  return { end: inWorld(joint.placed(joint.end, turn, softMm)), hinge: inWorld(joint.hinge(softMm)) };
}
/** How far the end is from where it was, mm. */
export function movedMm(): number {
  const { turn, soft } = get();
  if (!joint) return 0;
  const end = joint.placed(joint.end, turn, joint.reach(turn, soft));
  return Math.hypot(...end.map((v, d) => v - joint!.end[d]!));
}
/** How soft the joint is by itself, 0 to 1. */
export const usualNow = (): number => joint?.usualSoft() ?? 0;
/** Its turn about its own length, degrees. */
export const aboutNow = (): number => (joint ? Math.round((joint.parts(get().turn).about * 180) / Math.PI) : 0);

function turnTo(next: { turn: Vec3; held: boolean }): void {
  job++;
  set({ turn: next.turn, stopped: next.held ? 'fold' : null, making: false, dragging: true });
  draw();
}
/** The end is dragged to a place in the world. */
export function dragTo(place: Vec3): void { origin = null; if (joint) turnTo(joint.towards(inPart(get().nodeId!, place), get().turn, get().soft)); }
export function turnAbout(deg: number): void { if (joint) turnTo(joint.turnedTo(since('turn'), (deg * Math.PI) / 180)); }
export function setSoft(soft: number | null): void { if (!joint) return; const from = since('soft'); set({ soft }); turnTo(joint.allowed(from)); wear(); }
export const straight = (): void => { origin = null; turnTo({ turn: [0, 0, 0], held: false }); letGo(); };

let made: Promise<void> = Promise.resolve();
/** The exact shape is still on its way into the design. */
const busy = (): boolean => get().making || ending > 0, tellShaping = (): void => useTextEdit.setState({ shaping: busy() });
let isPutting = false;
const putting = (work: () => void): void => { isPutting = true; try { work(); } finally { isPutting = false; } };
const same = (a: Vec3, b: Vec3): boolean => a.every((v, d) => Math.abs(v - b[d]!) < 1e-6);
/** The pointer let go: the exact shape is made and goes into the design. `as`: the tool as it was when it was left. */
export function letGo(as: PoseState = get()): void {
  // The worker knows where it stops with this softness, also when the screen does not yet.
  const { nodeId, soft } = as, turn = origin?.by === 'soft' ? origin.turn : as.turn, node = nodeId ? docStore.project.nodes[nodeId] : undefined;
  origin = null;
  set({ dragging: false });
  if (!joint || node?.kind !== 'mesh' || !part) return;
  const was = wasNow();
  if (was && same(was.turn, turn) && was.soft === soft && was.paint === paint) return;
  const mine = ++job, base = part, painted = paint;
  set({ making: true });
  const work = made.catch(() => undefined).then(async () => {
    await painting.catch(() => undefined);
    if (mine !== job) return;
    const from = wasNow()?.turn ?? [0, 0, 0];
    const up = upIn(matrixOf(base.id)), before = await working().low(up);
    const out = turn.every((v) => v === 0) ? { positions: base.positions, turn, stopped: false, held: false } : await working().make(turn, soft, from);
    if (turn.every((v) => v === 0)) await working().shown(turn, soft, null);
    const after = await working().low(up), now = docStore.project.nodes[base.id];
    if (mine !== job || now?.kind !== 'mesh' || !known.has(now.positions)) return;
    const is: Was = { positions: out.positions, turn: out.turn, soft, paint: painted };
    known.set(out.positions, is);
    if (now.positions === out.positions) keep(is);
    else arrive(() => putting(() => docStore.transact('Pose', (d) => {
      const n = d.nodes[base.id] as MeshNode;
      n.positions = out.positions;
      standAgain(d, base.id, before, after);
      // The letters on it are part of the figure from now on: they were bent with it.
      if (out.positions === base.positions && base.texts) n.texts = base.texts; else delete n.texts;
    })));
    const step = docStore.steps().undo.at(-1);
    if (step && now.positions !== out.positions) steps.set(step, is);
    if (get().step !== 'move') return;
    set((s) => ({ turn: out.turn, making: false, stopped: out.stopped ? 'through' : out.held ? 'fold' : s.stopped }));
    draw();
  }).catch((e: unknown) => {
    console.warn('The pose could not be made:', e);
    if (mine !== job) return;
    toast('This pose could not be made, so nothing was changed. Try a smaller turn.', 'warning', 7000);
    const back = wasNow();
    if (back && get().step === 'move') goBack(back);
  }).finally(() => { if (mine === job && get().making) set({ making: false }); });
  made = work;
}

/** To a shape that was there before: the handle, what is painted, in the worker and on the screen. */
function goBack(was: Was): void {
  const mine = opened, back = ++backs, other = behind || stroked || was.paint !== paint;
  job++; origin = null;
  paint = was.paint; stroked = false; behind = other;
  set({ turn: was.turn, soft: was.soft, making: false, stopped: null });
  draw();
  painting = painting.catch(() => undefined).then(() => (mine === opened ? working().shown(was.turn, was.soft, other ? was.paint : null) : null)).then((r) => {
    if (!r || mine !== opened || back !== backs || !viewportRef.current) return;
    takeSkin(r, was.soft);
    if (!r.follow) return;
    behind = false;
    followPosed(viewportRef.current, r.follow);
    set({ painted: r.some, left: r.left });
  });
}
export function paintAt(ev: { clientX: number; clientY: number }): void {
  const { brush, brushMm, nodeId, making } = get(), s = useApp.getState();
  if (!brush || making || s.resultsProject !== s.project) return;
  const hit = viewportRef.current?.pick(ev, false, nodeId);
  if (!hit || hit.inner) return;
  const mine = opened, back = backs, at = inPart(nodeId!, hit.point);
  stroked = stroking = true;
  painting = painting.catch(() => undefined).then(() => working().paint([at], brushMm / 2, brush)).then((follow) => { if (mine === opened && back === backs && viewportRef.current) followPosed(viewportRef.current, follow); });
}
/** The loose pieces that stayed go along after all, as if they were painted; Undo takes that back with the turn. */
export function takeAlong(): void {
  if (get().step !== 'move') return;
  const mine = opened, back = backs;
  stroked = stroking = true;
  painting = painting.catch(() => undefined).then(() => working().take()).then((follow) => { if (mine === opened && back === backs && viewportRef.current) followPosed(viewportRef.current, follow); });
  paintDone();
}
export function paintDone(clear = false): void {
  const mine = opened, back = backs, { soft } = get(), /** Done does not end it: the stroke belongs to the pose that was left. */ goes = (): PoseState | null => (back !== backs ? null : mine === opened ? get() : mine === left?.opened ? left.was : null);
  stroking = false; ending++; tellShaping();
  painting = painting.catch(() => undefined).then(() => { const as = goes(); return as && (stroked || clear) ? working().painted(joint ? joint.reach([0, 0, 0], as.soft) / 2 : 1, clear, soft) : null; }).then((r) => {
    const as = goes();
    if (!r || !as || !viewportRef.current) return;
    paint = r.paint; stroked = false;
    followPosed(viewportRef.current, r.follow);
    takeSkin(r, soft);
    if (mine === opened) set({ painted: r.some, left: r.left });
    if (as.turn.some((v) => v !== 0)) return letGo(as);
    const was = wasNow();
    if (was) keep({ ...was, paint });
  }).finally(() => { ending--; tellShaping(); });
}
export function setBrush(brush: PoseBrush | null): void { set({ brush }); draw(); }
export const setBrushMm = (brushMm: number): void => set({ brushMm });

// Undo and Redo go through the shapes of this joint; anything else that happens to the part ends it.
docStore.subscribe((p, kind) => {
  const { step, nodeId, making } = get();
  // After Done the last shape may still be on its way. Undo and Redo are not overtaken by it, and the screen shows the design again.
  if (making && step !== 'move' && kind !== 'edit') {
    const mine = opened;
    job++; backs++;
    set({ making: false });
    void Promise.resolve().then(shownNow).then(() => { if (mine === opened) letGoOfJoint(); });
  }
  if (kind === 'load') wholeLeft();
  if (!step || !nodeId) { if (step && kind === 'load') closePose(); return; }
  const n = p.nodes[nodeId];
  if (kind === 'load' || n?.kind !== 'mesh') { closeHands(); opened++; letGoOfJoint(); set({ ...CLOSED, brushMm: get().brushMm }); return; }
  if (step !== 'move' || !part) return;
  const was = wasNow();
  if (!was || n.indices !== part.indices || n.paint !== part.paint || n.color !== part.color || n.filamentId !== part.filamentId) return fromTheStart(false);
  if (kind === 'edit') return draw();
  goBack(was);
});
// A file waits for the exact shape, as it does for words that are still drawn. A handle that was just moved by keys lets go at once.
usePose.subscribe((s, was) => { if (s.making !== was.making) tellShaping(); });
typing.add(() => { if (get().step !== 'move') return; if (stroking) paintDone(); if (get().dragging) letGo(); });
// What would overtake the shape that is still being made is refused for that moment: it would be lost, or go into a part that was locked meanwhile.
docStore.guard = (before, after) => {
  const a = part && before.nodes[part.id], b = part && after.nodes[part.id];
  if (!busy() || isPutting || a?.kind !== 'mesh' || b?.kind !== 'mesh' || (a.positions === b.positions && a.indices === b.indices && (!whyNoPose(after, b.id) || whyNoPose(before, a.id)))) return;
  toast('The pose is still being finished, so nothing else was changed. Try again in a moment.', 'info', 5000);
  throw new NotNow('The pose is still being finished.');
};
// Another tool, or another part chosen, ends this one.
useApp.subscribe((s, was) => { if (get().step && ((s.tool !== was.tool && s.tool !== 'select') || (s.selection !== was.selection && s.selection.length))) closePose(); });
useModelText.subscribe((s) => { if (get().step && (s.placing || s.draft)) closePose(); });
useHoles.subscribe((s) => { if (get().step && (s.placing || s.draft)) closePose(); });
