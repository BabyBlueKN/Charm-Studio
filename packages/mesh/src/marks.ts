/** The surface around points a check found, so that they can be shown on the model. */
import { toTriangle, TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

/**
 * The triangles within `aroundMm` of the points, as places: points nearer each other than twice that are one place. Each triangle goes
 * with the place of the point nearest to it.
 */
export function placesAround(mesh: TriMesh, points: readonly Vec3[], aroundMm: number, tree?: TriTree): number[][] {
  const { positions: p, indices: x } = mesh, n = points.length;
  if (!n) return [];
  // Points into places: near ones join, by a grid of cells twice as wide as the reach.
  const of = Int32Array.from({ length: n }, (_, i) => i), root = (i: number): number => { while (of[i] !== i) i = of[i] = of[of[i]!]!; return i; };
  const cell = 2 * aroundMm, grid = new Map<string, number[]>(), at = (q: readonly number[]) => q.map((v) => Math.floor(v / cell));
  points.forEach((q, i) => { const k = at(q).join(','); (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); });
  points.forEach((q, i) => {
    const c = at(q);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) {
      for (const j of grid.get(`${c[0]! + a},${c[1]! + b},${c[2]! + d}`) ?? []) if (j > i && Math.hypot(...q.map((v, k) => v - points[j]![k]!)) < cell) of[root(j)] = root(i);
    }
  });
  const near = tree ?? new TriTree(p, x), best = new Map<number, { point: number; far: number }>(), r2 = aroundMm * aroundMm;
  points.forEach((q, i) => {
    near.query(q[0] - aroundMm, q[1] - aroundMm, q[2] - aroundMm, q[0] + aroundMm, q[1] + aroundMm, q[2] + aroundMm, (t) => {
      const far = toTriangle(p, 3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!, q[0], q[1], q[2]);
      if (far <= r2 && far < (best.get(t)?.far ?? Infinity)) best.set(t, { point: i, far });
    });
  });
  const places = new Map<number, number[]>();
  for (const [t, { point }] of best) { const k = root(point); (places.get(k) ?? places.set(k, []).get(k)!).push(t); }
  return [...places.values()].map((list) => list.sort((a, b) => a - b));
}
