/** Another order, or another way up for one part, that saves changes of color: said while the plates are planned, with the time and the filament beside it (W-70d). */
import { lessChangingDefaults as D } from '@charm-studio/defaults';
import type { PrintCost } from '../export/shownPart';
import { aboutGrams, aboutTime } from './costs';

export interface Saved { changes: number; seconds: number; grams: number }
/** What `then` saves against `now`, where that is worth a hint. Null: not known, not possible, or too little to be sure of. */
export function savedBy(now: PrintCost | undefined, then: PrintCost | undefined): Saved | null {
  if (!now || !then || 'problem' in now || 'problem' in then) return null;
  const changes = now.changes - then.changes, seconds = now.seconds - then.seconds, grams = now.grams - then.grams, share = now.about && then.about ? D.leastShare : D.slicedShare;
  return changes >= D.leastChanges && seconds >= Math.max(D.leastSeconds, share * now.seconds) && grams >= -D.moreGrams ? { changes, seconds, grams } : null;
}
/** The one that saves most time. */
export const bestSaving = <T extends { saved: Saved | null }>(list: readonly T[]): (T & { saved: Saved }) | null =>
  list.reduce<(T & { saved: Saved }) | null>((a, b) => (b.saved && (!a || b.saved.seconds > a.saved.seconds) ? { ...b, saved: b.saved } : a), null);
/** "Saves about 120 changes, 1 h 10 min and 30 g." Always about: it is the difference of two estimates. */
export function savedWords({ changes, seconds, grams }: Saved): string {
  const n = changes >= 100 ? 10 * Math.round(changes / 10) : changes >= 20 ? 5 * Math.round(changes / 5) : changes, list = [`${n} changes`, aboutTime(seconds).replace('≈ ', ''), ...(grams >= 1 ? [aboutGrams(grams).replace('≈ ', '')] : [])];
  return `Saves about ${list.slice(0, -1).join(', ')} and ${list.at(-1)}.`;
}
