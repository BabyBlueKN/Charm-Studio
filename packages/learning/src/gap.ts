/**
 * How connectors fit (W-72b): a gap for one kind of connector on one printer, with one nozzle and one filament, from what was said of real prints. It is only offered.
 *
 * One print has one say, and one alone may be chance: two have to say the same of the gap that is used now, or of one that was even further off, and they have to be the clear
 * majority of those that speak about it. Then it goes one step, no further: the next prints say whether that was enough. Where prints contradict each other nothing is offered.
 * The gaps of cookie cutters, stamps, handles and locks are a standard of their own and are never asked about here.
 */
import type { Decision, Value } from './record';

export const FIT = 'connector-fit';
export const gapLearning = { /** Prints that have to say the same. */ several: 2, /** Of all that speak about this gap, so large a share. */ share: 2 / 3, stepMm: 0.05, /** The furthest it goes from the gap that is used now, mm. */ most: 0.15 } as const;

/** One kind of connector, as it lies in the print. */
export interface GapHere { printer: string; material: string; nozzle: number; connector: string; lying: boolean }
export interface LearnedGap {
  /** What to try next, mm; null: nothing to offer. */
  gapMm: number | null;
  /** What the prints said that it goes by. */
  why: 'too-tight' | 'too-loose' | null;
  /** So many prints said that, and so many something else, of `prints` with an answer for this connector. */
  says: number;
  against: number;
  prints: number;
}
const EPS = 1e-6, round = (v: number): number => Math.round(100 * v) / 100;
/** The connector of an entry with everything known, or null: what is not known cannot be told from another printer or filament. */
const gapOf = ({ situation: s }: Pick<Decision, 'situation'>): number | null => (typeof s.gapMm === 'number' && s.gapMm >= 0 ? s.gapMm : null);
const isHere = (s: Readonly<Record<string, Value>>, h: GapHere): boolean => s.printer === h.printer && s.material === h.material && s.nozzle === h.nozzle && s.connector === h.connector && (s.lying === 'yes') === h.lying;

/** `now`: the gap that is used without this, the usual one or that of a fit test. `range`: what the slider has. */
export function learnGap(decisions: readonly Decision[], here: GapHere, now: number, [least, most]: readonly [number, number]): LearnedGap {
  const all = decisions.filter((d) => d.about === FIT && d.from === 'print' && gapOf(d) !== null && isHere(d.situation, here)).sort((a, b) => a.when - b.when);
  const prints = [...new Map(all.map((d) => [String(d.situation.case ?? d.of), d])).values()], gaps = (kept: string): number[] => prints.flatMap((d) => (d.kept === kept ? [gapOf(d)!] : []));
  const tight = gaps('too-tight'), loose = gaps('too-loose'), fits = gaps('fits'), none = (says = 0, against = 0): LearnedGap => ({ gapMm: null, why: null, says, against, prints: prints.length });
  /** `sign` 1: more room, -1: less. */
  const go = (say: readonly number[], other: readonly number[], sign: 1 | -1, why: 'too-tight' | 'too-loose'): LearnedGap | null => {
    // Beyond: at least as far on that side as the gap that is used now.
    const beyond = say.filter((g) => sign * (g - now) >= -EPS).sort((a, b) => sign * (b - a));
    if (beyond.length < gapLearning.several) return null;
    // What so many agree on; a gap that one print called wrong already is not offered, unless another one fitted there.
    let to = beyond[gapLearning.several - 1]! + sign * gapLearning.stepMm;
    while (beyond.some((g) => sign * (g - to) >= -EPS) && !fits.some((g) => Math.abs(g - to) < EPS)) to += sign * gapLearning.stepMm;
    to = round(Math.min(most, Math.max(least, now + sign * Math.min(gapLearning.most, Math.abs(to - now)))));
    const against = fits.filter((g) => sign * (g - now) <= EPS).length + other.filter((g) => sign * (g - to) <= EPS).length;
    if (beyond.length / (beyond.length + against) < gapLearning.share - EPS || sign * (to - now) < EPS) return none(beyond.length, against);
    return { gapMm: to, why, says: beyond.length, against, prints: prints.length };
  };
  const more = go(tight, loose, 1, 'too-tight'), less = go(loose, tight, -1, 'too-loose');
  return more?.why ? more : less?.why ? less : more ?? less ?? none();
}
