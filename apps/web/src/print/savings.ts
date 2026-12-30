/** Another order, another way up for one part, or a plate of its own for a color, that saves changes: said while the plates are planned, with time and filament before and after (W-70d). */
import { lessChangingDefaults as D } from '@charm-studio/defaults';
import type { PrintCost } from '../export/shownPart';
import { aboutGrams, aboutTime } from './costs';

type Takes = { seconds: number; grams: number };
export interface Saved { changes: number; seconds: number; grams: number; now: Takes; then: Takes }
/** What `then` saves against `now`, whatever it is. Null: not known, or not possible. */
function between(now: PrintCost | undefined, then: PrintCost | undefined): (Saved & { least: number }) | null {
  if (!now || !then || 'problem' in now || 'problem' in then) return null;
  // Both worked out here, or one of them by the slicer: two estimates err the same way.
  const share = now.about && then.about ? D.leastShare : D.slicedShare;
  return { changes: now.changes - then.changes, seconds: now.seconds - then.seconds, grams: now.grams - then.grams, now: { seconds: now.seconds, grams: now.grams }, then: { seconds: then.seconds, grams: then.grams }, least: Math.max(D.leastSeconds, share * now.seconds) };
}
/** Where fewer changes save enough for a hint. Null: not known, not possible, or too little to be sure of. */
export function savedBy(now: PrintCost | undefined, then: PrintCost | undefined): Saved | null {
  const s = between(now, then);
  return s && s.changes >= D.leastChanges && s.seconds >= s.least && s.grams >= -D.moreGrams ? s : null;
}
/** Where another profile saves enough time for a hint, however often the color changes. */
export function fasterBy(now: PrintCost | undefined, then: PrintCost | undefined): Saved | null {
  const s = between(now, then);
  return s && s.seconds >= s.least ? s : null;
}
/** The one that saves most time. */
export const bestSaving = <T extends { saved: Saved | null }>(list: readonly T[]): (T & { saved: Saved }) | null =>
  list.reduce<(T & { saved: Saved }) | null>((a, b) => (b.saved && (!a || b.saved.seconds > a.saved.seconds) ? { ...b, saved: b.saved } : a), null);
/** Rounded as far as an estimate goes: "140", "35", "8". */
export const aboutChanges = (n: number): number => (n >= 100 ? 10 * Math.round(n / 10) : n >= 20 ? 5 * Math.round(n / 5) : Math.round(n));
/** Without the "≈", for a sentence that says "about" itself. */
export const plain = (words: string): string => words.replace('≈ ', '');
/** "3 h 10 min and 45 g"; without the grams where there is hardly any. */
export const takes = ({ seconds, grams }: Takes): string => `${plain(aboutTime(seconds))}${grams >= 0.5 ? ` and ${plain(aboutGrams(grams))}` : ''}`;
/** "Now about 6 h and 80 g, then 4 h 50 min and 50 g. 120 changes fewer." Without fewer changes, how much time is won. */
export const savedWords = ({ changes, seconds, now, then }: Saved): string => `Now about ${takes(now)}, then ${takes(then)}. ${changes >= D.leastChanges ? `${aboutChanges(changes)} changes fewer.` : `${plain(aboutTime(seconds))} less.`}`;
