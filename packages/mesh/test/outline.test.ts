import { beforeAll, expect, it } from 'vitest';
import { connect, findPlaces, loadEngine, outlines, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { box, invert, join, ring, sphere, table } from './shapes';

let engine: Engine;
beforeAll(async () => {
  engine = await loadEngine();
});
const unit = (v: Vec3): Vec3 => v.map((c) => c / Math.hypot(...v)) as Vec3;
const shapes: [string, TriMesh][] = [
  ['box', box(10, 20, 30)], ['ring', ring()], ['table', table()], ['sphere', sphere(10, 24)],
  ['hollow box', join(box(20, 20, 20), invert(box(10, 10, 10, 5, 5, 5)))],
  ['a box inside a hollow box', join(box(20, 20, 20), invert(box(10, 10, 10, 5, 5, 5)), box(4, 4, 4, 8, 8, 8))],
];

it.each(shapes)('finds the same places as the cut itself: %s', (_, shape) => {
  const m = connect(shape);
  let found = 0;
  for (const n of [[0, 0, 1], [1, 0, 0], [0.3, -0.2, 0.9], [-0.5, 1, 0.1]] as Vec3[]) {
    const normal = unit(n), all = Array.from({ length: m.positions.length / 3 }, (_, v) => normal.reduce((s, c, k) => s + c * m.positions[3 * v + k]!, 0));
    const lo = Math.min(...all), hi = Math.max(...all);
    for (const share of [0.131, 0.377, 0.513, 0.791]) {
      const offset = lo + share * (hi - lo), exact = findPlaces(engine, m, { normal, point: normal.map((c) => c * offset) as Vec3 }), quick = outlines(m, normal, offset);
      expect(quick.length).toBe(exact.length);
      found += quick.length;
      for (const q of quick) {
        const e = exact.find((p) => Math.hypot(...p.centre.map((c, k) => c - q.centre[k]!)) < 0.1 && Math.abs(p.areaMm2 - q.areaMm2) < 0.01 * p.areaMm2 + 0.01);
        expect(e, `${n} at ${share}`).toBeDefined();
      }
    }
  }
  expect(found).toBeGreaterThanOrEqual(16);
});

it('gives nothing beside the model, and the plain answer level with its faces', () => {
  const m = connect(box(10, 10, 10));
  expect(outlines(m, [0, 0, 1], 12)).toEqual([]);
  expect(outlines(m, [0, 0, 1], 5)[0]!.areaMm2).toBeCloseTo(100);
  expect(outlines(m, [0, 0, 1], 0).length + outlines(m, [0, 0, 1], 10).length).toBeLessThanOrEqual(1);
});
