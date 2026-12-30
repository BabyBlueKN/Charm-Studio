/** The layers of Bambu Studio's support that a part lies on, printed in another material from a roll at home (W-65): which rolls can, and what it cost. */
import { findSpool, printerById, type BambuCatalog, type Spool } from '@charm-studio/catalog';
import { mixes, offersTouch, touchTypeOf } from '@charm-studio/bambu3mf/touch';
import { touchFilamentDefaults } from '@charm-studio/defaults';
import type { FileRules } from '@charm-studio/printopt';
import type { ShownPlate } from './shownLayers';
import type { OwnedSpool } from './spools';

type Roll = Pick<Spool, 'type' | 'product'>;
/** Its type for all that is asked of what lies against a part: support material for PLA is not PLA here. */
export const touchType = (s: Roll): string => touchTypeOf({ type: s.type, name: s.product });
/** Each filament has a nozzle of its own there (H3C), so that nothing of one gets into another. */
export const ownNozzles = (catalog: BambuCatalog, printerId: string | null): boolean => !!printerById(catalog, printerId ?? '')?.tools;
/** The better one first, of those that are made to come off. */
const FIRST = Object.keys(touchFilamentDefaults.letsGo), place = (s: Spool): number => { const i = FIRST.indexOf(touchType(s)); return i < 0 ? FIRST.length : i; };
/** The rolls at home that come off all of these filaments again, as far as they are offered on this printer. */
export function contactRolls(owned: readonly OwnedSpool[], parts: readonly Roll[], catalog: BambuCatalog, printerId: string | null): Spool[] {
  const types = parts.map(touchType), own = ownNozzles(catalog, printerId), all = owned.flatMap((o) => findSpool(catalog.filaments, o.productId, o.colour) ?? []).filter((s) => offersTouch(touchType(s), types, own));
  return [...new Map(all.map((s) => [`${s.productId} ${s.colour}`, s])).values()].sort((a, b) => place(a) - place(b));
}
/** Nothing at home for it, though this printer could and the parts are of a material that has one. */
export const contactMissing = (rolls: readonly Spool[], parts: readonly Roll[], catalog: BambuCatalog, printerId: string | null): boolean => !rolls.length && ownNozzles(catalog, printerId) && FIRST.some((t) => offersTouch(t, parts.map(touchType), true));

/** The roll that was chosen, as long as it is still at home and still comes off all of these filaments. One answer for the page and for the file. */
export const contactOf = (wanted: OwnedSpool | null, owned: readonly OwnedSpool[], parts: readonly Roll[], catalog: BambuCatalog, printerId: string | null): Spool | null => (wanted && contactRolls(owned, parts, catalog, printerId).find((r) => r.productId === wanted.productId && r.colour === wanted.colour)) || null;

/** What is said of rinsing inside the parts where materials that must not mix share a nozzle. `all`: it is off on every plate. */
export interface RinseSaid { all: boolean; why: string; /** It is on all the same, which needs more words. */ kept?: true }
const both = (types: readonly string[]): string => { const names = [...new Set(types)].map((t) => (t === 'PLA-S' ? 'support for PLA' : t)).sort(); return `${names.slice(0, -1).join(', ')} and ${names.at(-1)!} share a nozzle`; };
const stopped = (off: readonly (readonly string[])[], plates: number): RinseSaid | null => (off.length ? { all: off.length === plates, why: `Off${off.length === plates ? '' : ` on ${off.length} of ${plates} plates`}: ${both(off.flat())}` } : null);
/** Why nothing is rinsed out inside the parts, though it is switched on: different materials share a nozzle. Null: nothing in the way. `typeOf`: the material of a filament, by its number. */
export const rinseStops = (plates: readonly { uses?: readonly number[] | undefined; outside?: number | null | undefined }[], typeOf: (n: number) => string | undefined): RinseSaid | null =>
  stopped(plates.map((p) => (p.uses ?? []).filter((n) => n !== p.outside).flatMap((n) => typeOf(n) ?? [])).filter(mixes), plates.length);
/** The same for an opened file, by the rules that the saved one follows too: what nobody changed stays on as its maker chose, and that is said, also where only some parts have it. */
export function fileRinse(rinse: FileRules['rinse'], plates: readonly number[]): RinseSaid | null {
  const here = plates.flatMap((k) => rinse[k] ?? []), kept = here.filter((r) => r.kept && r.on), off = stopped(here.filter((r) => !r.kept).map((r) => r.types), plates.length);
  return kept.length ? { all: false, kept: true, why: `On, as in the file. ${both(kept.flatMap((r) => r.types))}, and a mix of them makes a part weak.${off ? ` ${off.why}.` : ''}` } : off;
}

/** The number of the contact filament in the file a plate belongs to, and whether the second nozzle prints it there; null: not on this plate. `given`: of each filament of that file its number in the job; `extra`: that of the contact. */
export function contactOn(plate: { uses?: readonly number[] | undefined; outside?: number | null | undefined } | undefined, given: readonly number[], extra: number): { n: number; outside: boolean } | null {
  const n = given.indexOf(extra) + 1;
  return n && plate?.uses?.includes(n) ? { n, outside: plate.outside === n } : null;
}

/** `changes`: to it and away from it. `grams`: thrown away for it; on a plate of one other filament the prime tower is there for it alone. `minutes`: null where nothing is loaded for it. */
export interface ContactCost { changes: number; grams: number; minutes: number | null; /** Of that material in the support itself. */ used: number }
/** What it took on a plate, from the sliced layers. `n`: its number in the file; `outside`: the second nozzle prints it. Null: there is none on this plate. */
export function contactCost(plate: Pick<ShownPlate, 'changing' | 'thrown' | 'filaments'>, n: number, outside: boolean): ContactCost | null {
  const { flushes, order, changeSeconds } = plate.changing, mine = flushes.filter((f) => f.from === n - 1 || f.to === n - 1), changes = mine.reduce((s, f) => s + f.count, 0);
  if (!changes) return null;
  const others = new Set(order.flat().filter((f) => f !== n - 1));
  return { changes, grams: mine.reduce((s, f) => s + f.count * f.grams, 0) + (others.size < 2 ? plate.thrown.tower : 0), minutes: outside ? null : (changes * changeSeconds) / 60, used: plate.filaments.find((f) => f.at === n - 1)?.grams ?? 0 };
}
