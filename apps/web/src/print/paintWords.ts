/** What painting support saves or takes, in words (W-83 d). */
import type { PrintCost } from '../export/shownPart';

/** "10 min and 2.1 g less than without painting." Both are worked out here, not by the slicer. */
export function lessWords(now: PrintCost, plain: PrintCost): string {
  if ('problem' in now || 'problem' in plain) return '';
  const min = Math.round((now.seconds - plain.seconds) / 60), g = Math.round(10 * (now.grams - plain.grams)) / 10;
  if (!min && !g) return 'As much as without painting.';
  const say = (v: number, unit: string): string => `${Math.abs(v)} ${unit}`, way = (v: number): string => (v > 0 ? 'more' : 'less');
  const both = !min ? `${say(g, 'g')} ${way(g)}` : !g ? `${say(min, 'min')} ${way(min)}` : min > 0 === g > 0 ? `${say(min, 'min')} and ${say(g, 'g')} ${way(g)}` : `${say(min, 'min')} ${way(min)}, ${say(g, 'g')} ${way(g)}`;
  return `About ${both} than without painting.`;
}
