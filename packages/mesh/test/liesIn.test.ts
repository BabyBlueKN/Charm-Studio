import type { Manifold } from 'manifold-3d';
import { beforeAll, expect, it } from 'vitest';
import { connect, liesIn, loadEngine, type Engine, type Lies } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
/** How the skin of a solid lies whose middles are `within`. */
function lies(solid: Manifold, within: (x: number, y: number, z: number) => boolean): Lies {
  const { vertProperties, triVerts } = solid.refineToLength(1).getMesh(), mesh = connect({ positions: Float32Array.from(vertProperties), indices: Uint32Array.from(triVerts) }), { positions: p, indices: x } = mesh;
  const on = Array.from({ length: x.length / 3 }, (_, t) => { const [a, b, c] = [0, 1, 2].map((e) => [0, 1, 2].reduce((s, k) => s + p[3 * x[3 * t + k]! + e]! / 3, 0)) as [number, number, number]; return Number(within(a, b, c)); });
  expect(on).toContain(1);
  return liesIn(mesh, on);
}
/** A block with its top at 0. */
const block = (): Manifold => engine.Manifold.cube([30, 30, 10], true).translate([0, 0, -5]);

it('an eye lies flat in its skin, also on a round head', () => {
  const plane = lies(block(), (x, y, z) => z > -0.01 && Math.hypot(x, y) < 5), round = lies(engine.Manifold.sphere(18, 96), (x, y, z) => z > 0 && Math.hypot(x, y) < 5);
  expect(plane.flat).toBeCloseTo(1, 5);
  expect(plane.out).toBeCloseTo(0, 5);
  expect(round.flat).toBeGreaterThan(0.95);
  expect(round.out).toBeGreaterThan(0);
});

it('an open mouth is as little flat as a leg, but goes in where the leg stands out', () => {
  const rod = (up: number): Manifold => engine.Manifold.cylinder(8, 3, 3, 48).translate([0, 0, up]);
  const mouth = lies(block().subtract(rod(-7)), (x, y, z) => z < -0.01 && z > -7.01 && Math.hypot(x, y) < 3.1), leg = lies(block().add(rod(-1)), (_x, _y, z) => z > 0.01);
  for (const q of [mouth, leg]) expect(q.flat).toBeLessThan(0.3);
  expect(mouth.out).toBeLessThan(-0.05);
  expect(leg.out).toBeGreaterThan(0.05);
});

it('an arm between a sleeve and a glove, a band round a head and a ball stand out', () => {
  const arm = lies(engine.Manifold.cylinder(30, 4, 4, 48), (_x, _y, z) => z > 10 && z < 20), band = lies(engine.Manifold.sphere(15, 96), (_x, _y, z) => Math.abs(z) < 2), ball = lies(engine.Manifold.sphere(5, 48), () => true);
  for (const q of [arm, band, ball]) { expect(q.flat).toBeLessThan(0.05); expect(q.out).toBeGreaterThan(0.05); }
});
