/**
 * Touch up colours (CX-66): a wrong colour on the model is taken off by a click or with a brush. The skin takes the colour that is round it by
 * itself; or one of the colours of the model that was chosen. The work is in packages/mesh/src/heal.ts, the steps are in `model.ts`.
 */
import { create } from 'zustand';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import type { HealMark, HealWhy } from '@charm-studio/mesh';
import type { LitShape } from '@charm-studio/render';
import { askModel, clearWork, correcting, endTouch, NotTouched, touchModel, uncut, useModel } from './model';
import { touchSizes } from './recipe';

/** `fill`: a click fills the area between grooves (CX-67). */
export type TouchWay = 'click' | 'brush' | 'fill';
/** A patch that looks out of place. `on`: ticked by the user. */
export interface StrayPatch { at: Vec3; way: Vec3; hex: string; mm2: number; shape: LitShape; on: boolean }
interface TouchState {
  open: boolean;
  way: TouchWay;
  /** How wide the brush is, mm. */
  brushMm: number;
  /** The brush stays inside the shapes it goes along. */
  stays: boolean;
  /** Which of the depths a groove has to have: the larger, the larger the areas. */
  size: number;
  /** Looking for the grooves, some seconds the first time. */
  looking: boolean;
  colours: { hex: string; triangle: number }[] | null;
  /** The chosen colour, by its triangle; null: the one round the place. */
  to: number | null;
  /** Stripe: a click fills all stripes around too, by turns in `to` and in `second` (null: what those beside it have). */
  turns: boolean;
  second: number | null;
  /** Patches that look out of place, once they were looked for, on this part; `shown`: the one the view went to. */
  strays: StrayPatch[] | null;
  strayPart: string | null;
  finding: boolean;
  shown: StrayPatch | null;
  /** What a click where the pointer is would take. */
  hover: { part: string; shape: LitShape } | null;
  /** Places still to be done. */
  waiting: number;
  /** Done was pressed while places were still to be done: it closes after the last of them. */
  leaving: boolean;
  done: number;
  problem: string | null;
}
const CLOSED: TouchState = { open: false, way: 'click', brushMm: splitterDefaults.heal.brushMm, stays: true, size: splitterDefaults.fill.usual, looking: false, colours: null, to: null, turns: false, second: null, strays: null, strayPart: null, finding: false, shown: null, hover: null, waiting: 0, leaving: false, done: 0, problem: null };
export const useTouch = create<TouchState>(() => CLOSED);
const { getState: get, setState: set } = useTouch;

export const WHY: Record<HealWhy, string> = {
  large: 'This colour goes on over a larger area. Brush over just what is wrong.',
  same: 'It has the colour around it already.',
  missed: 'That was beside the model.',
  kept: 'This place is protected.',
  stuck: 'The colour could not be changed here. Try the brush, or a place beside it.',
};

/** Grows when the tool is opened or closed: answers from before are not taken. */
let turn = 0;
export const canTouch = (s = useModel.getState()): boolean => s.phase === 'open' && !!s.info?.coloured && !!s.health && uncut(s);
export function openTouch(): void {
  const s = useModel.getState();
  if (get().open || s.busy || !canTouch(s) || correcting()) return;
  clearWork({ onPlate: false });
  const mine = ++turn;
  set({ ...CLOSED, way: get().way, brushMm: get().brushMm, stays: get().stays, size: get().size, open: true });
  look();
  askModel((a) => a.touchColours(s.now.parts[0]!.key, touchSizes())).then((colours) => {
    if (mine !== turn) return;
    if (colours) set({ colours }); else set({ problem: 'The colours of this model could not be read.' });
  }, () => { if (mine === turn) set({ problem: 'The colours of this model could not be read.' }); });
}
export function closeTouch(): boolean {
  if (!get().open) return false;
  turn++;
  under = null;
  set({ open: false, hover: null, waiting: 0, leaving: false, problem: null, looking: false, strays: null, finding: false, shown: null });
  return true;
}
/** Done, or Escape. Places that were clicked are done first: they were not taken back. Pressed once more, the rest of them is left. */
export function leaveTouch(): boolean {
  const { open, waiting, leaving } = get();
  if (!open || !waiting || leaving) return closeTouch();
  under = null;
  set({ leaving: true, hover: null });
  return true;
}
endTouch.now = leaveTouch;
export function setTouch(change: Partial<Pick<TouchState, 'way' | 'brushMm' | 'stays' | 'to' | 'size' | 'turns' | 'second'>>): void {
  under = null;
  set({ ...change, hover: null, problem: null, shown: null });
  if (change.way || change.size !== undefined) look();
}
const deep = (): number => splitterDefaults.fill.depthsMm[get().size]!;
/** Gets the grooves ready, so that the first area lights up at once. */
function look(): void {
  if (get().way !== 'fill') return set({ looking: false });
  const mine = turn, { size } = get(), done = (): void => { if (mine === turn && size === get().size && get().way === 'fill') set({ looking: false }); };
  set({ looking: true });
  askModel((a) => a.touchGrooves(useModel.getState().now.parts[0]!.key, deep(), touchSizes())).then(done, done);
}

/** Looks for patches that seem wrong. They are only named: it cannot tell a fault from a detail for sure. */
export async function findStrays(): Promise<void> {
  if (get().finding || get().waiting) return;
  const mine = turn, now = useModel.getState().now, key = now.parts[0]!.key;
  set({ finding: true, problem: null, strays: null, shown: null });
  try {
    const found = await askModel((a) => a.touchStrays(key, touchSizes(), splitterDefaults.strays));
    if (mine === turn && now === useModel.getState().now) set({ strays: found.map((f) => ({ ...f, on: false })), strayPart: key });
  } catch {
    if (mine === turn) set({ problem: 'The model could not be looked over for wrong patches.' });
  } finally {
    if (mine === turn) set({ finding: false });
  }
}
export const tickStray = (i: number, on: boolean): void => set((t) => ({ strays: t.strays && t.strays.map((s, k) => (k === i ? { ...s, on } : s)) }));
export const showStray = (i: number): void => set((t) => ({ shown: t.strays?.[i] ?? null, hover: null }));
/** Heals the ticked ones as a click on each would, so that each is undone by itself. */
export function healStrays(): void {
  const picked = get().strays?.filter((s) => s.on) ?? [];
  if (!picked.length || get().waiting) return;
  set({ problem: null, shown: null });
  for (const s of picked) queue(() => Promise.resolve({ lines: [[s.at]] }), null, s);
}

/** One place after the other, in the order they were clicked. */
let line: Promise<void> = Promise.resolve();
function add(eye: Vec3, ways: Vec3[], radiusMm: number | null): void {
  const { to, turns, second } = get();
  queue((part) => askModel((a) => a.touchMark(part, eye, ways, radiusMm, to)), get().way === 'fill' ? { fill: deep(), ...(turns && { turns: second ?? (true as const) }) } : null);
}
function queue(markOn: (part: string) => Promise<HealMark | null>, fill: Pick<HealMark, 'fill' | 'turns'> | null, stray?: StrayPatch): void {
  if (get().leaving) return;
  const mine = turn, { stays } = get();
  under = null;
  set((t) => ({ hover: null, problem: null, waiting: t.waiting + 1 }));
  line = line.then(async () => {
    if (mine !== turn) return;
    try {
      const mark = await markOn(useModel.getState().now.parts[0]!.key);
      if (mine !== turn) return;
      if (!mark) throw new NotTouched('missed');
      const made = await askModel((a) => a.touchFit(useModel.getState().now.parts[0]!.key, { ...mark, ...fill }, touchSizes(), stays));
      if (mine !== turn) return;
      await touchModel(made);
      if (mine === turn) set((t) => ({ done: t.done + 1, strays: t.strays && t.strays.filter((s) => s.at !== stray?.at), strayPart: useModel.getState().now.parts[0]!.key }));
    } catch (e) {
      if (mine === turn && e instanceof NotTouched) set({ problem: fill && e.why === 'same' ? (fill.turns === undefined ? 'It has this colour already.' : 'They have these colours already. Choose another second colour, or fill one stripe at a time.') : WHY[e.why] });
    } finally {
      if (mine === turn) {
        const { waiting, leaving, problem } = get();
        set({ waiting: Math.max(0, waiting - 1) });
        // What could not be done is read before it closes.
        if (leaving && waiting <= 1) { if (problem) set({ leaving: false }); else closeTouch(); }
      }
    }
  });
}
/** A click on the model. False: the tool is not open. */
export function touchSpot(from: Vec3, way: Vec3): boolean {
  const { open, way: how, brushMm } = get();
  if (!open) return false;
  add(from, [way], how === 'brush' ? brushMm / 2 : null);
  return true;
}
export const touchStroke = (eye: Vec3, ways: Vec3[]): void => { if (get().open) add(eye, ways, get().brushMm / 2); };

/** Where the pointer rests; what a click there would take is worked out one at a time, for the last place only. */
let under: { part: string; from: Vec3; way: Vec3 } | null = null, lighting = false;
export function touchHover(part: string, from: Vec3, way: Vec3): boolean {
  if (!get().open) return false;
  under = part && get().way !== 'brush' ? { part, from, way } : null;
  if (!under) { if (get().hover) set({ hover: null }); } else if (!lighting) void light();
  return true;
}
async function light(): Promise<void> {
  lighting = true;
  try {
    while (under && !get().waiting) {
      const at = under, mine = turn, more = get().way === 'fill' ? { fill: deep() } : null, now = useModel.getState().now, mark = await askModel((a) => a.touchMark(at.part, at.from, [at.way], null, null)), shape = mark && under === at ? await askModel((a) => a.touchFind(at.part, { ...mark, ...more }, touchSizes())) : null;
      if (mine !== turn || now !== useModel.getState().now) return;
      if (under !== at) continue;
      set({ hover: shape && { part: at.part, shape } });
      return;
    }
  } catch {
    // Only a light: a click says what is wrong.
  } finally {
    lighting = false;
  }
}

// Undone or done again: what was found is no longer as it was.
useModel.subscribe((s) => { const t = get(); if (t.strays && !t.waiting && !s.busy && s.now.parts[0]?.key !== t.strayPart) set({ strays: null, shown: null }); });
// Another tool, a cut, or another model: this one is over. While a place is being done the model changes by it.
useModel.subscribe((s) => {
  if (get().open && (!canTouch(s) || s.plane || s.places || s.choosing || s.plan || s.dots || s.base || s.mend || s.spots || s.dividing || s.marking || s.drawing || s.onPlate)) closeTouch();
});
