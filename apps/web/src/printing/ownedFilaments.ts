/**
 * The filaments someone has at home (W-23a): a list kept in this browser, never in a project or a
 * settings file. It is read from typed or pasted text, for example a Bambu Lab order, or from a
 * saved list. `ownedProducts` narrows the catalogue to it, so every picker can switch to it.
 */
import { create } from 'zustand';
import type { FilamentColour, FilamentProduct } from '@charm-studio/catalog';

export interface OwnedFilament { productId: string; colour: string; rolls: number }

export const OWNED_KEY = 'charm-studio:my-filaments';
export const OWNED_FILE_FORMAT = 'charm-studio-filaments';
export const OWNED_MAX = 2000;
export const ROLLS_MAX = 99;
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

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const WORD = /[\p{L}\p{N}+]/u;
/** The phrase stands in the text as whole words; "PLA Tough" is not in "PLA Tough+". */
function holds(text: string, phrase: string): boolean {
  if (!phrase) return false;
  for (let i = text.indexOf(phrase); i >= 0; i = text.indexOf(phrase, i + 1)) if (!WORD.test(text[i - 1] ?? ' ') && !WORD.test(text[i + phrase.length] ?? ' ')) return true;
  return false;
}

/** "x2", "2 rolls", "Qty 2", or the number after the weight in an order. */
function rollsIn(text: string): number {
  const m = /(?:^|\s)[x×]\s?(\d{1,2})(?!\d)/i.exec(text) ?? /(?:^|\s)(\d{1,2})\s?(?:[x×]|rolls?|spools?)(?=\s|$)/i.exec(text) ?? /\b(?:qty|quantity)\W{0,3}(\d{1,2})(?!\d)/i.exec(text) ?? /\b1\s?kg\s+(\d{1,2})(?![\d.,])/i.exec(text);
  return Math.max(1, Number(m?.[1] ?? 1));
}

export interface ReadList { found: OwnedFilament[]; unknown: string[] }

/**
 * Filaments named in a text: Bambu Lab's five-digit colour codes anywhere in it (an order), and
 * lines that name a product and one of its colours. `unknown` are the lines that name something
 * the catalogue does not have.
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
    return { found, unknown };
  }

  const byCode = new Map<string, { f: FilamentProduct; c: FilamentColour }>();
  for (const f of all) for (const c of f.colours) if (/^\d{5}$/.test(c.code) && !byCode.has(c.code)) byCode.set(c.code, { f, c });
  const codes = [...text.matchAll(/(?<![\d#.-])\d{5}(?![\d.-])/g)].filter((m) => byCode.has(m[0]) || (text[m.index - 1] === '(' && text[m.index + 5] === ')'));
  const taken = new Set<string>();
  codes.forEach((m, i) => {
    const hit = byCode.get(m[0]);
    const line = text.slice(text.lastIndexOf('\n', m.index) + 1).split('\n', 1)[0]!;
    taken.add(line);
    if (hit) add(hit.f, hit.c, rollsIn(`${line.slice(0, line.indexOf(m[0]))} ${text.slice(m.index + 5, codes[i + 1]?.index)}`));
    else unknown.push(line.trim());
  });

  const products = all.map((f) => ({ f, names: [fold(f.name), fold(f.name.replace(/^Bambu /, ''))] }));
  for (const raw of text.split(/\r?\n/)) {
    const line = fold(raw);
    if (!line || [...taken].some((t) => t.trim() === raw.trim())) continue;
    let best: { f: FilamentProduct; c: FilamentColour; n: number } | null = null;
    for (const { f, names } of products) {
      const name = names.find((n) => holds(line, n));
      if (!name) continue;
      const rest = line.replace(name, ' ');
      for (const c of f.colours) {
        const n = name.length * 1000 + c.name.length;
        if (holds(rest, fold(c.name)) && n > (best?.n ?? 0)) best = { f, c, n };
      }
    }
    if (best) add(best.f, best.c, rollsIn(raw));
    // An order has many lines that name nothing; only a plain list is checked line by line.
    else if (!codes.length) unknown.push(raw.trim());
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
    return parseOwned(localStorage.getItem(OWNED_KEY));
  } catch {
    return []; // storage is off in this browser
  }
}

export const useOwned = create<{ list: OwnedFilament[]; /** The switch: null follows the list (mine when there is one). */ mine: boolean | null }>(() => ({ list: read(), mine: null }));

/** Change the list, starting from what is stored: another window may have changed it. Returns false when it could not be kept. */
export function changeOwned(change: (list: readonly OwnedFilament[]) => OwnedFilament[]): boolean {
  const kept = read();
  const list = change(kept.length ? kept : useOwned.getState().list);
  useOwned.setState({ list });
  try {
    localStorage.setItem(OWNED_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === OWNED_KEY || e.key === null) useOwned.setState({ list: read() }); });
