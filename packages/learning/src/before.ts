/**
 * Parts like one that came off the plate, and support that was hard to take off, in earlier prints (W-72g), with what helped then. Only a hint: nothing is changed by it, and the
 * warnings of the app stay as they are. One print is enough for a hint, and it says how many it goes by; where as many went well, there is none.
 */
import { holdDefaults } from '@charm-studio/defaults';
import { HELD, holdLearning, leverOf } from './hold';
import type { Decision, Value } from './record';

export const SUPPORT = 'support-removal';
export const beforeLearning = { /** A part is like another from this share of its height against its width on. */ like: 0.9, /** For one that moved higher up, also from this share of its height on. */ tall: 0.7 } as const;

/** What holds a part on the plate, from the least to the most. */
export const HOLDERS = ['nothing', 'brim', 'foot'] as const;
export type Holder = (typeof HOLDERS)[number];
export const holderOf = (s: { brim?: Value | boolean | undefined; foot?: Value | boolean | undefined }): Holder => (s.foot === 'yes' || s.foot === true ? 'foot' : s.brim === 'yes' || s.brim === true ? 'brim' : 'nothing');
const known = (a: Value | undefined, b: Value | undefined): boolean => a === undefined || b === undefined || a === b;
interface Place { printer?: string; material?: string }
/** The newest of each print, on this printer and in this filament as far as that is known. */
function printsOf(decisions: readonly Decision[], about: string, { printer, material }: Place): Decision[] {
  const all = decisions.filter((d) => d.about === about && d.from === 'print' && known(d.situation.printer, printer) && known(d.situation.material, material)).sort((a, b) => a.when - b.when);
  return [...new Map(all.map((d) => [String(d.situation.case ?? d.of), d])).values()];
}

export interface CameOff { /** Prints in which a part like it came off, held at least as well as this one is. */ prints: number; /** What such a part held with since or before; null: nothing that is known. */ helped: Exclude<Holder, 'nothing'> | null }
export function cameOff(decisions: readonly Decision[], here: Place & { lever: number; holder: Holder }): CameOff | null {
  const rank = HOLDERS.indexOf(here.holder), all = printsOf(decisions, HELD, here).flatMap((d) => { const lever = leverOf(d.situation); return lever === null ? [] : [{ lever, by: HOLDERS.indexOf(holderOf(d.situation)), loose: d.kept === 'came-loose' }]; });
  // One that stood wide came off for another reason, such as a plate that was not clean.
  const off = all.filter((p) => p.loose && p.by >= rank && p.lever >= holdLearning.odd * holdDefaults.lever.brimFrom && here.lever >= beforeLearning.like * p.lever);
  if (!off.length) return null;
  const from = beforeLearning.like * Math.min(...off.map((p) => p.lever)), like = all.filter((p) => p.lever >= from), count = (by: number, loose: boolean): number => like.filter((p) => p.by === by && p.loose === loose).length;
  if (like.filter((p) => !p.loose && p.by <= rank && p.lever >= beforeLearning.like * here.lever).length >= off.length) return null;
  const helped = ([1, 2] as const).find((by) => by > rank && count(by, false) > count(by, true));
  return { prints: off.length, helped: helped ? (HOLDERS[helped] as 'brim' | 'foot') : null };
}

/**
 * Whether a part stood still while it printed: `firm`, `off-support` (it came loose from its support) or `shifted` (its upper end moved). Not the same as holding on the plate:
 * a part on a thin tip can keep hold of the plate and still move higher up, and what helps there is lying lower, not a brim.
 */
export const STOOD = 'stood-still';
/** How the support of a part counts here: that of the slicer, whatever its contact is printed in, or ours. A print without a word about it counts for both. */
const madeBy = (support: Value | undefined): 'own' | 'slicer' | undefined => (support === undefined ? undefined : support === 'own' ? 'own' : 'slicer');
export interface MovedBefore { prints: number; /** What most of them did. */ how: 'off-support' | 'shifted' }
/** Parts about as tall for the width they stand on, and about as tall, that moved in earlier prints. */
export function movedBefore(decisions: readonly Decision[], here: Place & { lever: number; heightMm: number; support?: string }): MovedBefore | null {
  const all = printsOf(decisions, STOOD, here).flatMap(({ situation: s, kept }) => { const lever = leverOf(s); return lever === null || typeof s.heightMm !== 'number' || !known(madeBy(s.support), madeBy(here.support)) ? [] : [{ lever, tall: s.heightMm, kept }]; });
  // One that stood wide moved for another reason, and lying lower would not help it.
  const moved = all.filter((p) => p.kept !== 'firm' && p.lever >= holdLearning.odd * holdDefaults.lever.brimFrom && here.lever >= beforeLearning.like * p.lever && here.heightMm >= beforeLearning.tall * p.tall);
  if (!moved.length || all.filter((p) => p.kept === 'firm' && p.lever >= beforeLearning.like * here.lever && p.tall >= beforeLearning.tall * here.heightMm).length >= moved.length) return null;
  const off = moved.filter((p) => p.kept === 'off-support').length;
  return { prints: moved.length, how: 2 * off > moved.length ? 'off-support' : 'shifted' };
}

export interface HardSupport { /** So many of `of` prints with this support said that it was hard to take off. */ hard: number; of: number; /** Another kind that came off well more often than not. */ better: string | null }
export function hardSupport(decisions: readonly Decision[], here: Place & { support: string }): HardSupport | null {
  const by = new Map<string, { hard: number; easy: number }>();
  for (const d of printsOf(decisions, SUPPORT, here)) {
    const kind = d.situation.support;
    if (typeof kind !== 'string') continue;
    const n = by.get(kind) ?? { hard: 0, easy: 0 };
    n[d.kept === 'hard' ? 'hard' : 'easy']++;
    by.set(kind, n);
  }
  const mine = by.get(here.support);
  if (!mine || mine.hard <= mine.easy) return null;
  const good = [...by].filter(([kind, n]) => kind !== here.support && n.easy > n.hard).sort(([a, x], [b, y]) => y.easy - y.hard - (x.easy - x.hard) || (a < b ? -1 : 1));
  return { hard: mine.hard, of: mine.hard + mine.easy, better: good[0]?.[0] ?? null };
}
