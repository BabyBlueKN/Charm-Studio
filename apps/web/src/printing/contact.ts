/** The layers of Bambu Studio's support that a part lies on, printed in another material from a roll at home (W-65): which rolls can, and what it cost. */
import { findSpool, type BambuCatalog, type Spool } from '@charm-studio/catalog';
import { mayTouch, mixes } from '@charm-studio/bambu3mf/touch';
import type { ShownPlate } from './shownLayers';
import type { OwnedSpool } from './spools';

/** The rolls at home that come off all of these filaments again. */
export function contactRolls(owned: readonly OwnedSpool[], parts: readonly Pick<Spool, 'type'>[], catalog: BambuCatalog): Spool[] {
  const types = parts.map((p) => p.type), all = owned.flatMap((o) => findSpool(catalog.filaments, o.productId, o.colour) ?? []).filter((s) => mayTouch(s.type, types));
  return [...new Map(all.map((s) => [`${s.productId} ${s.colour}`, s])).values()];
}

/** The roll that was chosen, as long as it is still at home and still comes off all of these filaments. One answer for the page and for the file. */
export const contactOf = (wanted: OwnedSpool | null, owned: readonly OwnedSpool[], parts: readonly Pick<Spool, 'type'>[], catalog: BambuCatalog): Spool | null => (wanted && contactRolls(owned, parts, catalog).find((r) => r.productId === wanted.productId && r.colour === wanted.colour)) || null;

/** Why nothing is rinsed out inside the parts, though it is switched on: different materials share a nozzle. `all`: on every plate. Null: nothing in the way. `typeOf`: the material of a filament, by its number. */
export function rinseStops(plates: readonly { uses?: readonly number[] | undefined; outside?: number | null | undefined }[], typeOf: (n: number) => string | undefined): { all: boolean; why: string } | null {
  const shared = plates.map((p) => (p.uses ?? []).filter((n) => n !== p.outside).flatMap((n) => typeOf(n) ?? [])), off = shared.filter(mixes);
  if (!off.length) return null;
  const all = off.length === plates.length, names = [...new Set(off.flat())].sort();
  return { all, why: `Off${all ? '' : ` on ${off.length} of ${plates.length} plates`}: ${names.slice(0, -1).join(', ')} and ${names.at(-1)!} share a nozzle` };
}

/** `changes`: to it and away from it. `grams`: thrown away for it; on a plate of one other filament the prime tower is there for it alone. `minutes`: null where nothing is loaded for it. */
export interface ContactCost { changes: number; grams: number; minutes: number | null }
/** What it took on a plate, from the sliced layers. `n`: its number in the file; `outside`: the second nozzle prints it. Null: there is none on this plate. */
export function contactCost(plate: Pick<ShownPlate, 'changing' | 'thrown'>, n: number, outside: boolean): ContactCost | null {
  const { flushes, order, changeSeconds } = plate.changing, mine = flushes.filter((f) => f.from === n - 1 || f.to === n - 1), changes = mine.reduce((s, f) => s + f.count, 0);
  if (!changes) return null;
  const others = new Set(order.flat().filter((f) => f !== n - 1));
  return { changes, grams: mine.reduce((s, f) => s + f.count * f.grams, 0) + (others.size < 2 ? plate.thrown.tower : 0), minutes: outside ? null : (changes * changeSeconds) / 60 };
}
