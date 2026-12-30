/**
 * The filaments of the Inventory in this browser (W-71): the rows of Filaments.csv with the time of their last change. They stay here first (`room.ts`); with the
 * folder on the owner's computer they are joined with the file there (state/sharedLists.ts). From them follow the list of every picker (`useOwned`) and the products
 * that the catalogue does not know, which stand beside it while the app is open.
 */
import { create } from 'zustand';
import { later } from '@charm-studio/persistence';
import { OWNED_KEY, useOwned } from '../printing/ownedFilaments';
import { same, type OwnedFilament } from '../printing/ownedList';
import { loadCatalog, loadVendorCatalog, usePrinting } from '../printing/printing';
import { ROLLS_MAX } from '../printing/ownedLimits';
import { FILAMENTS, gramsLeft, usableGrams, nameWith, samePurchase, enteredLeft, withRolls, withSign, type Filament } from './filaments';
import { plainCatalogue, canChoose, resolve, rowOf, withOwn, type Known, type Ref } from './known';
import { called, inRoom, lookAgain, NotDone, overOf, roomShown, shownRoom, StockRefused, type Room } from './room';
import { freeKey, join, live, sameItem, type Entries, type Entry } from './table';

export type Row = Entry<Filament> & { item: Filament };
export const useStock = create<{ /** The stored list was read. */ ready: boolean; rows: Row[]; /** What each row is in the catalogue, or beside it; missing while that is not known yet. */ refs: ReadonlyMap<string, Ref>; /** The stored list could not be read: what was done about it, in words. */ back: string | null; /** It holds more than a list may: what the person has to put right. */ over: string | null; /** This browser keeps nothing. */ off: string | null }>(() => ({ ready: false, rows: [], refs: new Map(), back: null, over: null, off: null }));

/** What became of a change. `kept`: false when nothing was changed, and then `why` says so for the person. */
export interface Change { kept: boolean; why: string | null; undo: Undo }
/** Gives back exactly what that change did, on top of what is there by now. `skipped`: so many rows are otherwise by now, in what it changed, and stay as they are. */
export type Undo = () => Promise<Undone>;
export interface Undone { kept: boolean; why: string | null; skipped: number }
const NOTHING: Undo = () => Promise.resolve({ kept: true, why: null, skipped: 0 });
/** What happened to one row; null: it was not there. */
export interface Step { key: string; was: Filament | null; now: Filament | null }
type Rows = ReadonlyMap<string, Row>;
type Work = (all: Rows) => Map<string, Filament>;

/** Change the rows within `inRoom`. */
export function alter(room: Room, work: Work): Step[] {
  const { all: was, joined } = room.stock, next = work(new Map(live(was).map((e) => [e.key, e]))), all = new Map<string, Entry<Filament>>();
  for (const [key, item] of next) { const had = was.get(key); all.set(key, had && sameItem(FILAMENTS, had.item, item) ? had : { key, at: later(had?.at), item }); }
  // Until the first joining a removal is not noted: that one keeps everything.
  for (const e of was.values()) if (!all.has(e.key) && (joined || !e.item)) all.set(e.key, e.item ? { key: e.key, at: later(e.at), item: null } : e);
  const steps = [...new Set([...was.keys(), ...all.keys()])].filter((k) => all.get(k) !== was.get(k)).map((key): Step => ({ key, was: was.get(key)?.item ?? null, now: all.get(key)?.item ?? null }));
  if (steps.length) room.stock = { all, joined };
  return steps;
}
/** Not done, in words for the person; anything else is a fault of the app. */
export const whyNot = (e: unknown): string => { if (e instanceof NotDone) return e.message; throw e; };
/** Only one time, however often it is asked for; again when it did not work. */
export function once(work: () => Promise<Undone>): Undo {
  let now: Promise<Undone> | null = null;
  return () => (now ??= work().catch((e: unknown) => ({ kept: false, why: whyNot(e), skipped: 0 })).then((r) => { if (!r.kept) now = null; return r; }));
}
const change = (work: Work, as?: (steps: Step[]) => Step[]): Promise<Change> => inRoom((room) => alter(room, work)).then(
  (steps): Change => ({ kept: true, why: null, undo: once(() => inRoom((room) => ({ kept: true, why: null, skipped: giveBack(room, as ? as(steps) : steps) }))) }),
  (e: unknown): Change => ({ kept: false, why: whyNot(e), undo: NOTHING }),
);
const items = (all: Rows) => new Map([...all].map(([k, e]) => [k, e.item]));

const AMOUNT: readonly string[] = ['rolls', 'grams', 'left'], IDS: readonly string[] = [...FILAMENTS.columns.map((c) => c.id), 'more'];
const other = (a: Filament, b: Filament, id: string): boolean => JSON.stringify(a[id as keyof Filament]) !== JSON.stringify(b[id as keyof Filament]);
const pick = (f: Filament, ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, f[id as keyof Filament]]));
/** So many rolls and grams as that change added are taken off again, and the other way round. Null: there are not so many any more. */
function without(now: Filament, was: Pick<Filament, 'rolls' | 'grams' | 'left'>, then: Filament): Filament | null {
  const rolls = now.rolls + was.rolls - then.rolls, grams = gramsLeft(now) + gramsLeft(was) - gramsLeft(then);
  if (then.grams !== now.grams || was.grams !== then.grams || rolls < 0 || grams < 0) return null;
  const left = Math.min(grams, rolls * now.grams);
  return { ...now, rolls, left: left === rolls * now.grams ? null : left };
}
/** The steps the other way round, on what is there now. How many could not be, or not wholly. */
export function giveBack(room: Room, steps: readonly Step[]): number {
  let skipped = 0;
  alter(room, (all) => {
    const next = items(all);
    for (const { key, was, now: then } of steps) {
      const now = next.get(key);
      if (!then) { if (was) next.set(now ? freeKey(FILAMENTS.keyOf(was), next) : key, was); continue; }
      if (!now) { if (was) skipped++; continue; }
      if (!was) {
        const rest = sameItem(FILAMENTS, now, then) ? null : without(now, { rolls: 0, grams: then.grams, left: 0 }, then);
        if (rest === null && !sameItem(FILAMENTS, now, then)) skipped++; else if (rest?.rolls) next.set(key, rest); else next.delete(key);
        continue;
      }
      const mine = IDS.filter((id) => other(was, then, id)), words = mine.filter((id) => !AMOUNT.includes(id)), free = words.filter((id) => !other(now, then, id));
      let out: Filament = { ...now, ...pick(was, free) }, whole = free.length === words.length;
      if (mine.some((id) => AMOUNT.includes(id))) {
        const amount = AMOUNT.some((id) => other(now, then, id)) ? without(now, was, then) : was;
        if (amount) out = { ...out, ...pick(amount, AMOUNT) }; else whole = false;
      }
      if (!whole) skipped++;
      // Its old name is another key.
      const base = FILAMENTS.keyOf(out), to = base === key.split('\n')[0] ? key : freeKey(base, next);
      if (to === key) next.set(key, out); else { const list = [...next].map(([k, i]): [string, Filament] => (k === key ? [to, out] : [k, i])); next.clear(); for (const [k, i] of list) next.set(k, i); }
    }
    return next;
  });
  return skipped;
}

/** What someone changed in a row, put on the row as it is now. The same thing changed elsewhere meanwhile is not written over. */
function onTop(now: Filament, was: Filament, item: Filament, step: number): Filament {
  const mine = FILAMENTS.columns.map((c) => c.id as string).filter((id) => other(was, item, id));
  if (step && mine.every((id) => AMOUNT.includes(id))) {
    const out = withRolls(now, now.rolls + step);
    if (out.rolls !== now.rolls + step) throw new StockRefused(step > 0 ? `${called(now)} has ${now.rolls} rolls by now, and ${ROLLS_MAX} is the most. Nothing was changed.` : `${called(now)} has no roll left by now. Nothing was changed.`);
    return out;
  }
  // Rolls and grams are one number in several columns.
  const all = mine.some((id) => AMOUNT.includes(id)) ? [...new Set([...mine, ...AMOUNT])] : mine;
  if (all.some((id) => other(was, now, id) && other(now, item, id))) throw new StockRefused(`${called(now)} was changed in another window meanwhile. Look at it again. Nothing was changed.`);
  return { ...now, ...Object.fromEntries(all.map((id) => [id, item[id as keyof Filament]])) };
}
/** `was`: the row as the person saw it. `step`: so many rolls more or fewer than there are, whatever that is by now. Another name is another filament for the file, so the row then has another key, which is told. */
export async function setRow(key: string, item: Filament, was: Filament, step = 0): Promise<Change & { key: string }> {
  let to = key;
  const done = await change((all) => {
    const now = all.get(key)?.item;
    if (!now) throw new StockRefused(`${called(was)} is not on your list any more. Nothing was changed.`);
    const next = onTop(now, was, item, step), base = FILAMENTS.keyOf(next);
    if (base && base !== key.split('\n')[0]) to = freeKey(base, all);
    // In the same place, so that the list does not jump.
    return new Map([...items(all)].map(([k, i]) => (k === key ? [to, next] : [k, i])));
    // Another key is still the same row.
  }, (steps) => (to === key ? steps : [{ key: to, was: steps.find((s) => s.key === key)!.was, now: steps.find((s) => s.key === to)!.now }]));
  return { ...done, key: done.why ? key : to };
}
/** Grams that someone approved, for exactly this row as it was shown. */
export interface Left { key: string; was: Filament; grams: number }
/** Only the grams, and all of them or none. `changed`: rows that are not as they were shown any more, as they are now; null for one that is gone. */
export async function setLefts(list: readonly Left[]): Promise<Change & { changed: Map<string, Filament | null> }> {
  let changed = new Map<string, Filament | null>();
  const done = await change((all) => {
    const next = items(all);
    changed = new Map(list.map((l) => [l.key, next.get(l.key) ?? null] as const).filter(([, now], i) => !sameItem(FILAMENTS, now, list[i]!.was)));
    if (!changed.size) for (const l of list) next.set(l.key, enteredLeft(next.get(l.key)!, l.grams));
    return next;
  });
  return changed.size ? { kept: false, why: done.why, undo: NOTHING, changed } : { ...done, changed };
}
export const removeRow = (key: string): Promise<Change> => change((all) => { const next = items(all); next.delete(key); return next; });

/** What each of these rows is in the catalogue, as the screen shows it when they are the rows on the screen. */
export function refsOf(rows: readonly Row[]): ReadonlyMap<string, Ref> {
  const s = useStock.getState(), { catalog: cat, vendors } = usePrinting.getState();
  if (rows.length === s.rows.length && rows.every((r, i) => r.key === s.rows[i]!.key && r.at === s.rows[i]!.at)) return s.refs;
  return cat ? resolve(rows, cat, plainCatalogue(cat), vendors === 'ready').refs : new Map();
}
/** A list in which the numbers are what someone has: its filaments take the place of the same ones here, and others stay. */
export async function takeList(list: readonly Filament[]): Promise<Added> {
  let more: string[] = [], added: string[] = [];
  const done = await change((all) => {
    const next = items(all), rows = [...all.values()], refs = refsOf(rows), done = new Set<string>(), find = (item: Filament, among: readonly Row[]) => sameRow(item, among, refs);
    [more, added] = [[], []];
    for (const item of list) {
      const free = rows.filter((r) => !done.has(r.key)), had = find(item, free.filter((r) => r.item.grams === item.grams && samePurchase(r.item, item))) ?? find(item, free.filter((r) => r.item.grams === item.grams)) ?? find(item, free), key = had?.key ?? freeKey(FILAMENTS.keyOf(item), next);
      done.add(key);
      next.set(key, item);
      (had ? more : added).push(key);
    }
    return next;
  });
  return { more, added, ...done };
}

export interface Added extends Change { /** The rows of the list that were there before and have more rolls now. */ more: string[]; added: string[] }
/** Which row new rolls go to: one of the same filament and purchase whose rolls weigh as much, else one that is used up. Else they are a row of their own, or a price would be lost. */
export const rowFor = (item: Filament, among: readonly Row[] = useStock.getState().rows, refs?: ReadonlyMap<string, Ref>): Row | undefined => sameRow(item, among.filter((r) => r.item.rolls && r.item.grams === item.grams && samePurchase(r.item, item)), refs) ?? sameRow(item, among.filter((r) => !r.item.rolls), refs);
/** Which row of the list a new one is: the same filament, whatever it is called. */
export function sameRow(item: Filament, among: readonly Row[] = useStock.getState().rows, refs: ReadonlyMap<string, Ref> = useStock.getState().refs): Row | undefined {
  const cat = usePrinting.getState().catalog, base = FILAMENTS.keyOf(item);
  const ref = cat && resolve([{ key: 'new', item }], cat, plainCatalogue(cat), true).refs.get('new');
  return among.find((r) => r.key.split('\n')[0] === base) ?? (ref && !ref.own ? among.find((r) => { const o = refs.get(r.key); return o && same(o, ref); }) : undefined);
}
/** New rolls of a filament that is on the list: its number goes up, and what was not known of it is filled in. */
function withMore(was: Filament, item: Filament): Filament {
  if (was.rolls + item.rolls > ROLLS_MAX) throw new StockRefused(`That would be more than ${ROLLS_MAX} rolls of ${nameWith(item.brand, item.product)} ${item.colour}. Check the number. Nothing was changed.`);
  const full = was.left === null && item.left === null && (was.grams === item.grams || !was.rolls), left = gramsLeft(was) + gramsLeft(item), rolls = withRolls({ ...was, left: null }, was.rolls + item.rolls).rolls;
  const out = { ...was, grams: was.rolls ? was.grams : item.grams, rolls };
  for (const id of ['material', 'code', 'price', 'bought', 'shop', 'notes'] as const) if (!out[id]) out[id] = item[id];
  out.price = withSign(out.price, item.price);
  // Nothing is left of the purchase before.
  if (!was.rolls) for (const id of ['price', 'bought', 'shop'] as const) out[id] = item[id];
  return { ...out, left: full || left === rolls * out.grams ? null : left, hex: was.hex.length ? was.hex : item.hex };
}
/** Put filaments on the list: one that is there gets more rolls. `apart`: each of them is a purchase of its own, so none is added to another of them. */
export async function addRows(list: readonly Filament[], apart = false): Promise<Added> {
  let more: string[] = [], added: string[] = [];
  const done = await change((all) => {
    const next = items(all), rows = [...all.values()].map((e) => ({ ...e })), refs = refsOf(rows);
    [more, added] = [[], []];
    for (const item of list) {
      const had = rowFor(item, apart ? rows.filter((r) => !added.includes(r.key) && !more.includes(r.key)) : rows, refs);
      if (had) { had.item = withMore(had.item, item); next.set(had.key, had.item); if (!added.includes(had.key) && !more.includes(had.key)) more.push(had.key); continue; }
      const key = freeKey(FILAMENTS.keyOf(item), next);
      next.set(key, item);
      added.push(key);
      rows.push({ key, at: 1, item });
    }
    return next;
  });
  return { more, added, ...done };
}
/** The number of rolls of a filament of the catalogue; 0 takes it off, more on a list without it puts it there. */
export async function setRolls(k: Known, n: number): Promise<Change> {
  const of = (rows: readonly Row[], refs: ReadonlyMap<string, Ref>): Row[] => rows.filter((r) => { const o = refs.get(r.key); return o && same(o, k); }), sum = (l: readonly Row[]): number => l.reduce((s, r) => s + (usableGrams(r.item) ? r.item.rolls : 0), 0);
  const seen = useStock.getState(), mine = of(seen.rows, seen.refs);
  if (!mine.length) {
    const p = usePrinting.getState().catalog?.filaments.find((f) => f.id === k.productId), c = p?.colours.find((x) => x.name === k.colour);
    return !p || !c || n < 1 ? { kept: true, why: null, undo: NOTHING } : addRows([{ ...rowOf(p, c), rolls: n }]);
  }
  return change((all) => {
    // What another window did meanwhile is in the rows by now.
    const next = items(all), list = [...all.values()], rows = of(list, refsOf(list)), before = (r: Row): Row | undefined => mine.find((m) => m.key === r.key);
    let more = Math.round(n) - sum(rows);
    if (!more && n >= 1) return next;
    if (rows.length !== mine.length || rows.some((r) => r.item.rolls !== before(r)?.item.rolls || gramsLeft(r.item) !== gramsLeft(before(r)!.item))) throw new StockRefused(`${called(mine[0]!.item)} was changed in another window meanwhile. Look at it again. Nothing was changed.`);
    if (n < 1) { for (const r of rows) next.delete(r.key); return next; }
    // Each purchase keeps its row and its price, also when none of its rolls is left. More rolls go to one that is in use.
    const active = rows.filter((r) => usableGrams(r.item));
    const empty = rows.filter((r) => !usableGrams(r.item));
    for (const { key, item: was } of more > 0 ? [...active, ...empty] : active) {
      if (!more) break;
      const item = usableGrams(was) ? was : { ...was, rolls: 0, left: null };
      const by = more > 0 ? Math.min(more, Math.max(0, ROLLS_MAX - item.rolls)) : -Math.min(-more, item.rolls);
      if (by) next.set(key, withRolls(item, item.rolls + by));
      more -= by;
    }
    if (more) throw new StockRefused(`${called(mine[0]!.item)} can have ${ROLLS_MAX} rolls of one purchase at most. Nothing was changed.`);
    return next;
  });
}

// ---------------------------------------------------------------- with the file on the computer

export const stockNow = (): Entries<Filament> => shownRoom().stock.all;
/** Join what is there into the rows here, and give what is here then. Refused while the list here has too much: it would be cut there. */
export const takeStock = (there: Entries<Filament>): Promise<Entries<Filament>> => inRoom((room) => {
  const now = room.stock, over = overOf(now.all), all = join(FILAMENTS, now.all.values(), there.values());
  if (over) throw new StockRefused(over);
  if (!now.joined || all.size !== now.all.size || [...all].some(([k, e]) => now.all.get(k) !== e)) room.stock = { all, joined: true };
  return room.stock.all;
});

// ---------------------------------------------------------------- what follows from the rows

let shown = '';
/** The catalogue is there, or has changed, or the rows have. */
function follow(): void {
  const { rows } = useStock.getState(), { catalog: cat, vendors } = usePrinting.getState();
  // The list of before is still to be taken over: written now, it would be lost.
  const { ready, off } = useStock.getState();
  if (!cat || !ready || off) return;
  const all = plainCatalogue(cat), r = resolve(rows, cat, all, vendors === 'ready');
  useStock.setState({ refs: r.refs });
  // Until the other brands are there the stored list stays as it is.
  if (r.waiting.length) return void (vendors === 'idle' && loadVendorCatalog());
  const list: OwnedFilament[] = [];
  for (const { key, item } of rows) {
    const { productId, colour, product } = r.refs.get(key)!, had = list.find((o) => same(o, { productId, colour }));
    // Used up, or a material nobody has settings for: on the list, but nothing to print with.
    if (!usableGrams(item)) continue;
    if (had) had.rolls += item.rolls;
    else if (canChoose(product)) list.push({ productId, colour, rolls: item.rolls });
  }
  const now = JSON.stringify(r.products);
  if (now !== shown || cat.filaments.some((f) => f.own) !== r.products.length > 0) {
    shown = now;
    usePrinting.setState({ catalog: withOwn(cat, r.products) });
  }
  // A list that is the same stays the same one, so nothing that shows it starts anew.
  if (JSON.stringify(list) !== JSON.stringify(useOwned.getState().list)) useOwned.setState({ list });
  try { localStorage.setItem(OWNED_KEY, JSON.stringify(list)); } catch { /* storage is off */ }
}
function show(all: Entries<Filament>, back: string | null): void {
  const rows = live(all), { rows: was, ready } = useStock.getState(), over = overOf(all);
  const still = ready && rows.length === was.length && rows.every((r, i) => { const o = was[i]!; return r === o || (r.key === o.key && r.at === o.at && sameItem(FILAMENTS, r.item, o.item)); });
  useStock.setState({ ready: true, back, over, off: null, ...(!still && { rows }) });
  if (still) return;
  if (usePrinting.getState().catalog) follow();
  // Nothing of the catalogue is loaded only to start the app: the stored list is there.
  else if (was.length || (rows.length && JSON.stringify(useOwned.getState().list) === '[]')) void loadCatalog();
}
usePrinting.subscribe((s, was) => { if (s.catalog !== was.catalog || s.vendors !== was.vendors) follow(); });
roomShown.stock = ({ all, back }) => show(all, back);
roomShown.failed = (off, room) => useStock.setState({ ready: true, off, ...(room && { rows: live(room.stock.all), over: overOf(room.stock.all) }) });
if (typeof window !== 'undefined') void lookAgain();
