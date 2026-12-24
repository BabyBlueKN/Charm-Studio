/**
 * Filaments named in a text (W-23a): a pasted order, one filament on each line, or a list that was saved before. Only what the
 * catalogue has is found; every other line that names a filament is told.
 */
import type { FilamentColour, FilamentProduct } from '@charm-studio/catalog';
import { entries, same, type OwnedFilament } from './ownedList';
import { OWNED_FILE_FORMAT, OWNED_MAX, ROLLS_MAX } from './ownedLimits';

/** Small letters, no accents, and only letters, digits, "+" and dots inside numbers; everything else is a space. */
export const norm = (s: string) => ` ${s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/×/g, 'x').replace(/[^\p{L}\p{N}+.]+/gu, ' ').replace(/(?<!\d)\.|\.(?!\d)/g, ' ').replace(/\bgrey\b/g, 'gray').replace(/\s+/g, ' ').trim()} `;

/** Amounts that are never a number of rolls: money, discounts, weights and the filament's width. */
const plainOf = (s: string) => s
  .replace(/[$€£¥]\s?\d[\d.,]*|\d[\d.,]*\s?(?:[$€£¥%](?!\s?\d)|(?:eur|usd|gbp|jpy|cad|aud|chf|cny)\b)|(?<![\d.,])\d+[.,]\d{2}(?![\d\p{L}]|[.,]\d)/giu, ' ')
  .replace(/(?<![\d.,])\d+(?:[.,]\d+)?\s?(?:kg|g|mm|cm|lbs?|°\s?c)(?![\p{L}\d])/giu, ' ');

/** The number of rolls named in the words around one filament; null when they name none. */
export function rollsIn(words: string): number | null {
  const m = /(?<![\d.])(\d{1,2}) ?x(?![\p{L}])/u.exec(words) ?? /(?<![\p{L}\d])x ?(\d{1,2})(?![\d.])/u.exec(words) ?? /(?<![\d.])(\d{1,2}) (?:rolls?|spools?)(?![\p{L}])/u.exec(words) ?? /(?:qty|quantity) (\d{1,2})(?![\d.])/.exec(words);
  if (m) return Math.max(1, Number(m[1]));
  const alone = words.match(/(?<=^| )\d{1,2}(?= |$)/g) ?? [];
  return alone.length === 1 && Number(alone[0]) ? Number(alone[0]) : null;
}

/** In an order the number stands on a line of its own, shortly after the filament. */
function rollsBelow(lines: readonly string[], at: number, taken: (i: number) => boolean): number | null {
  let seen = 0;
  for (let i = at + 1; i < lines.length && seen < 4; i++) {
    const line = norm(plainOf(lines[i]!)).trim();
    if (!lines[i]!.trim()) continue;
    if (taken(i)) return null;
    const m = /^(?:qty |quantity |x ?)?(\d{1,2})(?: ?x| rolls?| spools?)?$/.exec(line);
    if (m && Number(m[1])) return Number(m[1]);
    seen++;
  }
  return null;
}

/** Words that may stand beside a product and its colour without meaning another one. */
const BESIDE = new Set('x qty quantity roll rolls spool spools filament filaments refill with without and und of the in color colour variant sku a 1.75 2.85'.split(' '));
const MATERIAL = /\b(?:pla|petg?|tpu|abs|asa|pa\d*|pc|pva|hips)\b/;
const LINE_MAX = 400;
/** Far longer than any order; keeps a wrong file from stopping the page. */
export const LIST_MAX = 200_000;

export interface ReadList {
  found: OwnedFilament[];
  /** Lines that name something the catalogue does not have. */
  unknown: string[];
  /** From a saved list: its numbers are the stock, not more rolls. */
  saved?: true;
}

interface Hit { f: FilamentProduct; c: FilamentColour; rolls: number | null }

const indexes = new WeakMap<readonly FilamentProduct[], ReturnType<typeof makeIndex>>();
export function makeIndex(all: readonly FilamentProduct[]) {
  const byCode = new Map<string, { f: FilamentProduct; c: FilamentColour }>();
  for (const f of all) for (const c of f.colours) if (/^\d{5}$/.test(c.code) && !byCode.has(c.code)) byCode.set(c.code, { f, c });
  const products = all.map((f) => ({
    f,
    names: [...new Set([norm(f.name), norm(f.name.replace(/^Bambu /, ''))])],
    vendor: new Set(norm(f.vendor).trim().split(' ')),
    colours: f.colours.map((c) => ({ c, name: norm(c.name) })).sort((a, b) => b.name.length - a.name.length),
  }));
  return { byCode, products };
}

/** The filaments a line names in words: one product and its colours, with nothing left that could mean another one. */
export function named(line: string, { products }: ReturnType<typeof makeIndex>): Hit[] {
  const words = norm(plainOf(line));
  const asWritten = norm(line);
  const options = products.flatMap((p) => { const name = p.names.find((n) => words.includes(n) || asWritten.includes(n)); return name ? [{ p, name }] : []; }).sort((a, b) => b.name.length - a.name.length);
  // As written second: a few colours have a percentage in their name.
  for (const { p, name } of options) for (const from of words === asWritten ? [words] : [words, asWritten]) {
    if (!from.includes(name)) continue;
    let rest = from.replace(name, ' ');
    const got: FilamentColour[] = [];
    // Longest names first, so "Baby Blue" is not read as "Blue". Letters of a private alphabet mark the places.
    for (const { c, name: colour } of p.colours) if (rest.includes(colour)) { rest = rest.replace(colour, ` #${got.length}# `); got.push(p.colours.find((x) => x.name === colour && line.toLowerCase().includes(x.c.name.toLowerCase()))?.c ?? c); }
    if (!got.length) continue;
    const left = rest.split(/[ #]+/).filter((w) => w && !/^\d+$|^x\d+$|^\d+x$/.test(w) && !BESIDE.has(w) && !p.vendor.has(w));
    if (left.length) continue;
    if (got.length === 1) return [{ f: p.f, c: got[0]!, rolls: rollsIn(rest.replace('#0#', '/').replace(/(?<!\d)\d{5}(?!\d)/g, ' ').trim()) }];
    return got.map((c, k) => ({ f: p.f, c, rolls: rollsIn(rest.split(`#${k}#`)[1]!.split('#')[0]!.trim()), at: rest.indexOf(`#${k}#`) })).sort((a, b) => a.at - b.at).map(({ f, c, rolls }) => ({ f, c, rolls }));
  }
  return [];
}

/**
 * Filaments named in a text. Bambu Lab's five-digit colour codes count in brackets, as in its
 * orders, or beside the name of their colour: an order also holds post codes and prices. Other
 * lines must name a product and its colours and nothing else.
 */
export function readList(text: string, all: readonly FilamentProduct[]): ReadList {
  const found: OwnedFilament[] = [];
  const unknown: string[] = [];
  const add = (f: FilamentProduct, c: FilamentColour, rolls: number) => {
    const o = found.find((x) => same(x, { productId: f.id, colour: c.name }));
    if (o) o.rolls = Math.min(o.rolls + rolls, ROLLS_MAX);
    else if (found.length < OWNED_MAX) found.push({ productId: f.id, colour: c.name, rolls: Math.min(rolls, ROLLS_MAX) });
  };

  const saved = /^\uFEFF?\s*\{/.test(text) ? savedList(text) : null;
  if (saved) {
    for (const o of saved) {
      const f = all.find((x) => x.id === o.productId);
      const c = f?.colours.find((x) => x.name === o.colour);
      if (f && c) add(f, c, o.rolls);
      else unknown.push(o.colour);
    }
    return { found, unknown, saved: true };
  }

  let index = indexes.get(all);
  if (!index) indexes.set(all, (index = makeIndex(all)));
  const { byCode } = index;
  const lines = text.slice(0, LIST_MAX).split(/\r\n|\r|\n/);
  const bad = new Set<number>();
  const coded = lines.map((line, i): Hit[] => {
    if (line.length > LINE_MAX) return [];
    const words = norm(line);
    const codes = [...line.matchAll(/(?<![\d#.,-])\d{5}(?![\d.-])/g)].flatMap((m) => {
      const bracket = line[m.index - 1] === '(' && line[m.index + 5] === ')';
      const hit = byCode.get(m[0]);
      if (!hit) { if (bracket && (/\bvariant\b|kg\b/i.test(line) || MATERIAL.test(words))) bad.add(i); return []; }
      return words.includes(norm(hit.c.name)) && (bracket || MATERIAL.test(words)) ? [{ at: m.index, ...hit }] : [];
    });
    return codes.map((h, k) => {
      const after = norm(plainOf(line.slice(h.at + 5, codes[k + 1]?.at)));
      const before = k ? '' : norm(plainOf(line.slice(0, h.at)));
      return { f: h.f, c: h.c, rolls: rollsIn(after.trim()) ?? (/ x ?\d| \d{1,2} ?x /.test(before) ? rollsIn(before.trim()) : null) };
    });
  });
  const order = coded.some((h) => h.length) || bad.size > 0;
  const spoken = lines.map((line, i): Hit[] => (coded[i]!.length || bad.has(i) || line.length > LINE_MAX || !/\p{L}/u.test(line) ? [] : named(line, index)));

  for (let i = 0; i < lines.length; i++) {
    const hits = coded[i]!.length ? coded[i]! : spoken[i]!;
    for (const h of hits) {
      // An order names the filament as a title and again with its code: that is one filament.
      if (hits === spoken[i]) {
        const again = [1, 2, 3].flatMap((k) => coded[i + k] ?? []).find((x) => x.f === h.f && x.c === h.c);
        if (again) { again.rolls ??= h.rolls; continue; }
      }
      add(h.f, h.c, h.rolls ?? (hits.length === 1 ? rollsBelow(lines, i, (k) => coded[k]!.length > 0 || spoken[k]!.length > 0 || bad.has(k)) : null) ?? 1);
    }
    if (hits.length) continue;
    const line = lines[i]!.trim();
    if (bad.has(i)) unknown.push(line);
    else if (/\p{L}/u.test(line)) {
      // In an order only lines that name a material, and more than a product, are worth a word.
      const words = norm(plainOf(line));
      const title = index.products.some((p) => p.names.some((n) => words.includes(n) && words.replace(n, ' ').split(' ').every((w) => !w || /^\d+$/.test(w) || BESIDE.has(w) || p.vendor.has(w))));
      if (!order || (MATERIAL.test(words) && !title && !/^\s*sku\b/i.test(line))) unknown.push(line.slice(0, LINE_MAX));
    }
  }
  return { found, unknown };
}

function savedList(text: string): OwnedFilament[] | null {
  try {
    const file = JSON.parse(text.replace(/^\uFEFF/, '')) as { format?: unknown; filaments?: unknown };
    return file.format === OWNED_FILE_FORMAT ? entries(file.filaments) : null;
  } catch {
    return null;
  }
}
