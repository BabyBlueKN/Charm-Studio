/**
 * Painted support carried from a part to the same part made another way: with support of our own on it, or with room behind its seams. The triangles are others there, so each one is asked
 * what lies painted at its place, and cut as finely as that needs.
 */
import { paintPieces } from '@charm-studio/io';
import { TriTree } from '@charm-studio/mesh';
import type { Marks } from './supportPaint';

type P = [number, number, number];
interface Mesh { positions: ArrayLike<number>; indices: ArrayLike<number> }
/** So near the painted skin has to lie, mm: more than the room behind a seam. And how finely a triangle is cut. */
const NEAR = 0.45, FINE = 0.5, DEEP = 7;

export function marksOnto(from: Mesh, marks: Marks, to: Mesh): Map<number, string> {
  const p: number[] = [], x: number[] = [], state: number[] = [], out = new Map<number, string>();
  for (const [t, m] of marks) {
    const c = [0, 1, 2].map((k) => { const o = 3 * from.indices[3 * t + k]!; return [from.positions[o]!, from.positions[o + 1]!, from.positions[o + 2]!]; });
    for (const { corners, state: s } of paintPieces(m, 2) ?? []) { if (!s) continue; for (const q of corners) { x.push(p.length / 3); for (let k = 0; k < 3; k++) p.push(q[0]! * c[0]![k]! + q[1]! * c[1]![k]! + q[2]! * c[2]![k]!); } state.push(s); }
  }
  if (!state.length) return out;
  const positions = Float32Array.from(p), tree = new TriTree(positions, Uint32Array.from(x)), normal = (a: P, b: P, c: P): P => { const u = [0, 1, 2].map((k) => b[k]! - a[k]!) as P, v = [0, 1, 2].map((k) => c[k]! - a[k]!) as P, n: P = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
  const cornersOf = (t: number): [P, P, P] => [0, 1, 2].map((k) => Array.from(positions.subarray(9 * t + 3 * k, 9 * t + 3 * k + 3)) as P) as [P, P, P], looks = state.map((_, t) => normal(...cornersOf(t)));
  const around = ([x, y, z]: P, r: number, hit: (t: number) => void): void => tree.query(x - r, y - r, z - r, x + r, y + r, z + r, hit);
  /** What is painted at a place that looks this way: red where the two meet. */
  const at = (q: P, n: P): number => {
    let near = Infinity, s = 0;
    around(q, NEAR, (t) => { const m = looks[t]!; if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0.5) return; const d = away(q, cornersOf(t)); if (d < near - 1e-4 || (d < Infinity && d < near + 1e-4 && state[t]! > s)) { near = d; s = state[t]!; } });
    return s;
  };
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], far = (a: P, b: P): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const text = (a: P, b: P, c: P, n: P, deep: number): string => {
    const long = Math.max(far(a, b), far(b, c), far(c, a)), m: P = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    let any = false;
    around(m, long + NEAR, () => { any = true; });
    if (!any) return '0';
    if (long <= FINE || !deep) return ['0', '4', '8'][at(m, n)]!;
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a), four = [text(a, ab, ca, n, deep - 1), text(ab, b, bc, n, deep - 1), text(bc, c, ca, n, deep - 1), text(ab, bc, ca, n, deep - 1)];
    return four[0]!.length === 1 && four.every((f) => f === four[0]) ? four[0]! : `${four.join('')}3`;
  };
  for (let t = 0; t < to.indices.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => { const o = 3 * to.indices[3 * t + k]!; return [to.positions[o]!, to.positions[o + 1]!, to.positions[o + 2]!]; }) as [P, P, P], m = text(a, b, c, normal(a, b, c), DEEP);
    if (m !== '0') out.set(t, m);
  }
  return out;
}
/** How far a place is from a triangle, over its face only: Infinity beside it. */
function away(q: P, [a, b, c]: [P, P, P]): number {
  const u = [0, 1, 2].map((k) => b[k]! - a[k]!) as P, v = [0, 1, 2].map((k) => c[k]! - a[k]!) as P, w = [0, 1, 2].map((k) => q[k]! - a[k]!) as P, dot = (e: P, f: P): number => e[0] * f[0] + e[1] * f[1] + e[2] * f[2];
  const uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), wu = dot(w, u), wv = dot(w, v), D = uu * vv - uv * uv;
  if (D < 1e-14) return Infinity;
  const i = (vv * wu - uv * wv) / D, j = (uu * wv - uv * wu) / D;
  return i < -1e-3 || j < -1e-3 || i + j > 1.001 ? Infinity : Math.hypot(...([0, 1, 2].map((k) => w[k]! - i * u[k]! - j * v[k]!) as P));
}
