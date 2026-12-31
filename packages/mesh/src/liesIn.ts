import { neighboursOf } from './regions';
import type { TriMesh } from './types';

/** How a patch of skin lies in what is round it. */
export interface Lies {
  /** All its bends together: 1 for a plane, next to 0 for what stands out all round, as an arm, or goes in with walls all round, as a mouth. */
  flat: number;
  /** The room between it and the middle of its edge, as a share of its area to the power of 1.5: above 0 for what stands out, below for a hollow. */
  out: number;
}

/**
 * Tells an eye or a mouth from an arm, a leg or a flower: the first lie in the skin, flat or hollow, the others stand out of it. A closed thing,
 * with no edge, stands out.
 */
export function liesIn({ positions: p, indices: x }: Pick<TriMesh, 'positions' | 'indices'>, on: ArrayLike<number>, near = neighboursOf(x, p.length / 3)): Lies {
  const at = (v: number): [number, number, number] => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], middle = [0, 0, 0], sum = [0, 0, 0], n = x.length / 3;
  let edge = 0, area = 0, room = 0;
  for (let t = 0; t < n; t++) if (on[t]) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o >= 0 && on[o]) continue;
    const a = at(x[3 * t + k]!), b = at(x[3 * t + ((k + 1) % 3)]!), long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    edge += long;
    for (const e of [0, 1, 2] as const) middle[e]! += (long * (a[e] + b[e])) / 2;
  }
  if (edge) for (const e of [0, 1, 2] as const) middle[e]! /= edge;
  for (let t = 0; t < n; t++) {
    if (!on[t]) continue;
    const [a, b, c] = [at(x[3 * t]!), at(x[3 * t + 1]!), at(x[3 * t + 2]!)], u = b.map((v, e) => v - a[e]!), w = c.map((v, e) => v - a[e]!);
    const half = [(u[1]! * w[2]! - u[2]! * w[1]!) / 2, (u[2]! * w[0]! - u[0]! * w[2]!) / 2, (u[0]! * w[1]! - u[1]! * w[0]!) / 2];
    area += Math.hypot(...half);
    for (const e of [0, 1, 2] as const) { sum[e]! += half[e]!; room += (half[e]! * (a[e]! - middle[e]!)) / 3; }
  }
  return area ? { flat: Math.hypot(...sum) / area, out: room / area ** 1.5 } : { flat: 0, out: 0 };
}
