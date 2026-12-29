/**
 * How the parts of a list are divided over plates, files and printers (W-83 b): one file for a printer, and a second one where small parts get a finer nozzle or where another printer
 * takes some of them. Each file is laid out for itself. Estimates to compare by, not from the slicer.
 */
import { arrangeDefaults, shareDefaults, splitterDefaults } from '@charm-studio/defaults';
import { meshVolume, shareParts, type Arrange, type FigureInput, type FigureResult, type FigureWay } from '@charm-studio/bambu3mf';
import { allCosts, figuresOf, type PrintCost } from './shownPart';

/** `fast`: of the ways that keep to one nozzle, the one that is done first. */
export type ArrangeBy = Arrange | 'fast';
export type SheetPlace = FigureWay & { printerId: string };
export interface RunsAsk {
  arrange: ArrangeBy;
  /** Another printer that takes some of the parts. */ other?: SheetPlace;
  /** Where small parts are printed when they are by themselves: a finer nozzle, of this printer or the other one. */ fine?: SheetPlace;
  /** Parts that somebody sent to one of the two printers, by their places in the list. */ sent?: Readonly<Record<number, 0 | 1>>;
}
/** One file. `at`: null for the printer that is chosen. */
export interface RunPlan { at: SheetPlace | null; items: number[]; arrange: Arrange }
type Part = FigureInput['parts'][number];
type Build = (run: RunPlan) => FigureResult;

const longest = (p: Part): number => { let most = 0; for (let k = 0; k < 3; k++) { let lo = Infinity, hi = -Infinity; for (let i = k; i < p.positions.length; i += 3) { const v = p.positions[i]!; if (v < lo) lo = v; if (v > hi) hi = v; } most = Math.max(most, hi - lo); } return most; };
/** How long each part takes, s: its share of the time of its plate, by its volume. */
function secondsOf(r: FigureResult, parts: readonly Part[]): number[] {
  if (!r.ok || !r.places || !r.estimate) throw new Error((!r.ok && r.issues.find((i) => i.severity === 'error')?.message) || 'The time could not be worked out.');
  const mm3 = parts.map((p) => Math.max(1e-3, Math.abs(meshVolume(p)))), all = r.estimate.map(() => 0);
  r.places.forEach((p, i) => { all[p.plate]! += mm3[i]!; });
  return r.places.map((p, i) => (r.estimate![p.plate]!.seconds * mm3[i]!) / all[p.plate]!);
}
const coloursOf = (p: Part): number[] => (p.paint ? [...new Set(Array.from(p.paint, (f) => f || p.filament))] : [p.filament]);

/** How long one printer takes for each of these parts, s: Infinity for one that does not fit there, and in `why` the reason. */
function timesOn(at: SheetPlace | null, parts: readonly Part[], items: number[], build: Build): { seconds: number[]; why: Map<number, string> } {
  const seconds = parts.map(() => Infinity), why = new Map<number, string>(), lay = (list: number[]): FigureResult => build({ at, items: list, arrange: 'colour' });
  if (!items.length) return { seconds, why };
  let here = items, all = lay(items);
  if (!all.ok) {
    // One that is too large for this printer does not keep the others off it.
    here = items.filter((i) => { const one = lay([i]); if (one.ok) return true; why.set(i, one.issues.find((q) => q.severity === 'error')?.message ?? `${parts[i]!.name} does not fit.`); return false; });
    if (!here.length) return { seconds, why };
    if (here.length < items.length) all = lay(here);
  }
  secondsOf(all, here.map((i) => parts[i]!)).forEach((s, k) => { seconds[here[k]!] = s; });
  return { seconds, why };
}
/** Which of the two printers prints each part: both done at about the same time. What is held stays on the first; what fits only one of them goes there. */
export function shareItems(parts: readonly Part[], ask: Pick<RunsAsk, 'other' | 'sent'>, build: Build): (0 | 1)[] {
  const items = parts.map((_, i) => i), to = parts.map((p, i) => (p.stay ? 0 : ask.sent?.[i])), slots = splitterDefaults.project.amsSlots;
  const both = [null, ask.other!].map((at, k) => timesOn(at, parts, items.filter((i) => to[i] === undefined || to[i] === k), build));
  for (const i of items) if (both.every((b) => !Number.isFinite(b.seconds[i]!))) throw new Error(both.map((b) => b.why.get(i)).find(Boolean) ?? `${parts[i]!.name} does not fit.`);
  const at = shareParts(parts.map((p, i) => ({ seconds: [both[0]!.seconds[i]!, both[1]!.seconds[i]!] as const, colours: coloursOf(p) })), [slots, slots], shareDefaults);
  return (at ?? items.map(() => 0)) as (0 | 1)[];
}

/** The files. `shared`: as `shareItems` gave it, when another printer helps. */
export function runsFor(parts: readonly Part[], { other, fine }: Pick<RunsAsk, 'other' | 'fine'>, arrange: Arrange, shared: readonly (0 | 1)[] | null): RunPlan[] {
  const items = parts.map((_, i) => i), small = arrange === 'small' ? parts.map((p) => !p.stay && longest(p) <= arrangeDefaults.smallMm + 1e-6) : null, to = small ? fine ?? other : other;
  const second = small ? items.filter((i) => small[i]) : items.filter((i) => shared?.[i] === 1);
  // All of them small: the finer nozzle prints them all, and there is one file.
  if (small && fine && second.length === items.length) return [{ at: fine, items, arrange: 'plates' }];
  if (!to || (small && (!second.length || second.length === items.length))) return [{ at: null, items, arrange }];
  const by: Arrange = small ? 'plates' : arrange;
  return [{ at: null, items: items.filter((i) => !second.includes(i)), arrange: by }, { at: to, items: second, arrange: by }].filter((r) => r.items.length > 0);
}
/** All files together. Two printers work at the same time, so the one that takes longer counts. */
export function runsCost(runs: readonly { at: { printerId: string } | null; cost: PrintCost }[], printerId: string): PrintCost {
  const all = allCosts(runs.map((r) => r.cost)), printers = new Set(runs.map((r) => r.at?.printerId ?? printerId));
  if ('problem' in all || printers.size < 2) return all;
  return { ...all, seconds: Math.max(...runs.map((r) => ('problem' in r.cost ? 0 : r.cost.seconds))) };
}

export const FAST: readonly Arrange[] = ['plates', 'colour', 'height', 'figure'];
export interface Runs { runs: (RunPlan & { result: FigureResult; cost: PrintCost })[]; cost: PrintCost; /** Which way `fast` took. */ way: Arrange }
/** What was worked out before for the same parts, so that nothing is laid out twice. */
export type Kept = Map<string, unknown>;
const once = <T,>(keep: Kept, key: string, make: () => T): T => { if (!keep.has(key)) keep.set(key, make()); return keep.get(key) as T; };
function layWay(parts: readonly Part[], ask: RunsAsk, printerId: string, build: Build, keep: Kept, way: Arrange): Runs {
  const shared = ask.other && way !== 'small' ? once(keep, 'share', () => shareItems(parts, ask, build)) : null;
  const runs = runsFor(parts, ask, way, shared).map((r) => { const result = build(r); return { ...r, result, cost: figuresOf(result) }; }), cost = runsCost(runs, printerId);
  keep.set(way, cost);
  return { runs, cost, way };
}
/** What a way takes. */
export function costOf(parts: readonly Part[], ask: RunsAsk, printerId: string, build: Build, keep: Kept = new Map()): Pick<Runs, 'cost' | 'way'> {
  const of = (w: Arrange): PrintCost => once(keep, w, () => layWay(parts, ask, printerId, build, keep, w).cost);
  if (ask.arrange !== 'fast') return { way: ask.arrange, cost: of(ask.arrange) };
  const time = (w: Arrange): number => { const c = of(w); return 'problem' in c ? Infinity : c.seconds; };
  // One that saves less than a minute is not faster: the figures are estimates.
  const way = FAST.filter((w) => w !== 'figure' || new Set(parts.map((p) => p.from)).size > 1).reduce((a, b) => (time(b) < time(a) - 60 ? b : a));
  return { way, cost: of(way) };
}
/** Lays them out. */
export const layRuns = (parts: readonly Part[], ask: RunsAsk, printerId: string, build: Build, keep: Kept = new Map()): Runs => layWay(parts, ask, printerId, build, keep, ask.arrange === 'fast' ? costOf(parts, ask, printerId, build, keep).way : ask.arrange);
