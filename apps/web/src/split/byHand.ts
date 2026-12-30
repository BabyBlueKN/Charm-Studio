/** "Paint with filaments": whether it is open, and what a click or a stroke on the model does while it is. The work is in `paintPart.ts`. */
import type { CutAway } from '@charm-studio/mesh';
import { create } from 'zustand';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import type { LitShape } from '@charm-studio/render';
import { loadVendorCatalog } from '../printing/printing';
import type { FilamentCoat } from './handPaint';
import { useInks } from './inkChoice';
import { askModel, beforeGoing, clearWork, colourAskNow, endPaint, handOf, useModel } from './model';
import { paintParts } from './paintPart';
import { touchSizes } from './recipe';
import { closeFree } from './free';
import { closeTouch, useTouch } from './touch';
import type { PaintAsk } from './worker';

export type HandTool = 'part' | 'area' | 'brush' | 'stripe';
interface HandState {
  /** Null: nothing is painted by hand; a click chooses a part as always. */
  tool: HandTool | null;
  /** The filament that is put on. `own`: the filament of its own colour comes back instead. */
  spool: FilamentCoat | null;
  own: boolean;
  brushMm: number;
  /** The brush stays inside the shapes it goes along. */
  stays: boolean;
  /** How deep a groove has to be: the larger, the larger the areas of Stripe. */
  size: number;
  turns: boolean;
  hover: { part: string; shape: LitShape } | null;
  waiting: number;
  /** Done or Print it was pressed: what was painted is finished first, and nothing more is taken. */
  ending: boolean;
  /** Strokes that could not be painted, since that was last said. */
  failed: number;
  /** So many were missing when Done or Print it was pressed: it stayed open to say so. */
  missing: number;
  problem: string | null;
  /** The view: in the filaments, or in the colours of the file to compare. */
  original: boolean;
  /** Parts on which something painted by hand could not be found again. */
  lost: readonly string[];
  /** How wide each small detail in its own filament is, mm. */
  fine: readonly number[];
  /** So many details have a colour that found no place in the list, as larger ones filled it. */
  rare: number;
  /** The filaments that the parts really take, by their places in what is printed. */
  used: number | null;
  /** The filaments of the view are being worked out. */
  making: boolean;
  /** What the view shows in filaments now; another object after every change. */
  shown: object | null;
}
const CLOSED: HandState = { tool: null, spool: null, own: false, brushMm: splitterDefaults.filaments.paint.brushMm, stays: true, size: splitterDefaults.fill.usual, turns: false, hover: null, waiting: 0, ending: false, failed: 0, missing: 0, problem: null, original: false, lost: [], fine: [], rare: 0, used: null, making: false, shown: null };
export const useByHand = create<HandState>(() => CLOSED);
const { getState: get, setState: set } = useByHand;

/** `turn`: of the light under the pointer. `life`: of the model that is painted; strokes that were accepted are only let go with it. */
let turn = 0, life = 0, under: { part: string; from: Vec3; way: Vec3 } | null = null, lighting = false;
/** Where it was painted last. As long as the pointer rests there nothing lights up, so that the new colour is seen. */
let just: { from: Vec3; way: Vec3 } | null = null;
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l) as Vec3; };
const rests = (from: Vec3, way: Vec3): boolean => { if (!just) return false; const a = unit(just.way), b = unit(way); return Math.hypot(...from.map((v, k) => v - just!.from[k]!)) < 1e-3 && Math.hypot(...a.map((v, k) => v - b[k]!)) < splitterDefaults.filaments.paint.restTurn; };
export const canPaint = (s = useModel.getState()): boolean => s.phase === 'open' && !!s.info?.coloured && !!s.health?.ready;
export function openPaint(): void {
  const s = useModel.getState();
  if (useInks.getState().panel || s.busy || !canPaint(s)) return;
  closeTouch();
  closeFree();
  clearWork({ onPlate: false });
  void loadVendorCatalog();
  useInks.setState({ panel: true, on: true });
}
export function closePaint(): boolean {
  if (!useInks.getState().panel) return false;
  setHand({ tool: null });
  useInks.setState({ panel: false });
  return true;
}
/** Closes it once all that was painted is on the model. False when it stays open: a stroke is missing, which is said once, or it was closed meanwhile. */
export async function finishPaint(): Promise<boolean> {
  if (get().ending) return false;
  const mine = life;
  set({ ending: true, hover: null });
  await line;
  if (mine !== life) return false;
  const missing = get().failed;
  set({ ending: false, failed: 0, missing });
  return !missing && closePaint();
}
// Escape ends painting by hand first, then closes the panel.
endPaint.now = () => { if (get().tool) { setHand({ tool: null }); return true; } return closePaint(); };

export function setHand(change: Partial<Pick<HandState, 'tool' | 'spool' | 'own' | 'brushMm' | 'stays' | 'size' | 'turns'>>): void {
  under = just = null;
  if (change.tool === null) turn++;
  set({ ...change, ...(change.spool && { own: false }), hover: null, problem: null });
}
/** In the filaments or in the colours of the file: then not each part in a colour of its own. */
export function showOriginal(original: boolean): void { set({ original }); if (useModel.getState().byPart) useModel.setState({ byPart: false }); }

const deep = (size: number): number => splitterDefaults.fill.depthsMm[size]!;
/** What the tool as it is set would do from here. */
function asked(eye: Vec3, ways: Vec3[], cut?: CutAway): PaintAsk | null {
  const { tool, brushMm, stays, size, turns } = get(), sizes = touchSizes();
  switch (tool) {
    case 'part': return { tool };
    case 'area': return { tool, eye, ways, most: useInks.getState().most, clean: colourAskNow() };
    case 'stripe': return { tool, eye, ways, leastMm: deep(size), turns, sizes };
    case 'brush': return { tool, eye, ways, cut, radiusMm: brushMm / 2, stays: stays ? { leastMm: deep(splitterDefaults.fill.usual) } : null, sizes };
    default: return null;
  }
}
const SAYS = { same: 'It has this filament already.', missed: 'There is nothing to paint here. Click the skin of the model.', gone: 'The model has changed. Try again.', done: null } as const;
const FAILED = 'This could not be painted. Try a place beside it.';
/** One after the other, in the order they were clicked. */
let line: Promise<void> = Promise.resolve();
export function paintNow(keys: readonly string[], ask: PaintAsk): void {
  const { spool, own, ending } = get(), mine = life;
  if (ending) return;
  if (!spool && !own) return set({ problem: 'Choose a filament first.' });
  under = null;
  showOriginal(false);
  set((t) => ({ hover: null, problem: null, missing: 0, waiting: t.waiting + 1 }));
  line = line.then(async () => {
    if (mine !== life) return;
    try {
      const said = await paintParts(keys, ask, own ? null : spool);
      if (mine === life) set((t) => ({ problem: said === 'same' && own ? 'It has its own colour already.' : SAYS[said], failed: t.failed + Number(said === 'gone') }));
    } catch {
      if (mine === life) set((t) => ({ problem: FAILED, failed: t.failed + 1 }));
    } finally {
      if (mine === life) set((t) => ({ waiting: Math.max(0, t.waiting - 1) }));
    }
  });
}
// The 3D Editor gets the model with all that was painted.
beforeGoing.push(async () => { await line; return true; });
/** A click on a part. False: nothing is painted by hand now. */
export function paintSpot(part: string, from: Vec3, way: Vec3): boolean {
  const ask = asked(from, [way]);
  if (!ask) return false;
  if (part) { paintNow([part], ask); just = { from, way }; }
  return true;
}
export function paintStroke(part: string, eye: Vec3, ways: Vec3[], cut?: CutAway): boolean {
  const ask = asked(eye, ways, cut);
  if (ask) paintNow([part], ask);
  return !!ask;
}
/** Where the pointer rests: what a click there would paint lights up, for the last place only. */
export function paintHover(part: string, from: Vec3, way: Vec3): boolean {
  const { tool } = get();
  if (!tool) return false;
  const still = rests(from, way);
  if (!still) just = null;
  under = part && tool !== 'brush' && !still ? { part, from, way } : null;
  if (!under) { if (get().hover) set({ hover: null }); } else if (!lighting) void light();
  return true;
}
async function light(): Promise<void> {
  lighting = true;
  try {
    while (under && !get().waiting) {
      const at = under, mine = turn, { now } = useModel.getState(), ask = asked(at.from, [at.way]), shape = ask && (await askModel((a) => a.paintFind(at.part, ask, handOf())));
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

// Another tool, another model: this is over. A model that is worked on stays as it is painted.
useModel.subscribe((s, was) => {
  if (s.phase !== was.phase && s.phase !== 'open') { turn++; life++; under = null; set(CLOSED); return; }
  if (useInks.getState().panel && (!canPaint(s) || s.plane || s.places || s.choosing || s.plan || s.dots || s.base || s.mend || s.spots || s.dividing || s.marking || s.drawing || s.onPlate)) closePaint();
});
useTouch.subscribe((t) => { if (t.open) closePaint(); });
