import type { Manifold } from 'manifold-3d';
import { beforeAll, expect, it } from 'vitest';
import { magnetDefaults as D } from '@charm-studio/defaults';
import { checkPockets, connect, cutAtPlane, loadEngine, magnetParts, pocketSize, thinWalls, type Engine, type Magnet, type MagnetJoint, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** A block cut level at 0, with magnets: the upper part and the lower one, each with the way it stands. */
function halves(magnet: Magnet, x = 40): { parts: Local[]; joints: MagnetJoint[]; upper: number } {
  const given = cutAtPlane(engine, meshOf(engine.Manifold.cube([x, 24, 40], true)), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local), { parts, joints } = magnetParts(engine, given, D, () => ({ magnet }));
  return { parts, joints, upper: solidOf(parts[0]!).boundingBox().max[2] > 1 ? 0 : 1 };
}
const down: Vec3 = [0, 0, -1], up: Vec3 = [0, 0, 1], side: Vec3 = [1, 0, 0];
const look = (parts: readonly TriMesh[], joints: MagnetJoint[], ...ways: Vec3[]) => checkPockets(parts.map((mesh, i) => ({ mesh, down: ways[i] ?? down })), joints, D);

it('finds nothing at pockets as they are made', () => {
  for (const magnet of D.common.slice(0, 6)) {
    const { parts, joints } = halves(magnet);
    expect(joints[0]!.pairs.length).toBeGreaterThan(0);
    for (const way of [down, up, side]) expect(look(parts, joints, way, way), JSON.stringify(magnet)).toEqual([]);
  }
});

it('says how thin the wall is where something made later comes near a pocket', () => {
  const { parts, joints, upper } = halves({ diameterMm: 5, thickMm: 2 }), p = joints[0]!.pairs[0]!.pockets.find((q) => q.part === upper)!;
  const less = (at: Vec3): TriMesh => meshOf(solidOf(parts[upper]!).subtract(engine.Manifold.cube([6, 6, 6], true).translate([p.at[0] + at[0], p.at[1] + at[1], p.at[2] + at[2]]))), of = (m: TriMesh) => look(parts.map((q, i) => (i === upper ? m : q)), joints);
  // A room inside, 0.6 mm above the bottom of the pocket; and one beside it, 0.9 mm away.
  for (const [at, mm] of [[[0, 0, p.depthMm + 0.6 + 3], 0.6], [[0, (p.at[1] > 0 ? -1 : 1) * (p.diameterMm / 2 + 0.9 + 3), 3.2], 0.9]] as [Vec3, number][]) {
    const found = of(less(at));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: 'pocket-wall', part: upper, other: 1 - upper, centre: p.at });
    expect(found[0]!.mm).toBeGreaterThan(mm - 0.05);
    expect(found[0]!.mm).toBeLessThan(mm + 0.1);
    expect(found[0]!.look[2]).toBeCloseTo(-1, 6);
  }
  // Broken through: nothing is left.
  expect(of(less([0, 0, p.depthMm + 2]))[0]!.mm).toBe(0);
  // 1.2 mm is what has to stay, and the flat sides of a pocket take none of it.
  expect(of(less([0, 0, p.depthMm + D.wallMm + 0.01 + 3]))).toEqual([]);
});

it('tells the same thinnest wall for a joint from what lies near its pockets alone, and the hole as it is made', () => {
  const magnet = { diameterMm: 5, thickMm: 2 }, { parts, joints, upper } = halves(magnet), p = joints[0]!.pairs[0]!.pockets.find((q) => q.part === upper)!;
  expect(pocketSize(magnet, D)).toEqual({ acrossMm: p.diameterMm, deepMm: p.depthMm });
  expect(thinWalls(parts, joints, D.wallMm)).toEqual([null]);
  for (const gap of [0.6, 0.9, 0]) {
    const cut = parts.map((q, i): TriMesh => (i === upper ? meshOf(solidOf(q).subtract(engine.Manifold.cube([6, 6, 6], true).translate([p.at[0], p.at[1], p.at[2] + p.depthMm + gap + 3]))) : q)), [thin] = thinWalls(cut, joints, D.wallMm);
    expect(thin).toEqual({ part: upper, mm: look(cut, joints).find((f) => f.kind === 'pocket-wall')!.mm });
    expect(thin!.mm).toBeCloseTo(gap, 1);
    expect(thinWalls(cut, joints, D.wallMm, parts)[0]).toEqual(thin);
    expect(thinWalls(cut, joints, D.wallMm, cut.map((m) => ({ ...m })))[0]).toEqual({ ...thin, thinBefore: true });
  }
});

it('says when the roof of a pocket is too wide to print in the air, as the part stands', () => {
  const { parts, joints, upper } = halves({ diameterMm: 10, thickMm: 2 }), ways = (a: Vec3, b: Vec3): Vec3[] => (upper ? [b, a] : [a, b]);
  // Standing as they are, the upper part has its pockets below, the lower one has them open upward.
  const found = look(parts, joints, ...ways(down, down));
  expect(found.map((f) => [f.kind, f.part])).toEqual(joints[0]!.pairs.map(() => ['pocket-roof', upper]));
  expect(found[0]!.mm).toBeCloseTo(10.2, 6);
  // The upper part turned over, or lying on its side: nothing hangs in the air there.
  expect(look(parts, joints, ...ways(up, down))).toEqual([]);
  expect(look(parts, joints, ...ways(side, side))).toEqual([]);
});
