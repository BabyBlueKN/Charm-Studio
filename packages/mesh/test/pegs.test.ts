import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, findPegs, loadEngine, makePegs, pegMesh, pegsToPrint, pegTestPiece, volume, type Engine, type PegJoint, type TriMesh } from '../src';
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
const pegged = (parts: Local[]): { parts: Local[]; joints: PegJoint[] } => makePegs(engine, parts, findPegs(parts, sizes), sizes);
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
  it('keeps holes of crossing cuts apart, and parts in a ring without pegs that lock them', () => {
    const first = halves(engine.Manifold.cube([40, 40, 40], true), 0), all = first.flatMap((p) => cutAtPlane(engine, p, { normal: [1, 0, 0], point: [0, 0, 0] }).parts.map((q) => q.mesh as Local)), { parts, joints } = pegged(all);
    expect(joints).toHaveLength(4);
    expect(joints.filter((j) => j.why === 'held')).toHaveLength(1);
    expect(joints.filter((j) => j.pegs.length)).toHaveLength(3);
    for (const p of parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
  });
  it('leaves a part that lies around another without pegs', () => {
    const ball = engine.Manifold.sphere(15, 64), skin = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; };
    expect(findPegs([skin(engine.Manifold.sphere(20, 64).subtract(ball)), skin(ball)], sizes)[0]).toMatchObject({ why: 'around', pegs: [] });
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
