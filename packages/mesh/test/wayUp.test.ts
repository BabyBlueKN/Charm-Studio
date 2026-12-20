import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { bestWayUp, wayChoices, layerAngle, connect, laid, layDown, loadEngine, volume, wayOf, type Engine, type TriMesh, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };
const sizes = { overhangDeg: 50, leastMm3: 50, leastShare: 0.1 }, DOWN: Vec3 = [0, 0, -1];

it('ranks layers along a force and filters support strictly below the threshold', () => {
  const box = meshOf(engine.Manifold.cube([10, 20, 30]));
  expect(layerAngle(DOWN, [0, 0, 2])).toBe(90);
  expect(layerAngle(DOWN, [0, 3, -3])).toBeCloseTo(45);
  const strong = wayChoices(box, sizes, { force: [0, 0, 3] });
  expect(strong.picks.map(p => p.angle)).toEqual([0, 0, 0]);
  expect(wayChoices(box, sizes, 'least').picks[0]!.down).toEqual(bestWayUp(box, sizes).best.down);
  const free = wayChoices(box, sizes, 'none');
  expect(free.picks).toHaveLength(3);
  expect(free.picks.every(p => p.supportMm3 < sizes.leastMm3)).toBe(true);
  const fallback = wayChoices(box, { ...sizes, leastMm3: 0 }, 'none');
  expect(fallback.unavailable).toBe(true);
  expect(fallback.picks).toHaveLength(1);
});

describe('support of a way to stand', () => {
  it('measures the space under a table top, and none under a block', () => {
    const block = meshOf(engine.Manifold.cube([20, 20, 20]));
    expect(wayOf(block, DOWN, sizes)).toMatchObject({ supportMm3: 0, touchedMm2: 0 });
    expect(wayOf(block, DOWN, sizes).contactMm2).toBeCloseTo(400, -2);
    // A top of 40 x 40 on a leg of 10 x 10, 30 high: 1500 mm2 hang 30 mm above the plate.
    const table = meshOf(engine.Manifold.cube([10, 10, 30.5]).translate([15, 15, 0]).add(engine.Manifold.cube([40, 40, 5]).translate([0, 0, 30])));
    const w = wayOf(table, DOWN, sizes);
    expect(w.supportMm3 / 45000).toBeGreaterThan(0.96);
    expect(w.supportMm3 / 45000).toBeLessThan(1.04);
    expect(w.heightMm).toBeCloseTo(35, 4);
    expect(wayOf(table, [0, 0, 1], sizes).supportMm3).toBe(0);
  });
  it('lets a slope hold itself until it leans over too much', () => {
    const cone = (r: number): TriMesh => meshOf(engine.Manifold.cylinder(20, 5, r, 96));
    expect(wayOf(cone(5 + 20 * Math.tan((45 * Math.PI) / 180)), DOWN, sizes).supportMm3).toBe(0);
    expect(wayOf(cone(5 + 20 * Math.tan((55 * Math.PI) / 180)), DOWN, sizes).supportMm3).toBeGreaterThan(5000);
  });
  it('counts support between two bodies of one part only as deep as the gap, and what is shut in on its own', () => {
    const steps = meshOf(engine.Manifold.cube([30, 10, 5]).add(engine.Manifold.cube([5, 10, 30])).add(engine.Manifold.cube([30, 10, 5]).translate([0, 0, 25])));
    expect(wayOf(steps, DOWN, sizes).supportMm3 / 5000).toBeCloseTo(1, 0);
    const hollow = meshOf(engine.Manifold.cube([30, 30, 30]).subtract(engine.Manifold.cube([20, 20, 20]).translate([5, 5, 5]))), w = wayOf(hollow, DOWN, sizes);
    expect(w.supportMm3).toBe(0);
    expect(w.shutInMm3 / 8000).toBeCloseTo(1, 0);
  });
});

describe('the best way up', () => {
  it('turns a table over, also when it stands askew', () => {
    const table = engine.Manifold.cube([10, 10, 30.5]).translate([15, 15, 0]).add(engine.Manifold.cube([40, 40, 5]).translate([0, 0, 30]));
    expect(bestWayUp(meshOf(table), sizes).best.down).toEqual([0, 0, 1].map((v) => expect.closeTo(v, 5)));
    const askew = bestWayUp(meshOf(table.rotate([25, 40, 10])), sizes).best;
    expect(askew.supportMm3).toBeLessThan(50);
    expect(askew.contactMm2).toBeGreaterThan(1400);
  });
  it('leaves a part as it is when turning it would not save much', () => {
    const r = bestWayUp(meshOf(engine.Manifold.cylinder(30, 10, 6, 64)), sizes);
    expect(r.best).toEqual(r.now);
    expect(r.best.down).toEqual(DOWN);
  });
});

describe('laying a part down', () => {
  it('stands on 0 in the middle, not mirrored, on as little of the plate as it can', () => {
    const box = meshOf(engine.Manifold.cube([40, 10, 20]).rotate([0, 0, 30]).translate([70, -5, 9])), L = layDown(box.positions, [Math.cos(Math.PI * 2 / 3), Math.sin(Math.PI * 2 / 3), 0]);
    expect(L.size.map((v) => Math.round(v * 10) / 10)).toEqual([40, 20, 10]);
    const p = laid(box.positions, L), all = (k: number): number[] => [...p].filter((_, i) => i % 3 === k);
    expect(Math.min(...all(2))).toBeCloseTo(0, 4);
    expect(Math.max(...all(0)) + Math.min(...all(0))).toBeCloseTo(0, 3);
    expect(volume({ positions: p, indices: box.indices })).toBeCloseTo(8000, -1);
  });
  it('does not turn what stands upright already', () => {
    const box = meshOf(engine.Manifold.cube([40, 10, 20]).rotate([0, 0, 30]));
    expect(layDown(box.positions, DOWN).turn).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((r) => r.map((v) => expect.closeTo(v, 9))));
  });
});
