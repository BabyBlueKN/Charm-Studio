/**
 * Even out wide surfaces (CX-82): waves in a skirt or a back go, while folds, the face and the hair stay. The slider shows the model at once at any
 * share, as the worker has told how far each point goes (`evenDesk.ts`). Keep it makes one step of it; anything else leaves the model as it was.
 */
import { create } from 'zustand';
import type { PartShape } from '@charm-studio/render';
import './cutTool';
import { askModel, beforeGoing, clearWork, correcting, endTouch, evenModel, overModel, useModel } from './model';
import { canSculpt } from './sculpt';
import { useSide } from './side';

interface EvenState {
  open: boolean;
  /** Looking for what waves, some seconds. */
  opening: boolean;
  /** How much of it goes, 0 to 1. */
  share: number;
  /** The model as it is shown, with the way each of its points goes. Null while there is none, or nothing to make even. */
  shape: PartShape | null;
  /** The model before is looked at. */
  was: boolean;
  furthestMm: number;
  /** Hair and face cannot be told apart by their colour, so they may move too: the page says so. */
  oneColour: boolean;
  failed: boolean;
}
const CLOSED: EvenState = { open: false, opening: false, share: 1, shape: null, was: false, furthestMm: 0, oneColour: false, failed: false };
export const useEven = create<EvenState>(() => CLOSED);
const { getState: get, setState: set } = useEven;
/** The view, which shows this share of the way. */
export const evenView: { show: ((shape: PartShape, share: number) => void) | null } = { show: null };
/** `keeping`: the turn of the tool that is being kept. */
let turn = 0, keeping: number | null = null;

export function openEven(): void {
  const s = useModel.getState();
  if (get().open || s.busy || !canSculpt(s) || correcting()) return;
  clearWork({ onPlate: false });
  const mine = ++turn;
  set({ ...CLOSED, open: true, opening: true });
  askModel((a) => a.evenOpen(s.now.parts[0]!.key)).then((r) => {
    if (mine !== turn) return;
    set({ opening: false, shape: r && { ...(r.picture as PartShape), goes: { by: r.by, turn: r.turn, share: { value: 1 } } }, furthestMm: r?.furthestMm ?? 0, oneColour: !!r?.oneColour });
  }, () => { if (mine === turn) set({ opening: false, failed: true }); });
}
/** The points stay where they are on the page: only the share is told to the view, so that a large model follows the slider as a small one does. */
function show(share: number, was: boolean): void {
  const { shape } = get();
  if (!shape || keeping !== null) return;
  set({ share, was });
  evenView.show?.(shape, was ? 0 : share);
}
export const setShare = (share: number): void => show(share, false);
export const showEvenBefore = (was: boolean): void => show(get().share, was);
/** Leaves the model as it was. True when the tool was open. */
export function closeEven(): boolean {
  if (!get().open) return false;
  if (keeping !== null) return true;
  turn++;
  set(CLOSED);
  return true;
}
/** Keeps what the slider shows as one step. What could not be kept stays here, with the reason beside the model. */
export async function keepEven(): Promise<void> {
  const { open, share, shape } = get();
  if (!open || !shape || keeping !== null) return;
  if (!share) return void closeEven();
  const mine = (keeping = turn);
  const kept = await evenModel(share).finally(() => { if (keeping === mine) keeping = null; });
  if (kept && mine === turn) closeEven();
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
  // Closed while it is being kept: nothing of the old model stays, whether that work ends well, badly or never.
  if (keeping !== null && s.phase !== 'open') { keeping = null; closeEven(); }
  if (get().open && keeping === null && (s.phase !== 'open' || (of && s.now !== of) || s.plan || s.dots || s.plane || s.choosing || s.onPlate)) closeEven();
  of = get().open ? s.now : null;
});
