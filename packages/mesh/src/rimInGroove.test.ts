/** The line round a dome that sits on a plate against a block, as a shell does behind a neck: the groove climbs over the face of the block, and a line drawn too high there hangs in front of it. */
import { expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine } from './engine';
import { hangs } from './curveCut';
import { rimInGroove } from './rimInGroove';
import { seamSkin, SEAM_SIZES } from './seam';
import type { Vec3 } from './types';

const { edgeCut, curveCut, snap, seam } = splitterDefaults, cut = { wallDeg: curveCut.wallDeg, foldMm: edgeCut.clean.clear.foldMm };
/** A dome of radius 12 on a plate, and a block with its face at x = 6 that it goes into. */
async function figure() {
  const M = (await loadEngine()).Manifold, dome = M.sphere(12, 96).trimByPlane([0, 0, 1], -1);
  const g = M.union([dome, M.cube([60, 60, 6], true).translate([0, 0, -3]), M.cube([10, 40, 24], true).translate([11, 0, 10])]).refineToLength(1).getMesh();
  const positions = Float32Array.from(g.vertProperties), indices = Uint32Array.from(g.triVerts);
  return seamSkin({ positions, indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => t) }, { ...SEAM_SIZES, ...seam, groove: 0 });
}
const ARC = Math.sqrt(144 - 36), ROUND = 50, FACE = 33;
/** The line in the groove, but up to `up` mm too high on the face of the block. */
const line = (up: number): Vec3[] => {
  const from = Math.asin(ARC / 12), round = Array.from({ length: ROUND }, (_, i): Vec3 => { const a = from + ((2 * Math.PI - 2 * from) * i) / ROUND; return [12 * Math.cos(a), 12 * Math.sin(a), 0]; });
  return [...round, ...Array.from({ length: FACE }, (_, i): Vec3 => { const a = Math.PI + (Math.PI * i) / FACE, r = ARC + up * Math.sin((Math.PI * i) / FACE); return [6, r * Math.cos(a), -r * Math.sin(a)]; })];
};
const none = new Uint8Array(ROUND + FACE), way: Vec3 = [0, 0, 1];

it('brings a line that climbs out of its groove back into it, and leaves the rest to the last digit', async () => {
  const skin = await figure(), drawn = line(2.7), found = rimInGroove(skin, { points: drawn, across: none }, way, cut, snap, edgeCut.hang)!;
  expect(found.moved).toHaveLength(1);
  expect(found.moved[0]!.mostMm).toBeGreaterThan(2);
  // On the face of the block it lies in the groove now, on the circle the dome makes there.
  const high = found.points.filter((q) => q[2] > 1.5);
  expect(high.length).toBeGreaterThan(5);
  for (const q of high) { expect(q[0]).toBeCloseTo(6, 0); expect(Math.abs(Math.hypot(q[1], q[2]) - ARC)).toBeLessThan(0.4); }
  const kept = new Set(found.points.map((q) => q.join()));
  expect(drawn.slice(10, 40).every((q) => kept.has(q.join()))).toBe(true);
});
it('has nothing to move where the line lies in its groove, and where moving is off', async () => {
  const skin = await figure();
  expect(rimInGroove(skin, { points: line(0), across: none }, way, cut, snap, edgeCut.hang)).toBeNull();
  expect(rimInGroove(skin, { points: line(2.7), across: none }, way, cut, snap, { ...edgeCut.hang, hangMm: 0 })).toBeNull();
});
it('leaves the line over the hollow of what came off before as it is', async () => {
  const skin = await figure();
  expect(rimInGroove(skin, { points: line(2.7), across: new Uint8Array(ROUND + FACE).fill(1) }, way, cut, snap, edgeCut.hang)).toBeNull();
  expect(hangs(skin.tree, line(0), way, cut.wallDeg, cut.foldMm, edgeCut.hang.leastMm, edgeCut.hang.hangMm)).not.toContain(true);
});
