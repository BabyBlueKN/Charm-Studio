/** How a part should lie for a purpose: on simple shapes made here, where a person can say what is right. */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { goalWayDefaults, splitterDefaults, standDefaults } from '@charm-studio/defaults';
import { alongPull, connect, goalWays, layerAngle, loadEngine, showing, weakPlaces, type Engine, type TriMesh, type Vec3 } from '../src';

type Part = TriMesh & { source: Int32Array };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
/** `cut`: where a face was made by a cut, by the middle of its triangles. */
const partOf = (m: Manifold, cut: (x: number, y: number, z: number) => boolean = () => false): Part => {
  const g = m.getMesh(), mesh = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), { positions: p, indices: x } = mesh;
  return { ...mesh, source: Int32Array.from({ length: x.length / 3 }, (_, t) => (cut(...([0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3)) ? -1 : t)) };
};
const LAY = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay }, STAND = { ...standDefaults.sizes, ...standDefaults.filaments.PLA }, S = goalWayDefaults, DOWN: Vec3 = [0, 0, -1];
const ways = (p: Part, usual: Vec3 = DOWN, tableMm = 0) => goalWays(p, showing(p, tableMm, S), usual, LAY, STAND, S);
const off = (a: Vec3, b: Vec3): number => (Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

describe('narrow places', () => {
  it('finds the neck of a rod, how narrow it is and which way it is pulled', () => {
    const M = engine.Manifold, rod = M.union([M.cylinder(30, 8, 8, 48), M.cylinder(12, 3, 3, 32).translate([0, 0, 29]), M.cylinder(30, 8, 8, 48).translate([0, 0, 40])]);
    for (const turn of [[0, 0, 0], [30, 50, 10]] as Vec3[]) {
      const [worst] = weakPlaces(partOf(rod.rotate(turn)), S), axis = [...rod.rotate(turn).translate([0, 0, 0]).boundingBox().max], g = M.cube([1, 1, 100]).rotate(turn).boundingBox();
      expect(worst!.areaMm2).toBeGreaterThan(24);
      expect(worst!.areaMm2).toBeLessThan(34); // 28.3
      expect(worst!.beyondMm3 / (Math.PI * 64 * 30)).toBeCloseTo(1, 0);
      const long = [0, 1, 2].map((k) => g.max[k]! - g.min[k]!) as Vec3, l = Math.hypot(...long);
      expect(axis).toHaveLength(3);
      // Up to the sign of each part of it, which the box around it does not tell.
      expect(off(worst!.pull.map(Math.abs) as Vec3, long.map((v) => v / l) as Vec3)).toBeLessThan(10);
    }
  });
  it('is the same for a part twice as large, and there is none in a ball, a box or a low dome', () => {
    const M = engine.Manifold, neck = (k: number) => partOf(M.union([M.sphere(10 * k, 48), M.cylinder(12 * k, 3 * k, 3 * k, 32).translate([0, 0, 8 * k]), M.sphere(7 * k, 48).translate([0, 0, 25 * k])]));
    const [small] = weakPlaces(neck(1), S), [large] = weakPlaces(neck(2), S);
    expect(large!.weak / small!.weak).toBeGreaterThan(0.85);
    expect(large!.weak / small!.weak).toBeLessThan(1.15);
    for (const m of [M.sphere(12, 48), M.cube([20, 30, 25]), M.sphere(1, 64).scale([20, 20, 9]).trimByPlane([0, 0, 1], 0)]) expect(weakPlaces(partOf(m), S)).toEqual([]);
  });
  it('counts an arm that is twice as long as it is thick', () => {
    const M = engine.Manifold, [arm] = weakPlaces(partOf(M.cylinder(50, 10, 9, 48).add(M.sphere(9, 48).translate([0, 0, 50]))), S);
    expect(off(arm!.pull, [0, 0, 1])).toBeLessThan(12);
  });
  it('finds a long peg that is one piece with the part, and no ring, which hangs together the other way round', () => {
    const M = engine.Manifold, peg = weakPlaces(partOf(M.cube([30, 30, 20]).add(M.cylinder(13, 3, 3, 32).rotate([0, 90, 0]).translate([29, 15, 10]))), S);
    expect(off(peg[0]!.pull, [1, 0, 0])).toBeLessThan(8);
    expect(peg[0]!.areaMm2).toBeLessThan(34);
    // Cut through at one place a ring still holds: only its narrow slices near the top and the bottom are sections of their own.
    expect(weakPlaces(partOf(engine.CrossSection.circle(3, 24).translate([20, 0]).revolve(64)), S)).toEqual([]);
  });
  it('counts the place that is worst off, by how far the layers lie across the pull', () => {
    const at = (weak: number, pull: Vec3) => ({ at: [0, 0, 0] as Vec3, pull, areaMm2: 1, beyondMm3: 1, reachMm: 1, weak });
    expect(alongPull([], DOWN, 0.5)).toBe(1);
    expect(alongPull([at(20, [1, 0, 0])], DOWN, 0.5)).toBe(1);
    expect(alongPull([at(20, [0, 0, 1])], DOWN, 0.5)).toBeCloseTo(0.5);
    expect(alongPull([at(20, [1, 0, 0]), at(16, [0, 0, 1])], DOWN, 0.5)).toBeCloseTo(0.625);
  });
});

describe('what shows', () => {
  it('knows it from the cuts and from how the figure stands, not from colour', () => {
    const p = partOf(engine.Manifold.cube([10, 10, 10]).translate([0, 0, 20]), (x) => x > 9.99), side = (k: number, v: number): number[] => { const s = showing(p, 0, S), out: number[] = []; for (let t = 0; t < s.length; t++) if ([0, 1, 2].every((c) => Math.abs(p.positions[3 * p.indices[3 * t + c]! + k]! - v) < 0.01)) out.push(s[t]!); return [...new Set(out)]; };
    expect(side(0, 10)).toEqual([1]); // cut
    expect(side(0, 0)).toEqual([0]);
    expect(side(2, 30)).toEqual([0]);
    expect(side(2, 20)).toEqual([2]); // seen only from below
    expect([...new Set(showing(p, 20, S))].sort()).toEqual([0, 1]); // it stands on it
  });
});

describe('skin that was made like other skin', () => {
  it('shows like any other: only -1 is a cut', () => {
    // A trunk with a wide head, cut off on top; every other triangle of its skin was painted anew, simplified or repaired.
    const M = engine.Manifold, p = partOf(M.union([M.cylinder(30, 9, 9, 48), M.sphere(26, 64).translate([0, 0, 50])]).trimByPlane([0, 0, -1], -65), (_x, _y, z) => z > 64.9), made: Part = { ...p, source: p.source.map((v, t) => (v === -1 || t % 2 ? v : -2 - v)) };
    expect(made.source.some((v) => v < -1)).toBe(true);
    expect(showing(made, 0, S)).toEqual(showing(p, 0, S));
    expect(ways(made)).toMatchObject({ usual: ways(p).usual, looks: ways(p).looks, simple: ways(p).simple, strong: ways(p).strong });
  });
});

describe('ways for a purpose', () => {
  it('leaves a box as it lies, whatever it is for', () => {
    const g = ways(partOf(engine.Manifold.cube([30, 20, 10])));
    expect([g.looks, g.simple, g.strong].map((l) => l.length)).toEqual([1, 1, 1]);
    expect(g.usual).toMatchObject({ firm: true, marksMm2: 0, stepsMm2: 0, grams: 0 });
    expect(g.usual.along).toBeGreaterThan(0.99);
  });
  it('lays a rod with a thin neck down to be strong, so that its layers run along it', () => {
    const M = engine.Manifold, p = partOf(M.union([M.cylinder(30, 8, 8, 48), M.cylinder(12, 3, 3, 32).translate([0, 0, 29]), M.cylinder(30, 8, 8, 48).translate([0, 0, 40])])), g = ways(p);
    expect(g.usual.along).toBeLessThan(0.55);
    expect(g.strong[0]!.along).toBeGreaterThan(0.9);
    expect(layerAngle(g.strong[0]!.down, [0, 0, 1])).toBeLessThan(25);
    expect(g.simple).toHaveLength(1); // it stands
  });
  it('does not turn a part that sits in a seat: nothing pulls at it', () => {
    const M = engine.Manifold, m = M.cylinder(4, 8, 8, 48).add(M.cylinder(14, 2.5, 2.5, 32).translate([0, 0, 3])), g = ways(partOf(m, (x, y, z) => z < 3.99 || Math.hypot(x, y) < 2.6));
    expect(g.weak).toEqual([]);
    expect(g.strong).toHaveLength(1);
  });
  it('puts marks where the figure is seen only from below, and wants a part firm on the plate to be simple', () => {
    // A trunk on a foot, with a wide head: standing, the head marks only its underside. On its head it would show its crown on the plate.
    const M = engine.Manifold, p = partOf(M.union([M.cylinder(30, 9, 9, 48), M.sphere(26, 64).translate([0, 0, 50])])), g = ways(p, [1, 0, 0]);
    expect(g.usual.firm).toBe(false);
    expect(g.simple[0]!.firm).toBe(true);
    expect(g.simple[0]!.down[2]).toBeLessThan(-0.99);
    const up = g.rate(DOWN);
    expect(up.marksMm2).toBeGreaterThan(50);
    expect(up.underMm2 / up.marksMm2).toBeGreaterThan(0.95);
    expect(g.looks[0]!.down[2]).toBeLessThan(-0.9);
  });
  it('leaves a dome flat rather than on its edge: that is for its brace, elsewhere', () => {
    const dome = (r: number): Part => partOf(engine.Manifold.sphere(1, 96).scale([r, r, 0.4 * r]).trimByPlane([0, 0, 1], 0), (_x, _y, z) => z < 0.01), large = ways(dome(35), DOWN, -50), small = ways(dome(8), DOWN, -50);
    expect(large.usual.stepsMm2).toBeGreaterThan(1500);
    expect(large.looks).toHaveLength(1);
    expect(small.usual.stepsMm2).toBeGreaterThan(50);
    expect(small.looks).toHaveLength(1);
  });
  it('estimates support by the space below what hangs over', () => {
    const M = engine.Manifold, table = ways(partOf(M.cube([10, 10, 30.5]).translate([15, 15, 0]).add(M.cube([40, 40, 5]).translate([0, 0, 30])))).usual;
    expect(table.grams / (S.supportGrams * 45_000 ** (2 / 3))).toBeCloseTo(1, 1);
    expect(table.heightMm).toBeCloseTo(35, 3);
  });
});
