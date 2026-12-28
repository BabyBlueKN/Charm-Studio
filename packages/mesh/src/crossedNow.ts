/**
 * Whether a stroke of a brush made the surface run through itself where it did not before. Only the triangles that moved are looked at, with what
 * lies where they are and where they were, so that it takes as long as the stroke is large and not as the model is.
 */
import { crossings, type Crossing } from './crossings';
import type { TriTree } from './tree';
import type { Vec3 } from './types';

export interface StrokeMoved {
  positions: Float32Array;
  indices: Uint32Array;
  /** Where the points of the stroke were before it. */
  was: ReadonlyMap<number, Vec3>;
  /** Every triangle that was moved since `tree` was made, those of this stroke too: the tree does not know where they are. */
  moved: ReadonlySet<number>;
  tree: TriTree;
  /** The triangles round a point, from `start` to `end`. */
  net: { start: ArrayLike<number>; end: ArrayLike<number>; at: ArrayLike<number> };
  /** Crossings no deeper than this are rounding, mm. */
  leastMm: number;
}

/** A place that ran through itself before may stay so, but no more triangles may cross than did, and only the same two pieces of skin: at a triangle that crossed already another one may not come through. */
export function crossesNow({ positions: p, indices: x, was, moved, tree, net: { start, end, at }, leastMm }: StrokeMoved): boolean {
  const own = new Set<number>(), near = new Set<number>(), all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], b = [0, 0, 0, 0, 0, 0];
  for (const v of was.keys()) for (let j = start[v]!; j < end[v]!; j++) own.add((at[j]! / 3) | 0);
  const boxOf = (t: number, before: boolean): void => {
    for (let k = 0; k < 3; k++) { b[k] = Infinity; b[k + 3] = -Infinity; }
    for (let i = 0; i < 3; i++) {
      const v = x[3 * t + i]!, q = before ? was.get(v) : undefined;
      for (let k = 0; k < 3; k++) { const c = q ? q[k]! : p[3 * v + k]!; if (c < b[k]!) b[k] = c; if (c > b[k + 3]!) b[k + 3] = c; }
    }
  };
  const still = (t: number): void => { if (!moved.has(t) && !own.has(t)) near.add(t); };
  for (const t of own) for (const before of [false, true]) {
    boxOf(t, before);
    for (let k = 0; k < 3; k++) { all[k] = Math.min(all[k]!, b[k]!); all[k + 3] = Math.max(all[k + 3]!, b[k + 3]!); }
    tree.query(b[0]!, b[1]!, b[2]!, b[3]!, b[4]!, b[5]!, still);
  }
  for (const t of moved) {
    if (own.has(t)) continue;
    boxOf(t, false);
    if ([0, 1, 2].every((k) => b[k]! <= all[k + 3]! && b[k + 3]! >= all[k]!)) near.add(t);
  }
  const list = Uint32Array.from([...own, ...near]), some = new Uint32Array(3 * list.length), points = new Set<number>();
  list.forEach((t, i) => { for (let k = 0; k < 3; k++) points.add((some[3 * i + k] = x[3 * t + k]!)); });
  const met = (at: Float32Array): [number, number][] => {
    const mine = (i: number): boolean => i < own.size, out = new Map<string, [number, number]>(), take = ({ a, b: c }: Crossing): void => { out.set(a < c ? `${a} ${c}` : `${c} ${a}`, [a, c]); };
    for (const c of crossings(at, some, mine)) if (c.depthMm > leastMm) take(c);
    // Exactly through a side or a corner does not count there. In a divided box the two sides lie just so over each other: each point is put off by
    // less than anyone sees, and only what goes well through as it is counts.
    const off = at.slice();
    for (const v of points) for (let k = 0; k < 3; k++) off[3 * v + k] = at[3 * v + k]! + OFF_MM * jitter(3 * v + k);
    for (const c of crossings(off, some, mine)) if (through(at, some, c.a, c.b) > THROUGH_MM || through(at, some, c.b, c.a) > THROUGH_MM) take(c);
    return [...out.values()];
  }, now = met(p);
  if (!now.length) return false;
  const old = p.slice();
  for (const [v, q] of was) old.set(q, 3 * v);
  const then = met(old), touch = (a: number, c: number): boolean => { for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) if (some[3 * a + i] === some[3 * c + k]) return true; return false; };
  // The line where they cross may go on to the triangle beside it. The numbers are those of `some`, not of the model.
  return now.length > then.length || now.some(([a, c]) => !then.some(([e, f]) => (touch(a, e) && touch(c, f)) || (touch(a, f) && touch(c, e))));
}

const OFF_MM = 1e-3, THROUGH_MM = 4e-3;
/** From -1 to 1, the same for a number each time. */
const jitter = (i: number): number => { let h = Math.imul(i ^ (i >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 0x7fffffff - 1; };
/** How far a side of triangle a goes through the plane of triangle b: the lesser of its two ends, mm. */
function through(p: Float32Array, x: Uint32Array, a: number, b: number): number {
  const [o, u, v] = [0, 1, 2].map((k) => 3 * x[3 * b + k]!) as [number, number, number], e = [0, 1, 2].map((k) => p[u + k]! - p[o + k]!), f = [0, 1, 2].map((k) => p[v + k]! - p[o + k]!);
  const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!], l = Math.sqrt(n[0]! ** 2 + n[1]! ** 2 + n[2]! ** 2);
  if (!(l > 0)) return 0;
  const [r, s, t] = [0, 1, 2].map((i) => n.reduce((sum, c, k) => sum + c * (p[3 * x[3 * a + i]! + k]! - p[o + k]!), 0) / l) as [number, number, number], side = (c: number, d: number): number => (c * d < 0 ? Math.min(Math.abs(c), Math.abs(d)) : 0);
  return Math.max(side(r, s), side(s, t), side(t, r));
}
