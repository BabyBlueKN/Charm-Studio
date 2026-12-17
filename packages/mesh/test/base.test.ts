import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, flatBase, guessBase, loadEngine, volume, type Engine, type TriMesh } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Solid = ReturnType<Engine['Manifold']['cube']>;
const meshOf = (s: Solid): TriMesh => {
  const m = s.getMesh();
  return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts });
};
/** A cone for a dress with its hem at 10 mm, on two legs, with arms that stick out at 60 mm. */
const figure = (hollow = false, tilt = 0): TriMesh => {
  const { Manifold } = engine, cone = Manifold.cylinder(60, 30, 5, 96), dress = (hollow ? cone.subtract(Manifold.cylinder(50, 27, 2, 96).translate([0, 0, -0.001])) : cone).rotate([tilt, 0, 0]).translate([0, 0, 10]);
  const leg = Manifold.cylinder(30, 4, 4, 24);
  return meshOf(Manifold.union([dress, leg.translate([-8, 0, 0]), leg.translate([8, 0, 0]), Manifold.cube([100, 6, 6], true).translate([0, 0, 60])]).refineToLength(3));
};
const lowest = (m: TriMesh): number => m.positions.reduce((v, z, i) => (i % 3 === 2 ? Math.min(v, z) : v), Infinity);
const widest = (m: TriMesh, under: number): number => m.positions.reduce((v, _, i) => (i % 3 === 0 && m.positions[i + 2]! < under ? Math.max(v, Math.abs(m.positions[i]!)) : v), 0);
const CONE = (Math.PI * 60 * (30 * 30 + 30 * 5 + 5 * 5)) / 3;

describe('a flat, solid base', () => {
  it('finds the hem, not the feet under it, and leaves the arms out', () => {
    for (const hollow of [false, true]) {
      const g = guessBase(figure(hollow));
      expect(g.at).toBeGreaterThan(9.9);
      expect(g.at).toBeLessThan(10.2);
      expect(g.upTo).toBeGreaterThanOrEqual(10);
      expect(g.upTo).toBeLessThan(20);
    }
  });
  it('takes the feet away and fills a hollow dress', () => {
    const m = figure(true), r = flatBase(engine, m, guessBase(m)), solid = flatBase(engine, figure(), { at: 10, upTo: 12 });
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    expect(lowest(r.mesh)).toBeCloseTo(r.atMm, 3);
    expect(Math.abs(r.atMm - 10)).toBeLessThan(0.07);
    expect(r.removedMm3).toBeGreaterThan(900); // two legs, 10 mm long
    expect(Math.abs(r.volumeMm3 / volume(solid.mesh) - 1)).toBeLessThan(0.002);
    expect(r.volumeMm3).toBeGreaterThan(0.99 * CONE);
  });
  it('goes straight down from a slanted hem, and no wider than it', () => {
    const m = figure(false, 12), g = guessBase(m), r = flatBase(engine, m, g);
    expect(g.at).toBeLessThan(5);
    expect(r.addedMm3).toBeGreaterThan(5000);
    expect(widest(r.mesh, 8)).toBeLessThan(widest(m, 30) + 0.01);
    expect(checkMesh(engine, r.mesh).issues).toEqual([]);
    // Every triangle that is kept still names the one it came from.
    r.mesh.source.forEach((s) => expect(s).toBeLessThan(m.indices.length / 3));
    expect(r.mesh.source.includes(-1)).toBe(true);
  });
  it('fills an underside that lies over itself', () => {
    const { Manifold } = engine, ball = Manifold.sphere(8, 48);
    // A ruffle: balls in a ring that hang over each other, with one lower in the middle of them.
    const m = meshOf(Manifold.union([Manifold.cylinder(40, 20, 4, 64).translate([0, 0, 20]), ...Array.from({ length: 9 }, (_, i) => ball.translate([18 * Math.cos(0.7 * i), 18 * Math.sin(0.7 * i), 20 + (i % 3) * 4]))]).refineToLength(2));
    const r = flatBase(engine, m, { at: 12, upTo: 40 });
    expect(checkMesh(engine, r.mesh).ready).toBe(true);
  });
  it('closes the hollow of a closed shell only when asked to fill it from below', () => {
    const { Manifold } = engine, m = meshOf(Manifold.sphere(30, 64).subtract(Manifold.sphere(20, 64)).translate([0, 0, 30]).refineToLength(4));
    const r = flatBase(engine, m, { at: 0, upTo: 28 });
    // The room inside cannot be seen from below: it stays.
    expect(checkMesh(engine, r.mesh).shells).toBe(2);
  });
  it('fills a cup and a box turned over, whose walls are upright', () => {
    const { Manifold } = engine, cup = Manifold.cylinder(50, 30, 30, 64).subtract(Manifold.cylinder(40, 26, 26, 64)), box = Manifold.cube([60, 40, 50]).subtract(Manifold.cube([52, 32, 45]).translate([4, 4, 0]));
    for (const [solid, full] of [[cup, Manifold.cylinder(50, 30, 30, 64)], [box, Manifold.cube([60, 40, 50])]] as const) {
      const m = meshOf(solid), r = flatBase(engine, m, guessBase(m));
      expect(Math.abs(r.volumeMm3 / full.volume() - 1)).toBeLessThan(0.002);
    }
  });
  it('leaves no slits along the steep walls of a hollow', () => {
    const { Manifold } = engine, whole = Manifold.cylinder(100, 30, 17, 96), m = meshOf(whole.subtract(Manifold.cylinder(90, 27, 14, 96)).refineToLength(3)), r = flatBase(engine, m, guessBase(m));
    expect(Math.abs(r.volumeMm3 / whole.volume() - 1)).toBeLessThan(0.001);
  });
  it('keeps pieces that only touch apart, and thin loose ones', () => {
    const { Manifold } = engine, sheet = (a: TriMesh, b: TriMesh): TriMesh => ({ positions: Float32Array.from([...a.positions, ...b.positions]), indices: Uint32Array.from([...a.indices, ...Array.from(b.indices, (i) => i + a.positions.length / 3)]) });
    const inlay = Manifold.cube([10, 10, 5]).translate([15, 15, 5]), plate = Manifold.cube([40, 40, 10]).subtract(inlay), pin = Manifold.cube([0.5, 0.5, 3.9]);
    for (const m of [sheet(meshOf(plate), meshOf(inlay)), sheet(meshOf(Manifold.cube([20, 20, 4]).translate([2, 0, 0])), meshOf(pin))]) {
      const r = flatBase(engine, m, { at: 0.1, upTo: 1 });
      expect(checkMesh(engine, r.mesh)).toMatchObject({ ready: true, shells: 2 });
    }
  });
  it('leaves no wall inside a round hollow once it is filled', () => {
    const { Manifold } = engine;
    // The second and third were refused once: the fill only touched the walls, which rounding had made uneven.
    for (const [sides, wide, thick, edge] of [[96, 60, 4, 1000], [48, 100, 4, 1000], [24, 100, 1, 1000], [96, 60, 4, 3]] as const) {
      const m = meshOf(Manifold.cylinder(wide, wide / 2, wide / 2, sides).subtract(Manifold.cylinder(wide - 5, wide / 2 - thick, wide / 2 - thick, sides).translate([0, 0, -1])).refineToLength(edge));
      const { positions: p, indices: x } = flatBase(engine, m, { at: 0, upTo: 4 }).mesh;
      let inside = 0;
      for (let t = 0; t < x.length; t += 3) {
        const c = [0, 1, 2].map((k) => (p[3 * x[t]! + k]! + p[3 * x[t + 1]! + k]! + p[3 * x[t + 2]! + k]!) / 3);
        if (Math.hypot(c[0]!, c[1]!) < wide / 2 - thick / 2 && c[2]! > 1 && c[2]! < wide - 1) inside++;
      }
      expect(inside).toBe(0);
    }
  });
  it('fills a hollow whose upright wall is thinner than a cell of the map', () => {
    const { Manifold } = engine, r = flatBase(engine, meshOf(Manifold.cylinder(200, 100, 100, 96).subtract(Manifold.cylinder(195, 99.6, 99.6, 96).translate([0, 0, -1]))), { at: 0, upTo: 4 });
    expect(Math.abs(r.volumeMm3 / Manifold.cylinder(200, 100, 100, 96).volume() - 1)).toBeLessThan(0.001);
  });
  it('keeps a small loose piece high above the plate, on its column', () => {
    const { Manifold } = engine, block = meshOf(Manifold.cube([20, 20, 60])), ball = meshOf(Manifold.sphere(0.5, 24).translate([26, 10, 40]));
    const m = { positions: Float32Array.from([...block.positions, ...ball.positions]), indices: Uint32Array.from([...block.indices, ...Array.from(ball.indices, (i) => i + block.positions.length / 3)]) };
    const r = flatBase(engine, m, { at: 0, upTo: 50 });
    expect(checkMesh(engine, r.mesh)).toMatchObject({ ready: true, shells: 2 });
    expect(r.addedMm3).toBeGreaterThan(25);
  });
  it('fills around something that stands under the edge', () => {
    const { Manifold } = engine, m = meshOf(Manifold.union([Manifold.cylinder(30, 20, 5, 64).translate([0, 0, 20]), Manifold.cylinder(6, 17, 17, 64), Manifold.cylinder(25, 4, 4, 32)])), r = flatBase(engine, m, { at: 0, upTo: 22 });
    expect(r.addedMm3 / (Math.PI * (20 * 20 * 20 - 17 * 17 * 6 - 4 * 4 * 14))).toBeGreaterThan(0.98);
  });
  it('does not take the air under arms for a hollow, when something stands around it below', () => {
    const { Manifold } = engine, ring = Manifold.cylinder(6, 45, 45, 64).subtract(Manifold.cylinder(6, 41, 41, 64));
    const m = meshOf(Manifold.union([ring, Manifold.cube([90, 6, 3], true).translate([0, 0, 1.5]), Manifold.cylinder(60, 10, 10, 48), Manifold.cube([70, 6, 6], true).translate([0, 0, 50])]).refineToLength(3));
    expect(flatBase(engine, m, { at: 0, upTo: 5 }).addedMm3).toBeLessThan(10);
  });
  it('does not propose to cut a figure in half', () => {
    const { Manifold } = engine, leg = Manifold.cylinder(30, 4, 4, 24), girl = meshOf(Manifold.union([leg.translate([-6, 0, 0]), leg.translate([6, 0, 0]), Manifold.cylinder(25, 18, 6, 48).translate([0, 0, 25]), Manifold.sphere(28, 48).translate([0, 0, 70])]));
    // At the hem, not at the wider head above it.
    expect(guessBase(girl).at).toBeCloseTo(25, 0);
    const table = meshOf(Manifold.union([Manifold.cube([100, 100, 5]).translate([0, 0, 70]), ...[[0, 0], [90, 0], [0, 90], [90, 90]].map(([x, y]) => Manifold.cube([10, 10, 71]).translate([x!, y!, 0]))]));
    expect(guessBase(table)).toEqual({ at: 0, upTo: 0 });
  });
  it('refuses heights outside the model', () => {
    const m = figure();
    expect(() => flatBase(engine, m, { at: 200, upTo: 210 })).toThrow(/flat bottom/);
    expect(() => flatBase(engine, m, { at: 20, upTo: 10 })).toThrow(/above/);
  });
});
