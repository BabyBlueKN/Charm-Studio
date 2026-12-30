/** What holds a part while it prints, in plain words for the print section and the assembly sheet. Estimates, but for `HARD_TO_CLEAN`. */
import { cradleDefaults } from '@charm-studio/defaults';
import type { Shows, Steady, Tilted } from './holding';
import type { DomeWay } from './recipe';
import { cm2, HARDLY_MM2 } from './layWords';

/** What real prints showed (owner, 2026-12-28), wherever support of ours can be chosen. */
export const HARD_TO_CLEAN = 'In prints so far it was hard to take off and left rough skin.';
/** So narrow that support of ours is not offered: its longest and its shortest side do not count. */
export const tooSmallForOurs = ({ min, max }: { min: readonly number[]; max: readonly number[] }): boolean => max.map((v, k) => v - min[k]!).sort((a, b) => b - a)[1]! <= cradleDefaults.smallMm;
/** Beside a small part, when ours was asked for all: the choice for all leaves it out. */
export const TOO_SMALL = 'It is too small for ours.';
/** Beside a small part that has ours: chosen for it alone, or from a design of before. */
export const SMALL_KEPT = 'Our support stays here because it was chosen for this part or came with the design. On a part this small it is very hard to take off.';
/** Filament as it is said on screen. */
export const gramsOf = (g: number): string => (g < 0.95 ? 'less than 1 g' : `about ${Math.round(g)} g`);
/** Clearly less: by a tenth, and by more than is worth a word. */
const fewer = (a: number, b: number): boolean => a < 0.9 * b && b - a > HARDLY_MM2 / 2;
/** What one way does better. `ours`: nothing is said of fewer marks, as ours left rough skin where it touched. */
const best = (mine: Shows, other: Shows, ours: boolean): string => {
  const wins = [...(fewer(mine.levelMm2, other.levelMm2) ? ['layer lines'] : []), ...(!ours && fewer(mine.marksMm2, other.marksMm2) ? ['support marks'] : [])];
  return wins.length ? `Fewer ${wins.join(' and ')}: ` : '';
};
const named = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

export type DomeKind = 'brace' | 'tilt' | 'usual';
export interface WayOption { kind: DomeKind; name: string; hint: string }
interface Known { tilt?: Tilted; brace?: Tilted }
/** Standing with a brace is better than tilted when less of what shows is level or marked. */
export const braceBetter = ({ tilt, brace }: Known): boolean => !!brace?.worth && (!tilt?.worth || brace.shows.levelMm2 + brace.shows.marksMm2 < tilt.shows.levelMm2 + tilt.shows.marksMm2);
/** The way a part gets when it is to have our own support: the better one, or 'best' while standing with a brace has not been tried yet. */
export const ownWay = (known: Known): DomeWay => (known.brace ? (braceBetter(known) ? 'brace' : !!known.tilt?.worth) : known.tilt?.dome ? 'best' : false);
/** The ways to print a dome: the usual one first, as support of ours was hard to clean, then the better of ours, and the other one once ours is chosen. None when only the usual way is left. */
export function domeKinds(known: Known, chosen: DomeKind): DomeKind[] {
  const made = (['brace', 'tilt'] as const).filter((k) => known[k]?.worth);
  if (!made.length) return [];
  if (made.length === 2 && !braceBetter(known)) made.reverse();
  return ['usual', ...(chosen === 'usual' ? made.slice(0, 1) : made)];
}
/** Each is named by what it does better on this part than the other one, as measured: not every shell gets fewer layer lines tilted. */
export function domeOptions(known: Known, chosen: DomeKind, deg: number): WayOption[] {
  const kinds = domeKinds(known, chosen), shows = (k: DomeKind): Shows => (k === 'usual' ? (known.brace?.worth ? known.brace : known.tilt!).usual : known[k]!.shows);
  return kinds.map((kind) => {
    const mine = shows(kind), better = best(mine, shows(kind === 'usual' ? kinds[1]! : 'usual'), kind !== 'usual'), { levelMm2, marksMm2 } = mine;
    const hint = `About ${cm2(levelMm2)} that shows lies nearly level, where layer lines are widest. ${kind === 'brace' ? 'Its brace' : 'Support'} ${marksMm2 < HARDLY_MM2 / 5 ? 'hardly touches what shows' : `leaves marks on about ${cm2(marksMm2)} that shows`}.`;
    if (kind === 'brace') return { kind, name: `Standing up, with a brace${better && `: ${better[0]!.toLowerCase()}${better.slice(1, -2)}`}`, hint: `${hint} It carries itself, and a thin brace of ${gramsOf(known.brace!.grams ?? 0)} on its hidden side keeps it steady.` };
    if (kind === 'tilt') return { kind, name: named(`${better}tilted ${deg}°, with its own support`), hint: `${hint} The support takes ${gramsOf(known.tilt!.grams ?? 0)} of filament.` };
    return { kind, name: named(`${better}the usual way up, with support from your printing program`), hint };
  });
}
const COUNT = ['no', 'one', 'two', 'three', 'four'];
/** Whether a part stands while it prints as it lies, and what holds it. `held`: that is switched on. `len`: a length as it is shown. */
export function standsWords(h: Pick<Steady, 'what' | 'now' | 'before' | 'props' | 'seen' | 'grams' | 'brimMm' | 'under'>, held: boolean, len: (mm: number, decimals?: number) => string): string {
  // Laid on that side before anything of ours was looked for: it is the same turn, so it is told the same way.
  if (h.what === 'nothing' && h.before) return standsWords({ ...h, what: 'turn', now: h.before }, true, len);
  if (h.what === 'nothing') return 'Stands by itself while it prints.';
  if (h.what === 'own') return `Leans on a support of its own (${gramsOf(h.grams)} of filament), so that wide layer lines are not where people look. ${h.under ? 'It also holds the underside the figure stands on, as too little of the part is hidden.' : 'It holds faces that are hidden when the parts are together.'} Break it off by hand after printing.`;
  const { verdict, why, atMm } = h.now, from = (atMm ?? 0) < 1 ? 'from its first layers on' : `from ${len(atMm!, 0)} up`, could = why === 'bend' ? `is so thin that the nozzle could push it aside ${from}` : `could ${verdict === 'falls' ? 'fall over' : 'wobble'} ${from}`, risk = `${could[0]!.toUpperCase()}${could.slice(1)}`;
  if (h.what === 'none') return `${risk}. No other side, brim or prop that was tried holds it, so leave the supports of your printing program on.`;
  if (!held) return h.what === 'prop' ? `${risk}. Leave the supports of your printing program on.` : `${risk}.`;
  if (h.what === 'turn') return `Turned on another side, where it stands by itself. As it lay, it ${could}.`;
  const brim = `a brim of ${len(h.brimMm, 0)}, one thin layer round its foot`;
  if (h.what === 'brim') return `Gets ${brim}: without it, it ${could}. Peel it off after printing.`;
  const one = h.props === 1, them = one ? 'it' : 'them';
  return `Gets ${COUNT[h.props] ?? h.props} small ${one ? 'prop' : 'props'} (${gramsOf(h.grams)} of filament)${h.brimMm ? ` and ${brim}` : ''}: without ${them}, it ${could}. Break ${them} off by hand after printing. ${h.seen ? `${one ? 'It leaves a small mark' : `${h.seen === h.props ? 'They leave' : `${h.seen} of them ${h.seen === 1 ? 'leaves' : 'leave'}`} small marks`} on what shows.` : `${one ? 'It holds' : 'They hold'} a face that is hidden when the parts are together.`}`;
}
/** What is to be taken off a part before it is put together, for the assembly sheet; null for nothing. */
export function takeOffWords(dome: 'brace' | 'tilt' | null, h: Pick<Steady, 'what' | 'props' | 'brimMm'> | null): string | null {
  if (h?.what === 'own') return 'the support it leans on';
  if (dome) return dome === 'brace' ? 'the thin brace at its back' : 'its whole support, downward';
  const bits = [...(h?.props ? [`${COUNT[h.props] ?? h.props} small ${h.props === 1 ? 'prop' : 'props'}`] : []), ...(h?.brimMm ? ['the thin brim round its foot'] : [])];
  return bits.length ? bits.join(' and ') : null;
}
/** The same for a brace: what to do with it, that the printing program must add nothing, and what may come out less than perfect. */
export function braceNotes(t: Pick<Tilted, 'roughEdge' | 'looseSpots' | 'slicerToo' | 'wobbly'>): string[] {
  return [
    'After printing, bend the brace away from the part until it snaps off. It is joined by small necks to faces that are hidden when the parts are together.',
    t.slicerToo ? 'Leave the supports of your printing program on for this part too: some places are not held.' : 'Keep the supports of your printing program off for this part: it needs none, and they would only add work and marks. The project for Bambu Studio has them turned off for it already, and for this part only. With STL files, turn them off yourself.',
    ...(t.roughEdge ? ['The lowest edge, beside where it stands, may come out a little rougher.'] : []),
    ...(t.looseSpots ? ['A pin on its hidden side is not held from below and may sag: check that it fits before you glue.'] : []),
    ...(t.wobbly ? ['It may wobble near the top: print it slowly.'] : []),
    HARD_TO_CLEAN,
  ];
}
/** What to do with its own support, where it touches, and that nobody has tried it. */
export function tiltNotes(t: Pick<Tilted, 'shows' | 'hiddenMm2' | 'slicerToo' | 'wobbly'>): string[] {
  return [
    `After printing, break its support off downward. It is joined by small necks to faces that are hidden when the parts are together${t.shows.marksMm2 >= 1 ? `, and comes near ${cm2(Math.max(t.shows.marksMm2, 10))} that shows, at the lowest edge` : ''}.`,
    t.slicerToo ? 'Leave the supports of your printing program on for this part too: some places are not held.' : 'The project for Bambu Studio has supports turned off for this part only. With STL files, turn them off for it yourself.',
    ...(t.wobbly ? ['It may wobble near the top: print it slowly.'] : []),
    HARD_TO_CLEAN,
  ];
}
