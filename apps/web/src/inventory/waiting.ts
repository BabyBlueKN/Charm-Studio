/**
 * Saved prints that wait to be printed (W-71): what they still take is planned, and "Printed" takes it off the filaments. In this browser
 * first, and joined with the folder on the owner's computer like the filaments themselves (state/sharedLists.ts).
 */
import { create } from 'zustand';
import { couldTake } from '@charm-studio/bambu3mf/needs';
import type { BambuCatalog } from '@charm-studio/catalog';
import { inventoryDefaults } from '@charm-studio/defaults';
import { later } from '@charm-studio/persistence';
import { madeOutside, type MadeJob } from '../printing/madeFiles';
import { usePrinting } from '../printing/printing';
import { notePrintFacts } from '../state/learnedUse';
import { FILAMENTS, type Filament } from './filaments';
import { jobOf, JOBS, NAME_MAX, type Job } from './jobs';
import { spoolOfSlot, type Known } from './known';
import { lessGrams, levelOf, moreGrams, takeFrom, type Level, type Use, type UsedSpool } from './needs';
import { setRows, useStock, type Row } from './stock';
import { join, live, readSent, sameItem, toSend, type Entries, type Entry } from './table';

const KEY = 'charm-studio:inventory-prints', LOW_KEY = 'charm-studio:inventory-low';
export type Waiting = Entry<Job> & { item: Job };
export const useWaiting = create<{ jobs: Waiting[] }>(() => ({ jobs: [] }));
/** The same on the phone and the computer (sharedLists.ts), when that is on. */
export const jobsOutside = { changed: (): void => undefined };

/** The last change could not be stored, so what is here is the newer one. */
let unsaved: Entries<Job> | null = null;
export function jobsNow(): Entries<Job> {
  if (unsaved) return unsaved;
  try { return readSent(JOBS, JSON.parse(localStorage.getItem(KEY) ?? 'null')) ?? new Map(); } catch { return new Map(); }
}
function keep(all: Entries<Job>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(toSend(JOBS, all.values())));
    unsaved = null;
  } catch {
    unsaved = all;
  }
  show(all);
}
function show(all: Entries<Job>): void {
  useWaiting.setState({ jobs: live(all).sort((a, b) => b.at - a.at) });
}
function change(work: (all: Map<string, Entry<Job>>) => void): void {
  const all = new Map(jobsNow());
  work(all);
  // The oldest ones go when there are more than are kept.
  for (const e of live(all).sort((a, b) => b.at - a.at).slice(JOBS.most)) all.set(e.key, { key: e.key, at: later(e.at), item: null });
  keep(all);
  jobsOutside.changed();
}
export function takeJobs(there: Entries<Job>): void {
  const now = jobsNow(), all = join(JOBS, now.values(), there.values());
  if (all.size === now.size && [...all].every(([k, e]) => { const o = now.get(k); return o && o.at === e.at && sameItem(JOBS, o.item, e.item); })) return;
  keep(all);
}

/** What a saved file is called here: each printer's file of a figure waits by itself, and only the next one for that printer takes its place. A second file for the same printer has more words after its id, and goes with the first. */
export const jobId = (subject: string, part?: string): string => (part ? `${subject} ${part}` : subject);
const short = (printer: string): string => printer.replace(/^Bambu Lab /, '');
/** A file was saved. A whole one takes the place of the two sides of the same design, and a side that of the whole one. */
export function noteJob({ subject, printer, name, about, uses, facts }: MadeJob, side?: string): void {
  const more = printer ? short(printer.name) : side, item = jobOf({ id: jobId(subject, printer?.id ?? side), name: more ? `${name.slice(0, NAME_MAX - more.length - 2)}, ${more}` : name, about, uses: [...uses] });
  if (!item) return;
  // Under the name the print is asked about once it is printed.
  if (facts) notePrintFacts(item.id, facts);
  change((all) => {
    if (printer) for (const e of [...all.values()]) if (e.item && e.key.startsWith(`${item.id} `)) all.set(e.key, { key: e.key, at: later(e.at), item: null });
    if (!printer) for (const e of [...all.values()]) if (e.item && e.key !== item.id && (side ? e.key === subject : e.key.startsWith(`${subject} `))) all.set(e.key, { key: e.key, at: later(e.at), item: null });
    all.set(item.id, { key: item.id, at: later(all.get(item.id)?.at), item });
  });
}
/** It will not be printed. */
export function dropJob(id: string): () => void {
  const was = jobsNow().get(id)?.item;
  change((all) => { const e = all.get(id); if (e?.item) all.set(id, { key: id, at: later(e.at), item: null }); });
  return () => { if (was) back(was); };
}
const back = (job: Job): void => change((all) => { const e = all.get(job.id); if (!e?.item) all.set(job.id, { key: job.id, at: later(e?.at), item: job }); });

/** The rows of the list that are this filament. */
export function rowsOf(known: Known | null): Row[] {
  const { rows, refs } = useStock.getState();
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
export interface Planned { sure: ReadonlyMap<string, number>; most: ReadonlyMap<string, number> }
export const plannedOf = (jobs: readonly Waiting[], cat: BambuCatalog | null, but: Saving | null): Planned => ({ sure: plannedFor(jobs, cat, but), most: plannedFor(jobs, cat, but, true) });
export const levelFor = (of: UsedSpool, grams: number, most: number, cat: BambuCatalog | null, planned: Planned): Level | null => {
  const k = spoolOfSlot(cat, of), rows = rowsOf(k);
  if (!k || !rows.length) return null;
  const key = keyOfSpool(k), sure = planned.sure.get(key) ?? 0;
  return levelOf(grams, rows.map((r) => r.item), sure, most + (planned.most.get(key) ?? 0) - sure);
};

export interface Printed { /** Filaments that are not on the list, so nothing was taken off. */ missing: Use[]; /** Taken off, g. */ grams: number; undo: () => void }
/** Its grams go off the list. `share`: how much of it was printed, 0 to 1. */
export function printed(id: string, share = 1): Printed | null {
  const job = jobsNow().get(id)?.item, cat = usePrinting.getState().catalog;
  if (!job || !cat) return null;
  const missing: Use[] = [], off = new Map<string, { was: Filament; now: Filament; grams: number }>();
  for (const u of job.uses) {
    const rows = rowsOf(spoolOfSlot(cat, u.of)).map((r) => ({ key: r.key, item: off.get(r.key)?.now ?? r.item, was: off.get(r.key)?.was ?? r.item }));
    if (!rows.length) { missing.push(u); continue; }
    takeFrom(rows.map((r) => r.item), u.grams * share).forEach((g, i) => { const r = rows[i]!; if (g > 0) off.set(r.key, { was: r.was, now: lessGrams(r.item, g), grams: (off.get(r.key)?.grams ?? 0) + g }); });
  }
  setRows(new Map([...off].map(([k, o]) => [k, o.now])));
  dropJob(id);
  return {
    missing, grams: [...off.values()].reduce((n, o) => n + o.grams, 0),
    undo: () => {
      const rows = new Map(useStock.getState().rows.map((r) => [r.key, r.item])), to = new Map<string, Filament>();
      // Changed again meanwhile: then the grams come back on top of that.
      for (const [k, o] of off) { const now = rows.get(k); if (now) to.set(k, sameItem(FILAMENTS, now, o.now) ? o.was : moreGrams(now, o.grams)); }
      setRows(to);
      back(job);
    },
  };
}

// ---------------------------------------------------------------- running low

const readLow = (): number => { try { const n = Number(localStorage.getItem(LOW_KEY) ?? NaN); return Number.isInteger(n) && n >= 0 && n <= 5000 ? n : inventoryDefaults.lowGrams; } catch { return inventoryDefaults.lowGrams; } };
/** From how many grams on a filament is running low: a choice of the person, on this device. */
export const useLow = create<{ grams: number }>(() => ({ grams: readLow() }));
export function setLow(grams: number): void {
  useLow.setState({ grams });
  try { localStorage.setItem(LOW_KEY, String(grams)); } catch { /* storage is off */ }
}

madeOutside.saved = noteJob;
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { unsaved = null; show(jobsNow()); } if (e.key === LOW_KEY || e.key === null) useLow.setState({ grams: readLow() }); });
  show(jobsNow());
}
