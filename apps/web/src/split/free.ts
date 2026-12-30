/**
 * Free what touches: an arm, a braid, a flower or something held that lies against the figure gets a little air all along, so that it prints
 * cleanly. Things are chosen by a click or found, tried beside the model, looked at before and after, and only then kept as one step.
 */
import { create } from 'zustand';
import type { Vec3 } from '@charm-studio/core';
import { toast } from '../state/app';
import { slitDefaults, smallGapDefaults, splitterDefaults } from '@charm-studio/defaults';
import type { LitShape, PartShape } from '@charm-studio/render';
import './cutTool';
import './touch';
import type { Touching } from './freeJob';
import { askModel, beforeGoing, clearWork, correcting, endTouch, freeModel, overModel, stopStep, tryAside, uncut, tallShown, useModel } from './model';
import { showBefore } from './ready';
import { cameFree, freeSizes, type FreeStep } from './recipe';

/** One thing in the list. `at`: where a click said it stays joined. `why`: why it did not come free the last time. */
export interface FreeItem extends Touching { on: boolean; at: Vec3 | null; why: string | null }
interface FreeState {
  open: boolean;
  items: FreeItem[];
  gapMm: number;
  /** Looking the model over: some seconds the first time. */
  finding: boolean;
  /** All was looked for, so an empty list means there is nothing. */
  found: boolean;
  /** The next click says where this one stays joined. */
  joining: string | null;
  working: boolean;
  /** What a click where the pointer is would take. */
  hover: LitShape | null;
  /** The model as it would be, to look at. `count`: how many came free. */
  tried: { step: FreeStep['free']; shape: PartShape; before: boolean; /** The surface goes through itself somewhere, as it did before. */ older: boolean; /** Where little is left behind the gap: of what, and how much, mm. */ thin: { name: string; mm: number }[] } | null;
  problem: string | null;
}
const D = splitterDefaults.free;
const CLOSED: FreeState = { open: false, items: [], gapMm: D.gapMm, finding: false, found: false, joining: null, working: false, hover: null, tried: null, problem: null };
export const useFree = create<FreeState>(() => CLOSED);
const { getState: get, setState: set } = useFree;

export const canFree = (s = useModel.getState()): boolean => s.phase === 'open' && !!s.health?.ready && uncut(s);
const keyNow = (): string | undefined => useModel.getState().now.parts[0]?.key;
const wordsOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** Grows when the tool is opened or closed: answers from before are not taken. */
let turn = 0;

const NOT_KEPT = 'You are looking at the model with the gap, which is not kept yet. Press “Keep it” or “Put it back” first, then save.';
const PLAN = 'A plan for the cuts is open. Cut the model with it, or choose Cancel in the plan, before you free what touches.', DOTS = 'A line of dots is being drawn. Finish it, or choose Cancel there, before you free what touches.';
export function openFree(): void {
  const s = useModel.getState();
  // First of all: opening clears what is being worked on, and a plan would be gone for good.
  if (get().open || s.busy || correcting()) return;
  if (s.plan || s.dots) return useModel.setState({ problem: s.dots && !s.dots.plan ? DOTS : PLAN });
  if (!canFree(s)) return;
  // The model of before may be in view: what is clicked has to be what is seen.
  showBefore(false);
  endTouch.now?.();
  clearWork({ onPlate: false });
  turn++;
  set({ ...CLOSED, gapMm: get().gapMm, open: true });
  // So that the first click is answered at once.
  void askModel((a) => a.pickReady(keyNow()!)).catch(() => undefined);
}
export function closeFree(): boolean {
  if (!get().open) return false;
  if (get().working) stopStep();
  turn++;
  under = null;
  set({ ...CLOSED, gapMm: get().gapMm });
  void askModel((a) => a.noFree()).catch(() => undefined);
  return true;
}

/** The ticked thing that is asked about: the one whose pin was pressed, or the first where it is only a guess where it stays joined. */
export const askedFor = ({ items, joining }: Pick<FreeState, 'items' | 'joining'> = get()): FreeItem | null => items.find((i) => i.object === joining) ?? items.find((i) => i.on && !i.sure) ?? null;
/** The question on the screen, and since when: a click is no answer to one that nobody can have read yet. */
let asked: { object: string; since: number } | null = null;
export function questionShown(object: string | null): void { if (object !== (asked?.object ?? null)) asked = object === null ? null : { object, since: performance.now() }; }
/** The guess that is shown is right. */
export function sayYes(): void {
  const to = askedFor();
  if (to?.guess && !to.sure) set((s) => ({ joining: null, items: s.items.map((i) => (i === to ? { ...i, joined: to.guess!.joined, at: to.guess!.at, sure: true, why: null, on: true } : i)) }));
}

/** Asks something about the model that takes a while, one after the other. */
let line: Promise<void> = Promise.resolve();
function look(job: (key: string) => Promise<void>): Promise<void> {
  const mine = turn;
  // From now on, not from when its turn comes: what is clicked meanwhile does not count.
  set({ finding: true, problem: null, hover: null });
  return (line = line.then(async () => {
    if (mine !== turn) return;
    try {
      const key = keyNow();
      if (!key) return;
      await job(key);
    } catch (e) {
      if (mine === turn) set({ problem: wordsOf(e) });
    } finally {
      if (mine === turn) set({ finding: false });
    }
  }));
}
/** Names told apart by a number, as two things may have the same. */
function named(items: readonly FreeItem[], name: string): string {
  let called = name;
  for (let k = 2; items.some((i) => i.name === called); k++) called = `${name} ${k}`;
  return called;
}
const same = (a: Pick<Touching, 'object'>) => (b: Pick<Touching, 'object'>): boolean => a.object === b.object;
/** Finds what lies against something else. Those where it is known how they hang on are ticked; what was clicked before stays. */
export const findTouching = (): Promise<void> => look(async (key) => {
  const mine = turn, list = await askModel((a) => a.freeFind(key));
  if (mine !== turn) return;
  set(({ items }) => {
    const all = [...items];
    for (const t of list) if (!all.some(same(t)) && all.length < D.most) all.push({ ...t, name: named(all, t.name), on: t.sure, at: null, why: null });
    return { items: all, found: true };
  });
});
/** A click on the model. False: the tool is not open. */
export function freeSpot(from: Vec3, way: Vec3): boolean {
  if (!get().open) return false;
  const { tried, working, finding } = get(), to = askedFor();
  if (tried || working || finding || (to && (asked?.object !== to.object || performance.now() - asked.since < D.readMs))) return true;
  under = null;
  void look(async (key) => {
    const mine = turn;
    if (to) {
      const r = await askModel((a) => a.freeJoin(key, to.object, from, way));
      if (mine === turn && r) set((s) => ({ joining: null, items: s.items.map((i) => (i.object === to.object ? { ...i, joined: r.joined, at: r.at, sure: true, why: null, on: true } : i)) }));
      return;
    }
    const t = await askModel((a) => a.freeAt(key, from, way));
    if (mine !== turn) return;
    if (!t) return set({ problem: 'Nothing stands out there. Click an arm, a braid or something held.' });
    const known = get().items.find(same(t));
    if (known) return tickFree(known.object, !known.on);
    if (t.touchMm < D.leastTouchMm) return set({ problem: `${t.name}: this does not lie against anything.` });
    if (get().items.length >= D.most) return set({ problem: `At most ${D.most} at a time. Free these first.` });
    set((s) => ({ items: [...s.items, { ...t, name: named(s.items, t.name), on: true, at: null, why: null }] }));
  });
  return true;
}
export const tickFree = (object: string, on: boolean): void => set((s) => ({ problem: null, joining: null, items: s.items.map((i) => (i.object === object ? { ...i, on } : i)) }));
export const joinFree = (object: string | null): void => set({ joining: object, problem: null });
export const setGap = (gapMm: number): void => set({ gapMm: Math.round(1000 * gapMm) / 1000 });

/** Tries it beside the model. Cancel ends it at once, and nothing changed. */
export async function freeNow(): Promise<void> {
  const { items, gapMm, working, finding } = get(), key = keyNow(), picked = items.filter((i) => i.on), mine = turn;
  // Never on a guess that nobody has seen and confirmed.
  if (!key || !picked.length || working || finding || picked.some((i) => !i.sure)) return;
  const step: FreeStep['free'] = { things: picked.map(({ name, object, joined }) => ({ name, object, joined })), sizes: freeSizes(gapMm, tallShown(useModel.getState())), slit: slitDefaults }, n = picked.length;
  const says = (i: number): string => `Freeing ${picked[i]!.name}${n > 1 ? `, ${i + 1} of ${n}` : ''}…`;
  set({ working: true, problem: null, joining: null, hover: null, items: items.map((i) => ({ ...i, why: null })) });
  const r = await tryAside(says(0), async (a, say) => a.freeTry(key, step, (await import('comlink')).proxy((i: number) => say(says(i)))));
  if (mine !== turn) return;
  // Stopped: its worker is ended too.
  if (!r) { void askModel((a) => a.noFree()).catch(() => undefined); return set({ working: false }); }
  const why = new Map(picked.map((p, i) => [p.object, r.results[i] ?? null]));
  set((s) => ({
    working: false, items: s.items.map((i) => ({ ...i, why: why.get(i.object) ?? null })),
    tried: r.part && {
      step: cameFree(step, r.results, r.slits), shape: r.part.picture, before: false, older: r.older,
      thin: picked.flatMap(({ name }, i) => { const mm = r.results[i] === null ? r.slits[i]?.leftMm : undefined; return mm !== undefined && mm < smallGapDefaults.wallMm ? [{ name, mm }] : []; }),
    },
    problem: r.part ? null : 'Nothing came free, so nothing was changed.',
  }));
}
/** What is said where little of the figure is left beside the gap; under one printed line there is nothing a printer could lay. */
export const thinWords = ({ name, mm }: { name: string; mm: number }): string =>
  mm < splitterDefaults.project.nozzleMm ? `${name}: too thin to print here. Try a smaller gap.` : `${name}: only ${mm.toFixed(1)} mm of the figure is left beside the gap. It may break there.`;
export const lookBefore = (before: boolean): void => set((s) => ({ tried: s.tried && { ...s.tried, before } }));
/** Keeps what was tried, as one step to undo. */
export async function keepFree(): Promise<void> {
  const { tried } = get(), mine = turn;
  if (!tried || useModel.getState().busy) return;
  keeping = true;
  try {
    if ((await freeModel(tried.step)) && mine === turn) closeFree();
  } finally {
    keeping = false;
  }
}
/** The model as it was; what was chosen stays chosen, for another gap perhaps. */
export function putBack(): void {
  set({ tried: null });
  if (useModel.getState().problem === NOT_KEPT) useModel.setState({ problem: null });
  void askModel((a) => a.noFree()).catch(() => undefined);
}
let keeping = false;

/** Where the pointer rests: what a click there would take is worked out one at a time, for the last place only. */
let under: { from: Vec3; way: Vec3 } | null = null, lighting = false;
export function freeHover(id: string, from: Vec3, way: Vec3): boolean {
  const s = get();
  if (!s.open) return false;
  under = id && !s.tried && !s.working && !askedFor(s) && !s.finding ? { from, way } : null;
  if (!under) { if (s.hover) set({ hover: null }); } else if (!lighting) void light();
  return true;
}
async function light(): Promise<void> {
  lighting = true;
  try {
    while (under) {
      const at = under, mine = turn, key = keyNow();
      if (!key) return;
      const { shape } = await askModel((a) => a.pickUnder(key, at.from, at.way, -2));
      if (mine !== turn) return;
      if (under === at) return set({ hover: shape });
    }
  } catch {
    // Only a light: a click says what is wrong.
  } finally {
    lighting = false;
  }
}

// Escape goes one step back; Undo while something is only looked at puts that back.
const touchNow = endTouch.now, undoWas = overModel.undo;
endTouch.now = () => {
  const { open, working, tried, joining } = get();
  if (!open) return touchNow?.() ?? false;
  if (working) stopStep(); else if (tried) putBack(); else if (joining) joinFree(null); else closeFree();
  return true;
};
overModel.undo = () => { if (get().tried && !keeping) { putBack(); return true; } return undoWas?.() ?? false; };
// What would be saved is the model as it is kept, not the one in view.
overModel.wait = () => (get().tried ? NOT_KEPT : null);
// The 3D Editor gets the model as it is kept too.
beforeGoing.push(() => {
  if (get().tried && !keeping) {
    putBack();
    toast('The gap was not kept, so the model is as it was before.', 'info');
  }
  return Promise.resolve(true);
});
// Another tool, another model, or the model as it was before: this one is over.
useModel.subscribe((s, p) => {
  if (get().open && !keeping && (s.now !== p.now || !canFree(s) || s.plane || s.places || s.choosing || s.plan || s.dots || s.base || s.mend || s.spots || s.dividing || s.marking || s.drawing || s.onPlate)) closeFree();
});
