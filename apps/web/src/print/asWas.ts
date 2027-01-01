/** A slicer's file as its designer made it, beside what it takes here, and what makes the difference. */
import type { AsWas } from '../export/worker';
import { aboutGrams, aboutTime } from './costs';
import { timeWords } from './layers';

interface Now { seconds: number; grams: number; plates: number }
/** `printers`: what it was made for and what it prints on now. */
export function wasWords({ was, printer, size }: AsWas, now: Now, { printers, percent, thinTops }: { printers: readonly [string, string]; percent: number; thinTops: boolean }): { was: string; now: string; why: string[] } {
  const line = (c: Now, on: string): string => `${aboutTime(c.seconds)}, ${aboutGrams(c.grams)}, ${c.plates} ${c.plates === 1 ? 'plate' : 'plates'}, ${on}`, steps: [string, Now][] = [];
  if (printer) steps.push([`The ${printers[1]} instead of the ${printers[0]}`, printer]);
  if (size) steps.push([`${Math.round(percent * 10) / 10} % of its size`, size]);
  steps.push([thinTops ? 'Smoother tops, and its parts put together by color' : 'Its parts put together by color', now]);
  let before: Now = was;
  const why = steps.map(([name, c]) => { const min = Math.round((c.seconds - before.seconds) / 60); before = c; return `${name}: ${Math.abs(min) < 3 ? 'about the same time' : `≈ ${timeWords(60 * Math.abs(min))} ${min > 0 ? 'more' : 'less'}`}.`; });
  return { was: line(was, printers[0]), now: line(now, printers[1]), why };
}
