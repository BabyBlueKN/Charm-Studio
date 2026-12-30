/** Where a surface passes through itself: looking at a whole leaf of the tree at once gives what one triangle after the other gives. */
import { expect, it } from 'vitest';
import { crossingDepth, crossings, type Crossing } from '../src/crossings';
import { TriTree } from '../src/tree';
import type { TriMesh } from '../src/types';
import { join, sphere } from './shapes';

/** One triangle after the other, with its own search in the tree: the order the results always had. */
function oneByOne({ positions: p, indices: x }: TriMesh, limit: number): Crossing[] {
  const tree = new TriTree(p, x), out: Crossing[] = [], n = x.length / 3;
  const box = (t: number): number[] => [...[0, 1, 2].map((k) => Math.min(...[0, 1, 2].map((i) => p[3 * x[3 * t + i]! + k]!))), ...[0, 1, 2].map((k) => Math.max(...[0, 1, 2].map((i) => p[3 * x[3 * t + i]! + k]!)))];
  for (let t = 0; t < n && out.length < limit; t++) {
    const [x0, y0, z0, x1, y1, z1] = box(t) as [number, number, number, number, number, number];
    tree.query(x0, y0, z0, x1, y1, z1, (u) => {
      const depthMm = u > t ? crossingDepth(p, x, t, u) : 0;
      if (depthMm > 0) out.push({ a: t, b: u, depthMm });
    });
  }
  return out;
}
let seed = 7;
const some = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
const uneven = (m: TriMesh, by: number): TriMesh => ({ positions: m.positions.map((v) => v + by * (some() - 0.5)), indices: m.indices });
/** Loose triangles, all over one another. */
const heap: TriMesh = { positions: Float32Array.from(Array.from({ length: 1500 }, () => [some() * 12, some() * 12, some() * 12]).flatMap((c) => Array.from({ length: 9 }, (_, i) => c[i % 3]! + 3 * some()))), indices: Uint32Array.from({ length: 4500 }, (_, i) => i) };

it.each([
  ['a clean ball', sphere(20, 40), 0], ['two balls', join(sphere(20, 40), sphere(16, 33, [9, 3, 2])), 1], ['a rough ball', uneven(sphere(20, 40), 1.5), 1],
  // All its points on a coarse grid, so that many lie exactly on another triangle.
  ['a ball on a grid', { ...sphere(20, 24), positions: sphere(20, 24).positions.map((v) => Math.round(v / 4) * 4) }, 0], ['a heap', heap, 1],
] as [string, TriMesh, number][])('finds the same crossings in the same order: %s', (_, m, least) => {
  const all = oneByOne(m, Infinity);
  expect(all.length).toBeGreaterThanOrEqual(least);
  for (const limit of [Infinity, 1000, 40, 1]) expect(crossings(m.positions, m.indices, undefined, limit)).toEqual(oneByOne(m, limit));
});
