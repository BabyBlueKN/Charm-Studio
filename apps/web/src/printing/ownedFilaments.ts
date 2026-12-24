/**
 * The filaments someone has at home (W-23a): a list kept in this browser, never in a project or a
 * settings file. It is read from typed or pasted text, for example a Bambu Lab order, or from a
 * saved list. `ownedProducts` narrows the catalogue to it, so every picker can switch to it.
 */
import { create } from 'zustand';
import type { FilamentColour, FilamentProduct } from '@charm-studio/catalog';
import { later, UNTIMED } from '@charm-studio/persistence';
import { joinRolls, rollKey, type Roll, type Rolls } from '../state/joinLists';
import { OWNED_FILE_FORMAT, OWNED_MAX, ROLLS_MAX } from './ownedLimits';

export { OWNED_FILE_FORMAT, OWNED_MAX, ROLLS_MAX };
export interface OwnedFilament { productId: string; colour: string; rolls: number }

export const OWNED_KEY = 'charm-studio:my-filaments';
/** When each of them last changed and what was removed, to have the same list on the phone and the computer. The list itself says what there is. */
export const OWNED_TIMES_KEY = 'charm-studio:my-filaments-times';
/** Where the Splitter kept its own list on 2026-12-17, before there was one for the whole app. */
const OLD_KEY = 'charm-studio:my-spools';
const VERSION = 1;

const same = (a: Pick<OwnedFilament, 'productId' | 'colour'>, b: Pick<OwnedFilament, 'productId' | 'colour'>) => a.productId === b.productId && a.colour === b.colour;

function entries(x: unknown): OwnedFilament[] {
  if (!Array.isArray(x)) return [];
  const out: OwnedFilament[] = [];
  for (const e of x as Partial<OwnedFilament>[]) {
    if (typeof e?.productId !== 'string' || typeof e.colour !== 'string') continue;
    const rolls = Number.isInteger(e.rolls) ? Math.min(Math.max(e.rolls!, 1), ROLLS_MAX) : 1;
    const item = { productId: e.productId, colour: e.colour, rolls };
    if (!out.some((o) => same(o, item)) && out.length < OWNED_MAX) out.push(item);
  }
  return out;
}

/** Read the stored list; anything broken is dropped. */
export function parseOwned(raw: string | null): OwnedFilament[] {
  try {
    return entries(JSON.parse(raw ?? '[]'));
  } catch {
    return [];
  }
}

/** The list with one colour's number of rolls changed; 0 takes it off. */
export function withRolls(list: readonly OwnedFilament[], productId: string, colour: string, rolls: number): OwnedFilament[] {
  const item = { productId, colour, rolls: Math.min(Math.round(rolls), ROLLS_MAX) };
  if (!(item.rolls >= 1)) return list.filter((o) => !same(o, item));
  return list.some((o) => same(o, item)) ? list.map((o) => (same(o, item) ? item : o)) : [...list, item];
}

/** The catalogue narrowed to the list: its products, each with only the colours on it. */
export function ownedProducts(all: readonly FilamentProduct[], owned: readonly OwnedFilament[]): FilamentProduct[] {
  const have = new Map<string, Set<string>>();
  for (const o of owned) have.set(o.productId, (have.get(o.productId) ?? new Set()).add(o.colour));
  return all.flatMap((f) => {
    const colours = f.colours.filter((c) => have.get(f.id)?.has(c.name));
    return colours.length ? [{ ...f, colours }] : [];
  });
}

// ---------------------------------------------------------------- reading a list

/** Small letters, no accents, and only letters, digits, "+" and dots inside numbers; everything else is a space. */
const norm = (s: string) => ` ${s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/×/g, 'x').replace(/[^\p{L}\p{N}+.]+/gu, ' ').replace(/(?<!\d)\.|\.(?!\d)/g, ' ').replace(/\bgrey\b/g, 'gray').replace(/\s+/g, ' ').trim()} `;

/** Amounts that are never a number of rolls: money, discounts, weights and the filament's width. */
const plainOf = (s: string) => s
  .replace(/[$€£¥]\s?\d[\d.,]*|\d[\d.,]*\s?(?:[$€£¥%](?!\s?\d)|(?:eur|usd|gbp|jpy|cad|aud|chf|cny)\b)|(?<![\d.,])\d+[.,]\d{2}(?![\d\p{L}]|[.,]\d)/giu, ' ')
  .replace(/(?<![\d.,])\d+(?:[.,]\d+)?\s?(?:kg|g|mm|cm|lbs?|°\s?c)(?![\p{L}\d])/giu, ' ');

/** The number of rolls named in the words around one filament; null when they name none. */
function rollsIn(words: string): number | null {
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
function makeIndex(all: readonly FilamentProduct[]) {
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
function named(line: string, { products }: ReturnType<typeof makeIndex>): Hit[] {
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

/** The list as the text of a file; names are there for people to read. */
export function ownedFileText(list: readonly OwnedFilament[], all: readonly FilamentProduct[]): string {
  const filaments = list.map((o) => ({ name: all.find((f) => f.id === o.productId)?.name ?? '', ...o }));
  return `${JSON.stringify({ format: OWNED_FILE_FORMAT, version: VERSION, filaments }, null, 2)}\n`;
}

// ---------------------------------------------------------------- the list in use

function read(): OwnedFilament[] {
  try {
    return parseOwned(localStorage.getItem(OWNED_KEY) ?? localStorage.getItem(OLD_KEY));
  } catch {
    return []; // storage is off in this browser
  }
}

export const useOwned = create<{ list: OwnedFilament[]; /** The switch: null follows the list (mine when there is one). */ mine: boolean | null }>(() => ({ list: read(), mine: null }));

interface Times { /** The list has been joined with that of the other device. */ joined: boolean; at: Record<string, number>; removed: Record<string, number> }
function readTimes(): Times {
  try {
    const t = JSON.parse(localStorage.getItem(OWNED_TIMES_KEY) ?? 'null') as Partial<Times> | null;
    const numbers = (v: unknown) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([, n]) => Number.isInteger(n))) as Record<string, number>;
    return { joined: t?.joined === true, at: numbers(t?.at), removed: numbers(t?.removed) };
  } catch {
    return { joined: false, at: {}, removed: {} };
  }
}

/** The last change could not be stored, so what is here is the newer one: these times and the list in use. */
let unsaved: Times | null = null;
const inUse = (): { list: OwnedFilament[]; times: Times } => (unsaved ? { list: useOwned.getState().list, times: unsaved } : { list: read(), times: readTimes() });
function store(list: OwnedFilament[], times: Times): boolean {
  try {
    // The times first: alone they change nothing, but a list without them would forget what was removed.
    localStorage.setItem(OWNED_TIMES_KEY, JSON.stringify(times));
    localStorage.setItem(OWNED_KEY, JSON.stringify(list));
    unsaved = null;
  } catch {
    unsaved = times;
  }
  return !unsaved;
}

/** The same list on the phone and the computer (sharedLists.ts), when that is on. */
export const ownedOutside = { changed: (): void => undefined };

/** Change the list, starting from what is stored: another window may have changed it. Returns false when it could not be kept. */
export function changeOwned(change: (list: readonly OwnedFilament[]) => OwnedFilament[]): boolean {
  const { list: was, times } = inUse(), list = change(was);
  const before = new Map(was.map((o) => [rollKey(o), o.rolls])), at: Times['at'] = {}, removed = { ...times.removed };
  for (const o of list) {
    const k = rollKey(o), same = before.get(k) === o.rolls;
    if (!same) at[k] = later(Math.max(times.at[k] ?? 0, removed[k] ?? 0));
    else if (times.at[k]) at[k] = times.at[k];
    before.delete(k);
    delete removed[k];
  }
  // Until the first joining a removal is not noted: that one keeps everything.
  if (times.joined) for (const k of before.keys()) removed[k] = later(times.at[k]);
  useOwned.setState({ list });
  const kept = store(list, { joined: times.joined, at, removed });
  ownedOutside.changed();
  return kept;
}

/** The list with its times, and what was removed. */
export function ownedRolls(): Rolls {
  const { list, times } = inUse(), have = new Set(list.map(rollKey));
  const gone = Object.entries(times.removed).filter(([k]) => !have.has(k)).map(([k, at]): Roll => { const cut = k.indexOf('\n'); return { productId: k.slice(0, cut), colour: k.slice(cut + 1), rolls: 0, at }; });
  return joinRolls(list.map((o) => ({ ...o, at: times.at[rollKey(o)] ?? UNTIMED })), gone);
}

/** Join what the other device has into the list. Returns the list as it is then. */
export function takeOwned(there: Rolls): Rolls {
  const joined = joinRolls(ownedRolls().values(), there.values()), { list: was } = inUse(), list: OwnedFilament[] = [], times: Times = { joined: true, at: {}, removed: {} };
  for (const [k, { at, ...o }] of joined) {
    times[o.rolls ? 'at' : 'removed'][k] = at;
    if (o.rolls) list.push(o);
  }
  // A list that is the same stays the same one, so nothing that shows it starts anew.
  if (JSON.stringify(list) !== JSON.stringify(was)) useOwned.setState({ list });
  store(list, times);
  return joined;
}

/** Put what was read on the list: an order adds its rolls, a saved list sets them. */
export const withRead = (list: readonly OwnedFilament[], r: ReadList): OwnedFilament[] =>
  r.found.reduce((all, o) => withRolls(all, o.productId, o.colour, o.rolls + (r.saved ? 0 : all.find((x) => same(x, o))?.rolls ?? 0)), [...list]);

if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === OWNED_KEY || e.key === null) { unsaved = null; useOwned.setState({ list: read() }); } });
