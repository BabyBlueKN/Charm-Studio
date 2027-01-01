/**
 * How the parts of a list are divided over plates, files and printers (W-83 b): one file for a printer, and a second one where small parts get a finer nozzle or where another printer
 * takes some of them. Each file is laid out for itself. Estimates to compare by, not from the slicer.
 */
import { arrangeDefaults, shareDefaults, splitterDefaults } from '@charm-studio/defaults';
import { meshVolume, shareParts, type Arrange, type FigureInput, type FigureResult, type FigureWay, type Stay } from '@charm-studio/bambu3mf';
import { allCosts, figuresOf, type PrintCost } from './shownPart';

/** `fast`: of the ways that keep to one nozzle, the one that is done first. */
export type ArrangeBy = Arrange | 'fast';
export type SheetPlace = FigureWay & { printerId: string };
/** Which file: for the printer and nozzle that are chosen (0), for the second printer (1), for the finer nozzle (2). */
export type FileOf = 0 | 1 | 2;
export const turnKey = ({ id, copy }: { id: string; copy: number }, file: FileOf, plate: number): string => `${id}/${copy}/${file}/${plate}`;
/** Where a part stays: its plate is counted in its file. Without `file` that is the first one. */
export type SheetStay = Stay & { file?: 1 | 2 };
export interface RunsAsk {
  arrange: ArrangeBy;
  /** Another printer that takes some of the parts. */ other?: SheetPlace;
  /** How many filaments the chosen printer and the other one hold at once. Without: those of one AMS each. */ slots?: readonly [number, number];
  /** Where small parts are printed when they are by themselves: a finer nozzle, of this printer or the other one. */ fine?: SheetPlace;
  /** Parts that somebody sent to one of the two printers, by their places in the list. */ sent?: Readonly<Record<number, 0 | 1>>;
  /** Parts that stay where they are, and in which file, by their places in the list. */ kept?: Readonly<Record<number, FileOf>>;
}
/** Whether there is such a file now: one that stayed on a printer that does not help any more goes anywhere. */
export const hasFile = (file: FileOf, { other, fine }: Pick<RunsAsk, 'other' | 'fine'>): boolean => !file || !!(file === 1 ? other : fine);
/** One file. `at`: null for the printer that is chosen. */
export interface RunPlan { file: FileOf; at: SheetPlace | null; items: number[]; arrange: Arrange }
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
  const seconds = parts.map(() => Infinity), why = new Map<number, string>(), lay = (list: number[]): FigureResult => build({ file: at ? 1 : 0, at, items: list, arrange: 'colour' });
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
/** Which of the two printers prints each part: both done at about the same time. What stays, stays on its printer; what fits only one of them goes there. One that stays in the third file is on neither, and says 0. */
export function shareItems(parts: readonly Part[], { other, sent, kept, slots = [splitterDefaults.project.amsSlots, splitterDefaults.project.amsSlots] }: Pick<RunsAsk, 'other' | 'sent' | 'kept' | 'slots'>, build: Build): (0 | 1)[] {
  const items = parts.map((_, i) => i).filter((i) => kept?.[i] !== 2), to = parts.map((_, i) => (kept?.[i] as 0 | 1 | undefined) ?? sent?.[i]), out = parts.map((): 0 | 1 => 0);
  if (items.every((i) => to[i] !== undefined)) { for (const i of items) out[i] = to[i]!; return out; }
  const both = [null, other!].map((at, k) => timesOn(at, parts, items.filter((i) => to[i] === undefined || to[i] === k), build));
  for (const i of items) if (both.every((b) => !Number.isFinite(b.seconds[i]!))) throw new Error(both.map((b) => b.why.get(i)).find(Boolean) ?? `${parts[i]!.name} does not fit.`);
  const at = shareParts(items.map((i) => ({ seconds: [both[0]!.seconds[i]!, both[1]!.seconds[i]!] as const, colours: coloursOf(parts[i]!) })), slots, shareDefaults);
  items.forEach((i, k) => { out[i] = (at?.[k] ?? 0) as 0 | 1; });
  return out;
}

/** The files. `shared`: as `shareItems` gave it, when another printer helps. */
export function runsFor(parts: readonly Part[], { other, fine, kept }: Pick<RunsAsk, 'other' | 'fine' | 'kept'>, arrange: Arrange, shared: readonly (0 | 1)[] | null): RunPlan[] {
  const items = parts.map((_, i) => i), free = items.filter((i) => kept?.[i] === undefined), small = arrange === 'small' ? parts.map((p) => longest(p) <= arrangeDefaults.smallMm + 1e-6) : null, apart: FileOf = fine ? 2 : other ? 1 : 0;
  // All of them small, and no finer nozzle: nothing is gained by sending them away.
  const stays = !!small && apart !== 2 && items.every((i) => kept?.[i] === undefined && small[i]);
  const file = parts.map((_, i): FileOf => kept?.[i] ?? (small ? (small[i] && !stays ? apart : 0) : shared?.[i] ?? 0)), places = [null, other ?? null, fine ?? null], files = ([0, 1, 2] as const).filter((f) => file.includes(f));
  const by: Arrange = small && free.some((i) => file[i] !== 0) ? 'plates' : arrange;
  return files.map((f) => ({ file: f, at: places[f]!, items: items.filter((i) => file[i] === f), arrange: by }));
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
function layWay(parts: readonly Part[], ask: RunsAsk, printerId: string, build: Build, keep: Kept, way: Arrange, whole: Build = build): Runs {
  const shared = ask.other && way !== 'small' ? once(keep, 'share', () => shareItems(parts, ask, build)) : null;
  const runs = runsFor(parts, ask, way, shared).map((r) => { const result = whole(r); return { ...r, result, cost: figuresOf(result) }; }), cost = runsCost(runs, printerId);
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
/** Lays them out. `whole`: what makes the files themselves, where that is more than `build` does, which is for what has to be known before. */
export const layRuns = (parts: readonly Part[], ask: RunsAsk, printerId: string, build: Build, keep: Kept = new Map(), whole: Build = build): Runs => layWay(parts, ask, printerId, build, keep, ask.arrange === 'fast' ? costOf(parts, ask, printerId, build, keep).way : ask.arrange, whole);
