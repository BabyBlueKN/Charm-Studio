/**
 * The filaments of the Inventory in this browser (W-71): the rows of Filaments.csv with the time of their last change. They stay here
 * first; with the folder on the owner's computer they are joined with the file there (state/sharedLists.ts). From them follow the list
 * of every picker (`useOwned`) and the products that the catalogue does not know, which stand beside it while the app is open.
 */
import { create } from 'zustand';
import { later, UNTIMED } from '@charm-studio/persistence';
import { OWNED_KEY, storedOwned, useOwned } from '../printing/ownedFilaments';
import { same, type OwnedFilament } from '../printing/ownedList';
import { loadCatalog, loadVendorCatalog, usePrinting } from '../printing/printing';
import { ROLLS_MAX } from '../printing/ownedLimits';
import type { Roll } from '../state/joinLists';
import { FILAMENTS, gramsLeft, LEFT_MOST, nameWith, samePurchase, withLeft, withRolls, withSign, type Filament } from './filaments';
import { fromRolls, plainCatalogue, canChoose, resolve, rowOf, withOwn, type Known, type Ref } from './known';
import { makeTurns } from './turns';
import { freeKey, GONE_MAX, join, live, readSent, sameItem, toSend, type Entries, type Entry, type Sent } from './table';

export const STOCK_KEY = 'charm-studio:inventory-filaments';
/** The list before its last change, and one that could not be opened as it is. */
const BEFORE_KEY = `${STOCK_KEY}-before`, UNREAD_KEY = `${STOCK_KEY}-unread`;
/** When each roll of the list before last changed. */
const OLD_TIMES_KEY = 'charm-studio:my-filaments-times';

export type Row = Entry<Filament> & { item: Filament };
export const useStock = create<{ rows: Row[]; /** What each row is in the catalogue, or beside it; missing while that is not known yet. */ refs: ReadonlyMap<string, Ref>; /** The stored list could not be read: what was done about it, in words. */ back: string | null; /** It holds more than a list may: what the person has to put right. */ over: string | null }>(() => ({ rows: [], refs: new Map(), back: null, over: null }));

interface Kept { all: Entries<Filament>; /** It has been joined with the file on the computer. */ joined: boolean }
/** A list that could not be opened again is never written. The message is for the person. */
export class StockRefused extends Error {}
/** What another window stored has not reached this one, so nothing was done: it would have been written over. */
export class StockLate extends Error {
  constructor() { super('Another window of Charm Studio is still saving. Nothing was changed. Try again, or close the other window.'); }
}
const MANY = `The list holds ${FILAMENTS.most} filaments at most. Nothing was changed.`;
const called = (f: Filament): string => `${nameWith(f.brand, f.product || f.material)} ${f.colour}`.trim();
/**
 * An older version could store more rolls or more filaments than a list may have. Such a list is opened as it stands, never cut: the person puts it right. No change
 * makes it worse (`keep`), and it is not joined with the computer until then.
 */
const OVER_MOST = 1e6, OVER = { ...FILAMENTS, most: OVER_MOST, columns: FILAMENTS.columns.map((c) => (c.id === 'rolls' || c.id === 'left' ? { ...c, fits: (v: unknown) => (c.id === 'left' && v === null) || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1e9) } : c)) };
const isOver = (f: Filament): boolean => f.rolls > ROLLS_MAX || (f.left ?? 0) > LEFT_MOST;
function overOf(all: Entries<Filament>): string | null {
  const rows = live(all), many = rows.length - FILAMENTS.most, rolls = rows.filter((e) => isOver(e.item)), say: string[] = [];
  if (many > 0) say.push(`Your list has ${rows.length} filaments, and ${FILAMENTS.most} is the most. Save it as a CSV if you want to keep all of it, then remove ${many}.`);
  if (rolls.length) say.push(`${rolls.slice(0, 3).map((e) => `${called(e.item)} says ${e.item.rolls} rolls`).join(', ')}${rolls.length > 3 ? `, and ${rolls.length - 3} more have too many` : ''}. ${ROLLS_MAX} is the most: write the right number.`);
  return say.length ? `${say.join(' ')} Nothing was cut.` : null;
}
function opened(raw: string | null, kind = FILAMENTS): Kept | null {
  try {
    const v = JSON.parse(raw ?? 'null') as { joined?: unknown; removed?: unknown } | null;
    // Of more removals than are remembered the latest count, as everywhere.
    if (kind === OVER && Array.isArray(v?.removed) && v.removed.length > GONE_MAX) v.removed = (v.removed as { at: number }[]).sort((a, b) => b.at - a.at).slice(0, GONE_MAX);
    const all = readSent(kind, v);
    return all && { all, joined: v!.joined === true };
  } catch {
    return null;
  }
}
/** Null: this browser has only the list of before, or none. */
function stored(): Kept | null {
  let raw: string | null;
  try { raw = localStorage.getItem(STOCK_KEY); } catch { return null; }
  return raw === null ? null : opened(raw) ?? opened(raw, OVER) ?? broughtBack(raw);
}
/** What is stored cannot be read. The list before the last change comes back; without one, every row and removal that can be read. The next change keeps what was there aside (`keep`). */
function broughtBack(raw: string): Kept {
  const was = opened(localStorage.getItem(BEFORE_KEY)), k = was ?? rowsIn(raw), n = live(k.all).length;
  const back = was ? 'The list could not be read. It was brought back as it was before the last change. Check what you did last.' : n ? `A part of the list could not be read. ${n} ${n === 1 ? 'filament was' : 'filaments were'} brought back. Check that all are here.` : 'The list could not be read. Open your last CSV to have it back.';
  if (useStock.getState().back !== back) useStock.setState({ back });
  return k;
}
function rowsIn(raw: string): Kept {
  const out = new Map<string, Entry<Filament>>();
  try {
    const v = JSON.parse(raw) as { rows?: unknown; removed?: unknown; joined?: unknown }, none = toSend(FILAMENTS, []);
    for (const id of ['rows', 'removed'] as const) for (const r of Array.isArray(v[id]) ? (v[id] as unknown[]) : [])
      for (const e of readSent(OVER, { ...none, [id]: [r] } as Sent<unknown>)?.values() ?? []) { const had = out.get(e.key); if (!had || e.at > had.at) out.set(e.key, e); }
    return { all: out, joined: v.joined === true };
  } catch {
    return { all: out, joined: false };
  }
}
/** The last change could not be stored, so what is here is the newer one. */
let unsaved: Kept | null = null;
const NONE: Kept = { all: new Map(), joined: false };

/** The rolls of the list before, with their times and what was removed. */
function before(): { rolls: Roll[]; joined: boolean } {
  let t: { joined?: unknown; at?: unknown; removed?: unknown } = {};
  try { t = (JSON.parse(localStorage.getItem(OLD_TIMES_KEY) ?? 'null') ?? {}) as typeof t; } catch { /* none */ }
  const numbers = (v: unknown) => new Map(Object.entries(v && typeof v === 'object' ? v : {}).filter((e): e is [string, number] => Number.isInteger(e[1])));
  const at = numbers(t.at), gone = numbers(t.removed), list = storedOwned().filter((o) => !o.productId.startsWith('own:'));
  const removed = [...gone].flatMap(([k, time]): Roll[] => { const cut = k.indexOf('\n'), r = { productId: k.slice(0, cut), colour: k.slice(cut + 1) }; return cut > 0 && !list.some((o) => same(o, r)) ? [{ ...r, rolls: 0, at: time }] : []; });
  return { rolls: [...list.map((o) => ({ ...o, at: at.get(`${o.productId}\n${o.colour}`) ?? UNTIMED })), ...removed], joined: t.joined === true };
}

/** Whether the list of before still has to be taken over, for which the catalogue is needed. */
const isOld = (): boolean => !unsaved && !stored() && before().rolls.length > 0;
let taking: Promise<boolean> | null = null;
/** False when the catalogue did not come, and so the list of before could not be read. */
export function stockReady(): Promise<boolean> {
  if (!isOld()) return Promise.resolve(true);
  taking ??= (async () => {
    const old = before(), cat = await (old.rolls.some((r) => r.productId.startsWith('v:')) ? loadVendorCatalog() : loadCatalog());
    taking = null;
    if (!cat) return false;
    return alone(() => { if (isOld()) keep({ all: fromRolls(before().rolls, plainCatalogue(cat)), joined: old.joined }); return true; }).catch(() => false);
  })();
  return taking;
}

const inUse = (): Kept => unsaved ?? stored() ?? NONE;

const LOCK = 'charm-studio:inventory';
/**
 * Reading, checking and writing the list, or the prints that take from it, is one piece of work, and one at a time over all windows of this browser: what another
 * window stored meanwhile is seen first (`turns.ts`). Where there are no locks (an address without https) it still goes without a pause, so nothing in this window comes between.
 * Someone who presses Enter and closes the page at once loses nothing: what still waits for its turn is done before the page goes. Only while something of another window
 * is known to be missing here it is not, since that would be written over.
 */
const inTurn = makeTurns(LOCK, () => ({ locks: navigator.locks, storage: localStorage, heard: (then) => { addEventListener('storage', then); return () => removeEventListener('storage', then); } }));
const waits = new Set<() => void>();
if (typeof addEventListener === 'function') addEventListener('pagehide', () => { if (!inTurn.behind()) for (const w of [...waits]) w(); });
export function alone<T>(work: () => T, /** What to say when what another window stored did not arrive; without it that is an error (`StockLate`). */ late?: (why: string) => T): Promise<T> {
  return new Promise<T>((done, fail) => {
    /** Once: when its turn comes, when there are no turns, or when the page is closed. */
    const now = (): void => {
      if (!waits.delete(now)) return;
      try { if (!isOld()) show(inUse().all); done(work()); } catch (e) { fail(e as Error); }
    };
    const refuse = (): void => { if (waits.delete(now)) { const e = new StockLate(); if (late) done(late(e.message)); else fail(e); } };
    waits.add(now);
    if (typeof navigator === 'undefined' || !navigator.locks) return now();
    inTurn.take(now).then((did) => { if (!did) refuse(); }, now);
  });
}

/** False when this browser keeps nothing. The whole list is looked at first: what could not be opened again is refused. Only within `alone`. */
function keep(k: Kept): boolean {
  const had = inUse().all, n = live(k.all).length;
  if (n > FILAMENTS.most && n > live(had).length) throw new StockRefused(MANY);
  // What was too much before may stay until it is put right, or become less.
  for (const { key, item } of live(k.all)) if (isOver(item)) { const was = had.get(key)?.item; if (!was || item.rolls > was.rolls || gramsLeft(item) > gramsLeft(was)) throw new StockRefused(`${called(item)} would have ${item.rolls} rolls, and ${ROLLS_MAX} is the most. Nothing was changed.`); }
  const text = JSON.stringify({ ...toSend(FILAMENTS, k.all.values()), joined: k.joined });
  if (!opened(text) && !(overOf(k.all) && opened(text, OVER))) throw new StockRefused('One of the values cannot be kept. Nothing was changed.');
  try {
    const was = localStorage.getItem(STOCK_KEY);
    try {
      if (was !== null && was !== text) {
        if (opened(was)) localStorage.setItem(BEFORE_KEY, was);
        // The first one of a list that is put right step by step is the one to keep.
        else if (!opened(was, OVER) || localStorage.getItem(UNREAD_KEY) === null) localStorage.setItem(UNREAD_KEY, was);
      }
      localStorage.setItem(STOCK_KEY, text);
    }
    // No room for both: the newer one counts.
    catch { localStorage.removeItem(BEFORE_KEY); localStorage.setItem(STOCK_KEY, text); }
    unsaved = null;
  } catch {
    unsaved = k;
  }
  show(k.all);
  return !unsaved;
}

/** The same list on the phone and the computer (sharedLists.ts), when that is on. */
export const stockOutside = { changed: (): void => undefined };

/** What became of a change. `kept`: false when this browser does not keep it, or it was refused, and then `why` says so for the person. */
export interface Change { kept: boolean; why: string | null; undo: Undo }
/** Puts back the rows of that change, each only if nobody changed it since. `skipped`: so many were, and stay as they are. */
export type Undo = () => Promise<{ kept: boolean; why: string | null; skipped: number }>;
const NOTHING: Undo = () => Promise.resolve({ kept: true, why: null, skipped: 0 });
type Work = (all: ReadonlyMap<string, Row>) => Map<string, Filament>;
/** Change the rows, starting from what is stored: another window may have changed them. */
const change = (work: Work): Promise<Change> => alone(() => changeNow(work), (why) => ({ kept: false, why, undo: NOTHING }));
/** The same within `alone`. */
export function changeNow(work: Work): Change {
  if (isOld()) return { kept: false, why: null, undo: NOTHING };
  try {
    return changed(work);
  } catch (e) {
    if (!(e instanceof StockRefused)) throw e;
    return { kept: false, why: e.message, undo: NOTHING };
  }
}
function changed(work: Work): Change {
  const { all: was, joined } = inUse(), next = work(new Map(live(was).map((e) => [e.key, e]))), all = new Map<string, Entry<Filament>>();
  for (const [key, item] of next) { const old = was.get(key); all.set(key, old && sameItem(FILAMENTS, old.item, item) ? old : { key, at: later(old?.at), item }); }
  // Until the first joining a removal is not noted: that one keeps everything.
  for (const e of was.values()) if (!all.has(e.key) && (joined || !e.item)) all.set(e.key, e.item ? { key: e.key, at: later(e.at), item: null } : e);
  const mine = [...new Set([...was.keys(), ...all.keys()])].filter((k) => all.get(k) !== was.get(k)).map((key) => ({ key, was: was.get(key)?.item ?? null, now: all.get(key) }));
  const kept = keep({ all, joined });
  stockOutside.changed();
  return { kept, why: null, undo: () => alone(() => {
    const now = inUse().all, back = mine.filter(({ key, now: then }) => { const e = now.get(key); return e?.at === then?.at && sameItem(FILAMENTS, e?.item ?? null, then?.item ?? null); });
    const { kept, why } = changeNow((rows) => { const next = items(rows); for (const { key, was } of back) if (was) next.set(key, was); else next.delete(key); return next; });
    return { kept, why, skipped: mine.length - back.length };
  }, (why) => ({ kept: false, why, skipped: 0 })) };
}
const items = (all: ReadonlyMap<string, Row>) => new Map([...all].map(([k, e]) => [k, e.item]));

const AMOUNT: readonly string[] = ['rolls', 'grams', 'left'];
/** What someone changed in a row, put on the row as it is now. The same thing changed elsewhere meanwhile is not written over. */
function onTop(now: Filament, was: Filament, item: Filament, step: number): Filament {
  const other = (a: Filament, b: Filament, id: string): boolean => JSON.stringify(a[id as keyof Filament]) !== JSON.stringify(b[id as keyof Filament]);
  const mine = FILAMENTS.columns.map((c) => c.id as string).filter((id) => other(was, item, id));
  if (step && mine.every((id) => AMOUNT.includes(id))) return withRolls(now, now.rolls + step);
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
  });
  return { ...done, key: done.why ? key : to };
}
/** Grams that someone approved, for exactly this row as it was shown. */
export interface Left { key: string; was: Filament; grams: number }
/** Only the grams, and all of them or none. `changed`: rows that are not as they were shown any more, as they are now; null for one that is gone. */
export function setLefts(list: readonly Left[]): Promise<Change & { changed: Map<string, Filament | null> }> {
  return alone(() => {
    const { all } = inUse(), changed = new Map(list.map((l) => [l.key, all.get(l.key)?.item ?? null] as const).filter(([, now], i) => !sameItem(FILAMENTS, now, list[i]!.was)));
    if (changed.size) return { kept: false, why: null, undo: NOTHING, changed };
    return { ...changeNow((rows) => { const next = items(rows); for (const l of list) next.set(l.key, withLeft(next.get(l.key)!, l.grams)); return next; }), changed };
  }, (why) => ({ kept: false, why, undo: NOTHING, changed: new Map() }));
}
export const removeRow = (key: string): Promise<Change> => change((all) => { const next = items(all); next.delete(key); return next; });
/** A list in which the numbers are what someone has: its filaments take the place of the same ones here, and others stay. */
export async function takeList(list: readonly Filament[]): Promise<Added> {
  const more: string[] = [], added: string[] = [];
  const done = await change((all) => {
    const next = items(all), rows = [...all.values()], done = new Set<string>();
    for (const item of list) {
      const free = rows.filter((r) => !done.has(r.key)), had = sameRow(item, free.filter((r) => r.item.grams === item.grams && samePurchase(r.item, item))) ?? sameRow(item, free.filter((r) => r.item.grams === item.grams)) ?? sameRow(item, free), key = had?.key ?? freeKey(FILAMENTS.keyOf(item), next);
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
export const rowFor = (item: Filament, among: readonly Row[] = useStock.getState().rows): Row | undefined => sameRow(item, among.filter((r) => r.item.rolls && r.item.grams === item.grams && samePurchase(r.item, item))) ?? sameRow(item, among.filter((r) => !r.item.rolls));
/** Which row of the list a new one is: the same filament, whatever it is called. */
export function sameRow(item: Filament, among: readonly Row[] = useStock.getState().rows): Row | undefined {
  const cat = usePrinting.getState().catalog, base = FILAMENTS.keyOf(item);
  const ref = cat && resolve([{ key: 'new', item }], cat, plainCatalogue(cat), true).refs.get('new'), { refs } = useStock.getState();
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
  return full ? { ...out, left: null, hex: was.hex.length ? was.hex : item.hex } : withLeft({ ...out, hex: was.hex.length ? was.hex : item.hex }, left);
}
/** Put filaments on the list: one that is there gets more rolls. `apart`: each of them is a purchase of its own, so none is added to another of them. */
export async function addRows(list: readonly Filament[], apart = false): Promise<Added> {
  const more: string[] = [], added: string[] = [];
  const done = await change((all) => {
    const next = items(all), rows = [...all.values()].map((e) => ({ ...e }));
    for (const item of list) {
      const had = rowFor(item, apart ? rows.filter((r) => !added.includes(r.key) && !more.includes(r.key)) : rows);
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
  const now = (): Row[] => { const { rows, refs } = useStock.getState(); return rows.filter((r) => { const o = refs.get(r.key); return o && same(o, k); }); }, mine = now(), sum = (l: readonly Row[]): number => l.reduce((s, r) => s + r.item.rolls, 0);
  if (!mine.length) {
    const p = usePrinting.getState().catalog?.filaments.find((f) => f.id === k.productId), c = p?.colours.find((x) => x.name === k.colour);
    return !p || !c || n < 1 ? { kept: true, why: null, undo: NOTHING } : addRows([{ ...rowOf(p, c), rolls: n }]);
  }
  if (n < 1) return change((all) => { const next = items(all); for (const r of mine) next.delete(r.key); return next; });
  return change((all) => {
    // What another window did meanwhile is in the rows by now.
    const next = items(all), rows = now(), before = (r: Row): Row | undefined => mine.find((m) => m.key === r.key);
    let more = Math.round(n) - sum(rows);
    if (!more) return next;
    if (rows.length !== mine.length || rows.some((r) => r.item.rolls !== before(r)?.item.rolls || gramsLeft(r.item) !== gramsLeft(before(r)!.item))) throw new StockRefused(`${called(mine[0]!.item)} was changed in another window meanwhile. Look at it again. Nothing was changed.`);
    // Each purchase keeps its row and its price, also when none of its rolls is left. More rolls go to one that is in use.
    for (const { key, item } of more > 0 ? [...rows.filter((r) => r.item.rolls), ...rows.filter((r) => !r.item.rolls)] : rows) {
      const by = more > 0 ? Math.min(more, Math.max(0, ROLLS_MAX - item.rolls)) : -Math.min(-more, item.rolls);
      if (by) next.set(key, withRolls(item, item.rolls + by));
      more -= by;
    }
    if (more) throw new StockRefused(`${called(mine[0]!.item)} can have ${ROLLS_MAX} rolls of one purchase at most. Nothing was changed.`);
    return next;
  });
}

// ---------------------------------------------------------------- with the file on the computer

export const stockNow = (): Entries<Filament> => inUse().all;
/** Join what is there into the rows here. Refused while the list here has too much: it would be cut there. */
export const takeStock = (there: Entries<Filament>): Promise<void> => alone(() => {
  const now = inUse(), over = overOf(now.all), all = join(FILAMENTS, now.all.values(), there.values());
  if (over) throw new StockRefused(over);
  if (now.joined && all.size === now.all.size && [...all].every(([k, e]) => now.all.get(k) === e)) return;
  keep({ all, joined: true });
});

// ---------------------------------------------------------------- what follows from the rows

let shown = '';
/** The catalogue is there, or has changed, or the rows have. */
function follow(): void {
  const { rows } = useStock.getState(), { catalog: cat, vendors } = usePrinting.getState();
  // The list of before is still to be taken over: written now, it would be lost.
  if (!cat || isOld()) return;
  const all = plainCatalogue(cat), r = resolve(rows, cat, all, vendors === 'ready');
  useStock.setState({ refs: r.refs });
  // Until the other brands are there the stored list stays as it is.
  if (r.waiting.length) return void (vendors === 'idle' && loadVendorCatalog());
  const list: OwnedFilament[] = [];
  for (const { key, item } of rows) {
    const { productId, colour, product } = r.refs.get(key)!, had = list.find((o) => same(o, { productId, colour }));
    // Used up, or a material nobody has settings for: on the list, but nothing to print with.
    if (had) had.rolls += item.rolls;
    else if (item.rolls && canChoose(product)) list.push({ productId, colour, rolls: item.rolls });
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
function show(all: Entries<Filament>): void {
  const rows = live(all), { rows: was, over: said } = useStock.getState(), over = overOf(all);
  if (over !== said) useStock.setState({ over });
  if (rows.length === was.length && rows.every((r, i) => { const o = was[i]!; return r === o || (r.key === o.key && r.at === o.at && sameItem(FILAMENTS, r.item, o.item)); })) return;
  useStock.setState({ rows });
  if (usePrinting.getState().catalog) follow();
  // Nothing of the catalogue is loaded only to start the app: the stored list is there.
  else if (was.length || JSON.stringify(useOwned.getState().list) === '[]') void loadCatalog();
}
usePrinting.subscribe((s, was) => { if (s.catalog !== was.catalog || s.vendors !== was.vendors) follow(); });
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === STOCK_KEY || e.key === null) { unsaved = null; show(inUse().all); } });
  show(inUse().all);
  void stockReady();
}
