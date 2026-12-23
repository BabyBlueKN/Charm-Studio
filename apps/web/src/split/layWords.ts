/** What support does to a part as it lies on the plate, in plain words: how much there is, and whether it touches what shows. Estimates. */
import type { WayUp } from '@charm-studio/mesh';

type Needs = Pick<WayUp, 'supportMm3' | 'touchedMm2' | 'skinTouchedMm2'>;
/** Less than this is not worth a word: mm3 of support, and mm2 it touches. */
const HARDLY_MM3 = 50;
export const HARDLY_MM2 = 25;

const cm3 = (v: number): string => `${(v / 1000).toFixed(v < 10_000 ? 1 : 0)} cm³`;
export const cm2 = (v: number): string => `${(v / 100).toFixed(v < 1000 ? 1 : 0)} cm²`;
const support = (v: number): string => (v < HARDLY_MM3 ? 'hardly any support' : `${cm3(v)} of support`);
const shows = (w: Needs): number => (w.skinTouchedMm2 < HARDLY_MM2 ? 0 : w.skinTouchedMm2);
const hidden = (w: Needs): number => { const v = w.touchedMm2 - w.skinTouchedMm2; return v < HARDLY_MM2 ? 0 : v; };

/** Where the support of a part touches it. Null when there is hardly any. */
export function touchWords(w: Needs): string | null {
  if (!shows(w) && !hidden(w)) return null;
  if (!shows(w)) return 'Support only touches faces that are hidden when the parts are together.';
  return `Support touches ${cm2(shows(w))} of the surface that shows${hidden(w) ? `, and ${cm2(hidden(w))} that is hidden when the parts are together` : ''}.`;
}

/** How a part lies: as it stands (`before`), or turned (`after`). `turns`: another way does better; `stays`: it was left as it stands anyway. */
export function layWords(before: Needs, after: Needs, turns: boolean, stays: boolean): string {
  if (!turns) return `Stays as it stands, ${support(before.supportMm3)}.`;
  if (stays) return `Stays as it stands, ${support(before.supportMm3)}. Turned it would be ${support(after.supportMm3)}${shows(after) < shows(before) ? `, touching ${shows(after) ? `${cm2(shows(after))} instead of ${cm2(shows(before))}` : 'nothing'} that shows` : ''}.`;
  if (after.supportMm3 < before.supportMm3 - 1) return `Turned: ${support(after.supportMm3)} instead of ${cm3(before.supportMm3)}.`;
  return shows(after) < shows(before) ? `Turned so that support keeps off what shows: ${cm3(after.supportMm3)} of it, mostly hidden, instead of ${cm3(before.supportMm3)}.` : `Turned to print faster and stand better, ${support(after.supportMm3)}.`;
}

/** All parts together. */
export function layVerdict(before: Needs, after: Needs): string {
  const less = after.supportMm3 < before.supportMm3 - 1, cleaner = shows(before) - shows(after) >= HARDLY_MM2;
  if (before.supportMm3 < HARDLY_MM3 && after.supportMm3 < HARDLY_MM3) return 'Hardly any support is needed.';
  const amount = less ? `Now ${support(after.supportMm3)} instead of ${cm3(before.supportMm3)}.` : cleaner ? `${cm3(after.supportMm3)} of support, put where it is hidden.` : `About ${cm3(after.supportMm3)} of support. No other way does much better.`;
  if (!shows(after)) return cleaner || hidden(after) ? `${amount} It leaves no marks where they show.` : amount;
  return `${amount} It touches ${cm2(shows(after))} that shows${cleaner ? ` instead of ${cm2(shows(before))}` : ''}.`;
}
