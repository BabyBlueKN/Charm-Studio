/**
 * Move a part: an arm, a braid or a brushed place goes where it is dragged, with a soft edge, so that it bends where it is joined and all beside it
 * stays. First what should move is chosen, then it is moved, and only then kept as one step. The work is done in the worker (`shiftDesk.ts`).
 */
import { create } from 'zustand';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import type { CutAway } from '@charm-studio/mesh';
import type { LitShape, PartShape, SkinMoved } from '@charm-studio/render';
import './cutTool';
import { askModel, beforeGoing, clearWork, correcting, endTouch, overModel, shiftModel, useModel } from './model';
import type { ShiftArea } from './shiftDesk';
import { canSculpt } from './sculpt';
import { useSide } from './side';

/** Where the work is, for one step back. */
interface Place { area: ShiftArea; moving: boolean; offset: Vec3; softMm: number }
interface ShiftState extends Place {
  open: boolean;
  /** `click`: what a click takes; `brush`: what the brush goes over. */
  way: 'click' | 'brush';
  wideMm: number;
  /** The model is looked at, or got ready. */
  busy: boolean;
  /** What a click where the pointer is would take. */
  hover: LitShape | null;
  /** The model as it moves; its numbers change as it goes. */
  shape: PartShape | null;
  middle: Vec3;
  /** The softest edge that still lets something go along whole, mm. */
  mostSoftMm: number;
  /** The model before is looked at. */
  was: boolean;
  problem: string | null;
}
const D = splitterDefaults.shift, NOTHING: ShiftArea = { text: null, shape: null };
const CLOSED: ShiftState = { open: false, way: 'click', wideMm: D.wideMm, area: NOTHING, moving: false, offset: [0, 0, 0], softMm: D.softMm, busy: false, hover: null, shape: null, middle: [0, 0, 0], mostSoftMm: D.softRangeMm[1], was: false, problem: null };
export const useShift = create<ShiftState>(() => CLOSED);
const { getState: get, setState: set } = useShift;
/** The view, which shows the points that moved. */
export const shiftView: { move: ((p: SkinMoved) => void) | null } = { move: null };
const keyNow = (): string => useModel.getState().now.parts[0]!.key;
export const isMoved = ({ offset }: Pick<Place, 'offset'>): boolean => offset.some((v) => v !== 0);

/** Grows when the tool is opened or closed: answers from before are not taken. */
let turn = 0, keeping = false, past: Place[] = [];
const place = (): Place => { const { area, moving, offset, softMm } = get(); return { area, moving, offset, softMm }; };
const told = (): void => useModel.setState({ handSteps: get().open ? { back: past.length > 0, forth: false } : null });
function remember(): void { past = [...past, place()].slice(-D.undoMost); told(); }

export function openShift(): void {
  const s = useModel.getState();
  if (get().open || s.busy || correcting()) return;
  // Opening clears what is being worked on, and a plan would be gone for good.
  if (s.plan || s.dots) return useModel.setState({ problem: 'A plan or a line of dots is open. Finish it, or choose Cancel there, before you move a part.' });
  if (!canSculpt(s)) return;
  endTouch.now?.();
  clearWork({ onPlate: false });
  turn++;
  past = [];
  const { way, wideMm } = get();
  set({ ...CLOSED, way, wideMm, open: true });
  told();
  // So that the first click is answered at once.
  void askModel((a) => a.pickReady(keyNow())).catch(() => undefined);
}
export function closeShift(): boolean {
  if (!get().open) return false;
  if (keeping) return true;
  turn++;
  past = [];
  under = null;
  const { way, wideMm } = get();
  set({ ...CLOSED, way, wideMm });
  told();
  void askModel((a) => a.shiftClose()).catch(() => undefined);
  return true;
}
export const setShift = (change: Partial<Pick<ShiftState, 'way' | 'wideMm'>>): void => { under = null; set({ ...change, hover: null, problem: null }); };

const FAILED = 'That did not work here. Try another place.';
/** Asks something that takes a moment, one after the other. */
let line: Promise<void> = Promise.resolve();
function look(job: (now: () => boolean) => Promise<void>): Promise<void> {
  const mine = turn, now = (): boolean => mine === turn;
  set({ busy: true, problem: null, hover: null });
  return (line = line.then(async () => {
    if (!now()) return;
    try { await job(now); } catch (e) { if (now()) set({ problem: e instanceof Error && e.message ? e.message : FAILED }); } finally { if (now()) set({ busy: false }); }
  }));
}
/** A click on the model. False: the tool is not open. */
export function shiftSpot(from: Vec3, way: Vec3): boolean {
  const s = get();
  if (!s.open) return false;
  if (s.moving || s.busy || s.way !== 'click') return true;
  under = null;
  void look(async (now) => {
    const hit = await askModel((a) => a.pickTouch(keyNow(), from, way));
    if (!hit || !now()) return;
    const { text } = await askModel((a) => a.pickParts(keyNow(), { points: [{ triangle: hit.triangle, out: false }], strokes: [] }));
    if (!now()) return;
    if (!text) return set({ problem: 'Nothing stands out there. Choose “Brush” and go over what should move.' });
    const area = await askModel((a) => a.shiftAdd(keyNow(), get().area.text, text));
    if (now()) { remember(); set({ area }); }
  });
  return true;
}
/** A stroke over the model. False: the tool is not open. */
export function shiftStroke(eye: Vec3, ways: Vec3[], cut?: CutAway): boolean {
  const s = get();
  if (!s.open) return false;
  if (s.moving || s.busy || s.way !== 'brush') return true;
  void look(async (now) => {
    const area = await askModel((a) => a.shiftBrush(keyNow(), s.area.text, eye, ways, s.wideMm, cut));
    if (now() && area.text !== s.area.text) { remember(); set({ area }); }
  });
  return true;
}
/** What is chosen can be moved from here on. */
export function startShift(): void {
  const { area, moving, busy } = get();
  if (!area.text || moving || busy) return;
  const text = area.text;
  void look(async (now) => {
    const { picture, middle, furthestMm } = await askModel((a) => a.shiftOpen(keyNow(), text));
    if (!now()) return;
    remember();
    const [least, most] = D.softRangeMm, mostSoftMm = Math.min(most, Math.max(least, Math.floor(furthestMm)));
    set({ shape: picture as PartShape, middle, mostSoftMm, moving: true, offset: [0, 0, 0], softMm: Math.min(D.softMm, Math.max(least, Math.round(furthestMm * D.softShare))) });
  });
}
/** Only the last place counts: the pointer is quicker than a large model. */
let wanted = false, showing = false;
async function show(): Promise<void> {
  wanted = true;
  if (showing) return;
  showing = true;
  const mine = turn;
  try {
    while (wanted && mine === turn && get().moving) {
      wanted = false;
      const { softMm, offset } = get(), p = await askModel((a) => a.shiftTo({ softMm, offset }));
      if (p && mine === turn && get().moving) shiftView.move?.(p);
    }
  } catch {
    if (mine === turn) set({ problem: FAILED });
  } finally { showing = false; }
  // Opened anew while the last answer was on its way.
  if (wanted && mine !== turn && get().moving) void show();
}
const held = (v: number): number => Math.round(100 * Math.max(-D.rangeMm, Math.min(D.rangeMm, v))) / 100;
/** One slider is one step back, however often it told where it is. */
let sliding: string | null = null;
export function shiftBy(change: { offset?: Vec3; softMm?: number }, what: string, done: boolean): void {
  if (!get().moving || keeping) return;
  if (sliding !== what) remember();
  sliding = done ? null : what;
  set({ ...change, ...(change.offset && { offset: change.offset.map(held) as Vec3 }), was: false, problem: null });
  void show();
}
export const showShiftBefore = (was: boolean): void => set({ was });

/** It is held at the distance of its middle, on a sheet that faces the eye: so it stays under the pointer. */
let grip: { from: Vec3; start: Vec3 } | null = null;
function onSheet(eye: Vec3, way: Vec3, sheet: Vec3, facing: Vec3): Vec3 | null {
  const along = way.reduce((s, v, k) => s + v * facing[k]!, 0), deep = sheet.reduce((s, v, k) => s + (v - eye[k]!) * facing[k]!, 0);
  return along > 1e-6 ? eye.map((v, k) => v + (deep / along) * way[k]!) as Vec3 : null;
}
export function shiftDrag(eye: Vec3, ways: Vec3[], when: 'down' | 'move' | 'up' | 'drop'): boolean {
  const { open, moving, middle, offset, was, busy } = get();
  if (!open) return false;
  if (!moving || busy || was || keeping) return true;
  const facing = middle.map((v, k) => v - eye[k]!) as Vec3, l = Math.hypot(...facing) || 1, at = ways.length ? onSheet(eye, ways.at(-1)!, middle, facing.map((v) => v / l) as Vec3) : null;
  if (when === 'down') grip = at && { from: at, start: offset };
  else if (when === 'move' && grip && at) { const { from, start } = grip; shiftBy({ offset: start.map((v, k) => v + at[k]! - from[k]!) as Vec3 }, 'drag', false); }
  else if (when === 'up' || when === 'drop') {
    // A second finger turns the view: what the first one began is no move.
    if (when === 'drop' && grip && sliding === 'drag') { set({ offset: grip.start }); past = past.slice(0, -1); told(); void show(); }
    if (sliding === 'drag') sliding = null;
    grip = null;
  }
  return true;
}
/** One step back; false when there is none. */
function back(): boolean {
  const last = past.at(-1);
  if (!last || keeping) return false;
  past = past.slice(0, -1);
  sliding = grip = null;
  set({ ...last, was: false, problem: null, hover: null, ...(!last.moving && { shape: null }) });
  told();
  if (last.moving) void show();
  return true;
}
/** Back to choosing, with what was chosen. */
export function chooseAgain(): void { if (get().moving && !keeping) { remember(); set({ moving: false, shape: null, offset: [0, 0, 0], was: false, problem: null }); } }

/** Keeps it as one step. What could not be kept stays here, with the reason beside the model. */
export async function keepShift(): Promise<void> {
  const { open, moving, area, softMm, offset } = get(), mine = turn;
  if (!open || !moving || keeping || !area.text || !isMoved({ offset })) return;
  keeping = true;
  const kept = await shiftModel({ object: area.text, softMm, offset }).finally(() => { keeping = false; });
  if (kept && mine === turn) closeShift();
}

/** Where the pointer rests: what a click there would take, for the last place only. */
let under: { from: Vec3; way: Vec3 } | null = null, lighting = false;
export function shiftHover(id: string, from: Vec3, way: Vec3): boolean {
  const s = get();
  if (!s.open) return false;
  under = id && s.way === 'click' && !s.moving && !s.busy ? { from, way } : null;
  if (!under) { if (s.hover) set({ hover: null }); } else if (!lighting) void light();
  return true;
}
async function light(): Promise<void> {
  lighting = true;
  try {
    while (under) {
      const at = under, mine = turn, { shape } = await askModel((a) => a.pickUnder(keyNow(), at.from, at.way, -2));
      if (mine !== turn) return;
      if (under === at) return set({ hover: shape });
    }
  } catch {
    // Only a light: a click says what is wrong.
  } finally { lighting = false; }
}

// Undo and Escape are the app's: this tool comes first while it is open.
const { undo, redo } = overModel, touch = endTouch.now;
Object.assign(overModel, { undo: () => (get().open ? (back(), true) : !!undo?.()), redo: () => get().open || !!redo?.() });
endTouch.now = () => (get().open ? closeShift() : !!touch?.());
useSide.subscribe((s) => { if (s.step !== 'ready') closeShift(); });
// Moved and not kept yet: it goes along to the 3D Editor as it is seen.
beforeGoing.push(async () => { if (get().open && isMoved(get())) await keepShift(); else closeShift(); return !get().open; });
// Another model, or one that was changed by something else.
let of: unknown = null;
useModel.subscribe((s) => {
  if (get().open && !keeping && (s.phase !== 'open' || (of && s.now !== of) || s.plan || s.dots || s.plane || s.choosing || s.onPlate)) closeShift();
  of = get().open ? s.now : null;
});
