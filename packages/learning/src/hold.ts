/**
 * Will it hold on the plate (W-72g): the limit below which the app warns, moved by how prints came out. The measure is whatever the warning goes by,
 * more is safer: today the first layer against the height, mm2 for each mm (`grip` in a situation).
 *
 * A part that came loose although the app said nothing raises the limit above it at once: that is careful, so it needs no test. Down again it goes only
 * by several good prints that the raised limit warned of without need, and never below the fixed limit. A print where it is not known which of
 * two files it was has `gripLeast` and `gripMost`: only what is sure counts, which is the least.
 */
import type { Decision, Value } from './record';

export const HELD = 'held-on-plate';
export const holdLearning = {
  /** The limit goes this far above what came loose. */
  above: 1.25,
  /** Never further than so many times the fixed limit: a part with a foot as wide as that came loose for another reason, such as a plate that was not clean. */
  most: 3,
  /** So many good prints below the raised limit bring it half the way back. */
  good: 3,
} as const;

export interface HoldLimit {
  limit: number;
  /** It is another one than the fixed limit. */
  learned: boolean;
  /** Prints that came loose, and that held, on this printer with this filament. */
  loose: number;
  held: number;
  /** Prints that came loose with a foot that wide that the limit does not explain them. */
  odd: number;
}
const known = (a: Value | undefined, b: Value | undefined): boolean => a === undefined || b === undefined || a === b;
const num = (v: Value | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
/** The first layer against the height, as far as it is sure. */
export const gripOf = (s: Decision['situation']): number | null => num(s.grip) ?? num(s.gripLeast);

/** `situation`: `printer`, `material`, `brim` ('yes' or 'no'), as far as they are known. `fixed`: the limit of the app, which is also the least. */
export function holdLimit(decisions: readonly Decision[], situation: Readonly<Record<string, Value>>, fixed: number): HoldLimit {
  const prints = decisions.filter((d) => d.about === HELD && (d.from === 'print') && ['printer', 'material', 'brim'].every((k) => known(d.situation[k], situation[k]))).sort((a, b) => a.when - b.when);
  let limit = fixed, good = 0, odd = 0;
  for (const d of prints) {
    const grip = gripOf(d.situation);
    if (grip === null) continue;
    if (d.kept === 'came-loose') {
      // Below the limit the app had warned: it was right, and nothing has to change.
      if (grip * holdLearning.above > holdLearning.most * fixed) odd++;
      else if (grip >= limit) { limit = grip * holdLearning.above; }
      good = 0;
    } else if (grip >= fixed && grip < limit && ++good >= holdLearning.good) {
      limit = fixed + (limit - fixed) / 2;
      good = 0;
      if (limit < 1.02 * fixed) limit = fixed;
    }
  }
  const loose = prints.filter((d) => d.kept === 'came-loose').length;
  return { limit: Number(limit.toFixed(3)), learned: limit > fixed, loose, held: prints.length - loose, odd };
}
