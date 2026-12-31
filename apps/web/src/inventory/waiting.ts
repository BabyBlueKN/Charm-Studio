/**
 * Saved prints that wait to be printed (W-71): what they still take is planned, and "Printed" takes it off the filaments. In this browser
 * first (`room.ts`), and joined with the folder on the owner's computer like the filaments themselves (state/sharedLists.ts).
 */
import { create } from 'zustand';
import { couldTake } from '@charm-studio/bambu3mf/needs';
import type { BambuCatalog } from '@charm-studio/catalog';
import { inventoryDefaults } from '@charm-studio/defaults';
import { later } from '@charm-studio/persistence';
import { madeOutside, type MadeJob } from '../printing/madeFiles';
import { usePrinting } from '../printing/printing';
import { notePrintFacts } from '../state/learnedUse';
import { toast } from '../state/app';
import { usableGrams, type Filament } from './filaments';
import { jobOf, JOBS, NAME_MAX, type Job } from './jobs';
import { spoolOfSlot, type Known } from './known';
import { lessGrams, levelOf, takeFrom, type Level, type Use, type UsedSpool } from './needs';
import { inRoom, NotDone, roomShown, shownRoom, StockRefused, type Room } from './room';
import { alter, giveBack, once, refsOf, useStock, whyNot, type Row, type Step, type Undo, type Undone } from './stock';
import { join, live, sameItem, type Entries, type Entry } from './table';

const LOW_KEY = 'charm-studio:inventory-low';
export type Waiting = Entry<Job> & { item: Job };
export const useWaiting = create<{ jobs: Waiting[] }>(() => ({ jobs: [] }));
export const jobsNow = (): Entries<Job> => shownRoom().jobs;
roomShown.jobs = (all) => {
  const jobs = live(all).sort((a, b) => b.at - a.at), was = useWaiting.getState().jobs;
  if (jobs.length !== was.length || jobs.some((j, i) => j.key !== was[i]!.key || j.at !== was[i]!.at)) useWaiting.setState({ jobs });
};
/** Change the prints within `inRoom`. */
function put(room: Room, work: (all: Map<string, Entry<Job>>) => void): void {
  const all = new Map(room.jobs);
  work(all);
  // The oldest ones go when there are more than are kept.
  for (const e of live(all).sort((a, b) => b.at - a.at).slice(JOBS.most)) all.set(e.key, { key: e.key, at: later(e.at), item: null });
  room.jobs = all;
}
/** Join what is there into the prints here, and give what is here then. */
export const takeJobs = (there: Entries<Job>): Promise<Entries<Job>> => inRoom((room) => {
  const now = room.jobs, all = join(JOBS, now.values(), there.values());
  if (all.size !== now.size || [...all].some(([k, e]) => { const o = now.get(k); return !o || o.at !== e.at || !sameItem(JOBS, o.item, e.item); })) put(room, (jobs) => { jobs.clear(); all.forEach((e, k) => jobs.set(k, e)); });
  return room.jobs;
});

/** What a saved file is called here: each printer's file of a figure waits by itself, and only the next one for that printer takes its place. A second file for the same printer has more words after its id, and goes with the first. */
export const jobId = (subject: string, part?: string): string => (part ? `${subject} ${part}` : subject);
const short = (printer: string): string => printer.replace(/^Bambu Lab /, '');

let lastSaved = 0;
/** When a file is saved, before anything waits: two at the same moment are still one after the other. */
export const savedNow = (): number => (lastSaved = Math.max(Date.now(), lastSaved + 1));
/**
 * A file was saved. A whole one takes the place of the two sides of the same design, and a side that of the whole one. `at`: when it was saved. One that was saved before
 * what waits now, and is noted late, changes nothing: false. A second file for the same printer (tiny parts) goes beside the first, and a new first one takes the place of both.
 */
export async function noteJob({ subject, printer, name, about, uses, facts }: MadeJob, side?: string, at = savedNow()): Promise<boolean> {
  const more = printer ? short(printer.name) : side, item = jobOf({ id: jobId(subject, printer?.id ?? side), name: more ? `${name.slice(0, NAME_MAX - more.length - 2)}, ${more}` : name, about, uses: [...uses] });
  if (!item) return true;
  const noted = await inRoom((room) => {
    const takes = (id: string): boolean => id === item.id || (printer ? id.startsWith(`${item.id} `) : side ? id === subject : id.startsWith(`${subject} `));
    // What is noted now would have been taken away by one of these, had they come in turn.
    const beats = (id: string): boolean => (printer ? id === item.id || item.id.startsWith(`${id} `) : takes(id)), newer = (id: string): boolean => { const t = room.noted[id]; return t !== undefined && t > at && t <= Math.max(Date.now() + 1000, lastSaved); };
    // A time that is still to come (but for `savedNow`) is from a clock that was put back.
    if (Object.keys(room.noted).some((id) => beats(id) && newer(id))) return false;
    put(room, (all) => {
      for (const e of [...all.values()]) if (e.item && e.key !== item.id && takes(e.key) && !newer(e.key)) all.set(e.key, { key: e.key, at: later(e.at), item: null });
      all.set(item.id, { key: item.id, at: later(all.get(item.id)?.at), item });
    });
    room.noted = { ...Object.fromEntries(Object.entries(room.noted).filter(([id]) => room.jobs.has(id))), [item.id]: at };
    return true;
  });
  // Under the name the print is asked about once it is printed.
  if (noted && facts) notePrintFacts(item.id, facts);
  return noted;
}
/** Nobody pressed a button for it, so it is said what is there and what is not. */
export async function noteSaved(job: MadeJob, side?: string, at = savedNow()): Promise<void> {
  try {
    await noteJob(job, side, at);
  } catch (e) {
    if (!(e instanceof NotDone)) throw e;
    toast(`Your file for ${job.name} is saved, but it is not noted as waiting to be printed, so its grams are not planned. ${e.message}`, 'warning', 30_000, { label: 'Try again', run: () => void noteSaved(job, side, at) });
  }
}
export interface Dropped { why: string | null; undo: Undo }
/** It will not be printed. Null: it does not wait any more. */
export const dropJob = (id: string): Promise<Dropped | null> => inRoom((room) => drop(room, id)).then((was) => was && ({ why: null, undo: once(() => inRoom((room) => { back(room, was); return DONE; })) }), (e: unknown) => ({ why: whyNot(e), undo: NOT_DONE }));
const DONE: Undone = { kept: true, why: null, skipped: 0 }, NOT_DONE: Undo = () => Promise.resolve(DONE);
function drop(room: Room, id: string): Job | null {
  const e = room.jobs.get(id);
  if (!e?.item) return null;
  put(room, (all) => all.set(id, { key: id, at: later(e.at), item: null }));
  return e.item;
}
/** One that was saved again meanwhile stays. */
const back = (room: Room, job: Job): void => { const e = room.jobs.get(job.id); if (!e?.item) put(room, (all) => all.set(job.id, { key: job.id, at: later(e?.at), item: job })); };

/** The rows of the list that are this filament. */
export function rowsOf(known: Known | null, { rows, refs }: Pick<ReturnType<typeof useStock.getState>, 'rows' | 'refs'> = useStock.getState()): Row[] {
  return known ? rows.filter((r) => { const o = refs.get(r.key); return o?.productId === known.productId && o.colour === known.colour; }) : [];
}
export const keyOfSpool = (k: Known): string => `${k.productId}\n${k.colour}`;
/** What is about to be saved: a design, whose files stand in for each other, or a figure for these printers. */
export interface Saving { subject: string; printers?: readonly string[] | undefined }
/** Whether a waiting print goes when that is saved: of a figure only the one for the same printer, never one that names none. */
const replaced = (id: string, { subject, printers }: Saving): boolean => (printers ? printers.some((p) => id === jobId(subject, p) || id.startsWith(`${jobId(subject, p)} `)) : id === subject || id.startsWith(`${subject} `));
/** What each filament is planned for, g. `but`: what a new file would be saved as, see `replaced`. `most`: what estimates could really come to. */
export function plannedFor(jobs: readonly Waiting[], cat: BambuCatalog | null, but: Saving | null = null, most = false): Map<string, number> {
  const out = new Map<string, number>();
  for (const { item } of jobs) {
    if (but && replaced(item.id, but)) continue;
    for (const u of item.uses) { const k = spoolOfSlot(cat, u.of); if (k) out.set(keyOfSpool(k), (out.get(keyOfSpool(k)) ?? 0) + (most && item.about ? couldTake(u.grams, item.uses.length > 1 ? 'several' : 'one') : u.grams)); }
  }
  return out;
}
export function plannedByRow(rows: readonly Row[], refs: ReadonlyMap<string, Known>, all: ReadonlyMap<string, number>): Map<string, number> {
  const groups = new Map<string, Row[]>(), out = new Map<string, number>();
  for (const r of rows) {
    const at = refs.get(r.key);
    if (!at) continue;
    const key = keyOfSpool(at);
    if (!all.has(key)) continue;
    const group = groups.get(key) ?? [];
    group.push(r);
    groups.set(key, group);
  }
  for (const [key, group] of groups) {
    const taken = takeFrom(group.map((r) => r.item), all.get(key)!);
    group.forEach((r, i) => out.set(r.key, taken[i]!));
  }
  return out;
}
export interface Planned { sure: ReadonlyMap<string, number>; most: ReadonlyMap<string, number> }
export const plannedOf = (jobs: readonly Waiting[], cat: BambuCatalog | null, but: Saving | null): Planned => ({ sure: plannedFor(jobs, cat, but), most: plannedFor(jobs, cat, but, true) });
export const levelFor = (of: UsedSpool, grams: number, most: number, cat: BambuCatalog | null, planned: Planned): Level | null => {
  const k = spoolOfSlot(cat, of), rows = rowsOf(k);
  if (!k || !rows.length) return null;
  const key = keyOfSpool(k), sure = planned.sure.get(key) ?? 0;
  return levelOf(grams, rows.map((r) => r.item), sure, most + (planned.most.get(key) ?? 0) - sure);
};

export interface Printed { /** Filaments that are not on the list, so nothing was taken off. */ missing: Use[]; /** Taken off, g. */ grams: number; /** What is left of each now, g, of all its rows together. */ left: { of: Use['of']; grams: number }[]; /** Why nothing was done; then the print still waits. */ why: string | null; undo: Undo }
/** Its grams go off the list, and it waits no more: both, or nothing. `share`: how much of it was printed, 0 to 1. Null: it does not wait any more. */
export const printed = (id: string, share = 1): Promise<Printed | null> => inRoom((room) => {
  const job = room.jobs.get(id)?.item, cat = usePrinting.getState().catalog;
  if (!job) return null;
  if (!cat) throw new StockRefused('The list of all filaments is not here yet. Nothing was changed. Try again in a moment.');
  const list = (): { rows: Row[]; refs: ReturnType<typeof refsOf> } => { const rows: Row[] = live(room.stock.all); return { rows, refs: refsOf(rows) }; }, here = list(), missing: Use[] = [], now = new Map<string, Filament>();
  // One filament that is used twice is taken off once, in one sum: small grams would be lost one by one.
  const uses: Use[] = [];
  for (const u of job.uses) {
    const key = (x: Use): string => { const k = spoolOfSlot(cat, x.of); return k ? keyOfSpool(k) : JSON.stringify(x.of); }, had = uses.findIndex((x) => key(x) === key(u));
    if (had < 0) uses.push(u); else uses[had] = { ...uses[had]!, grams: uses[had]!.grams + u.grams };
  }
  for (const u of uses) {
    const rows = rowsOf(spoolOfSlot(cat, u.of), here).map((r) => ({ key: r.key, item: now.get(r.key) ?? r.item }));
    if (!rows.length) { missing.push(u); continue; }
    takeFrom(rows.map((r) => r.item), u.grams * share).forEach((g, i) => { if (g > 0) now.set(rows[i]!.key, lessGrams(rows[i]!.item, g)); });
  }
  const steps: Step[] = alter(room, (all) => new Map([...all].map(([k, e]) => [k, now.get(k) ?? e.item]))), after = list();
  drop(room, id);
  return { job, steps, missing, grams: steps.reduce((n, s) => n + usableGrams(s.was!) - usableGrams(s.now!), 0), left: uses.filter((u) => !missing.includes(u)).map((u) => ({ of: u.of, grams: rowsOf(spoolOfSlot(cat, u.of), after).reduce((n, r) => n + usableGrams(r.item), 0) })) };
}).then(
  (r) => r && { missing: r.missing, grams: r.grams, left: r.left, why: null, undo: once(() => inRoom((room) => { const skipped = giveBack(room, r.steps); back(room, r.job); return { ...DONE, skipped }; })) },
  (e: unknown) => ({ missing: [], grams: 0, left: [], why: whyNot(e), undo: NOT_DONE }),
);

// ---------------------------------------------------------------- running low

const readLow = (): number => { try { const n = Number(localStorage.getItem(LOW_KEY) ?? NaN); return Number.isInteger(n) && n >= 0 && n <= 5000 ? n : inventoryDefaults.lowGrams; } catch { return inventoryDefaults.lowGrams; } };
/** From how many grams on a filament is running low: a choice of the person, on this device. */
export const useLow = create<{ grams: number }>(() => ({ grams: readLow() }));
export function setLow(grams: number): void {
  useLow.setState({ grams });
  try { localStorage.setItem(LOW_KEY, String(grams)); } catch { /* storage is off */ }
}

madeOutside.saved = (job, side) => void noteSaved(job, side);
