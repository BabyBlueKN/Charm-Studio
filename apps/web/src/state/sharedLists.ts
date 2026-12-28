/**
 * The filaments, My shapes, the fit tests and what was learned, the same on the phone and the computer (W-27, docs/design/PHONE_AND_COMPUTER.md). Both stay in this
 * browser first, as always; when the server on the owner's computer offers it, they are joined with the files there: what is new
 * comes, and only what was changed here goes. The rule is in joinLists.ts. Nothing waits for it, and without it all works as before.
 */
import { create } from 'zustand';
import { ShapesBlockedError, ShapesFullError, UNTIMED, type ShapeCard } from '@charm-studio/persistence';
import { readShared, sharedFile, type Shared } from '@charm-studio/learning';
import { FILAMENTS, type Filament } from '../inventory/filaments';
import { JOBS } from '../inventory/jobs';
import { roomOutside, StockFailed, StockRefused } from '../inventory/room';
import { takeStock } from '../inventory/stock';
import { takeJobs } from '../inventory/waiting';
import { newer, readSent, toSend, type BadLine, type Entries, type Entry, type TableFault } from '../inventory/table';
import { fitsOutside, takeFits } from '../printing/fitResults';
import { toast } from './app';
import { fitsFile, isShapeId, newerFits, readFits, type Fits } from './joinLists';
import { canShareLearned, fitsLearned, learnedAnswer, learnedOutside, takeLearned } from './learning';
import { shapeMarks, shapesOutside, shapeText, takeShapes } from './shapeLibrary';
import { ask, Told } from './sharedAsk';

export type ListKind = 'filaments' | 'shapes' | 'fits' | 'learned';
/** The folder gave no answer; its file cannot be read; it has no room; another program holds the file; this browser could not store what came; only the saved prints are not joined. */
export type Trouble = 'away' | 'broken' | 'full' | 'open' | 'unsaved' | 'prints';
/** What of Filaments.csv cannot be read: some lines, or all of it. */
export interface FileFaults { bad: BadLine[]; whole: TableFault | null }
const FINE: FileFaults = { bad: [], whole: null };
export const useLists = create<{ /** The server keeps them. */ offered: boolean; filaments: Trouble | null; shapes: Trouble | null; fits: Trouble | null; learned: Trouble | null; file: FileFaults }>(() => ({ offered: false, filaments: null, shapes: null, fits: null, learned: null, file: FINE }));

/** After the last change (ms), and between two tries (ms). */
const SOON = 2000, AGAIN = 60_000;
/** A file that Excel holds is tried again after (ms). While the filaments are looked at, the file is asked for so often (ms), and else so often: hand changes come by themselves. */
const OPEN_AGAIN = 15_000, LOOK = 5000, LOOK_ELSE = 60_000;
/** The answer to what was sent can bring something new (a name that was taken), so it goes round again, but never without end. */
const ROUNDS = 5;
/** How much of My shapes goes at once (characters). */
const PART = 4 * 2 ** 20;

/** The file as it was last seen, by the mark the folder gave it. */
let seen: { mark: string; there: Entries<Filament> } | null = null;
class Unreadable extends Error {}
class PrintsApart extends Error {}
class Unsaved extends Error {}
class Overfull extends Error {}
async function askStock(mine: Entry<Filament>[]): Promise<Entries<Filament>> {
  const a = await ask<{ mark: string; same?: true; bad?: BadLine[] } & Partial<TableFault>>('/filaments', { ...toSend(FILAMENTS, mine), ...(seen && !mine.length && { mark: seen.mark }) });
  if (a.same && seen) return seen.there;
  const file: FileFaults = { bad: a.bad ?? [], whole: a.fault ? { fault: a.fault, line: a.line ?? 1 } : null };
  if (JSON.stringify(file) !== JSON.stringify(useLists.getState().file)) useLists.setState({ file });
  const there = file.whole ? null : readSent(FILAMENTS, a);
  seen = there && { mark: a.mark, there };
  if (file.whole) throw new Unreadable();
  if (!there) throw new Error('not a list');
  return there;
}

export async function matchFilaments(): Promise<void> {
  let there = await askStock([]);
  for (let i = 0; i < ROUNDS; i++) {
    const mine = newer(FILAMENTS, await takeStock(there), there);
    if (!mine.length) return;
    there = await askStock(mine);
  }
}

export async function matchFits(): Promise<void> {
  const fitsOf = (answer: unknown): Fits => { const fits = readFits(answer); if (!fits) throw new Error('not a list'); return fits; };
  let answer: unknown;
  // A server from before there were fit tests: they stay on this device, and nothing is wrong.
  try { answer = await ask('/fits'); } catch (e) { if (e instanceof Told && e.code === 404) return; throw e; }
  let there = fitsOf(answer);
  for (let i = 0; i < ROUNDS; i++) {
    const mine = newerFits(takeFits(there), there);
    if (!mine.length) return;
    there = fitsOf(await ask('/fits', fitsFile(mine)));
  }
}

export async function matchLearned(): Promise<void> {
  const read = (answer: unknown): Shared => { const s = readShared(answer); if (!s) throw new Error('not a list'); return s; };
  let answer: unknown;
  // As for the fit tests: a server from before.
  try { answer = await ask('/learned'); } catch (e) { if (e instanceof Told && e.code === 404) return; throw e; }
  let there = read(answer);
  for (let i = 0; i < ROUNDS; i++) {
    if (!canShareLearned()) return;
    if (!fitsLearned(there)) throw new Overfull();
    // What this browser could not note must not be sent: it would not know later what it shared, and could not remove it for the others.
    if (!takeLearned(there)) throw new Unsaved();
    const more = learnedAnswer(there);
    if (!more) return;
    there = read(await ask('/learned', sharedFile(more)));
  }
}

/** Saved prints that wait. They come with the filaments, and only when both are joined are the two devices in step. */
async function matchPrints(): Promise<void> {
  const read = (v: unknown) => { const all = readSent(JOBS, v); if (!all) throw new PrintsApart(); return all; };
  // The folder answered, and its file of the prints is the trouble: the filaments are the same on both.
  const told = (e: unknown): never => { throw e instanceof Told && [409, 413, 423, 507].includes(e.code) ? new PrintsApart() : e; };
  let answer: unknown;
  // A server from before there were any: they stay on this device, and nothing is wrong.
  try { answer = await ask('/prints'); } catch (e) { if (e instanceof Told && e.code === 404) return; told(e); }
  const there = read(answer), mine = newer(JOBS, await takeJobs(there), there);
  if (mine.length) await takeJobs(read(await ask('/prints', { ...toSend(JOBS, mine) }).catch(told)));
}

interface There { shapes: { id: string; at: number; name: string }[]; removed: { id: string; at: number }[]; refused?: string[] }
type Whole = Omit<ShapeCard, 'at'> & { at: number; text: string };
/** Shapes the folder cannot read. Tried again after a reload. */
const refused = new Set<string>();

export async function matchShapes(): Promise<void> {
  let there = await ask<There>('/shapes');
  for (let i = 0; i < ROUNDS; i++) {
    const before = await shapeMarks(), here = new Set(before.cards.map((c) => c.id));
    await takeShapes(there.shapes, there.removed);
    let missing = there.shapes.filter((s) => !here.has(s.id) && !((before.removed[s.id] ?? 0) > s.at)).map((s) => s.id);
    // In parts, so that a phone never holds all of them at once.
    while (missing.length) {
      const got = await ask<{ shapes: Whole[]; left: string[] }>('/shapes/read', { ids: missing });
      await takeShapes(got.shapes.map(({ id, name, at, kind, savedAt, picture, text }) => ({ id, name, at, whole: { kind, savedAt, picture, text } })), []);
      if (got.left.length >= missing.length) throw new Error('nothing came');
      missing = got.left;
    }
    const { cards, removed } = await shapeMarks(), live = new Map(there.shapes.map((s) => [s.id, s.at])), gone = new Map(there.removed.map((g) => [g.id, g.at]));
    const known = (id: string) => live.get(id) ?? gone.get(id) ?? 0;
    const tell = Object.entries(removed).filter(([id, at]) => at > known(id) && isShapeId(id)).map(([id, at]) => ({ id, at }));
    const send = cards.filter((c) => (c.at ?? UNTIMED) > known(c.id) && isShapeId(c.id) && !refused.has(c.id));
    if (!tell.length && !send.length) return;
    if (tell.length) there = await ask<There>('/shapes', { shapes: [], removed: tell });
    for (let k = 0; k < send.length;) {
      const part = [];
      for (let size = 0; k < send.length && size < PART; k++) {
        const { id, name, kind, savedAt, at = UNTIMED } = send[k]!, text = await shapeText(id);
        if (text === null) continue;
        part.push({ id, at, name, kind, savedAt, drawing: JSON.parse(text) as unknown });
        size += text.length;
      }
      there = await ask<There>('/shapes', { shapes: part, removed: [] });
      for (const id of there.refused ?? []) {
        refused.add(id);
        toast(`“${send.find((c) => c.id === id)?.name}” could not be copied to your computer. Save your shapes to a file to have it elsewhere.`, 'warning', 9000);
      }
    }
  }
}

const match: Record<ListKind, () => Promise<void>> = { filaments: async () => { await matchFilaments(); await matchPrints(); }, shapes: matchShapes, fits: matchFits, learned: matchLearned };
const running = new Map<ListKind, Promise<void>>(), once = new Set<ListKind>(), timers = new Map<ListKind, ReturnType<typeof setTimeout>>();
function inAWhile(kind: ListKind, ms: number): void {
  clearTimeout(timers.get(kind));
  timers.set(kind, setTimeout(() => void matchLists(kind), ms));
}

/** Join one of them with the folder now. Never throws. */
export function matchLists(kind: ListKind): Promise<void> {
  if (!useLists.getState().offered) return Promise.resolve();
  const now = running.get(kind);
  // One at a time in this window; what changed meanwhile goes in one more.
  if (now) { once.add(kind); return now; }
  clearTimeout(timers.get(kind));
  const work = async () => {
    let trouble: Trouble | null = null;
    try {
      await match[kind]();
    } catch (e) {
      // A window that keeps no shapes has none to join; My shapes says so itself.
      trouble = e instanceof ShapesBlockedError ? null : e instanceof Unsaved || e instanceof StockFailed ? 'unsaved' : e instanceof PrintsApart ? 'prints' : e instanceof ShapesFullError || e instanceof Overfull || e instanceof StockRefused || (e instanceof Told && (e.code === 507 || e.code === 413)) ? 'full' : e instanceof Unreadable || (e instanceof Told && e.code === 409) ? 'broken' : e instanceof Told && e.code === 423 ? 'open' : 'away';
    }
    if (useLists.getState()[kind] !== trouble) useLists.setState({ [kind]: trouble });
    if (trouble) once.delete(kind);
    if (trouble === 'away' || trouble === 'unsaved' || trouble === 'prints') inAWhile(kind, AGAIN);
    if (trouble === 'open') inAWhile(kind, OPEN_AGAIN);
  };
  // And one at a time over the windows of this browser.
  const next = (navigator.locks ? navigator.locks.request(`charm-studio:my-${kind}`, work) : work()).then(() => undefined, () => undefined).then(() => {
    running.delete(kind);
    if (once.delete(kind)) return matchLists(kind);
  });
  running.set(kind, next);
  return next;
}

/** So many places show the filaments now. */
let looking = 0;
export function lookAtFilaments(): () => void {
  looking++;
  void matchLists('filaments');
  return () => { looking--; };
}

/** The server offers it (sharedDesigns.ts asks once, at the start of the app). Until `signal` ends. */
export function shareLists(signal: AbortSignal): void {
  useLists.setState({ offered: true });
  roomOutside.changed = () => inAWhile('filaments', SOON);
  shapesOutside.changed = () => inAWhile('shapes', SOON);
  fitsOutside.changed = () => inAWhile('fits', SOON);
  learnedOutside.changed = () => inAWhile('learned', SOON);
  const now = () => { void matchLists('filaments'); void matchLists('shapes'); void matchLists('fits'); void matchLists('learned'); };
  window.addEventListener('online', now, { signal });
  let last = Date.now();
  const ticks = setInterval(() => {
    if (document.hidden || useLists.getState().filaments === 'open' || Date.now() - last < (looking ? LOOK : LOOK_ELSE)) return;
    last = Date.now();
    void matchLists('filaments');
  }, LOOK);
  // Also when it is hidden: a phone stops the page soon after.
  document.addEventListener('visibilitychange', now, { signal });
  signal.addEventListener('abort', () => {
    timers.forEach((t) => clearTimeout(t));
    clearInterval(ticks);
    roomOutside.changed = shapesOutside.changed = fitsOutside.changed = learnedOutside.changed = () => undefined;
  });
  now();
}
