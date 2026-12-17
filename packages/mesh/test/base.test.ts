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
  it('refuses heights outside the model', () => {
    const m = figure();
    expect(() => flatBase(engine, m, { at: 200, upTo: 210 })).toThrow(/flat bottom/);
    expect(() => flatBase(engine, m, { at: 20, upTo: 10 })).toThrow(/above/);
  });
});
