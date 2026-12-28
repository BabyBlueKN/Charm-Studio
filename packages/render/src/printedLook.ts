/**
 * How a part looks printed: every triangle in the plain colour of its filament, with no shade of another one beside it. Points are doubled
 * only where two filaments meet, so the edge is sharp and the surface as smooth as before.
 */
import type { PartShape } from './partsView';

/** `of`: the filament of each triangle, counted from 1; `main`: the one of the faces of cuts. */
export interface PrintedPaint { of: Uint8Array; main: number; filaments: readonly PrintedFilament[] }
export interface PrintedFilament { hex: string; finish: PrintedFinish }
export type PrintedFinish = 'plain' | 'matte' | 'silk' | 'clear';
/** How rough each is, for the light on it. */
const ROUGH: Record<PrintedFinish, number> = { plain: 0.62, matte: 0.98, silk: 0.24, clear: 0.3 };

export interface FlatShape { positions: Float32Array; normals: Float32Array; indices: Uint32Array; /** The filament of each point. */ of: Uint8Array }
/** Null when the filaments are not those of this shape. */
export function flatShape({ positions: p, normals: q, indices: x }: Pick<PartShape, 'positions' | 'normals' | 'indices'>, of: Uint8Array): FlatShape | null {
  if (3 * of.length !== x.length) return null;
  const points = p.length / 3, first = new Uint8Array(points), more = new Map<number, number>(), from: number[] = [], kind: number[] = [], indices = new Uint32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!, f = of[(i - (i % 3)) / 3]!;
    if (!first[v]) first[v] = f;
    if (first[v] === f) { indices[i] = v; continue; }
    const key = 256 * v + f;
    let at = more.get(key);
    if (at === undefined) { more.set(key, (at = points + from.length)); from.push(v); kind.push(f); }
    indices[i] = at;
  }
  const n = points + from.length, positions = new Float32Array(3 * n), normals = new Float32Array(3 * n), out = new Uint8Array(n);
  positions.set(p);
  normals.set(q);
  out.set(first);
  from.forEach((v, i) => { for (let k = 0; k < 3; k++) { positions[3 * (points + i) + k] = p[3 * v + k]!; normals[3 * (points + i) + k] = q[3 * v + k]!; } out[points + i] = kind[i]!; });
  return { positions, normals, indices, of: out };
}
/** Red, green and blue for each point, and how rough and how clear it is (0 to 255). */
export function flatColours(of: Uint8Array, filaments: readonly PrintedFilament[]): { colours: Uint8Array; look: Uint8Array } {
  const colours = new Uint8Array(3 * of.length), look = new Uint8Array(2 * of.length), rgb = filaments.map(({ hex }) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0));
  of.forEach((f, i) => {
    const c = rgb[f - 1], { finish } = filaments[f - 1] ?? { finish: 'plain' as const };
    if (c) colours.set(c, 3 * i);
    look[2 * i] = Math.round(255 * ROUGH[finish]);
    look[2 * i + 1] = finish === 'clear' ? 255 : 0;
  });
  return { colours, look };
}
