import { expect, it } from 'vitest';
import { airStarts, coarser, connect, loadEngine, volume, type TriMesh } from '../src';

it('keeps shape, what is hidden and what begins in the air, with far fewer triangles', async () => {
  const { Manifold: M } = await loadEngine(), g = M.sphere(10, 400).add(M.cylinder(12, 2, 2, 200).translate([14, 0, -6])).add(M.cube([14, 3, 3]).translate([2, -1.5, 3])).getMesh();
  const mesh: TriMesh = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), n = mesh.indices.length / 3, hidden = Uint8Array.from({ length: n }, (_, t) => Number([0, 1, 2].every((k) => mesh.positions[3 * mesh.indices[3 * t + k]! + 2]! > 5)));
  const less = coarser(mesh, 0.6, hidden), m = less.indices.length / 3, share = (h: Uint8Array): number => h.reduce((a, b) => a + b, 0) / h.length;
  expect(m).toBeLessThan(n / 3);
  expect(less.hidden).toHaveLength(m);
  expect(Math.abs(share(less.hidden!) - share(hidden))).toBeLessThan(0.08);
  expect(volume(less) / volume(mesh)).toBeGreaterThan(0.98);
  // Every edge has as many triangles one way as the other: it is still closed.
  const edges = new Map<string, number>();
  for (let t = 0; t < less.indices.length; t += 3) for (let k = 0; k < 3; k++) { const a = less.indices[t + k]!, b = less.indices[t + ((k + 1) % 3)]!, key = a < b ? `${a} ${b}` : `${b} ${a}`; edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1)); }
  expect([...edges.values()].every((e) => e === 0)).toBe(true);
  // The post beside the ball begins 4 mm over the lowest point, on both.
  for (const it of [mesh, less]) expect(airStarts(it, 1)([0, 0, -1])).toMatchObject([{ atMm: expect.closeTo(4, 0) }]);
});
