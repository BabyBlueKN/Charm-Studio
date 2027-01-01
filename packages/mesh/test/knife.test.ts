import type { Manifold } from 'manifold-3d';
import { beforeAll, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { connect, edgeMarks, knifeLine, lineFace, liesOnEdge, loadEngine, seamSkin, SEAM_SIZES, type Engine, type KnifeLine, type TriMesh, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const eye: Vec3 = [0, -200, 40];
/** A stroke between two places, as it is seen from the eye, with the hand a little unsteady. */
const stroke = (a: Vec3, b: Vec3, n = 20): Vec3[] => Array.from({ length: n }, (_, i) => a.map((v, k) => v + ((b[k]! - v) * i) / (n - 1) - eye[k]! + (k === 2 && i > 0 && i < n - 1 ? 0.3 * Math.sin(3 * i) : 0)) as Vec3);
const knife = (part: Manifold, a: Vec3, b: Vec3, snap = true): KnifeLine => {
  const mesh = meshOf(part), skin = seamSkin(mesh, { ...SEAM_SIZES, ...D.seam, groove: 0 }), marks = edgeMarks(skin, null);
  return knifeLine(mesh, skin, eye, stroke(a, b), D.knife, snap ? (q) => liesOnEdge(skin, marks, q, D.snap) : null);
};
/** A body with an arm up out of it, 16 mm wide, and a groove round the arm at z = 40, `tilt` degrees to the back and `turn` to the side. */
function arm(tilt = 0, turn = 0): Manifold {
  const M = engine.Manifold, up = M.cylinder(50, 8, 8, 64).translate([0, 0, 20]), ring = M.cylinder(1.2, 20, 20, 64, true).subtract(M.cylinder(3, 7.2, 7.2, 64, true)).rotate([tilt, turn, 0]).translate([0, 0, 40]);
  return M.cube([60, 40, 30], true).translate([0, 0, 10]).add(up).subtract(ring).refineToLength(1.5);
}
const heights = (l: KnifeLine): [number, number] => [Math.min(...l.points.map((q) => q[2])), Math.max(...l.points.map((q) => q[2]))];

it('one stroke gives the whole closed line round the arm, also behind it', () => {
  const l = knife(arm(), [-20, 0, 55], [20, 0, 55]), y = l.points.map((q) => q[1]);
  expect([Math.min(...y), Math.max(...y)].map(Math.round)).toEqual([-8, 8]);
  expect(l).toMatchObject({ others: 0, movedMm: 0 });
  // No groove near it: it stays where it was drawn.
  expect(Math.abs(heights(l)[0] - 55)).toBeLessThan(1.5);
});
it('it goes to the groove beside the stroke, also one that leans', () => {
  for (const [tilt, turn] of [[0, 0], [15, 0], [-15, 0], [0, 12], [12, -10]] as const) {
    const l = knife(arm(tilt, turn), [-20, 0, 42], [20, 0, 42]);
    const n = l.normal[2] < 0 ? l.normal.map((v) => -v) : l.normal, a = (tilt * Math.PI) / 180, b = (turn * Math.PI) / 180, want = [Math.sin(b) * Math.cos(a), -Math.sin(a), Math.cos(b) * Math.cos(a)];
    expect(l.onEdge, `${tilt} ${turn}`).toBeGreaterThan(0.6);
    expect(n[0]! * want[0]! + n[1]! * want[1]! + n[2]! * want[2]!).toBeGreaterThan(Math.cos((6 * Math.PI) / 180));
  }
});
it('without Snap to edges it stays as drawn', () => {
  expect(Math.abs(heights(knife(arm(), [-20, 0, 42], [20, 0, 42], false))[0] - 42)).toBeLessThan(1.5);
});
it('of two legs side by side it takes the one crossed more, and tells of the other', () => {
  const M = engine.Manifold, legs = M.cylinder(50, 8, 8, 48).translate([-12, 0, 20]).add(M.cylinder(50, 5, 5, 48).translate([12, 0, 20])).add(M.cube([60, 40, 30], true).translate([0, 0, 10])).refineToLength(2), l = knife(legs, [-30, 0, 50], [30, 0, 50]);
  expect(l.others).toBe(1);
  expect(Math.max(...l.points.map((q) => q[0]))).toBeLessThan(0);
});
it('a stroke that ends on the part, or misses it, is refused with what to do', () => {
  expect(() => knife(arm(), [-20, 0, 50], [0, 0, 50])).toThrow('Draw all the way across');
  expect(() => knife(arm(), [-20, 0, 90], [20, 0, 90])).toThrow('missed the model');
  expect(() => knife(arm(), [-20, 0, 50], [-20, 0, 50])).toThrow('too short');
});
it('a line that is pulled has a face over it, turned with its bends', () => {
  const ring = Array.from({ length: 24 }, (_, i): Vec3 => { const a = (i * Math.PI) / 12; return [10 * Math.cos(a), 10 * Math.sin(a), 2 * Math.cos(2 * a)]; }), { positions, indices } = lineFace(ring);
  expect([positions.length, indices.length]).toEqual([72, 66]);
  let area = 0;
  for (let t = 0; t < indices.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => ring[indices[t + k]!]!) as [Vec3, Vec3, Vec3]; area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; }
  expect(area).toBeCloseTo(12 * 100 * Math.sin(Math.PI / 12), 3);
  expect(lineFace([])).toMatchObject({ indices: new Uint32Array() });
});
