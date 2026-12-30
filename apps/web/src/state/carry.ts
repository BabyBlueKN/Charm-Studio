/**
 * Carrying (W-17): pick a shape up with one click, move it without holding a button, click to put
 * it down. The native drag from the Add panel uses the same plans. A plan is made from the pointer
 * (`carryPlan.ts`); the preview draws it and placing commits it, after the kernel has confirmed
 * the exact face. Every placement is one undo step.
 */
import { create } from 'zustand';
import type { PrimitiveKind } from '@charm-studio/document';
import { boundsOf, docStore, kernel, localBoundsOf, resultsAreCurrent, toast, useApp, viewportRef } from './app';
import { artDrag } from './artDrag';
import { artOwnsKeys, pieceTarget, showStamp, type ArtworkPayload } from './artwork';
import { forgetArtWords } from './artWords';
import { artItem, objectItem, prepare, solidItem, type Art, type CarryItem } from './carryItems';
import { onFaceMeasured, planFor, stillThere, surfaceBehind, type Ghost2d, type PointerAt, type Where } from './carryPlan';
import { loadLoops } from './cookieLibrary';
import type { Surface } from './placement';
import { shownView } from './shownView';
import { activeStamp } from './workspace';

export { artItem, solidItem } from './carryItems';
export type { PointerAt, Where } from './carryPlan';

interface CarryState {
  /** Picked up with a click and following the pointer; null for a native drag or nothing. */
  item: CarryItem | null;
  hint: { x: number; y: number; ok: boolean; text: string; warn?: string } | null;
  /** The surface it stays on while the pointer moves on; null: the one under the pointer. */
  kept: Surface | null;
  ghost2d: Ghost2d | null;
}
export const useCarry = create<CarryState>(() => ({ item: null, hint: null, kept: null, ghost2d: null }));
export const carrying = (): CarryItem | null => useCarry.getState().item;

/** Milliseconds spent on each pointer move (plan and preview), for the speed tests. */
const times: number[] = [];
if (typeof window !== 'undefined') (window.__charmStudio ??= {}).carry = { times, useCarry };

let frame = 0;
let pointer: { e: PointerAt; where: Where | null } | null = null;
let dragged: { from: unknown; item: CarryItem } | null = null;
let placing = false;
/** The surface of the last plan, and the one the pointer last rested on (for the buttons, which are reached by crossing others). */
let target: Surface | null = null;
let rested: { surface: Surface; e: PointerAt } | null = null;
let resting = 0;
const REST_MS = 250;

/** Where the pointer last was, so something picked up with a key shows at once. */
export const notePointer = (e: PointerAt, where: Where | null): void => {
  if (!carrying()) pointer = { e: { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey }, where };
};

function clearPreview(): void {
  cancelAnimationFrame(frame);
  viewportRef.current?.setDropPreview(null);
  const s = useCarry.getState();
  if (s.hint || s.ghost2d) useCarry.setState({ hint: null, ghost2d: null });
}

// ---------------------------------------------------------------- following the pointer

const plan = (item: CarryItem, e: PointerAt, where: Where) =>
  item.kind === 'art' && carrying() === item && !item.ready && !item.outlines.length ? { ok: false as const, text: 'Getting it ready…' } : planFor(item, e, where, useCarry.getState().kept);

function show(item: CarryItem): void {
  if (!pointer) return;
  const { e, where } = pointer, t0 = performance.now();
  if (!where) return clearPreview();
  const { kept } = useCarry.getState();
  if (kept && !stillThere(kept)) useCarry.setState({ kept: null });
  const p = plan(item, e, where);
  target = (p.ok && p.surface) || null;
  clearTimeout(resting);
  if (target) {
    const now = { surface: target, e };
    resting = window.setTimeout(() => { rested = now; }, REST_MS);
  }
  viewportRef.current?.setDropPreview(p.ok ? p.preview : null);
  useCarry.setState({ hint: { x: e.clientX, y: e.clientY, ok: p.ok, text: p.text, ...(p.ok && p.warn ? { warn: p.warn } : {}) }, ghost2d: (p.ok && p.ghost2d) || null });
  times.push(performance.now() - t0);
  if (times.length > 4000) times.splice(0, 2000);
}
function replan(): void {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const item = carrying() ?? dragged?.item;
    if (item) show(item);
  });
}
onFaceMeasured(replan);

/** The pointer moved with something carried: plan and draw on the next frame. */
export function carryTo(e: PointerAt, where: Where | null): void {
  pointer = { e: { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey }, where };
  replan();
}
/** Alt pressed or released, or the camera moved: plan again where the pointer is. */
export function carryAgain(altKey?: boolean): void {
  if (!pointer) return;
  if (altKey !== undefined) pointer = { ...pointer, e: { ...pointer.e, altKey } };
  replan();
}

/** Put the carried thing down where the pointer is. With `more` it stays in hand. */
export async function placeCarried(e: PointerAt, where: Where, more: boolean): Promise<boolean> {
  const item = carrying();
  if (!item || placing) return false;
  pointer = { e: { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey }, where };
  const p = plan(item, pointer.e, where);
  if (!p.ok) {
    show(item);
    return false;
  }
  placing = true;
  let ok: boolean;
  try {
    ok = await p.commit(more);
  } finally {
    placing = false;
  }
  if (ok && item.kind === 'art' && item.payload.kind === 'text') forgetArtWords(item.payload.text);
  // Let go (Esc) while the kernel was confirming the face, or still in hand for the next one.
  if (!ok || carrying() !== item) return ok;
  // The Add panel stays open either way, for the next shape.
  if (more && item.kind !== 'object') replan();
  else endCarry();
  return ok;
}

// ---------------------------------------------------------------- choosing the surface

/** Whether the surface can be chosen: in the 3D view, for things that may go on any. */
export const canChooseSurface = (item: CarryItem | null): boolean => !!item && (item.kind === 'art' || !item.placing.plateOnly);

/** Keep the present surface while the pointer moves on, or let it go. From the button: the one last rested on. */
export function keepSurface(button = false): void {
  if (!canChooseSurface(carrying())) return;
  const s = useCarry.getState().kept ? null : button ? rested?.surface ?? target : target;
  if (!s && !useCarry.getState().kept) return toast('Point at a surface first, then keep it.', 'info');
  useCarry.setState({ kept: s && { ...s } });
  if (button && rested && !s) return;
  if (button && rested) pointer = { e: rested.e, where: '3d' };
  replan();
}

/** Go to the next surface behind the present one, and keep it. */
export function nextSurface(button = false): void {
  const item = carrying(), from = button && rested ? { e: rested.e, where: '3d' as const } : pointer;
  if (!item || !canChooseSurface(item)) return;
  if (from?.where !== '3d') return toast('Point at an object in the 3D view first.', 'info');
  const s = surfaceBehind(item, from.e, useCarry.getState().kept ?? (button ? rested?.surface ?? target : target));
  if (!s) return;
  pointer = from;
  useCarry.setState({ kept: s });
  if (button && rested) rested = { ...rested, surface: s };
  replan();
}

// ---------------------------------------------------------------- picking up and letting go

export function pickUp(item: CarryItem): void {
  endCarry();
  useCarry.setState({ item });
  rested = null;
  viewportRef.current?.setPlacing(true, item.kind === 'object' ? item.id : null);
  replan();
  if (item.kind !== 'art' || item.ready) return;
  // The outlines arrive while it is carried; nothing happens when it has been let go by then.
  const update = (patch: Partial<Art>) => {
    const now = carrying();
    if (now?.kind !== 'art' || now.key !== item.key || (now.ready && !patch.ready)) return;
    useCarry.setState({ item: { ...now, ...patch } });
    replan();
  };
  if (item.payload.kind === 'library' && !item.outlines.length) void loadLoops(item.payload.id).then((outlines) => { if (outlines.length) update({ outlines }); });
  prepare(item).then(update, (err: unknown) => {
    if (carrying()?.key !== item.key) return;
    cancelCarry();
    toast(err instanceof Error ? err.message : String(err), 'error');
  });
}

function endCarry(): void {
  const item = carrying();
  clearPreview();
  if (!item) return;
  clearTimeout(resting);
  useCarry.setState({ item: null, kept: null });
  if (item.kind !== 'object') return viewportRef.current?.setPlacing(false, null);
  // The object shows again once the view has drawn it in its new place.
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!carrying()) viewportRef.current?.setPlacing(false, null); }));
}
export const cancelCarry = (): void => endCarry();

/**
 * A press on an item of the Add panel. A mouse or touch click picks it up. The keyboard (and a
 * second click on the item in hand) adds it directly, without aiming.
 */
export function clickToCarry(e: { detail: number }, item: CarryItem, direct: () => void): void {
  if (e.detail === 0 || carrying()?.key === item.key) {
    cancelCarry();
    return direct();
  }
  // In an empty project a library shape starts a cookie set; later that is a button while it is carried.
  if (item.kind === 'art' && item.elsewhere && !docStore.project.rootIds.length) return direct();
  pickUp(item);
}

/** Pick up the selected object to put it on another face; a second time lets it go. */
export async function pickUpSelection(): Promise<void> {
  if (carrying()) return cancelCarry();
  if (artOwnsKeys() && pieceTarget()) return toast('Artwork pieces stay on their stamp. Drag the piece in the 2D view to move it.', 'info');
  if (shownView() === '2d') return toast('Open the 3D view to pick up an object.', 'info');
  const found = () => objectItem(docStore.project, useApp.getState().selection, boundsOf, localBoundsOf);
  let r = found();
  if (!resultsAreCurrent()) {
    // Just after an edit or undo the sizes are not known yet: they are in a moment.
    await kernel.whenIdle();
    if (carrying()) return;
    r = found();
    if (r.ok && !resultsAreCurrent()) return toast('The shape is still being worked out. Try again in a moment.', 'info');
  }
  if (!r.ok) return toast(r.reason, 'info', 6000);
  pickUp(r.item);
}

// Undo, a new project or another tool can take away what is carried.
useApp.subscribe((s, prev) => {
  const item = carrying();
  if (!item) return;
  if (item.kind === 'object' && !placing && s.project.nodes[item.id]?.transform !== prev.project.nodes[item.id]?.transform) cancelCarry();
  else if (s.tool !== 'select' && prev.tool === 'select') cancelCarry();
  else if (s.meshes !== prev.meshes) replan();
});

// ---------------------------------------------------------------- native drag and drop

/** Something dragged over a view with the button held, from the Add panel or from outside. */
export function dragTo(e: PointerAt, where: Where): void {
  const d = artDrag();
  if (!dragged || dragged.from !== d) {
    // A file from outside: its outline is not known before the drop, so only the point is marked.
    const unknown: Art = { kind: 'art', key: 'drag', label: d?.label ?? '', payload: { kind: 'text', text: '' }, outlines: d?.outlines ?? [], ready: null };
    dragged = { from: d, item: d?.primitive ? solidItem(d.primitive) : unknown };
  }
  if (carrying()) cancelCarry();
  carryTo(e, where);
}
export function dragEnd(): void {
  dragged = null;
  if (!carrying()) clearPreview();
}

/** Dropped: the same plan as the preview, made into the object. */
export async function dropAt(e: PointerAt, where: Where, what: ArtworkPayload | PrimitiveKind): Promise<boolean> {
  const outlines = artDrag()?.outlines ?? [];
  dragEnd();
  let item: CarryItem;
  if (typeof what === 'string') item = solidItem(what);
  else {
    const a = artItem(what, '');
    item = a.outlines.length ? a : { ...a, outlines };
  }
  const p = planFor(item, { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey }, where);
  if (!p.ok) {
    toast(`${p.text}.`, 'warning');
    return false;
  }
  const ok = await p.commit();
  if (ok && item.kind === 'art' && item.payload.kind === 'text') forgetArtWords(item.payload.text);
  const stamp = ok && item.kind === 'art' ? activeStamp(docStore.project, useApp.getState().selection) : null;
  if (stamp) showStamp(stamp.id);
  return ok;
}
