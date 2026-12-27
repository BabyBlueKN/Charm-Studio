/** The layers of Bambu Studio's support that a part lies on, printed in another material from a roll at home (W-65): which rolls can, and what it cost. */
import { findSpool, type BambuCatalog, type Spool } from '@charm-studio/catalog';
import { mayTouch } from '@charm-studio/bambu3mf/touch';
import type { ShownPlate } from './shownLayers';
import type { OwnedSpool } from './spools';

/** The rolls at home that come off all of these filaments again. */
export function contactRolls(owned: readonly OwnedSpool[], parts: readonly Pick<Spool, 'type'>[], catalog: BambuCatalog): Spool[] {
  const types = parts.map((p) => p.type), all = owned.flatMap((o) => findSpool(catalog.filaments, o.productId, o.colour) ?? []).filter((s) => mayTouch(s.type, types));
  return [...new Map(all.map((s) => [`${s.productId} ${s.colour}`, s])).values()];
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
