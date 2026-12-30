/**
 * Filaments in a picture of a purchase (W-71): words with their places become rows to check. The lines are straightened, then every
 * name of a filament begins one, and what stands beside and under it belongs to it: colour, number, rolls, price. What only one weak
 * sign speaks for is marked. Pure: reading the letters is ocr.ts.
 */
import type { BambuCatalog, FilamentColour, FilamentProduct } from '@charm-studio/catalog';
import { inventoryDefaults } from '@charm-studio/defaults';
import { makeIndex, norm } from '../printing/readList';
import { ROLLS_MAX } from '../printing/ownedLimits';
import { centsOf, gramsOf, NEW_FILAMENT, type Filament } from './filaments';
import { priceOf } from './given';
import type { Box, Line, Word } from './lines';
import { materialIn, plainCatalogue, rowOf } from './known';
import { plainText } from './table';

export interface PictureRow { item: Filament; /** The filament, its colour, rolls or weight are in doubt. */ unsure: string[]; /** Something to know that keeps nothing back. */ asks: string[]; /** A price that is for one roll or for all of them: the item has none then. */ cost?: string; /** What all rolls cost together, when the picture says so: the item has the price of one. */ total?: string; /** All that was read for it, to cut out. */ box: Box; /** Its rolls were not seen; where they should stand, when a column says so. */ rollsAt?: Box | null }
export interface PictureRead { rows: PictureRow[]; bought: string; shop: string; order: string }

interface Piece { words: Word[]; text: string; box: Box; high: number; mid: number; /** Its height on the page as if taken straight. */ y: number; slope: number }
interface Row { y: number; high: number; pieces: Piece[] }

/** A number with a unit of weight, whether it can be read or not. */
const WEIGHT_SAID = /\d\s?(?:kgs?|g|grams?|lbs?|pounds?|oz|ounces?)\b/iu;
/** What a roll weighs, and what is in doubt about it. A space between the digits can part thousands, or the weight from the number before it. */
export function weightIn(text: string): { grams: number; unsure: string | null } | null {
  const [least, most] = inventoryDefaults.rollGramsRange, all = [...text.matchAll(/(?<![\d.,'])(\d{1,3}(?:[.,']\d{3})+|\d+(?:[.,]\d+)?|[.,]\d+)\s?(kg|g)\b/giu)];
  if (!all.length) return null;
  const read = all.map((m) => ({ grams: gramsOf(m[0].replace(/^[.,]/, '0$&')) ?? 0, parted: /^\d{3}\s?g/i.test(m[0]) && /\d[ \u00a0\u202f]$/.test(text.slice(0, m.index)) })), can = read.filter((r) => r.grams >= least && r.grams <= most && (r.grams >= inventoryDefaults.rollGramsLikely || all.length === 1)), first = can[0];
  if (!first) return null;
  const clear = !first.parted && first.grams >= inventoryDefaults.rollGramsLikely && can.every((r) => r.grams === first.grams);
  return { grams: first.grams, unsure: clear ? null : `Does a full roll weigh ${first.grams} g? It is taken so.` };
}

const span = (all: readonly Box[]): Box => [Math.min(...all.map((b) => b[0])), Math.min(...all.map((b) => b[1])), Math.max(...all.map((b) => b[2])), Math.max(...all.map((b) => b[3]))];
const median = (n: readonly number[]): number => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)] ?? 0;

/** Pieces of text in rows from top to bottom, as if the picture had been taken straight. */
export function rowsOfLines(lines: readonly Line[]): Row[] {
  const pieces: (Omit<Piece, 'y'> & { wide: number })[] = [];
  for (const { words, slope } of lines) {
    let part: Word[] = [];
    const end = (): void => {
      // Lines and pictures are read as dashes and single signs that nobody wrote.
      const good = part.filter((w) => /[\p{L}\d]/u.test(w.text) || (/^[+×]$/.test(w.text) && part.length > 1));
      part = [];
      // The small picture of a thing is read as a letter or two before its name, far higher than print: they would move where the name begins, and join two things.
      const print = median(good.filter((w) => w.text.replace(/[^\p{L}\d]/gu, '').length > 2).map((w) => w.box[3] - w.box[1]));
      while (print && good[0]!.text.length < 3 && good[0]!.box[3] - good[0]!.box[1] > 1.5 * print) good.shift();
      if (!good.length) return;
      const box = span(good.map((w) => w.box)), high = median(good.map((w) => w.box[3] - w.box[1]));
      pieces.push({ words: good, text: good.map((w) => w.text).join(' '), box, high, mid: (box[1] + box[3]) / 2, slope, wide: box[2] - box[0] });
    };
    for (const w of words) { const last = part.at(-1); if (last && w.box[0] - last.box[2] > 2 * Math.max(last.box[3] - last.box[1], w.box[3] - w.box[1])) end(); part.push(w); }
    end();
  }
  const long = pieces.filter((p) => p.wide > 5 * p.high && Math.abs(p.slope) < 0.35), middle = pieces.length ? (Math.min(...pieces.map((p) => p.box[0])) + Math.max(...pieces.map((p) => p.box[2]))) / 2 : 0;
  // From the side, the lines at the top fall otherwise than those at the bottom: the near ones count most.
  const slopeAt = (y: number): number => { let sum = 0, all = 0; for (const p of long) { const near = p.wide / (1 + ((p.mid - y) / (8 * p.high)) ** 2); sum += near * p.slope; all += near; } return all ? sum / all : 0; };
  const taken = (more: number): Piece[] => pieces.map(({ wide: _, ...p }): Piece => { const slope = slopeAt(p.mid) + more; return { ...p, slope, y: p.mid - slope * ((p.box[0] + p.box[2]) / 2 - middle) }; });
  // In a blurred picture the falling of short lines is hardly seen. What stands far apart on one line tells it better: the turn with which most pieces stand level.
  const level = (all: readonly Piece[]): number => { let n = 0; for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) { const high = Math.max(a.high, b.high), far = Math.max(a.box[0], b.box[0]) - Math.min(a.box[2], b.box[2]); if (far > 3 * high) n += Math.exp(-(((a.y - b.y) / (0.2 * high)) ** 2)); } return n; };
  let flat = taken(0);
  const doubt = long.length ? long.reduce((n, p) => n + p.wide * Math.abs(p.slope - slopeAt(p.mid)), 0) / long.reduce((n, p) => n + p.wide, 0) : 1;
  if (doubt > 0.006 && pieces.length < 400) {
    let best = 1.7 * level(flat) + 0.5;
    for (let k = -8; k <= 8; k++) { const t = taken(k * 0.005), n = k ? level(t) : 0; if (n > best) { best = n; flat = t; } }
  }
  flat.sort((a, b) => a.y - b.y);
  const rows: Row[] = [];
  for (const p of flat) {
    const r = rows.at(-1);
    if (r && p.y - r.y < 0.45 * Math.min(p.high, r.high)) { r.pieces.push(p); r.y = median(r.pieces.map((q) => q.y)); } else rows.push({ y: p.y, high: p.high, pieces: [p] });
  }
  // Words of one line are often read one by one: those no further apart than a space belong together.
  for (const r of rows) r.pieces = r.pieces.sort((a, b) => a.box[0] - b.box[0]).reduce<Piece[]>((all, p) => {
    const a = all.at(-1), high = a ? Math.max(a.high, p.high) : 0;
    if (!a || p.box[0] - a.box[2] > 0.9 * high || p.box[0] - a.box[2] < -0.5 * high || Math.min(a.high, p.high) < 0.6 * high) return [...all, p];
    const words = [...a.words, ...p.words];
    return [...all.slice(0, -1), { ...a, words, text: `${a.text} ${p.text}`, box: span([a.box, p.box]), high, mid: (a.mid + p.mid) / 2 }];
  }, []);
  return rows;
}

// ---------------------------------------------------------------- what the words mean

const QTY = '(?:qty|qy\\??|oty|aty|gty|0ty|quantity|quantité|qté|qte|menge|anzahl|cantidad|quantità|aantal|pcs|count)';
/** "2 of: " and "2 x " before a name. */
const COUNT = /^(?:\d{1,2} (?:of:?|[x×])|\d{1,2}[x×]) /iu;
const HEAD_QTY = new RegExp(`^${QTY}\\.?$`, 'iu'), HEAD_COLOUR = /^(?:colou?r|couleur|farbe|variant|variante)$/iu, HEAD_UNIT = /^(?:unit price|unit|each|price each|prix unitaire|einzelpreis|per roll|price per roll|price\/roll)$/iu;
/** Over a column with the price of the whole line, and in words beside a price. */
const HEAD_LINE = /^(?:line total|row total|total|total price|amount|subtotal|item total|extended(?: price)?|gesamt|gesamtpreis|betrag|summe|montant|prix total|importe)$/iu, FOR_ALL = /\b(?:total|in all|altogether|insgesamt|gesamt|for all|for both)\b/iu, FOR_ONE = /\b(?:each|ea|apiece|per roll|per spool|a roll|pro rolle|pro st[üu]ck|\/ ?(?:roll|spool|ea))\b/iu;
const STOP = /^(?:sub ?total|total|totaal|summe|gesamt|shipping|tax|vat|discount|ship to|bill to|card|cash|thank you|payment|delivery|livraison|versand|recommended|you may also|frequently bought|related|save \d|order (?:date|total|number|placed)|(?:\S+ ){1,4}(?:official )?store ?>)(?!\p{L})/iu;
const LABEL = /^(?:colou?r|couleur|farbe|size|style|variant|type|material|weight|diameter|sku|item|sold by|net weight|print|bed|nozzle temp)\b/iu;
const OTHER = /\b(?:nozzles?|hot ?ends?|glue|dryer|drying box|dry box|plates?|sheets?|scraper|cutter|gift card|ams|extruder|stickers?|reusable spools?|desiccant|bearings?|belts?|magnets?|screws?|3d printer(?!s| filament))\b/iu;
const PLAIN = /\b(?:3d (?:printer |printing )?filament|filaments?|consumables|1[.,]75 ?mm|2[.,]85 ?mm|(?:\d+(?:[.,]\d+)?|[lI]) ?(?:kgs?|g|lbs?)|(?:with|without) spool|refill|cardboard spool|spool|\+\/- ?[\d.]+ ?mm)\b/giu;
const MATERIAL = /\b(?:pla|petg?|tpu|abs|asa|pa\d*|pc|pva|hips)\b/iu;
const MONEY = /(?:([$€£§])\s?)?(\d{1,3}(?:[.,]\d{3})+[.,]\d{2}|\d{1,4}[.,]\d{2})(?![\d.,\p{L}]|\s(?:mm|kg|g|lbs?)\b)(?:\s?(€|£|usd|eur|gbp|cad|aud|chf)(?!\p{L}))?/giu;

/** A name as it may be read: spaces come and go, above all before a plus sign. */
const loose = (name: string): RegExp => new RegExp(`(?<![\\p{L}\\d+])${norm(name).trim().replace(/[.+]/g, '\\$&').replace(/ /g, ' ?').replace(/\\\+/g, ' ?\\+')}(?![\\p{L}\\d]| ?\\+)`, 'u');
interface Named { f: FilamentProduct; name: string; test: RegExp }
interface Names { products: Named[]; brands: { vendor: string; test: RegExp }[]; byCode: ReturnType<typeof makeIndex>['byCode']; colours: { name: string; test: RegExp }[]; of: Map<FilamentProduct, { c: FilamentColour; test: RegExp }[]> }
const kept = new WeakMap<readonly FilamentProduct[], Names>();
function namesOf(all: readonly FilamentProduct[]): Names {
  let n = kept.get(all);
  if (!n) {
    const longest = (a: { name: string }, b: { name: string }): number => b.name.length - a.name.length, colours = new Map<string, string>();
    for (const f of all) for (const c of f.colours) if (/^\p{L}[\p{L} ]{2,}$/u.test(c.name) && !colours.has(norm(c.name)) && !norm(c.name).replace(PLAIN, ' ').match(/^ *$|\b(?:pla|petg|abs|asa|tpu|spools?|filaments?|original|standard|natural pla|premium)\b/)) colours.set(norm(c.name), c.name);
    n = {
      products: all.map((f) => { const name = rowOf(f, null).product; return { f, name, test: loose(name) }; }).sort(longest),
      brands: [...new Set(all.map((f) => f.vendor))].flatMap((vendor) => [{ vendor, test: loose(vendor) }, ...(vendor === 'Bambu Lab' ? [{ vendor, test: loose('Bambu') }] : [])]),
      byCode: makeIndex(all).byCode,
      colours: [...colours.values()].map((name) => ({ name, test: loose(name) })).sort(longest),
      of: new Map(),
    };
    kept.set(all, n);
  }
  return n;
}
const coloursOf = (n: Names, f: FilamentProduct): { c: FilamentColour; test: RegExp }[] => {
  let all = n.of.get(f);
  if (!all) n.of.set(f, (all = f.colours.map((c) => ({ c, test: loose(c.name) })).sort((a, b) => b.c.name.length - a.c.name.length)));
  return all;
};

/** How many letters are otherwise. */
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length]!;
}
/** The colour whose name is nearest to some words, when only a letter or two are otherwise. */
function nearly(text: string, colours: readonly FilamentColour[]): { c: FilamentColour; said: string } | null {
  const words = norm(text).trim().split(' ');
  let best: { c: FilamentColour; said: string; off: number } | null = null, tie = false;
  for (const c of colours) {
    const name = norm(c.name).trim(), n = name.split(' ').length, most = name.length < 5 ? 0 : name.length < 9 ? 1 : 2;
    for (let i = 0; most && i + n <= words.length; i++) {
      const said = words.slice(i, i + n).join(' '), off = apart(name, said);
      if (off > most) continue;
      if (!best || off < best.off) { best = { c, said, off }; tie = false; } else if (off === best.off && best.c !== c) tie = true;
    }
  }
  return tie ? null : best;
}

const MONTH = 'jan(?:uary|vier)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?', MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** The first day named, as 2026-12-03; nothing when day and month could be changed over. */
export function dayIn(text: string): string {
  const day = (y: number, m: number, d: number): string => (y > 2010 && y < 2100 && m > 0 && m < 13 && d > 0 && d < 32 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '');
  const month = (s: string): number => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
  let m = /(?<!\d)(20\d\d)-(\d\d)[- ](\d\d)(?!\d)/.exec(text);
  if (m) return day(+m[1]!, +m[2]!, +m[3]!);
  if ((m = new RegExp(`\\b(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?[.,]? (20\\d\\d)`, 'i').exec(text))) return day(+m[3]!, month(m[1]!), +m[2]!);
  if ((m = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th|\\.)? (${MONTH})\\.?,? (20\\d\\d)`, 'i').exec(text))) return day(+m[3]!, month(m[2]!), +m[1]!);
  if ((m = /(?<!\d)(\d{1,2})\.(\d{1,2})\.(20\d\d)(?!\d)/.exec(text))) return day(+m[3]!, +m[2]!, +m[1]!);
  if ((m = /(?<!\d)(\d{1,2})\/(\d{1,2})\/(20\d\d)(?!\d)/.exec(text))) {
    const a = +m[1]!, b = +m[2]!, euro = /€|\d,\d\d(?!\d)/.test(text);
    return a > 12 || (euro && b < 13) || a === b ? day(+m[3]!, b, a) : b > 12 || /\$/.test(text) ? day(+m[3]!, a, b) : '';
  }
  return '';
}
const shopIn = (rows: readonly Row[]): string => {
  for (const p of rows.flatMap((r) => r.pieces)) {
    const m = /(?:\bat |\bfrom |, |^)((?:\p{Lu}[\p{L}'’&]*\s){0,4}(?:Shop|Store|Boutique(?: \p{Lu}[\p{L}'’]*)*)|Amazon|eBay|AliExpress|Micro Center)(?![\p{L}])/u.exec(p.text);
    if (m && m[1]!.trim().includes(' ')) return plainText(m[1]!.trim());
    if (m && /^(?:Amazon|eBay|AliExpress)/.test(m[1]!)) return m[1]!;
  }
  return '';
};
const orderIn = (rows: readonly Row[]): string => {
  for (const p of rows.flatMap((r) => r.pieces)) { const m = /\b(?:order|invoice|commande|bestellung|rechnung)\b\s*(?:number|no\.?|n°|nr\.?|id|#)?\s*:?\s*#?\s*([A-Z]{0,4}[-–]?\d[\dA-Z-]{3,})/iu.exec(p.text); if (m) return m[1]!; }
  return '';
};

// ---------------------------------------------------------------- one filament

interface Found { rows: Row[]; pieces: Piece[]; start: Piece | null }

const hasMaterial = (s: string, cat: BambuCatalog): boolean => materialIn(s, cat) !== null;
const moneyIn = (s: string): { text: string; n: number }[] => [...s.matchAll(MONEY)].filter((m) => s[m.index - 1] !== '-').map((m) => ({ text: `${m[1] ? (m[1] === '§' ? '$' : m[1]) : ''}${m[2]}${m[3] ? ` ${m[3]}` : ''}`, n: centsOf(m[2]!)! / 100 }));
/** The name itself: before what every filament has ("1.75mm Filament 1KG, tough, for all printers"), when that names a material. */
const nameOf = (head: string, cat: BambuCatalog): string => {
  const first = [...head.matchAll(PLAIN)].map((m) => m.index).find((at) => hasMaterial(head.slice(0, at), cat));
  return first === undefined ? head : head.slice(0, first).trim();
};
/** Words that say nothing about who makes it. */
const NO_MAKER = /^(?:new|item|items|product|article|filament|refill|the|for|roll|rolls|spool|spools|high|speed|matte|silk|basic|glossy|and|with|of|x|plus|pro|premium|rapid|hyper|tough|3d|printer|printing|order)$/iu;
/** A maker the catalogue does not know: the words before the material, when they are names. */
const makerIn = (name: string): string => {
  const m = /^((?:\p{Lu}[\p{L}\d&'’.-]*\s){1,2})(?=\S)/u.exec(name), words = (m?.[1] ?? '').trim().split(' ').filter(Boolean), end = words.findIndex((w) => NO_MAKER.test(w) || MATERIAL.test(w));
  return (end < 0 ? words : words.slice(0, end)).join(' ');
};
/** The point of a price is easily lost: "2499" beside "49.98" for two. */
const lostPoint = (pieces: readonly Piece[]): Piece[] => pieces.map((p) => {
  if (!/^\d{3,5}$/.test(p.text)) return p;
  const n = Number(p.text) / 100;
  return pieces.some((o) => moneyIn(o.text).some((m) => { const k = m.n / n; return Math.round(k) >= 1 && k <= 20 && Math.abs(k - Math.round(k)) < 0.002; })) ? { ...p, text: n.toFixed(2) } : p;
});
const rollsSaid = (s: string): number | null => {
  const m = /^(\d{1,2}) of:/iu.exec(s) ?? /^(\d{1,2}) ?[x×] ?(?=\p{L}{2})/iu.exec(s) ?? /(?<![\d.,])(\d{1,2})\s?@/u.exec(s) ?? new RegExp(`(?<![\\p{L}])${QTY}\\W{0,3}(\\d{1,2})(?![\\d.,])`, 'iu').exec(s) ?? /^[x×»*]{1,2}\s?(\d{1,2})$/iu.exec(s) ?? /^(\d{1,2})\s?[x×]$/iu.exec(s) ?? /^[-–—−]?\s?(\d{1,2})\s?\+$/u.exec(s) ?? /(?<![\d.,])(\d{1,2})\s?[x×]\s?[$€£]?\d+[.,]\d\d/iu.exec(s) ?? /(?<![\d.,])(\d{1,2}) (?:rolls|spools)\b/iu.exec(s) ?? /(?<=\s)[x×]\s?(\d{1,2})$/iu.exec(s);
  const n = m ? Number(m[1]) : 0;
  return n > 0 && n <= ROLLS_MAX ? n : null;
};

/**
 * A name beside a cell of two lines stands between them, so it comes after the first of these: "PLA Matte" beside "Mandarin Orange" over "Refill". A row without a
 * name of a filament that is less than a line above one with it, and has nothing over or under that one's pieces, belongs to it.
 */
function beside(rows: readonly Row[], named: (p: Piece) => boolean): Row[] {
  const out: Row[] = [];
  for (const r of rows) {
    const up = out.at(-1), high = Math.min(...r.pieces.map((p) => p.high));
    if (up && r.y - up.y < 0.95 * high && r.pieces.some(named) && !up.pieces.some(named) && up.pieces.every((a) => r.pieces.every((b) => a.box[2] < b.box[0] || b.box[2] < a.box[0]))) out[out.length - 1] = { ...r, pieces: [...up.pieces, ...r.pieces].sort((a, b) => a.box[0] - b.box[0]) };
    else out.push(r);
  }
  return out;
}
export function readRows(lines: readonly Line[], cat: BambuCatalog): PictureRead {
  const all = plainCatalogue(cat), names = namesOf(all), rows = beside(rowsOfLines(lines), (p) => hasMaterial(p.text, cat) || names.products.some((x) => x.test.test(norm(p.text)))), whole = rows.map((r) => r.pieces.map((p) => p.text).join(' ')).join('\n');
  const heads = { rolls: undefined as Piece | undefined, colour: undefined as Piece | undefined, unit: undefined as Piece | undefined, line: undefined as Piece | undefined };
  for (const p of rows.flatMap((r) => r.pieces)) { const t = p.text.trim(); if (HEAD_QTY.test(t)) heads.rolls ??= p; else if (HEAD_COLOUR.test(t)) heads.colour ??= p; else if (HEAD_UNIT.test(t)) heads.unit ??= p; }
  // "Total" stands in many places: it is the head of a column only beside the one of the rolls.
  heads.line = heads.rolls && rows.find((r) => r.pieces.includes(heads.rolls!))?.pieces.find((p) => HEAD_LINE.test(p.text.trim()));
  // Numbers stand at the right side of a wide column, so it goes on as far as the next heading.
  const endOf = (h: Piece): number => Math.max(h.box[2] + 1.5 * h.high, (rows.find((r) => r.pieces.includes(h))?.pieces.find((p) => p.box[0] > h.box[2])?.box[0] ?? 0) - 0.5 * h.high);
  const under = (p: Piece, h: Piece | undefined): boolean => !!h && p.y > h.y && p.box[0] < endOf(h) && p.box[2] > h.box[0] - 1.5 * h.high;

  // A price under the last heading can stand far to its right.
  const priceUnder = (p: Piece, h: Piece | undefined): boolean => under(p, h) || (!!h && p.y > h.y && p.box[0] > h.box[0] && !rows.find((r) => r.pieces.includes(h))!.pieces.some((o) => o.box[0] > h.box[2]));

  const productIn = (s: string): Named | undefined => { const n = norm(s); return names.products.find((p) => p.test.test(n)); };
  const starts = (p: Piece): boolean => !LABEL.test(p.text) && !STOP.test(p.text) && (hasMaterial(p.text, cat) || !!productIn(p.text)) && !(OTHER.test(p.text) && !(productIn(p.text)?.name.includes(' ')));
  /** A brand with a colour, or with a price beside it, whose own name could not be read. */
  const branded = (p: Piece): boolean => { const n = norm(p.text), b = names.brands.find((x) => x.test.test(n)); return !!b && !LABEL.test(p.text) && !STOP.test(p.text) && !OTHER.test(p.text) && names.colours.some((c) => c.test.test(n.replace(b.test, ' '))); };
  /** A colour's name with its own number beside it: it names a filament even when the line above could not be read. */
  const coded = (p: Piece): boolean => [...p.text.matchAll(/(?<!\d)\d{5}(?!\d)/g)].some((m) => { const hit = names.byCode.get(m[0]); return !!hit && loose(hit.c.name).test(norm(p.text)); });

  /** Nothing but the material and a colour: a choice of what stands above, not another filament. */
  const isChoice = (text: string, above: string): boolean => {
    const a = materialIn(text, cat), b = materialIn(above, cat);
    if (!a || a !== b || names.brands.some((x) => x.test.test(norm(text)))) return false;
    const rest = norm(text.replace(PLAIN, ' ')).replace(/ (?:pla|petg?|tpu|abs|asa) ?\+?(?= )/gu, ' ').trim();
    return !!rest && names.colours.some((c) => c.test.test(` ${rest} `) && !` ${rest} `.replace(c.test, ' ').trim());
  };
  /** Something else than a filament begins: a nozzle, a glue stick. */
  const ends = (now: Found, r: Row, gap: number): boolean => r.pieces.some((p) => OTHER.test(p.text) && (gap > 2 || (!!now.start && now.rows.length > 1 && !p.text.includes('/') && Math.abs(p.box[0] - now.start.box[0]) < p.high && r.y - now.start.y > 2.5 * p.high)));
  // Two filaments beside each other: columns, each from where its names begin.
  const begin = rows.map((r) => r.pieces.filter(starts)), pairs = begin.filter((b) => b.some((p) => p.box[0] - b[0]!.box[0] > 8 * p.high)).length;
  let edges = [-Infinity];
  if (pairs > 1 || (pairs === 1 && begin.filter((b) => b.length).length === 1)) {
    const lefts = begin.flat().sort((a, b) => a.box[0] - b.box[0]), first: number[] = [];
    for (const p of lefts) if (!first.length || p.box[0] - first.at(-1)! > 8 * p.high) first.push(p.box[0]);
    edges = first.map((x, i) => (i ? x - 2 * lefts[0]!.high : -Infinity));
  }
  const found: Found[] = [];
  for (const [k, left] of edges.entries()) {
    const right = edges[k + 1] ?? Infinity, mine = rows.map((r) => ({ ...r, pieces: r.pieces.filter((p) => p.box[0] >= left && p.box[0] < right) })).filter((r) => r.pieces.length);
    const most = Math.max(...mine.flatMap((r) => r.pieces.filter(starts).map((p) => p.box[2])));
    let now: Found | null = null, last: Row | null = null;
    const has = (f: Found, test: (p: Piece) => boolean): boolean => f.pieces.some(test);
    for (const r of mine) {
      // A letter or two seen in the small picture of a thing.
      const side = now?.start?.box[0];
      if (side !== undefined && r.pieces.every((p) => p.box[2] < side && /^\p{L}{1,2}$/u.test(p.text))) continue;
      const s = r.pieces.find(starts), from: Piece | null | undefined = now?.start, first = r.pieces.find((p) => from && Math.abs(p.box[0] - from.box[0]) < p.high) ?? r.pieces[0]!, gap: number = last ? (r.y - last.y) / Math.max(1, median([...last.pieces, ...r.pieces].map((p) => p.high))) : 9;
      const above: Piece | undefined = last?.pieces.find((p) => Math.abs(p.box[0] - (s ?? first).box[0]) < p.high);
      // The first word would not have fitted on the line above: the name goes on.
      const goesOn = !!s && !!now && !!above && gap < 2 && now.pieces.includes(above) && above.box[2] + (s.words[0]!.box[2] - s.words[0]!.box[0]) + s.high > most - s.high && !moneyIn(above.text).length && above.text.length > 30;
      // "PLA+ Black, 1KG" under "SUNLU PLA+ Filament 1.75mm": which one of it was chosen.
      const chosen = !!s && !!now?.start && s !== now.start && gap < 4 && Math.abs(s.box[0] - now.start.box[0]) < s.high && !now.pieces.some((p) => moneyIn(p.text).length || rollsSaid(p.text) !== null) && isChoice(s.text, now.start.text);
      if (STOP.test(first.text) || HEAD_QTY.test(first.text)) now = null;
      else if (s && !goesOn && !chosen) { found.push((now = { rows: [], pieces: [], start: s })); }
      else if (!s && !(now && now.rows.length < 2) && r.pieces.some(branded)) found.push((now = { rows: [], pieces: [], start: r.pieces.find(branded)! }));
      else if (!s && r.pieces.some(coded) && (!now || has(now, coded))) {
        found.push((now = { rows: [], pieces: [], start: null }));
        // Its number and price can stand a little higher than its name.
        const up = last;
        if (up && gap < 1.2 && !STOP.test(up.pieces[0]!.text) && !found.some((f) => f.rows.includes(up))) { now.rows.push(up); now.pieces.push(...up.pieces); }
      } else if (now && !goesOn && !chosen && ends(now, r, gap)) now = null;
      else if (now?.start && gap > 2.6 && Math.abs(first.box[0] - now.start.box[0]) < first.high && /\p{L}{3}/u.test(first.text) && rollsSaid(first.text) === null && !LABEL.test(first.text) && now.rows.length > 1) now = null;
      if (now) { now.rows.push(r); now.pieces.push(...r.pieces); }
      last = r;
    }
  }

  for (const f of found) f.pieces = lostPoint(f.pieces);
  // 1, 2, 3 down the left side are places in the list, not rolls.
  const places = found.map((f) => (f.start ? f.pieces.find((p) => p !== f.start && /^\d{1,2}\.?$/.test(p.text) && p.box[2] <= f.start!.box[0]) : undefined));
  if (found.length > 1 && places.every((p, i) => !p || parseInt(p.text) === i + (parseInt(places.find(Boolean)?.text ?? '1') - places.findIndex(Boolean))) && places.filter(Boolean).length > 1) for (const [i, f] of found.entries()) f.pieces = f.pieces.filter((p) => p !== places[i]);
  const read = found.flatMap((f): (PictureRow & { prices: { text: string; n: number }[]; unit: boolean; /** Its price is of all its rolls. */ ofLine: boolean })[] => {
    const unsure: string[] = [], text = f.pieces.map((p) => p.text).join(' \n '), flat = ` ${norm(text)} `, head = nameOf((f.start?.text ?? '').replace(COUNT, ''), cat);
    // The brand can stand alone in the line above.
    const before = rows[rows.findIndex((r) => f.start && r.pieces.includes(f.start)) - 1]?.pieces.filter((p) => f.start && Math.abs(p.box[0] - f.start.box[0]) < 3 * p.high && names.brands.some((b) => norm(p.text).trim() === norm(b.vendor).trim()));
    const brand = names.brands.map((b) => ({ ...b, at: b.test.exec(norm([head, ...(before ?? []).map((p) => p.text)].join(' ')))?.index ?? -1 })).filter((b) => b.at >= 0).sort((a, b) => a.at - b.at)[0]?.vendor ?? names.brands.find((b) => b.test.test(flat))?.vendor;
    const codes = [...text.matchAll(/(?<![\d#.,$-])\d{5}(?![\d.-])/g)].flatMap((m) => names.byCode.get(m[0]) ?? []).filter((h) => !brand || h.f.vendor === brand);
    const same = names.products.filter((p) => p.test.test(norm(head)) && (!brand || p.f.vendor === brand)), long = same[0]?.name.length ?? 0, can = same.filter((p) => p.name.length === long);
    const pick = can.find((p) => p.f.vendor === 'Bambu Lab') ?? (new Set(can.map((p) => p.f.vendor)).size === 1 ? can[0] : undefined);
    let product = pick?.f, colour: FilamentColour | undefined;
    // The same name by a maker nobody here knows is not Bambu Lab's.
    const maker = brand ? '' : makerIn(head);
    if (maker) product = undefined;
    if (!product && !maker) {
      const said = norm(head).trim(), near = names.products.filter((p) => p.name.length > 7 && (brand ? p.f.vendor === brand : p.f.vendor === 'Bambu Lab') && apart(norm(p.name).trim(), said) === 1);
      if (near.length === 1) { product = near[0]!.f; unsure.push(`Its name was read as "${plainText(head).slice(0, 40)}".`); }
    }
    // "PolyTerra PLA" is not the maker's plain "PLA", and "PLA Pro" is not either: words beside the name that mean nothing else.
    if (pick && brand && !pick.name.includes(' ')) {
      const own = norm(head.split(/[,;(|/:]|\s-\s/)[0]!.replace(PLAIN, ' ')).replace(loose(pick.name), ' ').replace(loose(brand), ' ').replace(/ bambu(?= )/, ' ');
      const more = coloursOf(names, pick.f).reduce((s, c) => s.replace(c.test, ' '), own).replace(new RegExp(`(?<!\\p{L})(?:${pick.f.type}|x|\\d+|${QTY})(?![\\p{L}\\d])`, 'giu'), ' ').trim();
      if (/\p{L}{2}/u.test(more)) product = undefined;
    }
    /** Without the name of the filament, where a colour can stand as well ("PLA Silk Gold"). */
    const rest = product ? flat.replace(loose(rowOf(product, null).product), ' ') : flat;
    // A number and the name of its colour together are more than the name of the filament alone: its plus sign is easily lost.
    const twin = codes.find((h) => loose(h.c.name).test(rest) && (!product || h.f === product || norm(h.f.name).replace(/[ +]/g, '').includes(norm(rowOf(product, null).product).replace(/[ +]/g, '')) || h.f.type === product.type));
    if (twin) { if (product !== twin.f) { if (product || head) unsure.push(`Its name was read as "${plainText(head).slice(0, 40)}". The number ${twin.c.code} is ${twin.f.name}.`); product = twin.f; } colour = twin.c; }
    else if (product) {
      const labelled = f.pieces.find((p) => under(p, heads.colour)), hit = (labelled && coloursOf(names, product).find((c) => c.test.test(norm(labelled.text)))) ?? coloursOf(names, product).find((c) => c.test.test(rest));
      const code = codes.find((h) => h.f === product), near = hit ? null : nearly(rest, product.colours);
      if (hit) { colour = hit.c; if (code && code.c !== hit.c) unsure.push(`The number ${code.c.code} is ${code.c.name}, but the name says ${hit.c.name}.`); }
      else if (near && (!code || code.c === near.c)) { colour = near.c; if (!code) unsure.push(`The colour was read as "${near.said}".`); }
      else if (code) { colour = code.c; unsure.push(`The name of the colour could not be read. It is taken from the number ${code.c.code}.`); }
    }
    let item: Filament;
    if (product && colour) {
      item = rowOf(product, colour);
      const sibling = !twin && f.start?.words.some((w) => w.sure < 60 && /\+/.test(w.text)) ? names.products.find((p) => p.f.vendor === product.vendor && p.f !== product && p.name.replace(/ ?\+/g, '') === rowOf(product, null).product.replace(/ ?\+/g, '') && p.f.colours.some((c) => c.name === colour.name)) : undefined;
      if (sibling) unsure.push(`It could be ${sibling.f.name} too.`);
    } else {
      // Its own words, for what the catalogue does not have.
      const labelled = /(?:colou?r|couleur|farbe)\s*[:=]\s*([^,;|/\n]+)/iu.exec(text)?.[1] ?? f.pieces.find((p) => under(p, heads.colour))?.text, own = head.replace(PLAIN, ' ').split(/\s[-|/]\s|[,;(]/)[0]!;
      const vendor = brand ?? maker, name = plainText(own.replace(/\s+/g, ' ').trim()), bare = plainText(vendor ? name.replace(new RegExp(`^${vendor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'iu'), '') : name);
      const left = f.start?.box[0] ?? f.pieces[0]!.box[0], quoted = /["“”«„]([\p{L} ]{3,30})["“”»]/u.exec(text)?.[1];
      // "PolyTerra PLA Cotton White": a colour nobody here knows stands after the material.
      const after = product ? undefined : /^.*?(?:pla|petg?|tpu|abs|asa)\+?\s+((?:\p{L}+ ?){1,3})$/iu.exec(bare)?.[1];
      const known = (t: string): string | undefined => names.colours.find((c) => c.test.test(` ${norm(t)} `))?.name;
      const word = labelled ?? quoted ?? known(flat.replace(norm(bare), ' ')) ?? known(after ?? '') ?? f.pieces.find((p) => p !== f.start && Math.abs(p.box[0] - left) < 3 * p.high && /^\p{L}[\p{L}' -]{2,30}$/u.test(p.text) && !LABEL.test(p.text) && !p.text.replace(PLAIN, '').match(/^\W*$/) && !(before ?? []).includes(p))?.text ?? after ?? '';
      const shade = plainText(word.replace(/\s*\(?\d{5}\)?.*$/u, '').trim()), only = shade && !product ? plainText(bare.replace(new RegExp(`["“«„ ]*${shade.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["”» ]*$`, 'iu'), '')) || bare : bare;
      item = { ...(product ? rowOf(product, null) : { ...NEW_FILAMENT, more: {}, brand: vendor, product: only, material: materialIn(head || text, cat) ?? '' }), colour: shade, hex: [] };
      unsure.push(product ? `${product.name} is in the catalogue, but not in this colour. Check the colour.` : 'Not in the catalogue. Check the brand, the name and the colour.');
    }
    // Rolls: said in words, under the word "Qty", or a small number that stands alone.
    const box = span(f.pieces.map((p) => p.box)), alone = f.pieces.filter((p) => /^[\dIl|]{1,2}$/.test(p.text) && p !== f.start), inColumn = alone.find((p) => under(p, heads.rolls));
    const told = f.pieces.map((p) => ({ p, n: rollsSaid(p.text) })).find((x) => x.n !== null) ?? (inColumn && { p: inColumn, n: Number(inColumn.text.replace(/[Il|]/g, '1')) || null }) ?? (!heads.rolls && alone.length === 1 && /^\d+$/.test(alone[0]!.text) ? { p: alone[0]!, n: Number(alone[0]!.text) || null } : undefined);
    if (told?.n) item.rolls = Math.min(told.n, ROLLS_MAX);
    // The lines of two things taken for one: nothing of it is sure.
    const counts = new Set(f.pieces.map((p) => rollsSaid(p.text)).filter((n) => n !== null)), colours = new Set(codes.map((h) => h.c.code));
    if (counts.size > 1) unsure.push(`Two numbers of rolls stand beside it: ${[...counts].join(' and ')}. It could be two filaments.`);
    else if (colours.size > 1) unsure.push(`Two numbers of colours stand beside it: ${[...colours].join(' and ')}. It could be two filaments.`);
    // The price of one roll beside the price of all of them says it too.
    const costs = [...new Set(f.pieces.flatMap((p) => moneyIn(p.text).map((m) => m.n)))].sort((a, b) => a - b), times = costs.length === 2 ? costs[1]! / costs[0]! : f.pieces.filter((p) => moneyIn(p.text).length).length === 2 && costs.length === 1 ? 1 : 0;
    const byPrice = !told?.n && times > 0 && times <= ROLLS_MAX && Math.abs(times - Math.round(times)) < 0.002 ? Math.round(times) : 0;
    if (byPrice) item.rolls = byPrice;
    const weak = told?.n && Math.min(...told.p.words.filter((w) => /[\dIl|]/.test(w.text)).map((w) => w.sure)) < 60;
    if (weak) unsure.push('The number of rolls is not clear.');
    const weight = weightIn(text);
    // No weight on the picture: the usual full roll, as in most shops. A weight that is there and cannot be read stays 0, and a roll of 0 g cannot be added.
    if (weight) { item.grams = weight.grams; if (weight.unsure) unsure.push(weight.unsure); }
    else if (WEIGHT_SAID.test(text)) { item.grams = 0; unsure.push('Its weight could not be read. Open the row and enter the grams of a full roll.'); }
    const priced = f.pieces.flatMap((p) => moneyIn(p.text).map((m) => ({ ...m, unit: priceUnder(p, heads.unit) || FOR_ONE.test(p.text), line: priceUnder(p, heads.line) || FOR_ALL.test(p.text) }))), unit = priced.find((m) => m.unit) ?? priced.find((m) => item.rolls > 1 && priced.some((o) => Math.abs(o.n - m.n * item.rolls) < 0.02));
    const at = f.start ?? f.pieces[0]!, high = at.high, h = heads.rolls, middleOf = (p: Piece): number => (p.box[0] + p.box[2]) / 2;
    // How the row falls is best seen from its own two ends.
    const own = f.rows[0]!.pieces, a = own[0]!, z = own.at(-1)!, slope = middleOf(z) - middleOf(a) > 10 * high ? (z.mid - a.mid) / (middleOf(z) - middleOf(a)) : at.slope, y = h ? at.mid + slope * (middleOf(h) - middleOf(at)) : 0;
    return [{ item, unsure, asks: [], box, prices: unit ? [unit] : priced, unit: !!unit, ofLine: !unit && priced.length > 0 && priced.every((m) => m.line), ...(!told?.n && !byPrice && { rollsAt: h ? [h.box[0] - high, y - 1.1 * high, endOf(h) - 0.5 * high, y + 1.1 * high] as Box : null }) }];
  });

  // The price of one roll, or of all of them: the sum on the picture tells.
  const sums = moneyIn(whole).map((m) => m.n), one = (r: (typeof read)[number]): number => Math.min(...r.prices.map((p) => p.n)), priced = read.filter((r) => r.prices.length);
  // A row's own price is no sum: with one filament on the picture it would always be found.
  for (const p of read.flatMap((r) => r.prices)) { const i = sums.findIndex((n) => n === p.n); if (i >= 0) sums.splice(i, 1); }
  const isSum = (n: number): boolean => sums.some((s) => Math.abs(s - n) < 0.02), lineTotals = isSum(priced.reduce((n, r) => n + one(r), 0)), eachPrices = isSum(priced.reduce((n, r) => n + one(r) * r.item.rolls, 0));
  const bought = dayIn(whole), shop = shopIn(rows), order = orderIn(rows);
  const out: PictureRow[] = [];
  for (const { prices, unit, ofLine, ...r } of read) {
    const p = prices.reduce<{ text: string; n: number } | null>((a, b) => (a && a.n <= b.n ? a : b), null);
    if (p) {
      // The same filament in another colour costs as much for one roll.
      const alike = !unit && r.item.rolls > 1 && !eachPrices && read.some((o) => o.item !== r.item && o.item.product === r.item.product && o.item.brand === r.item.brand && o.item.rolls === 1 && o.prices.some((q) => Math.abs(q.n * r.item.rolls - p.n) < 0.02));
      // With single rolls only, both sums are the same and tell nothing: it is open again when the number of rolls is put right.
      const each = unit || (eachPrices && (r.item.rolls > 1 || !lineTotals)), paid = each ? {} : ofLine || (lineTotals && !eachPrices) || alike ? { total: p.text } : { cost: p.text };
      r.item.price = each ? p.text : r.rollsAt === undefined ? priceOf(paid, r.item.rolls) : '';
      Object.assign(r, paid);
    }
    // Beside others that have one: the line was not read well, and then its number of rolls may be wrong too.
    else if (priced.length) r.unsure.push('No price could be read beside it. Check the number of rolls too.');
    out.push({ ...r, item: { ...r.item, bought, shop } });
  }
  return { rows: out, bought, shop, order };
}
