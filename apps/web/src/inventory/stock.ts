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
import type { Roll } from '../state/joinLists';
import { FILAMENTS, gramsLeft, withLeft, withRolls, type Filament } from './filaments';
import { fromRolls, plainCatalogue, canChoose, resolve, rowOf, withOwn, type Known, type Ref } from './known';
import { freeKey, join, live, readSent, sameItem, toSend, type Entries, type Entry } from './table';

export const STOCK_KEY = 'charm-studio:inventory-filaments';
/** When each roll of the list before last changed. */
const OLD_TIMES_KEY = 'charm-studio:my-filaments-times';

export type Row = Entry<Filament> & { item: Filament };
export const useStock = create<{ rows: Row[]; /** What each row is in the catalogue, or beside it; missing while that is not known yet. */ refs: ReadonlyMap<string, Ref> }>(() => ({ rows: [], refs: new Map() }));

interface Kept { all: Entries<Filament>; /** It has been joined with the file on the computer. */ joined: boolean }
/** Null: this browser has only the list of before, or none. */
function stored(): Kept | null {
  try {
    const raw = localStorage.getItem(STOCK_KEY);
    if (raw === null) return null;
    const v = JSON.parse(raw) as { joined?: unknown }, all = readSent(FILAMENTS, v);
    return all && { all, joined: v.joined === true };
  } catch {
    return null;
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
    if (isOld()) keep({ all: fromRolls(before().rolls, plainCatalogue(cat)), joined: old.joined });
    return true;
  })();
  return taking;
}

const inUse = (): Kept => unsaved ?? stored() ?? NONE;
function keep(k: Kept): boolean {
  try {
    localStorage.setItem(STOCK_KEY, JSON.stringify({ ...toSend(FILAMENTS, k.all.values()), joined: k.joined }));
    unsaved = null;
  } catch {
    unsaved = k;
  }
  show(k.all);
  return !unsaved;
}

/** The same list on the phone and the computer (sharedLists.ts), when that is on. */
export const stockOutside = { changed: (): void => undefined };

/** Change the rows, starting from what is stored: another window may have changed them. False when it could not be kept. */
function change(work: (all: ReadonlyMap<string, Row>) => Map<string, Filament>): boolean {
  if (isOld()) return false;
  const { all: was, joined } = inUse(), next = work(new Map(live(was).map((e) => [e.key, e]))), all = new Map<string, Entry<Filament>>();
  for (const [key, item] of next) { const old = was.get(key); all.set(key, old && sameItem(FILAMENTS, old.item, item) ? old : { key, at: later(old?.at), item }); }
  // Until the first joining a removal is not noted: that one keeps everything.
  for (const e of was.values()) if (!all.has(e.key) && (joined || !e.item)) all.set(e.key, e.item ? { key: e.key, at: later(e.at), item: null } : e);
  const kept = keep({ all, joined });
  stockOutside.changed();
  return kept;
}
const items = (all: ReadonlyMap<string, Row>) => new Map([...all].map(([k, e]) => [k, e.item]));

/** Another name is another filament for the file, so the row then has another key, which is told. */
export function setRow(key: string, item: Filament): { key: string; kept: boolean } {
  let to = key;
  const kept = change((all) => {
    const base = FILAMENTS.keyOf(item), next = new Map<string, Filament>();
    if (base && base !== key.split('\n')[0]) to = freeKey(base, all);
    // In the same place, so that the list does not jump.
    for (const [k, i] of items(all)) next.set(k === key ? to : k, k === key ? item : i);
    if (!next.has(to)) next.set(to, item);
    return next;
  });
  return { key: to, kept };
}
/** Several at once; rows that are gone by now stay gone. */
export const setRows = (to: ReadonlyMap<string, Filament>): boolean => !to.size || change((all) => new Map([...items(all)].map(([k, i]) => [k, to.get(k) ?? i])));
export const removeRow = (key: string): boolean => change((all) => { const next = items(all); next.delete(key); return next; });
/** The list as it was before, to take back what was just done. */
export function takeBack(): () => boolean {
  const was = new Map(useStock.getState().rows.map((r) => [r.key, r.item]));
  return () => change(() => new Map(was));
}
/** A list in which the numbers are what someone has: its filaments take the place of the same ones here, and others stay. */
export function takeList(list: readonly Filament[]): Added {
  const more: string[] = [], added: string[] = [];
  const kept = change((all) => {
    const next = items(all), rows = [...all.values()], done = new Set<string>();
    for (const item of list) {
      const had = sameRow(item, rows.filter((r) => !done.has(r.key))), key = had?.key ?? freeKey(FILAMENTS.keyOf(item), next);
      done.add(key);
      next.set(key, item);
      (had ? more : added).push(key);
    }
    return next;
  });
  return { more, added, kept };
}

export interface Added { /** The rows of the list that were there before and have more rolls now. */ more: string[]; added: string[]; kept: boolean }
/** Which row of the list a new one is: the same filament, whatever it is called. */
export function sameRow(item: Filament, among: readonly Row[] = useStock.getState().rows): Row | undefined {
  const cat = usePrinting.getState().catalog, base = FILAMENTS.keyOf(item);
  const ref = cat && resolve([{ key: 'new', item }], cat, plainCatalogue(cat), true).refs.get('new'), { refs } = useStock.getState();
  return among.find((r) => r.key.split('\n')[0] === base) ?? (ref && !ref.own ? among.find((r) => { const o = refs.get(r.key); return o && same(o, ref); }) : undefined);
}
/** New rolls of a filament that is on the list: its number goes up, and what was not known of it is filled in. */
function withMore(was: Filament, item: Filament): Filament {
  const full = was.left === null && item.left === null && (was.grams === item.grams || !was.rolls), left = gramsLeft(was) + gramsLeft(item), rolls = withRolls({ ...was, left: null }, was.rolls + item.rolls).rolls;
  const out = { ...was, grams: was.rolls ? was.grams : item.grams, rolls };
  for (const id of ['material', 'code', 'price', 'bought', 'shop', 'notes'] as const) if (!out[id]) out[id] = item[id];
  return full ? { ...out, left: null, hex: was.hex.length ? was.hex : item.hex } : withLeft({ ...out, hex: was.hex.length ? was.hex : item.hex }, left);
}
/** Put filaments on the list: one that is there gets more rolls. */
export function addRows(list: readonly Filament[]): Added {
  const more: string[] = [], added: string[] = [];
  const kept = change((all) => {
    const next = items(all), rows = [...all.values()].map((e) => ({ ...e }));
    for (const item of list) {
      const had = sameRow(item, rows);
      if (had) { had.item = withMore(had.item, item); next.set(had.key, had.item); if (!added.includes(had.key) && !more.includes(had.key)) more.push(had.key); continue; }
      const key = freeKey(FILAMENTS.keyOf(item), next);
      next.set(key, item);
      added.push(key);
      rows.push({ key, at: 1, item });
    }
    return next;
  });
  return { more, added, kept };
}
/** The number of rolls of a filament of the catalogue; 0 takes it off, more on a list without it puts it there. */
export function setRolls(k: Known, n: number): boolean {
  const { rows, refs } = useStock.getState(), mine = rows.filter((r) => { const o = refs.get(r.key); return o && same(o, k); }), [first, ...others] = mine;
  if (!first) {
    const p = usePrinting.getState().catalog?.filaments.find((f) => f.id === k.productId), c = p?.colours.find((x) => x.name === k.colour);
    return !p || !c || n < 1 || addRows([{ ...rowOf(p, c), rolls: n }]).kept;
  }
  if (n < 1) return change((all) => { const next = items(all); for (const r of mine) next.delete(r.key); return next; });
  return setRow(first.key, withRolls(first.item, Math.max(1, n - others.reduce((s, r) => s + r.item.rolls, 0)))).kept;
}

// ---------------------------------------------------------------- with the file on the computer

export const stockNow = (): Entries<Filament> => inUse().all;
/** Join what is there into the rows here. */
export function takeStock(there: Entries<Filament>): void {
  const now = inUse(), all = join(FILAMENTS, now.all.values(), there.values());
  if (now.joined && all.size === now.all.size && [...all].every(([k, e]) => now.all.get(k) === e)) return;
  keep({ all, joined: true });
}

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
  const rows = live(all), was = useStock.getState().rows;
  if (rows.length === was.length && rows.every((r, i) => r === was[i])) return;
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
