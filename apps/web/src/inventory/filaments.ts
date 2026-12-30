/** The filaments someone has, as a kind of the Inventory (W-71): the columns of Filaments.csv and what they mean. Pure; the app and the server use it. */
import { inventoryDefaults } from '@charm-studio/defaults';
import { OWNED_MAX, ROLLS_MAX } from '../printing/ownedLimits';
import { NOTE_MAX, plainText, TEXT_MAX, type Column, type Item, type Kind, type Read } from './table';

export interface Filament extends Item {
  brand: string;
  /** Its name, without the brand. */
  product: string;
  material: string;
  colour: string;
  /** "#RRGGBB", one for each colour on the roll. */
  hex: string[];
  /** The maker's number of the colour. */
  code: string;
  rolls: number;
  /** On a full roll, g. */
  grams: number;
  /** On all rolls together, g; null: they are full. */
  left: number | null;
  price: string;
  bought: string;
  shop: string;
  notes: string;
}

const ROLL = inventoryDefaults.rollGrams, [ROLL_LEAST, ROLL_MOST] = inventoryDefaults.rollGramsRange;
export const LEFT_MOST = ROLLS_MAX * ROLL_MOST;
/** More colours than any roll has. */
const HEX_MAX = 12;

/** "1000", "1,000 g", "1.000", "0.75 kg" as grams. */
export function gramsOf(s: string): number | null {
  const m = /^(\d[\d.,' ]*?)\s*(kg|kilos?|g|gr|grams?)?$/i.exec(s.replace(/\u00a0|\u202f/g, ' ').trim());
  if (!m) return null;
  const kilos = /^k/i.test(m[2] ?? ''), digits = m[1]!.replace(/[' ]/g, '');
  const n = Number(!kilos && /^\d{1,3}([.,]\d{3})+$/.test(digits) ? digits.replace(/[.,]/g, '') : digits.replace(',', '.'));
  return Number.isFinite(n) ? Math.round(kilos ? n * 1000 : n) : null;
}
/** Colours as "#RRGGBB"; null when something in it is none. */
export function hexesOf(s: string): string[] | null {
  const all = s.split(/[\s,;/|+]+/).filter(Boolean);
  return all.length <= HEX_MAX && all.every((h) => /^#?[0-9a-f]{6}$/i.test(h)) ? all.map((h) => `#${h.replace('#', '').toUpperCase()}`) : null;
}

const text = (id: keyof Filament & string, name: string, also: string[], max = TEXT_MAX): Column<Filament, string> => ({
  id, name, also, read: (c) => ({ value: plainText(c, max) }), write: (v) => v, fits: (v) => typeof v === 'string' && v.length <= max && v === plainText(v, max),
});
const whole = (v: unknown, least: number, most: number): boolean => Number.isInteger(v) && (v as number) >= least && (v as number) <= most;
const rolls: Column<Filament, number> = {
  id: 'rolls', name: 'Rolls', also: ['roll', 'spools', 'spool', 'qty', 'quantity', 'count', 'number', 'number of rolls'],
  read: (c): Read<number> => {
    const m = /^(\d{1,3})(?:[.,]0+)?\s*(?:x|rolls?|spools?)?$/i.exec(c), n = m ? Number(m[1]) : 1;
    return (m || !c) && n <= ROLLS_MAX ? { value: n } : { why: `Write a whole number from 0 to ${ROLLS_MAX}.` };
  },
  write: String, fits: (v) => whole(v, 0, ROLLS_MAX),
};
const grams: Column<Filament, number> = {
  id: 'grams', name: 'Grams per roll', also: ['weight', 'grams', 'weight per roll', 'roll weight', 'spool weight', 'net weight', 'weight g'],
  read: (c): Read<number> => { const n = c ? gramsOf(c) : ROLL; return whole(n, ROLL_LEAST, ROLL_MOST) ? { value: n! } : { why: 'Write the grams on a full roll, such as 1000.' }; },
  write: String, fits: (v) => whole(v, ROLL_LEAST, ROLL_MOST),
};
const left: Column<Filament, number | null> = {
  id: 'left', name: 'Grams left', also: ['left', 'remaining', 'grams remaining', 'weight left', 'remaining weight', 'g left'],
  read: (c): Read<number | null> => { const n = c ? gramsOf(c) : null; return !c || whole(n, 0, LEFT_MOST) ? { value: n } : { why: 'Write how many grams are left on all rolls together, or leave it empty for full rolls.' }; },
  write: (v) => (v === null ? '' : String(v)), fits: (v) => v === null || whole(v, 0, LEFT_MOST),
};
const hex: Column<Filament, string[]> = {
  id: 'hex', name: 'Hex', also: ['colour hex', 'color hex', 'hex code', 'hex colour', 'hex color', 'rgb'],
  read: (c): Read<string[]> => { const all = hexesOf(c); return all ? { value: all } : { why: 'Write a colour such as #1F79E5, or leave it empty.' }; },
  write: (v) => v.join(' '), fits: (v) => Array.isArray(v) && v.length <= HEX_MAX && v.every((h) => typeof h === 'string' && /^#[0-9A-F]{6}$/.test(h)),
};

const fold = (s: string): string => s.normalize('NFC').toLowerCase();
export const FILAMENTS: Kind<Filament> = {
  id: 'filaments', file: 'Filaments.csv', most: OWNED_MAX,
  columns: [
    text('brand', 'Brand', ['maker', 'manufacturer', 'vendor', 'make']),
    text('product', 'Product', ['name', 'filament', 'product name', 'item', 'title']),
    text('material', 'Material', ['type', 'filament type', 'plastic']),
    text('colour', 'Colour', ['color', 'colour name', 'color name']),
    hex,
    text('code', 'Code', ['colour code', 'color code', 'sku', 'article', 'article number', 'item number']),
    rolls, grams, left,
    text('price', 'Price', ['cost', 'price per roll', 'unit price']),
    text('bought', 'Bought on', ['bought', 'date', 'purchased', 'purchase date', 'order date', 'bought date']),
    text('shop', 'Shop', ['store', 'seller', 'bought at', 'bought from']),
    text('notes', 'Notes', ['note', 'comment', 'comments', 'remarks'], NOTE_MAX),
  ],
  // The brand alone is no filament. Of what is not known by its name something else has to tell.
  keyOf: (f) => { const what = [f.product || f.material, f.colour || f.code || f.hex.join(' ')]; return what.some(Boolean) ? fold([f.brand, ...what].join(' | ')) : ''; },
  prefer: (a, b) => a.rolls - b.rolls,
};
export const NEW_FILAMENT: Filament = { brand: '', product: '', material: '', colour: '', hex: [], code: '', rolls: 1, grams: ROLL, left: null, price: '', bought: '', shop: '', notes: '', more: {} };

/** On all rolls together. */
export const gramsLeft = (f: Pick<Filament, 'rolls' | 'grams' | 'left'>): number => f.left ?? f.rolls * f.grams;
/** Keep the entered value for display and CSV. Only the physical capacity is available to print. */
export const usableGrams = (f: Pick<Filament, 'rolls' | 'grams' | 'left'>): number => Math.min(gramsLeft(f), f.rolls * f.grams);
export const capacityWarning = (f: Filament): string | null => gramsLeft(f) > usableGrams(f)
  ? `Too many grams left. Planning counts only ${usableGrams(f)} g. Check roll count and weight.` : null;

/** Editing grams never adds rolls. Restoring a deduction can add them via withLeft. */
export const enteredLeft = (f: Filament, left: number | null): Filament => ({ ...f, left: left === f.rolls * f.grams ? null : left });

/** Another number of rolls: one more is a full one; one fewer is the opened one, which is used up. */
export function withRolls(f: Filament, n: number): Filament {
  // One that has too many from before goes down step by step.
  const to = Math.min(Math.max(Math.round(n), 0), Math.max(ROLLS_MAX, f.rolls));
  if (f.left === null || f.left > f.rolls * f.grams || !Number.isFinite(to)) return Number.isFinite(to) ? { ...f, rolls: to } : f;
  const left = to > f.rolls ? f.left + (to - f.rolls) * f.grams : Math.min(f.left, to * f.grams);
  return { ...f, rolls: to, left: left === to * f.grams ? null : left };
}
/** Other grams left: never more than the rolls hold, so more grams are more rolls. */
export function withLeft(f: Filament, grams: number): Filament {
  const left = Math.min(Math.max(Math.round(grams), 0), Math.max(LEFT_MOST, gramsLeft(f))), rolls = Math.min(Math.max(f.rolls, Math.ceil(left / f.grams)), Math.max(ROLLS_MAX, f.rolls));
  return { ...f, rolls, left: left === rolls * f.grams ? null : left };
}
/** "Bambu PLA Basic" by "Bambu Lab" is said once. */
export const nameWith = (brand: string, product: string): string => {
  const first = brand.split(' ')[0] ?? '';
  return !product ? brand : first && fold(product).startsWith(fold(first)) ? product : [brand, product].filter(Boolean).join(' ');
};
type Bought = Pick<Filament, 'price' | 'bought' | 'shop'>;
export const AMOUNT = /\d{1,3}(?:[.,' ]\d{3})+(?:[.,]\d{2})?(?![.,]?\d)|\d+(?:[.,]\d{1,2})?(?!\d)|\d+/;
/** The amount in a price, in whole cents: fractions of a dollar are not exact in a computer. */
export const centsOf = (price: string): number | null => { const s = AMOUNT.exec(price)?.[0], end = s && /[.,](\d{1,2})$/.exec(s); return !s ? null : end ? 100 * Number(s.slice(0, end.index).replace(/\D/g, '')) + Number(end[1]!.padEnd(2, '0')) : 100 * Number(s.replace(/\D/g, '')); };
const SIGNS: Readonly<Record<string, string>> = { $: '$', 'us$': '$', usd: '$', '€': '€', eur: '€', '£': '£', gbp: '£', cad: 'cad', aud: 'aud', chf: 'chf' }, SIGN = '(us\\$|[$€£]|usd|eur|gbp|cad|aud|chf)?';
const PRICE = new RegExp(`^${SIGN} ?(\\d{1,3}(?:(?:,\\d{3})+\\.|(?:\\.\\d{3})+,|(?:(?:'\\d{3})+|(?: \\d{3})+)[.,])\\d{1,2}|\\d{1,9}(?:[.,]\\d{1,2})?) ?${SIGN}$`, 'i');
const spaced = (s: string): string => s.trim().replace(/\s+/g, ' ');
/**
 * A whole text that is one amount and nothing else, with one currency at most. Null for everything that is not clear, as "1.234" (is it a thousand?), "$.99" or
 * "$19.99 / 2": that is never worked out, only compared as it stands.
 */
function amountIn(price: string): { cents: number; sign: string; number: string } | null {
  const m = PRICE.exec(spaced(price)), number = m?.[2];
  if (!m || !number || (m[1] && m[3])) return null;
  const [, part = ''] = /[.,](\d{1,2})$/.exec(number) ?? [], whole = part ? number.slice(0, -part.length - 1) : number;
  return { cents: 100 * Number(whole.replace(/\D/g, '')) + Number(part.padEnd(2, '0')), sign: SIGNS[(m[1] ?? m[3] ?? '').toLowerCase()] ?? '', number };
}
/** With the currency that `other` names, when it has none of its own: else the next one with another currency would seem to cost as much. */
export const withSign = (price: string, other: string): string => { const a = amountIn(price), b = amountIn(other); return a && b && !a.sign && b.sign ? spaced(other).replace(b.number, () => a.number) : price; };
/**
 * The same text, or the same amount when both are clear; a currency speaks against it only when both name one. When in doubt they are not the same: a row too many
 * does no harm, a lost price does. `off`: so many cents may lie between them.
 */
export const samePrice = (a: string, b: string, off = 0): boolean => { const x = amountIn(a), y = amountIn(b); return spaced(a) === spaced(b) || (!!x && !!y && Math.abs(x.cents - y.cents) <= off && (!x.sign || !y.sign || x.sign === y.sign)); };
/** Nothing that is known of the one speaks against the other: bought for as much, on the same day, in the same shop. */
export const samePurchase = (a: Bought, b: Bought): boolean => (!a.price || !b.price || samePrice(a.price, b.price)) && (['bought', 'shop'] as const).every((id) => !a[id] || !b[id] || a[id] === b[id]);
