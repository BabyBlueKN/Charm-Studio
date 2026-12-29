/**
 * Even out wide surfaces (CX-82): waves in a skirt or a back go, while folds, the face and the hair stay. The slider shows the model at once at any
 * share, as the worker has told how far each point goes (`evenDesk.ts`). Keep it makes one step of it; anything else leaves the model as it was.
 */
import { create } from 'zustand';
import type { PartPicture } from '@charm-studio/mesh';
import type { PartShape } from '@charm-studio/render';
import './cutTool';
import type { EvenShown } from './evenDesk';
import { askModel, beforeGoing, clearWork, correcting, endTouch, evenModel, overModel, useModel } from './model';
import { canSculpt } from './sculpt';
import { useSide } from './side';

interface EvenState {
  open: boolean;
  /** Looking for what waves, some seconds. */
  opening: boolean;
  /** How much of it goes, 0 to 1. */
  share: number;
  /** The model as it is shown; its numbers change with the slider. Null while there is none, or nothing to make even. */
  shape: PartShape | null;
  /** The model before is looked at. */
  was: boolean;
  furthestMm: number;
  failed: boolean;
}
const CLOSED: EvenState = { open: false, opening: false, share: 1, shape: null, was: false, furthestMm: 0, failed: false };
export const useEven = create<EvenState>(() => CLOSED);
const { getState: get, setState: set } = useEven;
type Moved = { at: Uint32Array; positions: Float32Array; normals: Float32Array };
/** The view, which shows the points that moved. */
export const evenView: { move: ((p: Moved) => void) | null } = { move: null };
let turn = 0, shown: EvenShown | null = null, keeping = false;

export function openEven(): void {
  const s = useModel.getState();
  if (get().open || s.busy || !canSculpt(s) || correcting()) return;
  clearWork({ onPlate: false });
  const mine = ++turn;
  set({ ...CLOSED, open: true, opening: true });
  askModel((a) => a.evenOpen(s.now.parts[0]!.key)).then((r) => {
    if (mine !== turn) return;
    shown = r;
    if (r) put(r.picture, movedBy(r, 1));
    set({ opening: false, shape: r && (r.picture as PartShape), furthestMm: r?.furthestMm ?? 0 });
  }, () => { if (mine === turn) set({ opening: false, failed: true }); });
}
function put({ positions: to, normals: ways }: PartPicture, { at, positions, normals }: Moved): void { at.forEach((q, i) => { for (let k = 0; k < 3; k++) { to[3 * q + k] = positions[3 * i + k]!; ways[3 * q + k] = normals[3 * i + k]!; } }); }
/** Where the points are when this share of their way is gone. */
export function movedBy({ at, from, by, was, then }: Pick<EvenShown, 'at' | 'from' | 'by' | 'was' | 'then'>, share: number): Moved {
  const positions = from.map((v, i) => v + share * by[i]!), normals = was.map((v, i) => v + share * (then[i]! - v));
  for (let i = 0; i < normals.length; i += 3) { const l = Math.hypot(normals[i]!, normals[i + 1]!, normals[i + 2]!) || 1; for (let k = 0; k < 3; k++) normals[i + k]! /= l; }
  return { at, positions, normals };
}
export function setShare(share: number): void {
  if (!shown || keeping) return;
  const p = movedBy(shown, share), { was } = get();
  // While the model before is on the screen its points must not move: this one is drawn anew when it comes back.
  put(shown.picture, p);
  if (!was) evenView.move?.(p);
  set({ share, was: false });
}
export const showEvenBefore = (was: boolean): void => { if (shown && !keeping) set({ was }); };
/** Leaves the model as it was. True when the tool was open. */
export function closeEven(): boolean {
  if (!get().open) return false;
  if (keeping) return true;
  turn++;
  shown = null;
  set(CLOSED);
  return true;
}
/** Keeps what the slider shows as one step. What could not be kept stays here, with the reason beside the model. */
export async function keepEven(): Promise<void> {
  const { open, share } = get();
  if (!open || !shown || keeping) return;
  if (!share) return void closeEven();
  keeping = true;
  const kept = await evenModel(share).finally(() => { keeping = false; });
  if (kept) closeEven();
}
// Undo and Escape are the app's: this tool comes first while it is open.
const { undo, redo } = overModel, touch = endTouch.now;
Object.assign(overModel, { undo: () => closeEven() || !!undo?.(), redo: () => get().open || !!redo?.() });
endTouch.now = () => closeEven() || !!touch?.();
useSide.subscribe((s) => { if (s.step !== 'ready') closeEven(); });
beforeGoing.push(async () => { closeEven(); return !get().open; });
// Another model, or one that was changed by something else.
let of: unknown = null;
useModel.subscribe((s) => {
  if (get().open && !keeping && (s.phase !== 'open' || (of && s.now !== of) || s.plan || s.dots || s.plane || s.choosing || s.onPlate)) closeEven();
  of = get().open ? s.now : null;
});
