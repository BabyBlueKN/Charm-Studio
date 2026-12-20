/** One part in two pieces, on a patch made here: a strip of a shell around a ball, as a belly patch is after it was split off. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { checkMesh, connect, loadEngine, volume, type CleanSizes, type Engine, type TriMesh } from '../src/index';
import { dividePart } from '../src/divide';
import { MeshError, type Vec3 } from '../src/types';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const SIZES: CleanSizes = { fill: true, kind: 'bars', gapMm: 0.15, endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5, 4, 3], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5, 1, 2, 3.5] };
const solid = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const radius = (m: TriMesh, t: number): number => Math.min(...[0, 1, 2].map((k) => Math.hypot(m.positions[3 * m.indices[3 * t + k]!]!, m.positions[3 * m.indices[3 * t + k]! + 1]!, m.positions[3 * m.indices[3 * t + k]! + 2]!)));
/** 12 wide, 3 thick, from low on the front of a ball of 20 to high on it. Its skin is the outside; the rest are faces of the cut that took it off. */
function patch(): Local {
  const q = engine.Manifold.sphere(20, 128).subtract(engine.Manifold.sphere(17, 128)).intersect(engine.Manifold.cube([30, 12, 30], true).translate([15, 0, 0])).refineToLength(1.2).getMesh();
  const m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  return { ...m, source: m.source.map((_, t) => (radius(m, t) > 19.9 ? t : -1)) };
}
const across = (z: number): Vec3[] => [-7, -3, 0, 3, 7].map((y): Vec3 => [Math.sqrt(400 - y * y - z * z), y, z]);

describe('one part in two pieces', () => {
  it('cuts a patch along a line across it and joins the pieces with loose rectangles', () => {
    const part = patch(), made = dividePart(engine, part, across(6), null, SIZES);
    expect(made.failed).toBeNull();
    expect(made.parts).toHaveLength(2);
    const [small, large] = made.parts as [typeof made.parts[0], typeof made.parts[0]];
    expect(small.chosen).toBe(true);
    expect(small.volumeMm3).toBeLessThan(large.volumeMm3);
    for (const q of made.parts) expect(checkMesh(engine, q.mesh).ready).toBe(true);
    expect(small.connectors).toHaveLength(1);
    expect(small.connectors[0]!.kind).toBe('bars');
    expect(small.connectors[0]!.depthMm).toBeGreaterThanOrEqual(1);
    // It comes off along the patch, not out of the belly.
    expect(Math.abs(small.connectors[0]!.down[2])).toBeGreaterThan(0.8);
    // Together they are the patch again, less the room around the rectangles, and they do not run into each other.
    const a = solid(small.mesh), b = solid(large.mesh), all = solid(part);
    expect(a.intersect(b).volume()).toBeLessThan(0.01);
    const gone = all.subtract(a.add(b)).volume();
    expect(gone).toBeGreaterThan(0.1);
    expect(gone).toBeLessThan(0.03 * volume(part));
    // The skin is all there, the faces of the earlier cut are still that, and the new face is one too.
    const skin = (m: Local): number => m.source.filter((s) => s >= 0).length;
    expect(made.parts.every((q) => q.mesh.source.every((s) => s >= -1))).toBe(true);
    expect(skin(small.mesh)).toBeGreaterThan(0);
    expect(skin(large.mesh)).toBeGreaterThan(skin(small.mesh));
    for (const q of made.parts) for (let t = 0; t < q.mesh.source.length; t++) if (q.mesh.source[t]! >= 0) expect(radius(q.mesh, t)).toBeGreaterThan(19.8);
    // The small piece prints standing on its rectangles with next to no support.
    expect(small.supportMm3).not.toBeNull();
    expect(small.supportMm3!).toBeLessThan(0.05 * small.volumeMm3);
  });

  it('cuts only, when no connector is asked for', () => {
    const part = patch(), made = dividePart(engine, part, across(-4), [-1, 0, 0], { ...SIZES, kind: 'none' });
    expect(made.parts.map((q) => q.connectors.length)).toEqual([0, 0]);
    expect(made.parts[0]!.volumeMm3 + made.parts[1]!.volumeMm3).toBeCloseTo(volume(part), 1);
  });

  it('says so in plain words when the line does not cut the part in two', () => {
    const part = patch();
    expect(() => dividePart(engine, part, [[20, 0, 0]], null, SIZES)).toThrow(MeshError);
    expect(() => dividePart(engine, part, [[20, 0, 40], [20, 5, 40]], [-1, 0, 0], SIZES)).toThrow(/does not cut the part in two/);
  });
});

describe('a line that crosses a part more than once', () => {
  it('is refused instead of grouping three pieces as two', () => {
    // A block 30 by 30 by 10 with a notch from the top in the middle: a U. A line across both arms would cut off two pieces.
    const u = engine.Manifold.cube([30, 30, 10]).subtract(engine.Manifold.cube([10, 40, 8]).translate([10, -5, 2])).getMesh();
    const m = connect({ positions: Float32Array.from(u.vertProperties), indices: u.triVerts }), part = { ...m, source: m.source.map((_, t) => t) };
    expect(checkMesh(engine, part).ready).toBe(true);
    // Seen from the front, a line across the U at 6 mm high: above it are the tops of both arms, two pieces apart.
    const line: Vec3[] = [[-5, -5, 6], [35, -5, 6]];
    expect(() => dividePart(engine, part, line, [0, 1, 0], { ...SIZES, kind: 'none' })).toThrow(/more than two pieces/);
    // Below the notch the same line crosses it once: two pieces.
    expect(dividePart(engine, part, [[-5, -5, 1], [35, -5, 1]], [0, 1, 0], { ...SIZES, kind: 'none' }).parts).toHaveLength(2);
  });
});

describe('a connector that would cut a ring off', () => {
  it('is left out, so that each piece stays one piece', () => {
    // A narrower cylinder under a wider one, divided just above where they meet: a plug in the thin layer would leave a ring loose.
    const lower = engine.Manifold.cylinder(11, 9.794, 9.794, 64), upper = engine.Manifold.cylinder(9, 10, 10, 64).translate([0, 0, 11]);
    const u = lower.add(upper).getMesh();
    const m = connect({ positions: Float32Array.from(u.vertProperties), indices: u.triVerts }), part = { ...m, source: m.source.map((_, t) => t) };
    expect(checkMesh(engine, part).ready).toBe(true);
    const made = dividePart(engine, part, [[-15, 0, 12], [15, 0, 12]], [0, 1, 0], { ...SIZES, kind: 'plug', gapMm: 0.15 });
    for (const p of made.parts) {
      const q = p.mesh, s = new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(q.positions), triVerts: Uint32Array.from(q.indices) }));
      expect(s.decompose().filter((b) => b.volume() > 1e-3).length).toBe(1);
    }
  });
});

describe('a thin piece that a connector thickens', () => {
  it('keeps its connector: it was one piece before and is one piece after', () => {
    // A plate 1 thick on a post, divided a hair under its top: the piece above is thinner than a film until a peg is added.
    const plate = engine.Manifold.cube([60, 60, 1], true).translate([0, 0, 10.5]), post = engine.Manifold.cube([12, 12, 10], true).translate([0, 0, 5]);
    const u = plate.add(post).getMesh();
    const m = connect({ positions: Float32Array.from(u.vertProperties), indices: u.triVerts }), part = { ...m, source: m.source.map((_, t) => t) };
    expect(checkMesh(engine, part).ready).toBe(true);
    const made = dividePart(engine, part, [[-40, 0, 10.981], [40, 0, 10.981]], [0, 1, 0], { ...SIZES, kind: 'peg', gapMm: 0.15 });
    expect(made.parts.length).toBe(2);
    expect(made.parts.some((p) => p.connectors.length > 0)).toBe(true);
    expect(made.parts.every((p) => p.why !== 'unsafe')).toBe(true);
  });
});

describe('a peg that would stand apart from a thin piece', () => {
  it('is left out, and the piece is kept whole, never swapped for the peg', () => {
    // The plate on its post with a thin slot through it under the line: a peg there would be a body of its own, larger than the plate.
    const plate = engine.Manifold.cube([60, 60, 1], true).translate([0, 0, 10.5]), post = engine.Manifold.cube([12, 12, 10], true).translate([0, 0, 5]);
    const slot = engine.Manifold.cube([60, 12, 0.01], true).translate([0, 0, 10.525]);
    const u = plate.add(post).subtract(slot).getMesh();
    const m = connect({ positions: Float32Array.from(u.vertProperties), indices: u.triVerts }), part = { ...m, source: m.source.map((_, t) => t) };
    expect(checkMesh(engine, part).ready).toBe(true);
    const made = dividePart(engine, part, [[-40, 0, 10.981], [40, 0, 10.981]], [0, 1, 0], { ...SIZES, kind: 'peg', gapMm: 0.15 });
    expect(made.parts.length).toBe(2);
    // The piece above the line is still the top of the plate: up to 11, at least its 60 x 60 x 0.019 mm.
    const top = made.parts.map((p) => p.mesh).find((q) => Math.max(...Array.from(q.positions).filter((_, i) => i % 3 === 2)) > 10.99);
    expect(top).toBeDefined();
    expect(volume(top!)).toBeGreaterThan(60 * 60 * 0.019 - 1);
  });
});

describe('a peg larger than a tiny piece', () => {
  it('is left out however small the piece: none of it may be swapped for the peg', () => {
    const post = engine.Manifold.cube([1.2, 1.2, 2.4], true).translate([0, 0, 1.2]), plate = engine.Manifold.cube([1.42, 1.42, 0.6], true).translate([0, 0, 2.7]);
    const slot = engine.Manifold.cube([1.42, 1.26, 0.01], true).translate([0, 0, 2.526]);
    const u = post.add(plate).subtract(slot).getMesh();
    const m = connect({ positions: Float32Array.from(u.vertProperties), indices: u.triVerts }), part = { ...m, source: m.source.map((_, t) => t) };
    expect(checkMesh(engine, part).ready).toBe(true);
    const made = dividePart(engine, part, [[-5, 0, 2.976], [5, 0, 2.976]], [0, 1, 0], { ...SIZES, kind: 'plug', gapMm: 0.15 });
    const top = made.parts.map((p) => p.mesh).find((q) => Math.max(...Array.from(q.positions).filter((_, i) => i % 3 === 2)) > 2.99);
    expect(top).toBeDefined();
  });
});
