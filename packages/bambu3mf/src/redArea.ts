/**
 * Where nothing of our own support may stand: below what was painted against support ("no support here"), as the plate sees it. Worked out from the painted triangles themselves, not
 * from points on a grid, so that a narrow stroke counts as much as a wide one.
 */
import type { Mesh } from './writer';

type V3 = readonly [number, number, number];
type Tri = readonly [V3, V3, V3];
/** Of a painted piece no more than this is looked at at once when it is asked whether the plate sees it, mm. */
const PIECE = 1, BIN = 2, binOf = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;
const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const flat = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class RedArea {
  /** The painted pieces that the plate sees. */
  readonly pieces: Tri[] = [];
  private readonly bins = new Map<number, Tri[]>();
  /** `lowest`: the lowest height of the part near a place, the highest of it within a step: what lies well above that is behind something. Red that does not look down can have nothing below it. */
  constructor({ positions: p, indices: t }: Pick<Mesh, 'positions' | 'indices'>, red: (q: number) => boolean, lowest: (x: number, y: number) => number) {
    const at = (k: number): V3 => { const o = 3 * t[k]!; return [p[o]!, p[o + 1]!, p[o + 2]!]; }, seen = (v: V3): boolean => v[2] < lowest(v[0], v[1]) + 0.5;
    for (let q = 0; q < t.length / 3; q++) {
      if (!red(q)) continue;
      const todo: Tri[] = [[at(3 * q), at(3 * q + 1), at(3 * q + 2)]], [a, b, c] = todo[0]!;
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= -1e-9) continue;
      while (todo.length) {
        const [u, v, w] = todo.pop()!, sides = [flat(u, v), flat(v, w), flat(w, u)], long = Math.max(...sides);
        if (long > PIECE) { const [e, f, g] = sides[0] === long ? [u, v, w] : sides[1] === long ? [v, w, u] : [w, u, v], m = mid(e, f); todo.push([e, m, g], [m, f, g]); continue; }
        if (![u, v, w, mid(u, v), mid(v, w), mid(w, u)].some(seen)) continue;
        const one: Tri = [u, v, w], to = (k: 0 | 1, up: boolean): number => Math.floor((up ? Math.max(u[k], v[k], w[k]) : Math.min(u[k], v[k], w[k])) / BIN);
        this.pieces.push(one);
        for (let i = to(0, false); i <= to(0, true); i++) for (let j = to(1, false); j <= to(1, true); j++) { const k = binOf(i, j), l = this.bins.get(k); if (l) l.push(one); else this.bins.set(k, [one]); }
      }
    }
  }
  /** Whether red lies over a place or, seen from above, nearer to it than `mm`. */
  near(x: number, y: number, mm: number): boolean {
    for (let i = Math.floor((x - mm) / BIN); i <= Math.floor((x + mm) / BIN); i++) for (let j = Math.floor((y - mm) / BIN); j <= Math.floor((y + mm) / BIN); j++) if (this.bins.get(binOf(i, j))?.some((t) => off(t, x, y) < mm)) return true;
    return false;
  }
}
/** How far a place is from a triangle, both seen from above; 0 inside. */
function off([a, b, c]: Tri, x: number, y: number): number {
  const side = (u: V3, v: V3): number => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]), s = [side(a, b), side(b, c), side(c, a)];
  if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) return 0;
  const to = (u: V3, v: V3): number => { const dx = v[0] - u[0], dy = v[1] - u[1], l = dx * dx + dy * dy, k = l ? Math.min(1, Math.max(0, ((x - u[0]) * dx + (y - u[1]) * dy) / l)) : 0; return Math.hypot(x - u[0] - k * dx, y - u[1] - k * dy); };
  return Math.min(to(a, b), to(b, c), to(c, a));
}
/** Whether a triangle reaches into a box: no plane parts the two. */
export function meetsBox(t: Tri, lo: V3, hi: V3): boolean {
  const m = [0, 1, 2].map((k) => (lo[k]! + hi[k]!) / 2), h = [0, 1, 2].map((k) => (hi[k]! - lo[k]!) / 2), [a, b, c] = t.map((v) => v.map((x, k) => x - m[k]!)) as [number[], number[], number[]];
  const less = (u: number[], v: number[]): number[] => u.map((x, k) => x - v[k]!), cross = (u: number[], v: number[]): number[] => [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], dot = (u: number[], v: number[]): number => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const sides = [less(b, a), less(c, b), less(a, c)], axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  return [...axes, cross(sides[0]!, sides[1]!), ...axes.flatMap((e) => sides.map((s) => cross(e, s)))].every((n) => { const r = h[0]! * Math.abs(n[0]!) + h[1]! * Math.abs(n[1]!) + h[2]! * Math.abs(n[2]!), at = [dot(a, n), dot(b, n), dot(c, n)]; return Math.min(...at) <= r + 1e-9 && Math.max(...at) >= -r - 1e-9; });
}
