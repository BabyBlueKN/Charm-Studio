/**
 * "Fewest plates and filament changes" in one press (W-83 c): all that was put by hand goes back but for what is held, each filament is one object on a plate, the lowest first
 * and the tallest last, and shades of different files that look alike print in one filament. Two shades of one file stay apart: there the difference may be the only thing that
 * tells two parts from each other. How plates are filled: `colourPlates`. There the plates are as few as can be, and every filament less is one change less.
 */
import type { Spool } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import { withoutKeys, type OwnValues } from '@charm-studio/printopt';
import type { PrintCost } from '../export/shownPart';
import type { InkPlan } from '../printing/spools';
import { alikeOffers, type Meets } from './alike';
import { spoolNames } from './fewer';
import { choiceOf, type Sheet } from './sheet';

export interface Joined { /** The filament that takes the place of another, by the colors it was for. */ chosen: Readonly<Record<string, { productId: string; colour: string }>>; /** "Navy prints in Blue too." */ words: string[] }
export const NOT_JOINED: Joined = { chosen: {}, words: [] };
/** Colors that are in one file. */
function inOneFile({ files, choices }: Pick<Sheet, 'files' | 'choices'>): Meets['colours'] {
  return files.flatMap((f) => { const all = [...new Set(f.parts.filter((p) => !choiceOf(choices, p.id).done).flatMap((p) => p.hexes))]; return all.flatMap((a, i) => all.slice(i + 1).map((b) => [a, b] as const)); });
}
/** `spools`, `to`: what each color of the plan prints with (`spoolsToPrint`). */
export function joinShades(sheet: Pick<Sheet, 'files' | 'choices'>, plan: readonly InkPlan[], { spools, to }: { spools: readonly Spool[]; to: readonly number[] }): Joined {
  if (spools.length < 2 || to.some((f) => !f)) return NOT_JOINED;
  const parts = sheet.files.flatMap((f) => f.parts).filter((p) => !choiceOf(sheet.choices, p.id).done);
  // About how much of each color there is: enough to say which of two is the main one.
  const share = plan.map(({ hex }) => parts.reduce((n, p) => (p.hexes.includes(hex) ? n + (p.sizeMm[0] * p.sizeMm[1] * p.sizeMm[2] * choiceOf(sheet.choices, p.id).copies) / p.hexes.length : n), 0));
  const offers = alikeOffers({ hexes: plan.map((p) => p.hex), share, left: [], to, spools, have: (f) => plan.some((p, i) => p.has && to[i] === f), mains: null, most: splitterDefaults.filaments.alike.pressed, meets: { colours: inOneFile(sheet), parts: [] } });
  // One that takes in another is not given up itself, nor are two shades of one file put together by way of a third.
  const took = new Set<number>(), gave = new Set<number>(), names = spoolNames(spools), chosen: Record<string, { productId: string; colour: string }> = {}, words: string[] = [];
  for (const o of offers) {
    const from = spools[o.from - 1]!, into = spools[o.into - 1]!;
    // Silk shines: it does not stand in for a plain one, nor a plain one for it.
    if (took.has(o.from) || gave.has(o.into) || took.has(o.into) || /silk/i.test(from.product) !== /silk/i.test(into.product)) continue;
    took.add(o.into); gave.add(o.from);
    const { productId, colour } = into;
    for (const hex of o.hexes) chosen[hex] = { productId, colour };
    words.push(`${names[o.from - 1]!} prints in ${names[o.into - 1]!} too.`);
  }
  return { chosen, words };
}
/** Without an order of one's own: lowest first. */
export function lowestFirst({ all, hows }: Pick<Sheet, 'all' | 'hows'>): Pick<Sheet, 'all' | 'hows'> {
  const plain = (v: OwnValues): OwnValues => withoutKeys(v, ['print_turn']);
  if (all.print_turn === undefined && !Object.values(hows).some((h) => h.own?.print_turn !== undefined)) return { all, hows };
  return { all: plain(all), hows: Object.fromEntries(Object.entries(hows).flatMap(([id, { own, ...rest }]) => { const o = own && plain(own), how = { ...rest, ...(o && Object.keys(o).length > 0 && { own: o }) }; return Object.keys(how).length ? [[id, how]] : []; })) };
}
/** Whether it is worth a press: fewer plates, or as many with fewer changes. Null: not known yet. */
export function isFewer(then: PrintCost | undefined, now: PrintCost | undefined): boolean | null {
  if (!then || !now) return null;
  if ('problem' in then) return false;
  return 'problem' in now || then.plates < now.plates || (then.plates === now.plates && then.changes < now.changes);
}
