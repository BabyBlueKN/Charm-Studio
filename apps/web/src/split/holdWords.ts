/** What holds a part while it prints, in plain words for the print section and the assembly sheet. Estimates: nothing here has been printed. */
import type { Shows, Steady, Tilted } from './holding';
import { cm2, HARDLY_MM2 } from './layWords';

/** Filament as it is said on screen. */
export const gramsOf = (g: number): string => (g < 0.95 ? 'less than 1 g' : `about ${Math.round(g)} g`);
/** Clearly less: by a tenth, and by more than is worth a word. */
const fewer = (a: number, b: number): boolean => a < 0.9 * b && b - a > HARDLY_MM2 / 2;
const best = (mine: Shows, other: Shows): string => {
  const wins = [...(fewer(mine.levelMm2, other.levelMm2) ? ['layer lines'] : []), ...(fewer(mine.marksMm2, other.marksMm2) ? ['support marks'] : [])];
  return wins.length ? `Fewer ${wins.join(' and ')}: ` : '';
};
const named = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

export interface WayOption { tilt: boolean; name: string; hint: string }
/** Both ways to print a dome. Each is named by what it does better on this part, as measured: not every shell gets fewer layer lines tilted. */
export function tiltOptions(t: Pick<Tilted, 'shows' | 'usual' | 'grams'>, deg: number): [WayOption, WayOption] {
  const hint = ({ levelMm2, marksMm2 }: Shows): string => `About ${cm2(levelMm2)} that shows lies nearly level, where layer lines are widest. Support ${marksMm2 < HARDLY_MM2 / 5 ? 'hardly touches what shows' : `leaves marks on about ${cm2(marksMm2)} that shows`}.`;
  return [
    { tilt: true, name: named(`${best(t.shows, t.usual)}tilted ${deg}°, with its own support`), hint: `${hint(t.shows)} The support takes ${gramsOf(t.grams ?? 0)} of filament.` },
    { tilt: false, name: named(`${best(t.usual, t.shows)}the usual way up, with support from your printing program`), hint: hint(t.usual) },
  ];
}
const COUNT = ['no', 'one', 'two', 'three', 'four'];
/** Whether a part stands while it prints as it lies, and what holds it. `held`: that is switched on. `len`: a length as it is shown. */
export function standsWords(h: Pick<Steady, 'what' | 'now' | 'props' | 'seen' | 'grams' | 'brimMm'>, held: boolean, len: (mm: number, decimals?: number) => string): string {
  if (h.what === 'nothing') return 'Stands by itself while it prints.';
  const { verdict, why, atMm } = h.now, from = (atMm ?? 0) < 1 ? 'from its first layers on' : `from ${len(atMm!, 0)} up`, could = why === 'bend' ? `is so thin that the nozzle could push it aside ${from}` : `could ${verdict === 'falls' ? 'fall over' : 'wobble'} ${from}`, risk = `${could[0]!.toUpperCase()}${could.slice(1)}`;
  if (h.what === 'none') return `${risk}. No other side, brim or prop that was tried holds it, so leave the supports of your printing program on.`;
  if (!held) return `${risk}.`;
  if (h.what === 'turn') return `Turned on another side, where it stands by itself. As it lay, it ${could}.`;
  const brim = `a brim of ${len(h.brimMm, 0)}, one thin layer round its foot`;
  if (h.what === 'brim') return `Gets ${brim}: without it, it ${could}. Peel it off after printing.`;
  const one = h.props === 1, them = one ? 'it' : 'them';
  return `Gets ${COUNT[h.props] ?? h.props} small ${one ? 'prop' : 'props'} (${gramsOf(h.grams)} of filament)${h.brimMm ? ` and ${brim}` : ''}: without ${them}, it ${could}. Break ${them} off by hand after printing. ${h.seen ? `${one ? 'It leaves a small mark' : `${h.seen === h.props ? 'They leave' : `${h.seen} of them ${h.seen === 1 ? 'leaves' : 'leave'}`} small marks`} on what shows.` : `${one ? 'It holds' : 'They hold'} a face that is hidden when the parts are together.`}`;
}
/** What is to be taken off a part before it is put together, for the assembly sheet; null for nothing. */
export function takeOffWords(tilted: boolean, h: Pick<Steady, 'props' | 'brimMm'> | null): string | null {
  if (tilted) return 'its whole support, downward';
  const bits = [...(h?.props ? [`${COUNT[h.props] ?? h.props} small ${h.props === 1 ? 'prop' : 'props'}`] : []), ...(h?.brimMm ? ['the thin brim round its foot'] : [])];
  return bits.length ? bits.join(' and ') : null;
}
/** What to do with its own support, where it touches, and that nobody has tried it. */
export function tiltNotes(t: Pick<Tilted, 'shows' | 'hiddenMm2' | 'slicerToo' | 'wobbly'>): string[] {
  return [
    `After printing, break its support off downward. It is joined by small necks to faces that are hidden when the parts are together${t.shows.marksMm2 >= 1 ? `, and comes near ${cm2(Math.max(t.shows.marksMm2, 10))} that shows, at the lowest edge` : ''}.`,
    t.slicerToo ? 'Leave the supports of your printing program on for this part too: some places are not held.' : 'The project for Bambu Studio has supports turned off for this part only. With STL files, turn them off for it yourself.',
    ...(t.wobbly ? ['It may wobble near the top: print it slowly.'] : []),
    'No print has tested this yet.',
  ];
}
