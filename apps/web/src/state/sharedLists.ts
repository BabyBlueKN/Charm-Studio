/**
 * My filaments, My shapes and the fit tests, the same on the phone and the computer (W-27, docs/design/PHONE_AND_COMPUTER.md). Both stay in this
 * browser first, as always; when the server on the owner's computer offers it, they are joined with the files there: what is new
 * comes, and only what was changed here goes. The rule is in joinLists.ts. Nothing waits for it, and without it all works as before.
 */
import { create } from 'zustand';
import { ShapesBlockedError, ShapesFullError, UNTIMED, type ShapeCard } from '@charm-studio/persistence';
import { fitsOutside, takeFits } from '../printing/fitResults';
import { ownedOutside, takeOwned } from '../printing/ownedFilaments';
import { toast } from './app';
import { fitsFile, isShapeId, newerFits, newerRolls, readFits, readRoll, readRolls, rollsFile, type Fits, type Rolls } from './joinLists';
import { shapeMarks, shapesOutside, shapeText, takeShapes } from './shapeLibrary';
import { ask, Told } from './sharedAsk';

export type ListKind = 'filaments' | 'shapes' | 'fits';
/** The folder gave no answer; its file cannot be read; it has no room. */
export type Trouble = 'away' | 'broken' | 'full';
export const useLists = create<{ /** The server keeps them. */ offered: boolean; filaments: Trouble | null; shapes: Trouble | null; fits: Trouble | null }>(() => ({ offered: false, filaments: null, shapes: null, fits: null }));

/** After the last change (ms), and between two tries (ms). */
const SOON = 2000, AGAIN = 60_000;
/** The answer to what was sent can bring something new (a name that was taken), so it goes round again, but never without end. */
const ROUNDS = 5;
/** How much of My shapes goes at once (characters). */
const PART = 4 * 2 ** 20;

function rollsOf(answer: unknown): Rolls {
  const rolls = readRolls(answer);
  if (!rolls) throw new Error('not a list');
  return rolls;
}

export async function matchFilaments(): Promise<void> {
  let there = rollsOf(await ask('/filaments'));
  for (let i = 0; i < ROUNDS; i++) {
    const mine = newerRolls(takeOwned(there), there).filter((r) => readRoll(r, !r.rolls));
    if (!mine.length) return;
    there = rollsOf(await ask('/filaments', rollsFile(mine)));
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

const match: Record<ListKind, () => Promise<void>> = { filaments: matchFilaments, shapes: matchShapes, fits: matchFits };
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
      trouble = e instanceof ShapesBlockedError ? null : e instanceof ShapesFullError || (e instanceof Told && (e.code === 507 || e.code === 413)) ? 'full' : e instanceof Told && e.code === 409 ? 'broken' : 'away';
    }
    if (useLists.getState()[kind] !== trouble) useLists.setState({ [kind]: trouble });
    if (trouble) once.delete(kind);
    if (trouble === 'away') inAWhile(kind, AGAIN);
  };
  // And one at a time over the windows of this browser.
  const next = (navigator.locks ? navigator.locks.request(`charm-studio:my-${kind}`, work) : work()).then(() => undefined, () => undefined).then(() => {
    running.delete(kind);
    if (once.delete(kind)) return matchLists(kind);
  });
  running.set(kind, next);
  return next;
}

/** The server offers it (sharedDesigns.ts asks once, at the start of the app). Until `signal` ends. */
export function shareLists(signal: AbortSignal): void {
  useLists.setState({ offered: true });
  ownedOutside.changed = () => inAWhile('filaments', SOON);
  shapesOutside.changed = () => inAWhile('shapes', SOON);
  fitsOutside.changed = () => inAWhile('fits', SOON);
  const now = () => { void matchLists('filaments'); void matchLists('shapes'); void matchLists('fits'); };
  window.addEventListener('online', now, { signal });
  // Also when it is hidden: a phone stops the page soon after.
  document.addEventListener('visibilitychange', now, { signal });
  signal.addEventListener('abort', () => {
    timers.forEach((t) => clearTimeout(t));
    ownedOutside.changed = shapesOutside.changed = fitsOutside.changed = () => undefined;
  });
  now();
}
