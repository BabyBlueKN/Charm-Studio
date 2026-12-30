/**
 * Brush the shape: the model is smoothed, filled, puffed up, flattened or pulled where the pointer goes, while it goes. The work is done in the
 * worker (`sculptDesk.ts`); each stroke is one step to undo while the tool is open, and Done keeps all of them as one step of the model.
 */
import { create } from 'zustand';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import type { BrushHow, BrushKind, CutAway } from '@charm-studio/mesh';
import type { PartShape } from '@charm-studio/render';
import './cutTool';
import { lookKept } from './kept';
import { askModel, beforeGoing, clearWork, correcting, endTouch, overModel, sculptModel, uncut, useModel } from './model';
import type { MovedPoints } from './sculptDesk';
import { useSide } from './side';

interface SculptState {
  open: boolean;
  /** Getting the model ready, some seconds for a large one. */
  opening: boolean;
  kind: BrushKind;
  /** How wide the brush is, mm, and how much a stroke does, 0 to 1. */
  wideMm: number;
  strength: number;
  /** Stops at folds and where colours meet. */
  stops: boolean;
  mirror: boolean;
  back: number;
  forth: number;
  /** Something is protected. */
  some: boolean;
  /** The model as it is brushed; its numbers change as it goes. */
  shape: PartShape | null;
  /** The model before is looked at. */
  was: boolean;
  problem: string | null;
}
const { wideMm, strength } = splitterDefaults.brush;
const CLOSED: SculptState = { open: false, opening: false, kind: 'smooth', wideMm, strength, stops: true, mirror: false, back: 0, forth: 0, some: false, shape: null, was: false, problem: null };
export const useSculpt = create<SculptState>(() => CLOSED);
const { getState: get, setState: set } = useSculpt;
/** The view, which shows the points that moved. */
export const sculptView: { move: ((p: MovedPoints) => void) | null } = { move: null };

export const canSculpt = (s = useModel.getState()): boolean => s.phase === 'open' && !!s.health?.ready && uncut(s);
/** Grows when the tool is opened or closed: answers from before are not taken. */
let turn = 0, leaving = false, left: Promise<void> = Promise.resolve();
export function openSculpt(): void {
  const s = useModel.getState();
  if (get().open || s.busy || !canSculpt(s) || correcting()) return;
  clearWork({ onPlate: false });
  const mine = ++turn, { kind, wideMm, strength, stops, mirror } = get();
  jobs = [];
  set({ ...CLOSED, kind, wideMm, strength, stops, mirror, open: true, opening: true });
  useModel.setState({ handSteps: { back: false, forth: false } });
  askModel((a) => a.sculptOpen(s.now.parts[0]!.key)).then(({ picture, some }) => { if (mine === turn) set({ shape: picture as PartShape, some, opening: false }); }, () => { if (mine === turn) set({ opening: false, problem: 'This model could not be made ready for the brushes.' }); });
}
function close(): void {
  turn++;
  jobs = [];
  leaving = false;
  set({ open: false, opening: false, shape: null, was: false, back: 0, forth: 0, some: false, problem: null });
  useModel.setState({ handSteps: null });
  askModel((a) => a.sculptClose()).catch(() => undefined).then(lookKept, () => undefined);
}
/** Done, or Escape: what was brushed is kept as one step. */
export function leaveSculpt(): boolean {
  if (!get().open) return false;
  if (leaving) return true;
  // A stroke that is still under way is given up: only whole ones are kept. First, as `leaving` takes no more.
  if (get().shape) ask({ how: null, eye: [0, 0, 0], ways: [], after: 'drop' });
  leaving = true;
  left = (async () => {
    const mine = turn;
    await line;
    if (mine !== turn) return;
    // What could not be kept stays here, with the reason beside it.
    const kept = !get().back || (await sculptModel());
    if (mine !== turn) return;
    if (kept) close(); else leaving = false;
  })();
  return true;
}
export function setSculpt(change: Partial<Pick<SculptState, 'kind' | 'wideMm' | 'strength' | 'stops' | 'mirror' | 'was'>>): void { set({ problem: null, ...change }); }

const SAYS: Record<NonNullable<MovedPoints['why']>, string> = {
  crosses: 'That would have pushed the surface through itself, so it was taken back. Press less, or use a smaller brush.',
  many: 'That is as many strokes as can be kept at once. Press Done to keep them, then go on.',
  long: 'That is as long as one stroke can be. Let go, and begin a new one.',
  failed: 'That stroke could not be made, so it was taken back. Try a smaller brush.',
};
/** What is still to be asked of the worker, one after the other. The pointer is quicker: its ways are put together while the last are worked on. */
interface Job { how: BrushHow | null; eye: Vec3; ways: Vec3[]; after: 'end' | 'drop' | null; cut?: CutAway | undefined }
let jobs: (Job | 'back' | 'forth')[] = [], line: Promise<void> = Promise.resolve(), running = false;
function ask(job: Job | 'back' | 'forth'): void {
  const last = jobs.at(-1);
  if (typeof job === 'object' && !job.how && last && typeof last === 'object' && !last.after) { last.ways.push(...job.ways); last.eye = job.eye; last.cut = job.cut; last.after = job.after; }
  else jobs.push(job);
  if (running) return;
  running = true;
  const mine = turn;
  line = (async () => {
    try {
      while (jobs.length && mine === turn) {
        const j = jobs.shift()!, p = await askModel((a) => (typeof j === 'string' ? a.sculptBack(j) : a.sculptGo(j.how, j.eye, j.ways, j.after, j.cut)));
        if (mine !== turn || !p) continue;
        sculptView.move?.(p);
        if (p.why || (typeof j === 'object' && j.how)) set({ problem: p.why ? SAYS[p.why] : null });
        if (p.back !== get().back || p.forth !== get().forth || p.some !== get().some) { set({ back: p.back, forth: p.forth, some: p.some }); useModel.setState({ handSteps: { back: p.back > 0, forth: p.forth > 0 } }); }
      }
    } catch {
      if (mine === turn) set({ problem: SAYS.failed });
    } finally {
      running = false;
    }
  })();
}
export function sculptStroke(eye: Vec3, ways: Vec3[], when: 'down' | 'move' | 'up' | 'drop', cut?: CutAway): void {
  const { open, opening, shape, kind, wideMm, strength, stops, mirror, was } = get();
  if (!open || opening || !shape || leaving || was) return;
  ask({ how: when === 'down' ? { kind, radiusMm: wideMm / 2, strength, free: !stops, mirror } : null, eye, ways, after: when === 'up' ? 'end' : when === 'drop' ? 'drop' : null, cut });
}
/** Lets go of all that is protected: a step to undo as well. */
export function clearKept(): void {
  const { open, some, wideMm } = get();
  if (open && some && !leaving) ask({ how: { kind: 'clear', radiusMm: wideMm / 2, strength: 1, free: false, mirror: false }, eye: [0, 0, 0], ways: [], after: 'end' });
}
const step = (way: 'back' | 'forth'): boolean => {
  const s = get();
  if (!s.open) return false;
  // Nothing of its own left: the steps of the model wait until it is closed.
  if (!leaving && !s.opening && s[way]) ask(way);
  return true;
};
// Undo, redo and Escape are the app's: this tool comes first while it is open.
const { undo, redo } = overModel, touch = endTouch.now;
Object.assign(overModel, { undo: () => step('back') || !!undo?.(), redo: () => step('forth') || !!redo?.() });
endTouch.now = () => leaveSculpt() || !!touch?.();
// Another step of the work: what was brushed is kept first, so that it is not missing there.
useSide.subscribe((s) => { if (s.step !== 'ready') leaveSculpt(); });
// The same before the model goes to the 3D Editor.
beforeGoing.push(async () => { if (leaveSculpt()) await left; return !get().open; });
// Another model, or one that was changed by something else.
let of: unknown = null;
useModel.subscribe((s) => {
  if (get().open && !leaving && (s.phase !== 'open' || (of && s.now !== of) || s.plan || s.dots || s.plane || s.choosing || s.onPlate)) close();
  of = get().open ? s.now : null;
});
