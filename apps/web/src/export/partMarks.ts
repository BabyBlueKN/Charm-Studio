/**
 * Support painted on the parts of a split figure (W-83 d). A part is made anew for every look at the plates, so what was painted is kept beside it, by its key, with what the part
 * looked like then: the marks belong to its triangles. The same triangles at the same places of the part, turned and moved as one, are the same part, and the marks go along. Anything
 * else is another part, also one that only had a cut moved or got another size: they do not fit.
 */
import type { FigureInput } from '@charm-studio/bambu3mf';
import { paintPieces } from '@charm-studio/io';
import { asksSupport, type Marks } from './supportPaint';
import { withPainted } from './painting';

type Mesh = Pick<FigureInput['parts'][number], 'positions' | 'indices'>;
/** Which triangles, three corners that lie far apart with their places, and sums over all corners that say whether the rest lies as it did to those three. */
export interface PartShapeId { triangles: number; form: number; corners: readonly number[]; places: readonly number[]; sums: readonly number[] }
export interface PartMarks { marks: Marks; of: PartShapeId }
/** 'same': as it was painted; 'turned': it lies another way; 'other': it was cut or made another way. */
export type MarksFit = 'same' | 'turned' | 'other';

const mix = (h: number, v: number): number => Math.imul(h ^ v, 16777619) >>> 0;
type V3 = [number, number, number];
const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** The axes that three places give, the first of them in the middle. */
const frameOf = ([a, b, c]: readonly [V3, V3, V3]): [V3, V3, V3] => { const x = unit(less(b, a)), z = unit(cross(x, less(c, a))); return [x, cross(z, x), z]; };
const SUMS = 4;
/** Each corner with a weight of its own, from -1 to 1, that has nothing to do with where it lies: one that moved by itself changes the sums. */
const weight = (i: number, k: number): number => mix(mix(2166136261, i), k + 1) / 2147483648 - 1;
/** Seen from the three corners: the same however the part is turned and moved. */
function sumsOf(p: ArrayLike<number>, three: readonly [V3, V3, V3]): number[] {
  const axes = frameOf(three), out = new Array<number>(3 * SUMS).fill(0);
  for (let i = 0; i < p.length; i += 3) { const v = less([p[i]!, p[i + 1]!, p[i + 2]!], three[0]), q = axes.map((e) => dot(e, v)); for (let k = 0; k < SUMS; k++) { const w = weight(i / 3, k); for (let a = 0; a < 3; a++) out[3 * k + a]! += w * q[a]!; } }
  return out;
}
export function shapeIdOf({ positions: p, indices: x }: Mesh): PartShapeId {
  let form = 2166136261;
  for (let i = 0; i < x.length; i++) form = mix(form, x[i]!);
  const at = (i: number): V3 => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!], n = p.length / 3, most = (f: (v: V3) => number): number => { let best = 0, far = -Infinity; for (let i = 0; i < n; i++) { const d = f(at(i)); if (d > far) { far = d; best = i; } } return best; };
  const o = at(0), a = most((v) => Math.hypot(...less(v, o))), A = at(a), b = most((v) => Math.hypot(...less(v, A))), way = unit(less(at(b), A)), c = most((v) => Math.hypot(...cross(less(v, A), way))), corners = [a, b, c];
  const low = [0, 1, 2].map((k) => { let l = Infinity; for (let i = k; i < p.length; i += 3) l = Math.min(l, p[i]!); return l; });
  return { triangles: x.length / 3, form, corners, places: corners.flatMap((i) => less(at(i), low as V3)), sums: n ? sumsOf(p, corners.map(at) as [V3, V3, V3]) : [] };
}
const threeOf = (l: readonly number[]): [V3, V3, V3] => [0, 3, 6].map((k) => [l[k]!, l[k + 1]!, l[k + 2]!]) as [V3, V3, V3];
/** Whether a part is the one that was painted. In doubt it is another one. Where it stands on the plate does not count. */
export function fitOf(was: PartShapeId, { positions: p, indices: x }: Mesh): MarksFit {
  const n = p.length / 3, corners = was.corners;
  if (was.triangles !== x.length / 3 || !was.triangles || corners.some((c) => c >= n)) return 'other';
  let form = 2166136261;
  for (let i = 0; i < x.length; i++) form = mix(form, x[i]!);
  if (form !== was.form) return 'other';
  const now = corners.map((i): V3 => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]) as [V3, V3, V3], then = threeOf(was.places), far = (l: readonly [V3, V3, V3], a: number, b: number): number => Math.hypot(...less(l[a]!, l[b]!));
  // A hundredth of a millimetre: more than numbers lose as a part is turned, less than any cut moves.
  if ([[0, 1], [1, 2], [2, 0]].some(([a, b]) => Math.abs(far(now, a!, b!) - far(then, a!, b!)) > 0.01)) return 'other';
  // What numbers of 32 bits lose in a turn adds up slowly; one corner that moved by some hundredths does not hide in it.
  const room = 0.004 + 4e-5 * Math.sqrt(n);
  if (sumsOf(p, now).some((v, k) => !(Math.abs(v - was.sums[k]!) < room))) return 'other';
  const low = [0, 1, 2].map((k) => { let l = Infinity; for (let i = k; i < p.length; i += 3) l = Math.min(l, p[i]!); return l; }) as V3;
  return now.every((v, k) => Math.hypot(...less(less(v, low), then[k]!)) < 0.1) ? 'same' : 'turned';
}
/**
 * What was painted, and for a part that has support of our own already: the part without it, which is what is painted, as the places where the two meet cannot be seen on the finished one.
 * `lost`: that support lost some or all of its places, as they were below red.
 */
export interface OnBare { painted?: Marks; bare?: { positions: Float32Array; indices: Uint32Array; hidden: Uint8Array; beside: { positions: Float32Array; indices: Uint32Array } }; onBare?: Marks; lost?: 'some' | 'all' }
/** The part to paint on. */
export function bareOf<T extends Mesh & OnBare>(part: T): T {
  const { bare, onBare, painted: _, lost: _l, ...rest } = part;
  if (!bare) return part;
  const { paint: _p, with: _w, marks: _m, ...own } = rest as Partial<FigureInput['parts'][number]>;
  return { ...own, ...bare, ...(onBare && { painted: onBare }) } as unknown as T;
}
/** A part with what was painted on it, for the file. One that gets no support by itself gets it only where it is green. */
export function asPainted<T extends Pick<FigureInput['parts'][number], 'indices' | 'marks' | 'support' | 'noSlicer' | 'asked'> & OnBare>(part: T): Omit<T, keyof OnBare> {
  const { painted, bare: _, onBare: _b, lost: _l, ...plain } = part, { support, noSlicer, ...rest } = plain, off = support === false || !!noSlicer;
  if (!painted?.size) return plain;
  return withPainted((off && asksSupport(painted) ? rest : plain) as unknown as Omit<T, keyof OnBare>, painted, off);
}
/** The places that are painted red, each as three corners. */
export function redOn({ positions: p, indices: x }: Mesh, marks: Marks): [V3, V3, V3][] {
  return [...marks].flatMap(([t, m]) => {
    const c = [0, 1, 2].map((k) => { const o = 3 * x[3 * t + k]!; return [p[o]!, p[o + 1]!, p[o + 2]!] as V3; });
    return (paintPieces(m, 2) ?? []).flatMap(({ corners, state }) => (state === 2 ? [corners.map((q) => [0, 1, 2].map((k) => q[0]! * c[0]![k]! + q[1]! * c[1]![k]! + q[2]! * c[2]![k]!)) as [V3, V3, V3]] : []));
  });
}
/** How much of what shows is painted green, mm². */
export function greenSeen({ positions: p, indices: x }: Mesh, hidden: ArrayLike<number> | undefined, marks: Marks): number {
  let sum = 0;
  if (hidden) for (const [t, m] of marks) {
    if (hidden[t]) continue;
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as [number, number, number], v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as [number, number, number], mm2 = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    for (const { corners: [A, B, C], state } of paintPieces(m, 2) ?? []) if (state === 1) sum += mm2 * Math.abs((B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]));
  }
  return sum;
}
