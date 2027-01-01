import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import type { Manifold } from 'manifold-3d';
import { checkMesh, cutAtPlane, evenCuts, gridCut, hollowPart, loadEngine, pegParts, volume, type Engine, type HollowSizes, type TriMesh } from '../src';
import { TriTree } from '../src/tree';
import { oneLoose, onePost } from './onePost';

type Local = TriMesh & { source: Int32Array };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): Local => {
  const m = s.getMesh();
  return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), source: Int32Array.from({ length: m.triVerts.length / 3 }, (_, i) => i) };
};
const d = splitterDefaults.hollow, sizes: HollowSizes = { wallMm: 2, solidMm: 0, leastMm3: d.leastMm3, ridgeMm: d.ridgeMm };
/** The room itself, as a solid, and the corners of its surface. */
const roomOf = (part: Local, made: Local): { room: Manifold; points: number[][] } => {
  const at = part.indices.length, x = made.indices.slice(at);
  for (let i = 0; i < x.length; i += 3) [x[i + 1], x[i + 2]] = [x[i + 2]!, x[i + 1]!];
  const room = new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: made.positions, triVerts: x }));
  return { room, points: [...new Set(x)].map((v) => [...made.positions.subarray(3 * v, 3 * v + 3)]) };
};
const thinnest = (part: Local, points: number[][]): number => {
  const tree = new TriTree(part.positions, part.indices);
  return points.reduce((least, p) => Math.min(least, tree.nearest(p[0]!, p[1]!, p[2]!, least)), 30);
};
/** Roof that is further than `lean` from everything printed in the layer before, within `near` of the middle: its largest piece, mm2. */
const inTheAir = (room: Manifold, lean = 0.8, step = 0.2, near = Infinity): number => {
  const { min, max } = room.boundingBox();
  let most = 0;
  for (let z = Math.max(-near, min[2] + 0.1); z < Math.min(near, max[2] - 1); z += step) for (const c of room.slice(z).offset(-lean, 'Round').subtract(room.slice(z + step)).decompose()) most = Math.max(most, c.area());
  return most;
};

describe('grid pieces with a hollow', () => {
  it.each([
    ['wide bar', 2, 80, 40, 32],
    ['narrow bar', 1.5, 64, 24, 28],
    ['ball', 2.5, 48, 0, 0],
  ] as const)('keeps closed walls and solid rails on a %s', (_, wallMm, length, width, height) => {
    const solid = width ? engine.Manifold.cube([length, width, height], true) : engine.Manifold.sphere(length / 2, 48);
    const grid = splitterDefaults.gridCut;
    const { parts, joints } = gridCut(engine, meshOf(solid), { cuts: evenCuts([2, 1, 1]), gapMm: grid.gapMm, endGapMm: grid.endGapMm, mostMm: [100, 100, 100] }, grid);
    expect(parts).toHaveLength(2);
    if (width) expect(joints[0]!.rails).toBeGreaterThan(0);
    for (const { mesh, cell, railRoots } of parts) {
      const result = hollowPart(engine, mesh, { ...sizes, wallMm, railRoots })!;
      expect(checkMesh(engine, result.mesh)).toMatchObject({ ready: true, issues: [] });
      const { room, points } = roomOf(mesh, result.mesh);
      const reach = cell[0] ? -room.boundingBox().min[0] : room.boundingBox().max[0];
      const least = thinnest(mesh, points);
      expect(least).toBeGreaterThanOrEqual(wallMm - 0.02);
      expect(reach).toBeLessThanOrEqual(-wallMm + 0.02);
      room.delete();
    }
    solid.delete();
  });
});

describe('a hollow part', () => {
  it('keeps the wall all around and the skin as it is, and needs no support inside', () => {
    for (const solid of [engine.Manifold.cube([40, 40, 40], true), engine.Manifold.sphere(22, 64), engine.Manifold.cylinder(40, 22, 8, 64, true).rotate([0, 25, 0])]) {
      const part = meshOf(solid), r = hollowPart(engine, part, sizes)!, { room, points } = roomOf(part, r.mesh);
      expect(checkMesh(engine, r.mesh)).toMatchObject({ ready: true, issues: [] });
      expect(r.mesh.positions.subarray(0, part.positions.length)).toEqual(part.positions);
      expect(r.mesh.indices.subarray(0, part.indices.length)).toEqual(part.indices);
      expect(thinnest(part, points)).toBeGreaterThan(1.97);
      expect(volume(r.mesh)).toBeCloseTo(volume(part) - r.hollowMm3, 0);
      expect(r.hollowMm3 / volume(part)).toBeGreaterThan(0.3);
      expect(inTheAir(room)).toBeLessThan(0.5);
    }
  });
  it('is solid from the bottom up to the height asked for', () => {
    const part = meshOf(engine.Manifold.cube([40, 40, 40]).translate([0, 0, 7])), { points } = roomOf(part, hollowPart(engine, part, { ...sizes, solidMm: 15 })!.mesh);
    const low = Math.min(...points.map((p) => p[2]!));
    expect(low).toBeGreaterThan(21.98);
    expect(low).toBeLessThan(22.7);
  });
  it('keeps the wall around hollows that are there already, and around holes for pegs', () => {
    const cup = meshOf(engine.Manifold.cylinder(40, 24, 24, 64).subtract(engine.Manifold.cylinder(40, 8, 8, 64).translate([0, 0, 6]))), r = hollowPart(engine, cup, sizes)!;
    expect(thinnest(cup, roomOf(cup, r.mesh).points)).toBeGreaterThan(1.97);
    const closed = meshOf(engine.Manifold.cube([50, 50, 50], true).subtract(engine.Manifold.sphere(10, 48))), q = hollowPart(engine, closed, sizes)!;
    expect(thinnest(closed, roomOf(closed, q.mesh).points)).toBeGreaterThan(1.97);
    expect(checkMesh(engine, q.mesh)).toMatchObject({ ready: true, issues: [] });
    const { room } = roomOf(closed, q.mesh);
    // The wall around the hollow inside does not float: something stands below it.
    expect(inTheAir(room)).toBeLessThan(0.5);
    // And that is no thinner than two lines of a 0.4 mm nozzle.
    for (let z = -20; z < 15; z += 1) {
      const s = room.slice(z);
      expect(s.offset(0.4, 'Round').offset(-0.4, 'Round').subtract(s).offset(-0.05, 'Round').area()).toBeLessThan(0.5);
    }
    const block = meshOf(engine.Manifold.cube([50, 50, 80], true)), halves = cutAtPlane(engine, block, { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local), joined = pegParts(engine, halves, splitterDefaults.pegs, [], { layout: 4 }), carried = pegParts(engine, halves, splitterDefaults.pegs, [], { layout: 12 }), loose = pegParts(engine, halves, splitterDefaults.pegs);
    // One large peg, as every flat joint gets: its hole is the widest there can be to keep a wall around.
    expect(joined.joints[0]!.pegs).toHaveLength(1);
    expect(joined.joints[0]!.pegs[0]!.widthMm).toBe(splitterDefaults.pegs.big.mostMm);
    onePost(carried, 0);
    oneLoose(loose, 0);
    for (const part of [...joined.parts, ...carried.parts, ...loose.parts]) expect(thinnest(part, roomOf(part, hollowPart(engine, part, sizes)!.mesh).points)).toBeGreaterThan(1.97);
  });
  it('makes a good part of a flat-topped or lying part hollow', () => {
    for (const [solid, share] of [[engine.Manifold.cube([100, 20, 20], true), 0.4], [engine.Manifold.cube([70, 70, 20], true), 0.4], [engine.Manifold.cylinder(100, 10, 10, 64).rotate([0, 90, 0]), 0.4]] as const) {
      const part = meshOf(solid), r = hollowPart(engine, part, sizes)!;
      expect(r.hollowMm3 / volume(part)).toBeGreaterThan(share);
      expect(inTheAir(roomOf(part, r.mesh).room)).toBeLessThan(0.5);
    }
  });
  it('misses no hole thinner than its cells in a large part', () => {
    const { Manifold } = engine, thin = { ...sizes, wallMm: 0.8 };
    const holed = meshOf(Manifold.cube([260, 260, 40], true).subtract(Manifold.cylinder(270, 0.5, 0.5, 12, true).rotate([0, 90, 0]).translate([0, 0.3, 0.4]))), r = hollowPart(engine, holed, thin)!;
    expect(inTheAir(roomOf(holed, r.mesh).room, 3, 0.8, 8)).toBeLessThan(0.5);
  }, 120_000);
  it('misses no hollow thinner than its cells in a large part', () => {
    const { Manifold } = engine, thin = { ...sizes, wallMm: 0.8 }, flat = meshOf(Manifold.cube([400, 400, 30], true).subtract(Manifold.cube([120, 120, 0.3], true).translate([0, 0, 1.2])));
    expect(checkMesh(engine, flat).ready).toBe(true);
    const q = hollowPart(engine, flat, thin)!;
    expect(checkMesh(engine, q.mesh).ready).toBe(true);
    expect(thinnest(flat, roomOf(flat, q.mesh).points)).toBeGreaterThan(0.77);
  }, 120_000);
  it('keeps more behind the faces of a cut when that is asked, and only there', () => {
    const block = meshOf(engine.Manifold.cube([50, 50, 60], true)), half = cutAtPlane(engine, block, { normal: [0, 0, 1], point: [0, 0, 0] }).parts[0]!.mesh as Local, up = half.positions.some((v, i) => i % 3 === 2 && v > 1);
    const low = (behindMm?: number): { cut: number; side: number } => {
      const { mesh } = hollowPart(engine, half, { ...sizes, ...(behindMm !== undefined && { behindMm }) })!, { points } = roomOf(half, mesh);
      expect(checkMesh(engine, mesh)).toMatchObject({ ready: true, issues: [] });
      return { cut: Math.min(...points.map((p) => (up ? 1 : -1) * p[2]!)), side: 25 - Math.max(...points.map((p) => Math.abs(p[0]!))) };
    };
    const plain = low(), more = low(0.25);
    expect(low(0)).toEqual(plain);
    expect(plain.cut).toBeGreaterThan(1.97);
    expect(more.cut).toBeGreaterThan(2.22);
    expect(more.cut).toBeLessThan(2.5);
    expect(more.side).toBeCloseTo(plain.side, 1);
  });
  it('says so when there is no room for it', () => {
    expect(hollowPart(engine, meshOf(engine.Manifold.cube([40, 40, 3.9])), sizes)).toBeNull();
    expect(hollowPart(engine, meshOf(engine.Manifold.cube([40, 40, 40])), { ...sizes, solidMm: 40 })).toBeNull();
    expect(() => hollowPart(engine, meshOf(engine.Manifold.cube([9, 9, 9])), { ...sizes, wallMm: 0 })).toThrow();
  });
});
