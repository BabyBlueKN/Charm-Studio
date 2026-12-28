/**
 * Where the filaments and the saved prints that wait are kept in this browser (W-71): both in one store, and every change of either is one transaction over all windows
 * (`inRoom`). What the screen shows is what was committed. Other windows are told and read again.
 */
import { InventoryShelf, NotStored, UNTIMED } from '@charm-studio/persistence';
import type { BambuCatalog } from '@charm-studio/catalog';
import { storedOwned } from '../printing/ownedFilaments';
import { same } from '../printing/ownedList';
import { ROLLS_MAX } from '../printing/ownedLimits';
import { loadCatalog, loadVendorCatalog } from '../printing/printing';
import type { Roll } from '../state/joinLists';
import { FILAMENTS, gramsLeft, LEFT_MOST, nameWith, type Filament } from './filaments';
import { JOBS, type Job } from './jobs';
import { fromRolls, plainCatalogue } from './known';
import { GONE_MAX, live, readSent, toSend, type Entries, type Entry, type Sent } from './table';

/** Where both were until 2026-12-27. Taken over once; what stood there stays under the same name with `-moved` behind it. */
export const STOCK_KEY = 'charm-studio:inventory-filaments', PRINTS_KEY = 'charm-studio:inventory-prints';
/** When each roll of the list before that one changed. */
const OLD_TIMES_KEY = 'charm-studio:my-filaments-times';
/** In the store. `-before`: the list before its last change; `-unread`: one that could not be opened as it is. `taken`: what was elsewhere before is here. */
const LIST = 'filaments', BEFORE = 'filaments-before', UNREAD = 'filaments-unread', PRINTS = 'prints', PRINTS_UNREAD = 'prints-unread', TAKEN = 'taken';
const FROM: readonly (readonly [place: string, key: string])[] = [[LIST, STOCK_KEY], [BEFORE, `${STOCK_KEY}-before`], [UNREAD, `${STOCK_KEY}-unread`], [PRINTS, PRINTS_KEY]];

/** Nothing was changed. The message is for the person. */
export class NotDone extends Error {}
/** The list would become one that could not be opened again, or something was changed elsewhere meanwhile. */
export class StockRefused extends NotDone {}
/** The browser did not store it. */
export class StockFailed extends NotDone {}
const WHY = {
  full: 'This browser has no room left. Nothing was changed. Delete saved designs that you do not need, and try again.',
  off: 'This browser does not let the app keep anything here. Nothing was changed. A private window can cause this.',
  slow: 'The browser did not answer in time. Nothing was changed. Try again.',
} as const;
const failed = (e: unknown): Error => (e instanceof NotStored ? new StockFailed(WHY[e.why], { cause: e }) : (e as Error));

export interface Kept { all: Entries<Filament>; /** It has been joined with the file on the computer. */ joined: boolean }
export interface Room { stock: Kept; jobs: Entries<Job>; /** When each design was last saved as a print, by the clock of this browser. */ noted: Readonly<Record<string, number>> }
const NONE: Room = { stock: { all: new Map(), joined: false }, jobs: new Map(), noted: {} };

// ---------------------------------------------------------------- what may be stored

const MANY = `The list holds ${FILAMENTS.most} filaments at most. Nothing was changed.`;
export const called = (f: Filament): string => `${nameWith(f.brand, f.product || f.material)} ${f.colour}`.trim();
/**
 * An older version could store more rolls or more filaments than a list may have. Such a list is opened as it stands, never cut: the person puts it right. No change
 * makes it worse (`textOf`), and it is not joined with the computer until then.
 */
const OVER_MOST = 1e6, OVER = { ...FILAMENTS, most: OVER_MOST, columns: FILAMENTS.columns.map((c) => (c.id === 'rolls' || c.id === 'left' ? { ...c, fits: (v: unknown) => (c.id === 'left' && v === null) || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1e9) } : c)) };
const isOver = (f: Filament): boolean => f.rolls > ROLLS_MAX || (f.left ?? 0) > LEFT_MOST;
export function overOf(all: Entries<Filament>): string | null {
  const rows = live(all), many = rows.length - FILAMENTS.most, rolls = rows.filter((e) => isOver(e.item)), say: string[] = [];
  if (many > 0) say.push(`Your list has ${rows.length} filaments, and ${FILAMENTS.most} is the most. Save it as a CSV if you want to keep all of it, then remove ${many}.`);
  if (rolls.length) say.push(`${rolls.slice(0, 3).map((e) => `${called(e.item)} says ${e.item.rolls} rolls`).join(', ')}${rolls.length > 3 ? `, and ${rolls.length - 3} more have too many` : ''}. ${ROLLS_MAX} is the most: write the right number.`);
  return say.length ? `${say.join(' ')} Nothing was cut.` : null;
}
function opened(raw: string | null | undefined, kind = FILAMENTS): Kept | null {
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
/** Every row and removal that can be read. */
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
/** The whole list is looked at before it is written: what could not be opened again is refused. */
function textOf(k: Kept, had: Entries<Filament>): string {
  const n = live(k.all).length;
  if (n > FILAMENTS.most && n > live(had).length) throw new StockRefused(MANY);
  // What was too much before may stay until it is put right, or become less.
  for (const { key, item } of live(k.all)) if (isOver(item)) { const was = had.get(key)?.item; if (!was || item.rolls > was.rolls || gramsLeft(item) > gramsLeft(was)) throw new StockRefused(`${called(item)} would have ${item.rolls} rolls, and ${ROLLS_MAX} is the most. Nothing was changed.`); }
  const text = JSON.stringify({ ...toSend(FILAMENTS, k.all.values()), joined: k.joined });
  if (!opened(text) && !(overOf(k.all) && opened(text, OVER))) throw new StockRefused('One of the values cannot be kept. Nothing was changed.');
  return text;
}
function printsIn(raw: string | undefined): Pick<Room, 'jobs' | 'noted'> | null {
  if (raw === undefined) return NONE;
  try {
    const v = JSON.parse(raw) as { noted?: Record<string, unknown> }, jobs = readSent(JOBS, v);
    return jobs && { jobs, noted: Object.fromEntries(Object.entries(v.noted ?? {}).filter((e): e is [string, number] => Number.isInteger(e[1]) && jobs.has(e[0]))) };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- what was elsewhere before

const old = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
/** The rolls of the list before the Inventory, with their times and what was removed. */
function before(): { rolls: Roll[]; joined: boolean } {
  let t: { joined?: unknown; at?: unknown; removed?: unknown } = {};
  try { t = (JSON.parse(old(OLD_TIMES_KEY) ?? 'null') ?? {}) as typeof t; } catch { /* none */ }
  const numbers = (v: unknown) => new Map(Object.entries(v && typeof v === 'object' ? v : {}).filter((e): e is [string, number] => Number.isInteger(e[1])));
  const at = numbers(t.at), gone = numbers(t.removed), list = storedOwned().filter((o) => !o.productId.startsWith('own:'));
  const removed = [...gone].flatMap(([k, time]): Roll[] => { const cut = k.indexOf('\n'), r = { productId: k.slice(0, cut), colour: k.slice(cut + 1) }; return cut > 0 && !list.some((o) => same(o, r)) ? [{ ...r, rolls: 0, at: time }] : []; });
  return { rolls: [...list.map((o) => ({ ...o, at: at.get(`${o.productId}\n${o.colour}`) ?? UNTIMED })), ...removed], joined: t.joined === true };
}
/** Only that older list is there, and it needs the catalogue to be taken over. */
const needsCatalogue = (): boolean => old(STOCK_KEY) === null && before().rolls.length > 0;
/** What is stored, or what the first change takes over. */
const valuesOf = (kept: ReadonlyMap<string, unknown>): ReadonlyMap<string, string> =>
  new Map(kept.has(TAKEN) ? [...kept].filter((e): e is [string, string] => typeof e[1] === 'string') : FROM.flatMap(([place, key]) => { const raw = old(key); return raw === null ? [] : [[place, raw] as const]; }));

interface Decoded extends Room { /** The stored list could not be read: what was done about it, in words. */ back: string | null; unread: Record<string, string> }
function decode(kept: ReadonlyMap<string, unknown>, cat: BambuCatalog | null): Decoded {
  const values = valuesOf(kept), raw = values.get(LIST), prints = printsIn(values.get(PRINTS)), unread: Record<string, string> = {};
  let stock: Kept = NONE.stock, back: string | null = null;
  if (raw !== undefined) {
    const whole = opened(raw);
    stock = whole ?? opened(raw, OVER) ?? NONE.stock;
    // The first one of a list that is put right step by step is the one to keep.
    if (!whole && (stock === NONE.stock || !values.has(UNREAD))) unread[UNREAD] = raw;
    if (stock === NONE.stock) {
      const was = opened(values.get(BEFORE));
      stock = was ?? rowsIn(raw);
      const n = live(stock.all).length;
      back = was ? 'The list could not be read. It was brought back as it was before the last change. Check what you did last.' : n ? `A part of the list could not be read. ${n} ${n === 1 ? 'filament was' : 'filaments were'} brought back. Check that all are here.` : 'The list could not be read. Open your last CSV to have it back.';
    }
  } else if (!kept.has(TAKEN) && cat) {
    const was = before();
    stock = { all: fromRolls(was.rolls, plainCatalogue(cat)), joined: was.joined };
  }
  if (!prints) unread[PRINTS_UNREAD] = values.get(PRINTS)!;
  return { ...(prints ?? NONE), stock, back, unread };
}

// ---------------------------------------------------------------- one change

let shelf = new InventoryShelf(), taken = false, revision = -1, shown: Room = NONE;
/** What was last committed, as far as this window knows. */
export const shownRoom = (): Room => shown;
/** Told of what is committed now. */
export const roomShown = { stock: (_: Kept & { back: string | null }): void => undefined, jobs: (_: Entries<Job>): void => undefined, /** Nothing could be read. `room`: what is elsewhere from before, to look at. */ failed: (_why: string, _room: Room | null): void => undefined };
/** The same list on the phone and the computer (sharedLists.ts), when that is on. */
export const roomOutside = { changed: (): void => undefined };

function show(room: Room, back: string | null, at: number): void {
  // An answer that is older than what is shown.
  if (at < revision) return;
  revision = at;
  shown = room;
  roomShown.stock({ ...room.stock, back });
  roomShown.jobs(room.jobs);
}

const others = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('charm-studio-inventory') : null;
if (others) others.onmessage = () => void lookAgain();

/** Changes that are not committed yet. A page that is closed now would lose them, so the browser asks first. */
let open = 0;
const ask = (e: Event): void => e.preventDefault();
function waiting(by: 1 | -1): void {
  open += by;
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  if (by > 0 && open === 1) window.addEventListener('beforeunload', ask);
  if (!open) window.removeEventListener('beforeunload', ask);
}
export const unfinished = (): number => open;

/**
 * One change of the filaments, the prints, or both: `work` gets the newest and puts what is to be kept in its place. All of it is stored, or nothing and this throws
 * (`NotDone` has the words for the person). What `work` gives back is given back once it is stored. It must not wait for anything.
 */
export async function inRoom<T>(work: (room: Room) => T): Promise<T> {
  waiting(1);
  try {
    let cat: BambuCatalog | null = null;
    if (!taken && !(taken = (await shelf.read()).kept.has(TAKEN)) && needsCatalogue()) {
      cat = await (before().rolls.some((r) => r.productId.startsWith('v:')) ? loadVendorCatalog() : loadCatalog());
      if (!cat) throw new StockFailed('The list of all filaments did not load. Nothing was changed. Reload the page and try again.');
    }
    let room = NONE, back: string | null = null;
    const done = await shelf.change((kept) => {
      const was = decode(kept, cat), first = !kept.has(TAKEN), put: Record<string, unknown> = first ? { ...Object.fromEntries(valuesOf(kept)), [TAKEN]: '1' } : {};
      room = { stock: was.stock, jobs: was.jobs, noted: was.noted };
      back = was.back;
      const value = work(room), stock = room.stock !== was.stock, prints = room.jobs !== was.jobs || room.noted !== was.noted;
      if (stock || (first && was.stock !== NONE.stock)) {
        // Taken over as it is: only a change is looked at.
        put[LIST] = stock || !valuesOf(kept).has(LIST) ? textOf(room.stock, was.stock.all) : valuesOf(kept).get(LIST);
        const raw = valuesOf(kept).get(LIST);
        if (stock && raw !== undefined && opened(raw)) put[BEFORE] = raw;
        if (stock && was.unread[UNREAD]) put[UNREAD] = was.unread[UNREAD];
        if (stock) back = null;
      }
      if (prints) { put[PRINTS] = JSON.stringify({ ...toSend(JOBS, room.jobs.values()), noted: room.noted }); if (was.unread[PRINTS_UNREAD]) put[PRINTS_UNREAD] = was.unread[PRINTS_UNREAD]; }
      return { put: Object.keys(put).length ? put : null, value: { value, first, wrote: Object.keys(put).length > 0, changed: stock || prints } };
    });
    taken = true;
    if (done.value.first) moveOld();
    show(room, back, done.revision);
    if (done.value.wrote) others?.postMessage(done.revision);
    if (done.value.changed) roomOutside.changed();
    return done.value.value;
  } catch (e) {
    throw failed(e);
  } finally {
    waiting(-1);
  }
}
/** Set aside only when it is safe in its new place. */
function moveOld(): void {
  try { for (const [, key] of FROM) { const raw = localStorage.getItem(key); if (raw !== null) { localStorage.setItem(`${key}-moved`, raw); localStorage.removeItem(key); } } } catch { /* it stays there, and is not read again */ }
}
/** It is asked again after (ms) when the store did not answer. */
const AGAIN = 3000;
let again: ReturnType<typeof setTimeout> | undefined;
/** What is stored now: at the start, and when another window changed it. */
export async function lookAgain(): Promise<void> {
  try {
    const { kept, revision: at } = await shelf.read();
    taken = kept.has(TAKEN);
    if (!taken && (FROM.some(([, key]) => old(key) !== null) || needsCatalogue())) return await inRoom(() => undefined);
    const room = decode(kept, null);
    show(room, room.back, at);
  } catch (e) {
    const why = failed(e);
    if (!(why instanceof NotDone)) throw why;
    roomShown.failed(why.message, revision < 0 ? decode(new Map(), null) : null);
    if (typeof window !== 'undefined') { clearTimeout(again); again = setTimeout(() => void lookAgain(), AGAIN); }
  }
}
/** For tests: another store, as a browser that starts. */
export function setShelf(next: InventoryShelf): void {
  shelf = next;
  taken = false;
  revision = -1;
  shown = NONE;
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  // A window that was put to sleep has not heard of what the others did.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void lookAgain(); });
}
