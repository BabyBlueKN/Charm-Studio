/**
 * One kind of thing in the Inventory as a CSV file and as a list that several devices change (W-71, docs/design/INVENTORY.md). A new kind
 * is a `Kind`: its columns and what makes two rows the same thing. Pure; used by the app and by the folder on the computer.
 *
 * The file is what people see and change. When each row last changed, and what was removed, stands beside it: those times let the phone and
 * the computer become the same. The rule for each row on its own: the later change counts, and a removal is a change like any other.
 */
import { later, TIME_MAX } from '@charm-studio/persistence';
import { csvLine, csvText, parseCsv, unguard, wouldRun, type Csv, type CsvRow } from './csv';

export type More = Record<string, string>;
/** `more`: the columns this kind does not know, by their names. */
export type Item = object & { more: More };
/** What stands in a cell, or why it cannot be read, in words. */
export type Read<V> = { value: V } | { why: string };
export interface Column<T, V = unknown> {
  id: keyof T & string;
  /** At the top of the column. */
  name: string;
  /** Other names people give it, in small letters. */
  also: readonly string[];
  read(cell: string): Read<V>;
  write(value: V): string;
  /** Whether something another device sent can be it. */
  fits: (value: unknown) => boolean;
}
export interface Kind<T extends Item> {
  id: string;
  /** The name of its file. */
  file: string;
  columns: readonly Column<T>[];
  /** What makes two rows the same thing, without line breaks; empty when the row says nothing. */
  keyOf: (item: T) => string;
  most: number;
  /** Two changes at the same time: which counts. Above 0: `a`. */
  prefer: (a: T, b: T) => number;
}

/** `item` null: removed. */
export interface Entry<T> { key: string; at: number; item: T | null }
export type Entries<T> = ReadonlyMap<string, Entry<T>>;
export const live = <T>(all: Entries<T>): (Entry<T> & { item: T })[] => [...all.values()].filter((e): e is Entry<T> & { item: T } => e.item !== null);

/** So many removals are remembered, the latest ones. */
export const GONE_MAX = 5000;
export const MORE_MAX = 20;
export const TEXT_MAX = 200;
export const NOTE_MAX = 1000;
/** A file with more cells to a line than this is something else. */
const COLUMNS_MAX = 60;

/** Cut at most in front of half a sign. */
const cut = (s: string, max: number): string => s.slice(0, max).replace(/[\ud800-\udbff]$/, '');
/** Read again it stays the same, also when it was cut behind a space. */
export const plainText = (s: string, max = TEXT_MAX): string => cut(s.replace(/[\p{Cc}\p{Cs}\s]+/gu, ' ').trim(), max).trimEnd();
const isMore = (v: unknown): v is More => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const all = Object.entries(v);
  return all.length <= MORE_MAX && all.every(([k, s]) => !(k in {}) && k.length > 0 && k === plainText(k) && typeof s === 'string' && s.length <= NOTE_MAX && !/[\p{Cs}\0]/u.test(s));
};

// ---------------------------------------------------------------- joining

/** In a fixed order, to compare. */
function words<T extends Item>(kind: Kind<T>, item: T): string {
  return JSON.stringify([kind.columns.map((c) => item[c.id]), Object.entries(item.more).filter(([, v]) => v).sort(([a], [b]) => (a < b ? -1 : 1))]);
}
export const sameItem = <T extends Item>(kind: Kind<T>, a: T | null, b: T | null): boolean => (a && b ? words(kind, a) === words(kind, b) : a === b);

function beats<T extends Item>(kind: Kind<T>, a: Entry<T>, b: Entry<T> | undefined): boolean {
  if (!b || a.at !== b.at) return !b || a.at > b.at;
  if (!a.item || !b.item) return !!a.item && !b.item;
  return (kind.prefer(a.item, b.item) || (words(kind, a.item) > words(kind, b.item) ? 1 : 0)) > 0;
}

/** Removals beyond what is remembered: the oldest. */
const forgotten = <T>(gone: Entry<T>[]): Entry<T>[] => (gone.length > GONE_MAX ? gone.sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : 1)).slice(GONE_MAX) : []);
export function join<T extends Item>(kind: Kind<T>, ...lists: Iterable<Entry<T>>[]): Entries<T> {
  const all = new Map<string, Entry<T>>();
  for (const list of lists) for (const e of list) if (beats(kind, e, all.get(e.key))) all.set(e.key, e);
  for (const e of forgotten([...all.values()].filter((g) => !g.item))) all.delete(e.key);
  return all;
}
/** What of `mine` the other list does not have yet. */
export const newer = <T extends Item>(kind: Kind<T>, mine: Entries<T>, there: Entries<T>): Entry<T>[] => [...mine.values()].filter((e) => beats(kind, e, there.get(e.key)));

/** A second row of the same thing has a number behind its key. */
const baseOf = (key: string): string => key.split('\n')[0]!;
export function freeKey(base: string, taken: { has(key: string): boolean }): string {
  for (let n = 1; ; n++) {
    const key = n === 1 ? base : `${base}\n${n}`;
    if (!taken.has(key)) return key;
  }
}

// ---------------------------------------------------------------- between devices, and beside the file

const FORMAT = 'charm-studio-inventory';
export interface Sent<T> { format: string; version: 1; kind: string; rows: { key: string; at: number; item: T }[]; removed: { key: string; at: number }[] }
export function toSend<T extends Item>(kind: Kind<T>, all: Iterable<Entry<T>>): Sent<T> {
  const list = [...all], gone = list.filter((e) => !e.item), old = new Set(forgotten([...gone]));
  return { format: FORMAT, version: 1, kind: kind.id, rows: list.filter((e) => e.item).map(({ key, at, item }) => ({ key, at, item: item! })), removed: gone.filter((e) => !old.has(e)).map(({ key, at }) => ({ key, at })) };
}

/** Only what a row of this kind has; null for anything else. */
export function readItem<T extends Item>(kind: Kind<T>, v: unknown): T | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const given = v as Record<string, unknown>, out: Record<string, unknown> = {};
  if (!isMore(given.more) || !kind.columns.every((c) => c.fits(given[c.id]))) return null;
  for (const c of kind.columns) out[c.id] = given[c.id];
  return { ...out, more: { ...given.more } } as T;
}
/** Null when anything in it is not as it should be: a list that is only half understood would lose the rest. */
export function readSent<T extends Item>(kind: Kind<T>, v: unknown): Entries<T> | null {
  const f = (typeof v === 'object' ? v : null) as Partial<Sent<unknown>> | null;
  if (f?.format !== FORMAT || f.version !== 1 || f.kind !== kind.id || !Array.isArray(f.rows) || !Array.isArray(f.removed) || f.rows.length > kind.most || f.removed.length > GONE_MAX) return null;
  const all: Entry<T>[] = [];
  for (const [list, there] of [[f.rows, true], [f.removed, false]] as const) for (const e of list as unknown[]) {
    const { key, at, item: given } = (e ?? {}) as { key?: unknown; at?: unknown; item?: unknown };
    if (typeof key !== 'string' || key.length > 900 || !/^[^\p{Cc}\p{Cs}]+(\n([2-9]|[1-9]\d{1,3}))?$/u.test(key) || !Number.isInteger(at) || (at as number) < 1 || (at as number) > TIME_MAX) return null;
    const item = there ? readItem(kind, given) : null;
    if (there && (!item || kind.keyOf(item) !== baseOf(key))) return null;
    all.push({ key, at: at as number, item });
  }
  return new Map(join(kind, all));
}

// ---------------------------------------------------------------- the file

/** A line that cannot be read. */
export interface BadLine { line: number; why: string }
interface TableRow<T> extends CsvRow { item: T | null; /** Why it cannot be read. */ why?: string; /** What it is a row of (`keyed` makes it whole); none for an empty line, or one that says nothing. */ key: string | null }
export interface Table<T> { csv: Csv; /** Where each column of this kind stands. */ at: Map<string, number>; /** The names of the others. */ more: Map<string, number>; rows: TableRow<T>[] }
export type TableFault = { fault: 'empty' | 'quote' | 'head' | 'long'; line: number };

const nameOf = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Which cell is which, from the first line. */
function columnsOf<T extends Item>(kind: Kind<T>, head: readonly string[]): Pick<Table<T>, 'at' | 'more'> {
  const at = new Map<string, number>(), more = new Map<string, number>(), names = head.map((h) => nameOf(unguard(h)));
  for (const fits of [(c: Column<T>, n: string) => n === nameOf(c.name), (c: Column<T>, n: string) => c.also.includes(n)])
    for (const c of kind.columns) if (!at.has(c.id)) { const i = names.findIndex((n, k) => n && fits(c, n) && ![...at.values()].includes(k)); if (i >= 0) at.set(c.id, i); }
  head.forEach((h, i) => {
    if ([...at.values()].includes(i)) return;
    const name = plainText(unguard(h)) || `Column ${i + 1}`;
    more.set(more.has(name) || name in {} ? `Column ${i + 1}` : name, i);
  });
  return { at, more };
}

export function readTable<T extends Item>(kind: Kind<T>, text: string): Table<T> | TableFault {
  const csv = parseCsv(text);
  if ('fault' in csv) return csv;
  const { at, more } = columnsOf(kind, csv.head);
  // One word can be in the first line of anything; two columns that are known make it this list.
  if (at.size < 2 || !kind.columns.slice(0, 4).some((c) => at.has(c.id))) return { fault: 'head', line: 1 };
  if (csv.rows.length > kind.most || csv.head.length > COLUMNS_MAX) return { fault: 'long', line: csv.rows.length + 1 };
  const rows = csv.rows.map((r): TableRow<T> => {
    if (r.cells.every((c) => !c.trim())) return { ...r, item: null, key: null };
    const item: Record<string, unknown> = {}, faults: string[] = [], rest: More = {};
    for (const c of kind.columns) {
      const cell = unguard((r.cells[at.get(c.id) ?? -1] ?? '').trim()), got = c.read(cell);
      if ('value' in got) item[c.id] = got.value;
      else { item[c.id] = (c.read('') as { value: unknown }).value; faults.push(`${c.name} says “${cell.slice(0, 30)}”. ${got.why}`); }
    }
    for (const [name, i] of more) { const v = unguard(r.cells[i] ?? '').replace(/[\p{Cs}\0]/gu, ''); if (v && Object.keys(rest).length < MORE_MAX) rest[name] = cut(v, NOTE_MAX); }
    if (r.cells.length > csv.head.length && r.cells.slice(csv.head.length).some((c) => c.trim())) faults.push('It has more cells than the first line has names.');
    const whole = { ...item, more: rest } as T, key = kind.keyOf(whole) || null;
    if (!key) faults.push('It does not say what it is.');
    return { ...r, item: faults.length ? null : whole, key, ...(faults.length && { why: faults[0]! }) };
  });
  return { csv, at, more, rows };
}
export const badLines = <T>(t: Table<T>): BadLine[] => t.rows.flatMap((r) => (r.why ? [{ line: r.line, why: r.why }] : []));

/** Gives every row of the file its whole key: the rows of one thing in the order they are known. */
export function keyed<T extends Item>(t: Table<T>, known: Entries<T>): Table<T> {
  const left = new Map<string, string[]>(), used = new Set<string>();
  for (const e of live(known)) left.set(baseOf(e.key), [...(left.get(baseOf(e.key)) ?? []), e.key]);
  return { ...t, rows: t.rows.map((r) => {
    if (!r.key) return r;
    const key = left.get(baseOf(r.key))?.shift() ?? freeKey(baseOf(r.key), { has: (k) => used.has(k) || !!known.get(k)?.item });
    used.add(key);
    return { ...r, key };
  }) };
}

/**
 * What someone changed in the file by hand, joined into what was known of it. `time`: when the file was saved. A line that cannot be read
 * changes nothing about its thing. `t` must have its whole keys (`keyed`).
 */
export function seenInFile<T extends Item>(kind: Kind<T>, known: Entries<T>, t: Table<T>, time: number): Entries<T> {
  const out = new Map<string, Entry<T>>();
  for (const r of t.rows) {
    const { key } = r, was = key ? known.get(key) : undefined;
    if (!key) continue;
    if (!r.item) { if (was) out.set(key, was); }
    else out.set(key, was && sameItem(kind, was.item, r.item) ? was : { key, at: later(was?.at, time), item: r.item });
  }
  for (const e of known.values()) if (!out.has(e.key)) out.set(e.key, e.item ? { key: e.key, at: later(e.at, time), item: null } : e);
  return out;
}

/**
 * The file with the list as it is now. Lines that did not change, lines that cannot be read, their order and columns of one's own stay;
 * without a file it is a new one with every column. `t` must have its whole keys (`keyed`).
 */
export function writeTable<T extends Item>(kind: Kind<T>, all: Entries<T>, t: Table<T> | null): string {
  const head = t ? [...t.csv.head] : kind.columns.map((c) => c.name), sep = t?.csv.sep ?? ',';
  const at = new Map(t?.at ?? kind.columns.map((c, i) => [c.id, i] as [string, number])), more = new Map(t?.more);
  const place = (of: Map<string, number>, id: string, name: string): number => { let i = of.get(id); if (i === undefined) { i = head.push(name) - 1; of.set(id, i); } return i; };
  const empty = new Map(kind.columns.map((c) => [c.id, c.write((c.read('') as { value: unknown }).value)]));
  const line = (item: T, was: T | null, given: readonly string[]): string => {
    const cells = given.map(unguard), put = (i: number, s: string): void => { while (cells.length <= i) cells.push(''); cells[i] = s; };
    for (const c of kind.columns) {
      const now = c.write(item[c.id]), then = was ? c.write(was[c.id]) : empty.get(c.id)!;
      // A new row says everything it knows; a changed one only what changed.
      if (was ? now !== then : now !== '' && (at.has(c.id) || now !== then)) put(place(at, c.id, c.name), now);
    }
    // Every line of a new file has as many cells as the first one.
    if (!was) while (cells.length < head.length) cells.push('');
    for (const name of new Set([...Object.keys(item.more), ...Object.keys(was?.more ?? {})])) if ((item.more[name] ?? '') !== (was?.more[name] ?? '')) put(place(more, name, name), item.more[name] ?? '');
    return csvLine(cells, sep);
  };
  const lines: string[] = [], done = new Set<string>();
  for (const r of t?.rows ?? []) {
    const now = r.key ? all.get(r.key) : undefined;
    if (r.item && !now?.item) continue;
    if (now) done.add(now.key);
    if (!r.item || !now?.item) lines.push(r.raw);
    else lines.push(sameItem(kind, now.item, r.item) && !r.cells.some(wouldRun) ? r.raw : line(now.item, r.item, r.cells));
  }
  for (const e of live(all)) if (!done.has(e.key)) lines.push(line(e.item, null, []));
  return csvText(sep, t?.csv.said ?? false, [csvLine(head.map(unguard), sep), ...lines]);
}
