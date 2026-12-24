/**
 * "My shapes" (W-11): the user's own drawings, kept in this browser and not in a project, so they can
 * be added to any design. A shape is a whole cookie (its stamp with the outline, the lines and all
 * settings, its cutter and its handle) or outlines only, at their real size in millimetres.
 *
 * Until 2026-12-22 shapes were outlines in localStorage. Those are taken over once; what cannot be read
 * there stays there.
 */
import { create } from 'zustand';
import { union, type Region } from '@charm-studio/contours';
import { readSavedCookie, savedCookie, type NodeId, type Project } from '@charm-studio/document';
import { ShapeShelf, SHAPE_NAME_MAX, SHAPES_MAX, UNTIMED, type NewShape, type ShapeCard } from '@charm-studio/persistence';
import { cleanName, cookieShapeOf, piecesShapeOf, SHAPES_FILE_MAX_BYTES, shapesFileText, stampOf } from './shapesFile';
import { splitResults } from '../split/splitResults';
import { withDetails } from './wording';

export interface SavedShape {
  /** Its card; none for a shape that could only be read from the old place. */
  id?: string;
  name: string;
  regions: Region[];
  savedAt: number;
}

export const SHAPE_LIBRARY_KEY = 'charm.shapeLibrary.v1';

const isPt = (q: unknown): q is [number, number] => Array.isArray(q) && q.length === 2 && q.every((v) => typeof v === 'number' && Number.isFinite(v));
const isRing = (r: unknown): r is [number, number][] => Array.isArray(r) && r.length >= 3 && r.every(isPt);
const isRegion = (g: unknown): g is Region => !!g && typeof g === 'object' && isRing((g as Region).outer) && Array.isArray((g as Region).holes) && (g as Region).holes.every(isRing);
const isSaved = (s: unknown): s is SavedShape => {
  const v = s as SavedShape | null;
  return !!v && typeof v === 'object' && typeof v.name === 'string' && v.name.length > 0 && v.name.length <= SHAPE_NAME_MAX &&
    Array.isArray(v.regions) && v.regions.length > 0 && v.regions.every(isRegion) && typeof v.savedAt === 'number';
};

/** Parse the old stored data into what is a shape and what is not. */
function readOld(raw: string | null | undefined): { good: SavedShape[]; bad: unknown[] } {
  try {
    const v: unknown = JSON.parse(raw || '[]');
    return Array.isArray(v) ? { good: v.filter(isSaved), bad: v.filter((s) => !isSaved(s)) } : { good: [], bad: [] };
  } catch {
    return { good: [], bad: [] };
  }
}
/** The old stored shapes, without anything malformed. */
export const parseLibrary = (raw: string | null | undefined): SavedShape[] => readOld(raw).good;

/** Centre regions on the origin (by their bounds), rounded to 0.0001 mm like the clipping grid. */
export function centred(regions: readonly Region[]): Region[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of regions) for (const [x, y] of g.outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const r = (v: number) => Math.round(v * 1e4) / 1e4;
  const ring = (rg: readonly (readonly [number, number])[]) => rg.map(([x, y]) => [r(x - cx), r(y - cy)] as [number, number]);
  return regions.map((g) => ({ outer: ring(g.outer), holes: g.holes.map(ring) }));
}

interface LibraryState {
  /** Everything in My shapes, newest first; null until it has been read. */
  cards: ShapeCard[] | null;
  /** The shapes that are outlines only, to add to a picture as pieces, by name. */
  shapes: SavedShape[];
  /** Why My shapes cannot be shown, in plain words. */
  problem: string | null;
}

const oldPlace = (): Storage | null => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};

export const useShapeLibrary = create<LibraryState>(() => ({ cards: null, shapes: [], problem: null }));

let shelf = new ShapeShelf(undefined, splitResults);
/** Other windows of the app: told of every change, so their lists are right too. */
const others = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('charm-studio-shapes') : null;
if (others) others.onmessage = () => void refreshShapes();

/** For tests: another database, as a browser that starts. */
export function setShelf(next: ShapeShelf): void {
  shelf = next;
  useShapeLibrary.setState({ cards: null, shapes: [], problem: null });
}

/** What went wrong, in plain words, and what to do about it. */
export function shapeProblem(what: string, e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  if (name === 'QuotaExceededError') return withDetails(`${what} There is no room left for it in this browser. Save your shapes to a file first, then delete some that you do not need.`, e);
  if (name === 'ShapesFullError') return `${what} My shapes is full: it holds ${SHAPES_MAX}. Delete some that you do not need first.`;
  if (name === 'ShapesBlockedError') return withDetails(`${what} This window does not let the app keep shapes. A private window can cause this: open the app in a normal window.`, e);
  return withDetails(what, e);
}

/** Move the shapes of before 2026-12-22 to their new place. They leave the old one only when they are safe in the new one. */
async function takeOver(): Promise<void> {
  const box = oldPlace(), raw = box?.getItem(SHAPE_LIBRARY_KEY);
  if (!box || !raw) return;
  const { good, bad } = readOld(raw);
  if (!good.length) return;
  await shelf.add(good.map((s): NewShape => {
    const at = new Date(s.savedAt);
    // The same id in every window, so two that start together take each shape over once.
    return { ...piecesShapeOf(s.regions, s.name, Number.isNaN(at.getTime()) ? new Date() : at), id: `old-${s.savedAt}-${s.name}`, at: UNTIMED };
  }));
  // Changed meanwhile by a window with the earlier version: the next start takes over the rest.
  if (box.getItem(SHAPE_LIBRARY_KEY) !== raw) return;
  if (bad.length) box.setItem(SHAPE_LIBRARY_KEY, JSON.stringify(bad));
  else box.removeItem(SHAPE_LIBRARY_KEY);
}

/** Read the list again. One at a time; asked for meanwhile, it runs once more. */
let reading: Promise<void> | null = null, again = false;
export function refreshShapes(): Promise<void> {
  if (reading) {
    again = true;
    return reading;
  }
  reading = (async () => {
    do {
      again = false;
      await read();
    } while (again);
  })().finally(() => { reading = null; });
  return reading;
}

async function read(): Promise<void> {
  try {
    const problem = await takeOver().then(() => null, (e: unknown) => shapeProblem('Shapes that you saved earlier could not be moved to My shapes. They are still there and nothing is lost.', e));
    const cards = await shelf.list();
    // The outlines of a shape never change, so only new ones are read.
    const have = new Map(useShapeLibrary.getState().shapes.map((s) => [s.id, s]));
    const shapes = await Promise.all(cards.filter((c) => c.kind === 'pieces').map(async (c): Promise<SavedShape | null> => {
      const regions = have.get(c.id)?.regions ?? piecesOf(await shelf.text(c.id));
      return regions && { id: c.id, name: c.name, regions, savedAt: Date.parse(c.savedAt) };
    }));
    // Old shapes that could not be moved can still be used.
    const left = problem ? parseLibrary(oldPlace()?.getItem(SHAPE_LIBRARY_KEY)) : [];
    useShapeLibrary.setState({ cards, problem, shapes: [...shapes.filter((s) => s !== null), ...left].sort((a, b) => a.name.localeCompare(b.name)) });
  } catch (e) {
    useShapeLibrary.setState({ cards: [], problem: shapeProblem('My shapes could not be opened.', e), shapes: parseLibrary(oldPlace()?.getItem(SHAPE_LIBRARY_KEY)) });
  }
}

function piecesOf(text: string | null): Region[] | null {
  try {
    const v: unknown = JSON.parse(text ?? 'null');
    return Array.isArray(v) && v.length > 0 && v.every(isRegion) ? v : null;
  } catch {
    return null;
  }
}

/** The same shapes on the phone and the computer (sharedLists.ts), when that is on. */
export const shapesOutside = { changed: (): void => undefined };

/** After a change here: the list in this window and in the others. */
async function changed(): Promise<void> {
  others?.postMessage('changed');
  await refreshShapes();
  shapesOutside.changed();
}

export const shapeMarks = (): ReturnType<ShapeShelf['marks']> => shelf.marks();
export const shapeText = (id: string): Promise<string | null> => shelf.text(id);
/** What came from the other device. */
export async function takeShapes(...given: Parameters<ShapeShelf['take']>): Promise<void> {
  if (!(await shelf.take(...given))) return;
  others?.postMessage('changed');
  await refreshShapes();
}

function named(name: string): string {
  const n = cleanName(name);
  if (!n) throw new Error('Give the shape a name.');
  return n;
}

async function keep(shapes: readonly NewShape[]): Promise<ShapeCard[]> {
  const made = await shelf.add(shapes);
  await changed();
  return made;
}

/** Keep outlines as a shape. Overlapping ones are merged. A name that is taken gets a number. */
export async function saveShape(name: string, regions: readonly Region[]): Promise<ShapeCard> {
  const n = named(name);
  if (!regions.length) throw new Error('There is nothing to save.');
  return (await keep([piecesShapeOf(centred(union([...regions], [])), n, new Date())]))[0]!;
}

/** Keep the cookie this stamp makes, with its cutter and handle, as it is now. */
export async function saveCookieShape(p: Project, stampId: NodeId, name: string): Promise<ShapeCard> {
  const n = named(name);
  return (await keep([cookieShapeOf(savedCookie(p, stampId, n), n, new Date())]))[0]!;
}

/** The card with its new name; null when the shape was deleted meanwhile. */
export async function renameShape(id: string, name: string): Promise<ShapeCard | null> {
  const card = await shelf.rename(id, named(name));
  await changed();
  return card;
}

/** Delete a shape. Returns the way to put it back; null when it was gone already. */
export async function deleteShape(id: string): Promise<(() => Promise<void>) | null> {
  const gone = await shelf.remove(id);
  await changed();
  if (!gone) return null;
  // Put back, it is a change of its own, later than the removal.
  const { at: _, ...shape } = gone;
  return async () => { await keep([shape]); };
}

const GONE = 'This shape was deleted in another window.';
async function drawing(id: string): Promise<string> {
  const text = await shelf.text(id);
  if (text !== null) return text;
  await refreshShapes();
  throw new Error(GONE);
}

/** A whole cookie, ready to be added to a design. */
export const openCookieShape = async (id: string): Promise<Project> => readSavedCookie(await drawing(id));

/** The lines of a shape as an SVG in millimetres, written as the ready-made shapes are, to add it as a picture. */
export async function shapeSvg(id: string): Promise<{ name: string; svg: string }> {
  const card = (await shelf.list()).find((c) => c.id === id), text = await drawing(id);
  const regions = card?.kind === 'cookie' ? stampOf(readSavedCookie(text)).artwork.detail : piecesOf(text);
  if (!card || !regions) throw new Error(GONE);
  return { name: card.name, svg: svgOf(regions as Region[]) };
}

export function svgOf(regions: readonly Region[]): string {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of regions) for (const [x, y] of g.outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const n = (v: number) => String(Math.round(v * 1e4) / 1e4), w = n(x1 - x0), h = n(y1 - y0);
  const d = regions.flatMap((g) => [g.outer, ...g.holes]).map((r) => `M${r.map(([x, y]) => `${n(x - x0)} ${n(y1 - y)}`).join('L')}Z`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><path fill="#000" fill-rule="evenodd" d="${d}"/></svg>`;
}

/** All shapes as the bytes of one file. */
export async function shapesToFile(): Promise<{ bytes: Uint8Array; count: number }> {
  const all = await shelf.all();
  const bytes = new TextEncoder().encode(shapesFileText(all, new Date()));
  if (bytes.length > SHAPES_FILE_MAX_BYTES) throw new Error(`Your shapes do not fit in one file. Together they are ${Math.round(bytes.length / 2 ** 20)} MB, and the most is ${SHAPES_FILE_MAX_BYTES / 2 ** 20} MB.`);
  return { bytes, count: all.length };
}

/** Add the shapes of a file to those that are here. All good ones are added, or none when there is no room. */
export async function shapesFromFile(file: File): Promise<{ added: ShapeCard[]; skipped: number }> {
  if (file.size > SHAPES_FILE_MAX_BYTES) throw new Error('This file is too big to be a file of cookie shapes.');
  const { shapes, skipped } = await new Promise<{ shapes: NewShape[]; skipped: number }>((resolve, reject) => {
    const worker = new Worker(new URL('./shapesFile.worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = () => { worker.terminate(); reject(new Error('This file could not be read.')); };
    worker.onmessage = ({ data }: MessageEvent<{ ok: { shapes: NewShape[]; skipped: number } } | { error: string }>) => {
      worker.terminate();
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.ok);
    };
    worker.postMessage(file);
  });
  return { added: await keep(shapes), skipped };
}

if (typeof window !== 'undefined') void refreshShapes();
