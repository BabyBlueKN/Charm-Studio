/**
 * Will it hold on the plate (W-72g): the limit from which the app warns, made stricter by how prints came out. The measure is the one the warning goes by: the height of a part against
 * the width it stands on (`lever` in a situation), of the weakest part of the print. More is less safe.
 *
 * The usual limit is the loosest there is. Several prints that came loose although the usual rule said nothing bring it down by themselves, to where that many had come loose:
 * one alone may have had a greasy plate. Prints that held never bring it up again by themselves. They only make `looser`, which is offered, and is used once the person says so.
 *
 * Until 2026-12-27 the first layer against the height was kept (`grip`, `gripLeast`, `gripMost`). Those stay as they are and are used for nothing here: one does not follow from the other.
 */
import { holdDefaults } from '@charm-studio/defaults';
import type { Decision, Value } from './record';

export const HELD = 'held-on-plate';
export const holdLearning = {
  /** So many prints have to come loose before the limit moves. */
  several: 2,
  /** So many have to hold that only the stricter limit warns of, before the usual one is offered again. */
  good: 3,
  /** A part with less than this share of the usual limit stands wide: it came loose for another reason, such as a plate that was not clean. */
  odd: 0.4,
} as const;

export interface HoldLimit {
  limit: number;
  /** It is stricter than the usual limit. */
  learned: boolean;
  /** The usual limit, when enough prints held that only the stricter one warns of. Never used without a yes. */
  looser: number | null;
  /** Prints that came loose, and that held, on this printer with this filament. */
  loose: number;
  held: number;
  /** Prints that came loose although the part stood so wide that no limit explains it. */
  odd: number;
}
const known = (a: Value | undefined, b: Value | undefined): boolean => a === undefined || b === undefined || a === b;
/** The height against the width it stands on, when that was noted. */
export const leverOf = (s: Decision['situation']): number | null => (typeof s.lever === 'number' && Number.isFinite(s.lever) && s.lever >= 0 ? s.lever : null);

/** One with a joined foot, or a low one with a brim, holds by that, whatever its height against its width: it says nothing about the limit. */
const byLimit = ({ situation: s }: Decision): boolean => s.foot !== 'yes' && !(s.brim === 'yes' && typeof s.heightMm === 'number' && s.heightMm <= holdDefaults.lowMm);
/** `situation`: `printer`, `material`, `brim` ('yes' or 'no'), as far as they are known. `usual`: the limit of the app, which is also the loosest. `since`: the person went back to it then, so what came before counts no more. */
export function holdLimit(decisions: readonly Decision[], situation: Readonly<Record<string, Value>>, usual: number, since = 0): HoldLimit {
  // One print has one say, whichever way it came in.
  const prints = [...new Map(decisions.filter((d) => d.about === HELD && d.from === 'print' && d.when > since && byLimit(d) && ['printer', 'material', 'brim'].every((k) => known(d.situation[k], situation[k]))).sort((a, b) => a.when - b.when).map((d) => [d.situation.case ?? d.of, d])).values()];
  const levers = (kept: string): number[] => prints.flatMap((d) => (d.kept === kept ? leverOf(d.situation) ?? [] : [])), loose = levers('came-loose'), odd = loose.filter((l) => l < holdLearning.odd * usual).length;
  // Where the usual rule had warned it was right, and nothing has to change. A part is only as unsafe as the several best that came loose.
  const missed = loose.filter((l) => l >= holdLearning.odd * usual && l < usual).sort((a, b) => a - b), limit = missed[holdLearning.several - 1] ?? usual;
  const without = levers('held').filter((l) => l >= limit && l < usual).length, all = prints.filter((d) => d.kept === 'came-loose').length;
  return { limit, learned: limit < usual, looser: limit < usual && without >= holdLearning.good ? usual : null, loose: all, held: prints.length - all, odd };
}
