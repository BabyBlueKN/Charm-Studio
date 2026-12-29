/**
 * Minutes and grams (W-72c): by how much an estimate is off, as a factor on it, for each printer and number of colours. It starts at 1 and moves
 * with every figure whose real value is known; one figure with many plates counts no more than one with few.
 *
 * Tried on kept-back cases: the plates of one figure are guessed from the other figures only. The factor is used while that is nearer to what was
 * measured than the plain estimate, by more than a hair, and for most of the figures.
 */
import type { Decision, Value } from './record';
import { weightOfSource } from './evidence';

export const ratioDefaults = {
  /** The plain estimate counts as much as so many sliced figures, in the weight of `sourceWeight`. */
  ruleWeight: 4,
  /** Figures that have to be known, and how much nearer the guesses have to be, as a share of the error of the rule. */
  atLeast: 3, nearer: 0.1,
  /** The most it changes an estimate, either way. */
  most: 2.5,
} as const;

/** `one`, `two` or `more` colours on a plate: what changes most is how often the filament is changed. */
export const coloursOf = (n: number): string => (n <= 1 ? 'one' : n === 2 ? 'two' : 'more');
/** Of a whole file: the most filaments that one of its plates has. `each`: what each filament gives, for every plate. */
export const coloursOfPlates = (each: readonly (readonly number[])[]): 'one' | 'two' | 'more' => coloursOf(Math.max(1, ...each.map((l) => l.filter((g) => g > 0).length))) as 'one' | 'two' | 'more';
export interface Factor {
  /** Times the estimate; 1 while nothing better is known. */
  factor: number;
  learned: boolean;
  /** Figures it comes from. */
  cases: number;
  /** Facts it comes from. */
  from: number;
  /** Mean error on figures that were not seen, as a share (0.2: a fifth off); null with fewer than two figures. */
  test: { learned: number; rule: number } | null;
}

/** Says which model or print it is about. Without that nobody knows whether two facts are from two models, so it is not learned from. */
export const hasCase = (d: Pick<Decision, 'situation'>): boolean => d.situation.case !== undefined;
type Fact = Decision & { usual: number; kept: number };
const isFact = (d: Decision): d is Fact => typeof d.usual === 'number' && typeof d.kept === 'number' && d.usual > 0 && d.kept > 0 && hasCase(d);
export const caseOf = (d: Pick<Decision, 'situation' | 'of'>): Value => d.situation.case ?? d.of;
/** Facts by their case, in an order that does not depend on when they came. */
export function byCase<T extends Pick<Decision, 'situation' | 'of'>>(all: readonly T[]): T[][] {
  const out = new Map<string, T[]>();
  for (const d of all) out.set(String(caseOf(d)), [...(out.get(String(caseOf(d))) ?? []), d]);
  return [...out].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v);
}
const middle = (v: readonly number[]): number => { const s = [...v].sort((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h]! : (s[h - 1]! + s[h]!) / 2; };

/** In logarithms, so that half and double are equally far off. The middle plate of each figure, so that one odd plate does not move it. */
function factorOf(cases: readonly Fact[][]): number {
  let sum = 0, all: number = ratioDefaults.ruleWeight;
  for (const c of cases) { const w = Math.max(...c.map(weightOfSource)); sum += w * middle(c.map((d) => Math.log(d.kept / d.usual))); all += w; }
  const top = Math.log(ratioDefaults.most);
  return Math.exp(Math.min(top, Math.max(-top, sum / all)));
}
const error = (c: readonly Fact[], factor: number): number => c.reduce((n, d) => n + Math.abs(Math.log((d.usual * factor) / d.kept)), 0) / c.length;

/** `about`: 'print-minutes' or 'print-grams'. `situation`: `printer`, `colours`, and `estimate`, which way of working it out the estimate is from: a factor for one is wrong for another. A real print of a case takes the place of its slice. */
export function learnFactor(decisions: readonly Decision[], about: string, situation: Readonly<Record<string, Value>>): Factor {
  const same = decisions.filter((d) => d.about === about).filter(isFact).filter((d) => ['printer', 'colours', 'estimate'].every((k) => d.situation[k] === situation[k]));
  const cases = byCase(same).map((c) => (c.some((d) => d.from === 'print') ? c.filter((d) => d.from === 'print') : c));
  const none: Factor = { factor: 1, learned: false, cases: cases.length, from: same.length, test: null };
  if (cases.length < 2) return none;
  const off = cases.map((c) => ({ learned: error(c, factorOf(cases.filter((o) => o !== c))), rule: error(c, 1) })), mean = (k: 'learned' | 'rule') => off.reduce((n, o) => n + o[k], 0) / off.length;
  const test = { learned: Math.exp(mean('learned')) - 1, rule: Math.exp(mean('rule')) - 1 }, better = off.filter((o) => o.learned < o.rule - 1e-9).length;
  if (cases.length < ratioDefaults.atLeast || !(mean('learned') < (1 - ratioDefaults.nearer) * mean('rule')) || 2 * better <= cases.length) return { ...none, test };
  return { ...none, factor: Number(factorOf(cases).toFixed(3)), learned: true, test };
}
