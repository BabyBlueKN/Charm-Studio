import { expect, it } from 'vitest';
import { loadEngine, plainSeams, type TriMesh } from '../src';

type Part = TriMesh & { source: Int32Array };
const sizes = { nearMm: 0.6, bendDeg: 25, stepMm: 1 };
/** A block with the faces at height `z` made by a cut. */
async function block(x: number, y: number, from: number, to: number, cut: number): Promise<Part> {
  const { Manifold: M } = await loadEngine(), g = M.cube([x, y, to - from]).translate([0, 0, from]).getMesh(), positions = Float32Array.from(g.vertProperties), indices = Uint32Array.from(g.triVerts);
  return { positions, indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => ([0, 1, 2].every((k) => Math.abs(positions[3 * indices[3 * t + k]! + 2]! - cut) < 1e-4) ? -1 : t)) };
}
it('counts a seam in plain skin whole, and one between two colors not', async () => {
  const low = await block(20, 10, 0, 10, 10), high = await block(20, 10, 10.1, 25, 10.1);
  const one = plainSeams([low, high], () => 0, sizes);
  expect(one.allMm).toBeCloseTo(60, 3);
  expect(one.plainMm).toBeCloseTo(60, 3);
  expect(plainSeams([low, high], (part) => part, sizes)).toMatchObject({ plainMm: 0 });
  expect(plainSeams([low, high], (part) => part, sizes).allMm).toBeCloseTo(60, 3);
});
it('does not count a seam where the skin has an edge, nor one with nothing beside it', async () => {
  // A narrower block on a wider one: its walls meet the top of the other at a right angle on three sides, and go on straight on none.
  const low = await block(20, 10, 0, 10, 10), roof = { ...low, source: low.source.map((_, t) => t) as Int32Array };
  expect(plainSeams([low, roof], () => 0, sizes)).toEqual({ plainMm: 0, allMm: 0 });
  const { Manifold: M } = await loadEngine(), cone = M.cylinder(10, 10, 2, 64), slab = M.cylinder(10, 10, 10, 64).translate([0, 0, -10.1]), part = (m: typeof cone, z: number): Part => { const g = m.getMesh(), positions = Float32Array.from(g.vertProperties), indices = Uint32Array.from(g.triVerts); return { positions, indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => ([0, 1, 2].every((k) => Math.abs(positions[3 * indices[3 * t + k]! + 2]! - z) < 1e-4) ? -1 : t)) }; };
  // A cone on a pillar turns the skin by 39 degrees at the seam.
  const bent = plainSeams([part(cone, 0), part(slab, -0.1)], () => 0, sizes);
  expect(bent.allMm).toBeGreaterThan(60);
  expect(bent.plainMm).toBe(0);
});
