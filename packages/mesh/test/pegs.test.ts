import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, loadEngine, pegMesh, pegParts, pegsToPrint, pegTestPiece, volume, type Engine, type PegJoint, type TriMesh } from '../src';
import type { Local } from '../src/cut';

const sizes = splitterDefaults.pegs;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => {
  const m = s.getMesh();
  return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts });
};
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const halves = (s: Manifold, z: number, normal: [number, number, number] = [0, 0, 1]): Local[] => cutAtPlane(engine, meshOf(s), { normal, point: [0, 0, z] }).parts.map((p) => p.mesh as Local);
const pegged = (parts: Local[]): { parts: Local[]; joints: PegJoint[] } => pegParts(engine, parts, sizes);
/** Room between a peg and a part, and that nothing overlaps. */
const gap = (peg: TriMesh, part: TriMesh): number => solidOf(peg).minGap(solidOf(part), 2);

describe('pegs', () => {
  it('gives a wide cut two pegs, with the gap asked for and a whole wall around them', () => {
    const parts = halves(engine.Manifold.cube([40, 20, 40], true), 2), { parts: out, joints } = pegged(parts);
    expect(joints).toHaveLength(1);
    const pegs = joints[0]!.pegs;
    expect(pegs).toHaveLength(2);
    expect(pegs[0]!.widthMm).toBe(6);
    for (const p of out) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    for (const peg of pegs) for (const p of out) expect(gap(pegMesh(engine, peg, sizes), p)).toBeCloseTo(sizes.gapMm, 2);
    // Nothing but the holes is gone.
    const gone = parts.reduce((s, p) => s + volume(p), 0) - out.reduce((s, p) => s + volume(p), 0), solid = pegs.reduce((s, p) => s + volume(pegMesh(engine, p, sizes)), 0);
    expect(gone).toBeGreaterThan(solid);
    expect(gone).toBeLessThan(1.35 * solid);
  });
  it('uses one thinner peg where there is room for no more', () => {
    const [joint] = pegged(halves(engine.Manifold.cylinder(60, 5, 5, 48, true), 0)).joints;
    expect(joint!.pegs).toHaveLength(1);
    expect(joint!.pegs[0]!.widthMm).toBeLessThan(6);
    expect(Math.hypot(joint!.pegs[0]!.at[0], joint!.pegs[0]!.at[1])).toBeLessThan(0.6);
  });
  it('makes no hole through a thin wall, and says there is no room', () => {
    const { Manifold } = engine, shell = Manifold.cylinder(40, 20, 20, 64, true).subtract(Manifold.cylinder(41, 18, 18, 64, true)), parts = halves(shell, 0), r = pegged(parts);
    expect(r.joints[0]).toMatchObject({ pegs: [], why: 'no-room' });
    expect(r.parts[0]).toBe(parts[0]);
    // A thin plate on a block: wide, but not deep enough.
    expect(pegged(halves(Manifold.cube([40, 40, 40], true), 18)).joints[0]!.pegs).toHaveLength(0);
  });
  const cutAll = (parts: Local[], normal: [number, number, number], point: [number, number, number]): Local[] => parts.flatMap((p) => cutAtPlane(engine, p, { normal, point }).parts.map((q) => q.mesh as Local));
  /** Every peg has a hole of its own in both parts, with a wall between any two. */
  const apartInside = (parts: Local[], r: { parts: Local[]; joints: PegJoint[] }): void => parts.forEach((p, i) => {
    const holes = solidOf(p).subtract(solidOf(r.parts[i]!)).decompose().filter((h) => h.volume() > 0.05);
    expect(holes).toHaveLength(r.joints.filter((j) => j.parts.includes(i)).reduce((n, j) => n + j.pegs.length, 0));
    holes.forEach((h, a) => holes.slice(a + 1).forEach((q) => expect(h.minGap(q, 2)).toBeGreaterThan(1.19)));
    expect(checkMesh(engine, r.parts[i]!)).toMatchObject({ ready: true, shells: 1 });
  });
  it('keeps holes of crossing cuts apart, and parts in a ring without pegs that lock them', () => {
    const parts = cutAll(halves(engine.Manifold.cube([40, 40, 40], true), 0), [1, 0, 0], [0, 0, 0]), r = pegged(parts);
    expect(r.joints).toHaveLength(4);
    expect(r.joints.filter((j) => j.why === 'held')).toHaveLength(1);
    expect(r.joints.filter((j) => j.pegs.length)).toHaveLength(3);
    apartInside(parts, r);
  });
  it('keeps holes apart that come from both sides of a slice', () => {
    for (const thick of [12, 15]) {
      const parts = cutAll(halves(engine.Manifold.cube([40, 40, 60], true), 0).sort((a, b) => a.positions[2]! - b.positions[2]!).slice(-1), [0, 0, 1], [0, 0, thick]).concat(halves(engine.Manifold.cube([40, 40, 60], true), 0).filter((p) => Math.min(...p.positions.filter((_, i) => i % 3 === 2)) < -1));
      const r = pegged(parts);
      expect(r.joints.filter((j) => j.pegs.length)).toHaveLength(2);
      apartInside(parts, r);
    }
  });
  it('finds another place or size when the first one does not fit exactly', () => {
    const parts = halves(engine.Manifold.cube([24.8, 20.6, 60], true).rotate([0, 0, 22]), 0);
    expect(pegged(parts).joints[0]!.pegs.length).toBeGreaterThan(0);
    for (const r of [4.2, 5.15, 6, 8]) {
      const rod = halves(engine.Manifold.cylinder(60, r, r, 96, true), 0), out = pegged(rod), skin = engine.Manifold.cylinder(80, r + 5, r + 5, 96, true).subtract(engine.Manifold.cylinder(90, r, r, 96, true));
      // The mouth of the hole, which is wider, keeps the wall too.
      rod.forEach((p, i) => { if (out.joints[0]!.pegs.length) expect(solidOf(p).subtract(solidOf(out.parts[i]!)).minGap(skin, 3)).toBeGreaterThan(sizes.wallMm - 0.01); });
    }
  });
  it('finds the room where a large face lies against several parts', () => {
    const [top, low] = halves(engine.Manifold.cube([60, 60, 44], true).translate([0, 0, -8]), 0).sort((a, b) => volume(a) - volume(b)) as [Local, Local], parts = [low, ...cutAll(cutAll([top], [1, 0, 0], [12, 0, 0]), [0, 1, 0], [0, 12, 0])], r = pegged(parts);
    expect(r.joints.filter((j) => j.parts[0] === 0 && j.areaMm2 > 700 && !j.pegs.length && j.why !== 'held')).toEqual([]);
    apartInside(parts, r);
  });
  it('uses the room there is in a slab, also right above the floor', () => {
    const parts = cutAll([meshOf(engine.Manifold.cube([40, 40, 40], true).translate([0, 0, 20])) as Local], [0, 0, 1], [0, 0, 8]), r = pegged(parts);
    expect(r.joints[0]!.pegs).toHaveLength(2);
    parts.forEach((p, i) => expect(checkMesh(engine, r.parts[i]!)).toMatchObject({ ready: true, shells: 1 }));
  });
  it('gives no peg that would keep the parts from going together', () => {
    const { Manifold } = engine, cut = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; };
    // A frame with the middle of its upper bar in two halves: pushed in from the side, the second half has no way left.
    const frame = cut(Manifold.cube([100, 30, 100], true).subtract(Manifold.cube([60, 40, 60], true)).subtract(Manifold.cube([40, 40, 20], true).translate([0, 0, 40]))), left = cut(Manifold.cube([20, 30, 20], true).translate([-10, 0, 40])), right = cut(Manifold.cube([20, 30, 20], true).translate([10, 0, 40]));
    const r = pegged([frame, left, right]);
    expect(r.joints.filter((j) => j.pegs.length)).toHaveLength(1);
    expect(r.joints.filter((j) => j.why === 'lock')).toHaveLength(2);
  });
  it('leaves a part that lies around another without pegs', () => {
    const ball = engine.Manifold.sphere(15, 64), skin = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; };
    expect(pegged([skin(engine.Manifold.sphere(20, 64).subtract(ball)), skin(ball)]).joints[0]).toMatchObject({ why: 'around', pegs: [] });
  });
  it('lays the pegs flat on the plate, apart', () => {
    const pegs = pegged(halves(engine.Manifold.cube([40, 20, 40], true), 2)).joints[0]!.pegs, m = pegsToPrint(engine, pegs, sizes);
    expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 2 });
    let low = Infinity, high = -Infinity;
    for (let i = 2; i < m.positions.length; i += 3) { low = Math.min(low, m.positions[i]!); high = Math.max(high, m.positions[i]!); }
    expect([low, high]).toEqual([0, 6]);
  });
  it('makes a test piece: a block with a marked hole for each gap, and two pegs beside it', () => {
    const m = pegTestPiece(engine, sizes.testGapsMm, sizes);
    expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 3 });
    let low = Infinity;
    for (let i = 2; i < m.positions.length; i += 3) low = Math.min(low, m.positions[i]!);
    expect(low).toBe(0);
    // A peg of 5 mm in the hole with the widest gap.
    const peg = { at: [5.5 * 14, 7, 6] as [number, number, number], way: [0, 0, 1] as [number, number, number], side: [1, 0, 0] as [number, number, number], widthMm: 5, lengthMm: 20 };
    expect(gap(pegMesh(engine, peg, sizes), m)).toBeCloseTo(0.3, 2);
  });
});
