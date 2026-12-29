/** What painting support saves or takes, in words (W-83 d). */
import type { PrintCost } from '../export/shownPart';

/** "About 10 min less than without painting." Only the time: the estimate counts the filament of support about twice (sliced, 2026-12-29). */
export function timeWords(now: PrintCost, plain: PrintCost): string {
  if ('problem' in now || 'problem' in plain) return '';
  const min = Math.round((now.seconds - plain.seconds) / 60);
  return min ? `About ${Math.abs(min)} min ${min > 0 ? 'more' : 'less'} than without painting.` : 'About as long as without painting.';
}
