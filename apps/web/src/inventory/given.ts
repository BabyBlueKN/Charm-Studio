/** What someone gives to put on the list, as rows to check first (W-71): a pasted order or list, a CSV, or the list saved by an older version. */
import type { BambuCatalog } from '@charm-studio/catalog';
import { norm, readList, rollsIn, LIST_MAX } from '../printing/readList';
import { FILAMENTS, NEW_FILAMENT, type Filament } from './filaments';
import { materialIn, plainCatalogue, rowOf } from './known';
import { plainText, readTable, badLines, type BadLine } from './table';

export interface Given {
  id: number;
  item: Filament;
  /** What stood there, when it was not understood. */
  said?: string;
  /** What to look at, in words. */
  unsure: string[];
  /** Something to know that does not keep it from being added. */
  asks?: string[];
  /** A price that stood there without saying whether it is for one roll or for all. Until that is answered the row has none. */
  cost?: string;
  answer?: 'one' | 'all';
  /** It is added. */
  on: boolean;
  /** The piece of the picture it was read from, as an address to show. */
  cut?: string;
  /** Only the grams left are approved, for this row of the list as it was then. Null: it is gone from the list. */
  left?: { key: string; was: Filament | null };
}
/** `stock`: its numbers are what someone has, not more rolls. */
export interface Reading { rows: Given[]; bad: BadLine[]; stock: boolean; /** What could not be read at all, in words. */ notes?: string[]; /** Read from pictures: what stands for this order. */ mark?: string }

/** The price of all rolls as that of one, written the same way. */
export const eachOf = (price: string, rolls: number): string => price.replace(/\d+[.,]\d{2}/, (s) => (Math.round((100 * Number(s.replace(',', '.'))) / rolls) / 100).toFixed(2).replace('.', s.includes(',') ? ',' : '.'));
/** What one roll cost, as far as it is known. For a single roll there is nothing to ask. */
export const priceOf = (r: { cost: string; answer?: Given['answer'] }, rolls: number): string => (rolls < 2 || r.answer === 'one' ? r.cost : r.answer === 'all' ? eachOf(r.cost, rolls) : '');

export function readGiven(text: string, cat: BambuCatalog): Reading | { problem: string } {
  if (text.length > LIST_MAX) return { problem: 'This is too long to be a list of filaments.' };
  const table = /^\uFEFF?\s*\{/.test(text) ? null : readTable(FILAMENTS, text);
  if (table && !('fault' in table)) return { rows: table.rows.flatMap((r, id) => (r.item ? [{ id, item: r.item, unsure: [], on: true }] : [])), bad: badLines(table), stock: true };
  const all = plainCatalogue(cat), { found, unknown, saved } = readList(text, all), byId = new Map(all.map((f) => [f.id, f]));
  const rows: Given[] = found.map((o, id) => { const f = byId.get(o.productId)!; return { id, item: { ...rowOf(f, f.colours.find((c) => c.name === o.colour)!), rolls: o.rolls }, unsure: [], on: true }; });
  // Kept to be put right: what the catalogue does not know can be on the list too. Not added by itself, as an order has many other lines.
  for (const said of unknown) rows.push({ id: rows.length, item: { ...NEW_FILAMENT, more: {}, product: plainText(said.replace(/\s*[x×]\s?\d{1,2}\s*$|^\s*\d{1,2}\s?[x×]\s+/iu, '')), material: materialIn(said, cat) ?? '', rolls: rollsIn(norm(said)) ?? 1 }, said, unsure: ['Not in the catalogue. Write its brand, name and colour if you want to add it.'], on: false });
  return { rows, bad: [], stock: !!saved };
}
