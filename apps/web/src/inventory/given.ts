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
  /** What all rolls cost together, when that is known: it stays when the number of rolls is put right. */
  total?: string;
  /** It is added. */
  on: boolean;
  /** The piece of the picture it was read from, as an address to show. */
  cut?: string;
  /** Only the grams left are approved, for this row of the list as it was then. Null: it is gone from the list. */
  left?: { key: string; was: Filament | null };
}
/** `stock`: its numbers are what someone has, not more rolls. */
export interface Reading { rows: Given[]; bad: BadLine[]; stock: boolean; /** What could not be read at all, in words. */ notes?: string[]; /** Read from pictures: what stands for this order. */ mark?: string }

const AMOUNT = /\d{1,3}(?:[.,' ]\d{3})+[.,]\d{2}(?!\d)|\d+[.,]\d{2}(?!\d)|\d+/;
/** The amount in a price, in whole cents: fractions of a dollar are not exact in a computer. */
export const centsOf = (price: string): number | null => { const s = AMOUNT.exec(price)?.[0]; return !s ? null : /[.,]\d{2}$/.test(s) ? Number(s.replace(/\D/g, '')) : 100 * Number(s); };
/** The price of all rolls as that of one, written the same way. */
export const eachOf = (price: string, rolls: number): string => price.replace(AMOUNT, (s) => (Math.round(centsOf(s)! / rolls) / 100).toFixed(2).replace('.', /,\d{2}$/.test(s) ? ',' : '.'));
/** What stood beside a filament about its price. */
type Paid = Pick<Given, 'cost' | 'answer' | 'total'>;
/** What one roll cost, as far as it is known. For a single roll there is nothing to ask. */
export const priceOf = (r: Paid, rolls: number): string => {
  const all = r.total ?? (r.answer === 'all' ? r.cost : undefined);
  return rolls < 2 ? r.total ?? r.cost ?? '' : all !== undefined ? eachOf(all, rolls) : r.answer === 'one' ? r.cost ?? '' : '';
};
/** Another number of rolls makes another price of one. A price that is written by hand is the answer. */
export const priced = (r: Paid & { item: Filament }, item: Filament): Paid & { item: Filament } =>
  item.price !== r.item.price ? { item, cost: undefined, answer: undefined, total: undefined } : r.cost === undefined && r.total === undefined ? { item } : { item: { ...item, price: priceOf(r, item.rolls) } };

/** What one roll can have cost: two prices when it is open whether one stands for one roll or for all. None: nothing stood there. */
export function canCost({ item, cost, total }: Paid & { item: Filament }): { price: string; /** Worked out, so the last cent can differ. */ about: boolean }[] {
  if (total !== undefined || cost === undefined) { const price = total === undefined ? item.price : priceOf({ total }, item.rolls); return price ? [{ price, about: total !== undefined && item.rolls > 1 }] : []; }
  return [{ price: cost, about: false }, ...(item.rolls > 1 ? [{ price: eachOf(cost, item.rolls), about: true }] : [])];
}
/** Those of `a` that `b` allows as well. The sign of the money counts only when both have one. */
export const bothCost = (a: ReturnType<typeof canCost>, b: ReturnType<typeof canCost>): ReturnType<typeof canCost> => a.filter((x) => b.some((y) => {
  const [m, n] = [centsOf(x.price), centsOf(y.price)], [s, t] = [x, y].map((p) => p.price.replace(/[\d.,'\s]/g, '').toLowerCase());
  return (!s || !t || s === t) && m !== null && n !== null && Math.abs(m - n) <= (x.about || y.about ? 1 : 0);
}));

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
