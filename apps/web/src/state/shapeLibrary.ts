/**
 * The user's own saved shapes (directive Mode C: create, save, reuse custom shapes). Kept in this
 * browser, not in a project, so they can be added to any design. Each shape is stored at its real
 * size in millimetres, centred on the origin; adding one keeps that size unless the user resizes it.
 */
import { create } from 'zustand';
import { union, type Region } from '@charm-studio/contours';

export interface SavedShape {
  name: string;
  regions: Region[];
  savedAt: number;
}

export const SHAPE_LIBRARY_KEY = 'charm.shapeLibrary.v1';
/** Storage budget for the whole library (characters of JSON); a traced picture can be large. */
export const SHAPE_LIBRARY_LIMIT = 2_000_000;
const NAME_MAX = 60;

const isPt = (q: unknown): q is [number, number] => Array.isArray(q) && q.length === 2 && q.every((v) => typeof v === 'number' && Number.isFinite(v));
const isRing = (r: unknown): r is [number, number][] => Array.isArray(r) && r.length >= 3 && r.every(isPt);
const isRegion = (g: unknown): g is Region => !!g && typeof g === 'object' && isRing((g as Region).outer) && Array.isArray((g as Region).holes) && (g as Region).holes.every(isRing);

/** Parse stored data, dropping anything malformed. */
export function parseLibrary(raw: string | null | undefined): SavedShape[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((s): s is SavedShape => !!s && typeof s === 'object' && typeof s.name === 'string' && s.name.length > 0 && s.name.length <= NAME_MAX &&
      Array.isArray(s.regions) && s.regions.length > 0 && s.regions.every(isRegion) && typeof s.savedAt === 'number');
  } catch {
    return [];
  }
}

/** Centre regions on the origin (by their bounds), rounded to 0.0001 mm like the clipping grid. */
export function centred(regions: readonly Region[]): Region[] {
  const xs = regions.flatMap((g) => g.outer.map((q) => q[0])), ys = regions.flatMap((g) => g.outer.map((q) => q[1]));
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const r = (v: number) => Math.round(v * 1e4) / 1e4;
  const ring = (rg: readonly (readonly [number, number])[]) => rg.map(([x, y]) => [r(x - cx), r(y - cy)] as [number, number]);
  return regions.map((g) => ({ outer: ring(g.outer), holes: g.holes.map(ring) }));
}

interface LibraryState {
  shapes: SavedShape[];
}
const read = () => parseLibrary(globalThis.localStorage?.getItem(SHAPE_LIBRARY_KEY));
export const useShapeLibrary = create<LibraryState>(() => ({ shapes: read() }));

function write(shapes: SavedShape[]): void {
  const json = JSON.stringify(shapes);
  if (json.length > SHAPE_LIBRARY_LIMIT) throw new Error('The shape library is full. Delete a saved shape first.');
  globalThis.localStorage?.setItem(SHAPE_LIBRARY_KEY, json);
  useShapeLibrary.setState({ shapes });
}

/** Save (or replace, by name) a shape. Overlapping regions are merged. */
export function saveShape(name: string, regions: readonly Region[]): SavedShape {
  const n = name.trim().slice(0, NAME_MAX);
  if (!n) throw new Error('Give the shape a name.');
  if (!regions.length) throw new Error('There is nothing to save.');
  const shape: SavedShape = { name: n, regions: centred(union([...regions], [])), savedAt: Date.now() };
  write([...useShapeLibrary.getState().shapes.filter((s) => s.name !== n), shape].sort((a, b) => a.name.localeCompare(b.name)));
  return shape;
}

export function deleteShape(name: string): void {
  write(useShapeLibrary.getState().shapes.filter((s) => s.name !== name));
}

export const findShape = (name: string) => useShapeLibrary.getState().shapes.find((s) => s.name === name);
