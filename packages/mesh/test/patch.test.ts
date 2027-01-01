/** Surfaces cut down to what lies round the one place where they differ, and what a rest gains worked out from that: against the whole. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { cleanSplit, connect, cutObject, loadEngine, patchesIn, volume, type CleanSizes, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { lumpsGained, type Known } from '../src/gained';
import { meetsBox, patchOf, type Patched } from '../src/patch';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
type Local = TriMesh & { source: Int32Array };
const SIZES = { marginMm: 1, mostShare: 0.5 };
const meshOf = (s: Manifold, edge = 1.5): Local => { const q = s.refineToLength(edge).getMesh(); return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); };
const solid = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** The same surface with the points near one place moved out by up to `by`. */
const bumped = (m: Local, [x, y, z]: Vec3, r: number, by: number): Local => {
  const positions = m.positions.slice();
  for (let i = 0; i < positions.length; i += 3) {
    const d = Math.hypot(positions[i]! - x, positions[i + 1]! - y, positions[i + 2]! - z);
    if (d < r) for (let k = 0; k < 3; k++) positions[i + k]! *= 1 + (by * (1 - d / r)) / Math.hypot(x, y, z);
  }
  return { ...m, positions };
};
const corners = (m: TriMesh, t: number): number[] => [0, 1, 2].flatMap((k) => [0, 1, 2].map((n) => m.positions[3 * m.indices[3 * t + k]! + n]!));
/** Every triangle that stays is that of the surface, bit for bit, and none of the lid comes into the block. */
const faithful = (m: TriMesh, p: Patched, min: Vec3, max: Vec3): boolean => Array.from(p.from).every((t, i) => (t < 0 ? !meetsBox(corners(p, i), min, max) : corners(m, t).every((v, k) => Object.is(v, corners(p, i)[k]))));

describe('a patch', () => {
  it('keeps the triangles round what differs as they are, is closed, and has the same box', () => {
    const ball = meshOf(engine.Manifold.sphere(20, 96)), more = bumped(ball, [0, 0, 20], 4, 1), { patches, block } = patchOf([more, ball], SIZES)!;
    [more, ball].forEach((m, j) => {
      const p = patches[j]!, s = solid(p), box = s.boundingBox(), whole = solid(m).boundingBox();
      expect(s.status()).toBe('NoError');
      expect(p.from.filter((t) => t >= 0).length).toBeLessThan(m.indices.length / 3 / 5);
      expect(faithful(m, p, block.min, block.max)).toBe(true);
      expect(box.min).toEqual(whole.min);
      expect(box.max.slice(0, 2)).toEqual(whole.max.slice(0, 2));
    });
    // In the block the inside is what it was: the bump alone is what the one has more.
    const [a, b] = patches.map(solid) as [Manifold, Manifold];
    expect(a.subtract(b).volume()).toBeCloseTo(volume(more) - volume(ball), 4);
  });
  it('tells inside from outside in a hollow, and where several borders lead away', () => {
    // A hollow ball, changed on its inner wall, and a ring, changed all round at one place.
    const shell = meshOf(engine.Manifold.sphere(20, 64).subtract(engine.Manifold.sphere(14, 64))), ring = meshOf(engine.Manifold.cylinder(6, 20, 20, 96, true).subtract(engine.Manifold.cylinder(8, 14, 14, 96, true)));
    for (const [m, n] of [[shell, bumped(shell, [0, 0, 14], 3, 1)], [ring, bumped(ring, [17, 0, 0], 5, 0.5)]] as const) {
      const found = patchOf([n, m], SIZES)!, [a, b] = found.patches.map(solid) as [Manifold, Manifold], [c, d] = [solid(n), solid(m)];
      expect(found.patches.every((p, j) => faithful([n, m][j]!, p, found.block.min, found.block.max))).toBe(true);
      const { min, max } = found.block, inside = engine.Manifold.cube(max.map((v, k) => v - min[k]!) as Vec3).translate(min);
      for (const [p, w] of [[a, c], [b, d], [a.subtract(b), c.subtract(d)], [b.subtract(a), d.subtract(c)]] as const) expect(p.intersect(inside).volume()).toBeCloseTo(w.intersect(inside).volume(), 3);
    }
  });
  it('is none where the surfaces are the same, differ all over, or where it would be most of them', () => {
    const ball = meshOf(engine.Manifold.sphere(20, 64)), other = meshOf(engine.Manifold.sphere(19, 48));
    expect(patchOf([ball, ball], SIZES)).toBeNull();
    expect(patchOf([ball, other], SIZES)).toBeNull();
    expect(patchOf([bumped(ball, [0, 0, 20], 4, 1), ball], { ...SIZES, mostShare: 0.01 })).toBeNull();
  });
  it('is none where a surface is open there', () => {
    const ball = meshOf(engine.Manifold.sphere(20, 64)), more = bumped(ball, [0, 0, 20], 4, 1), top = Array.from({ length: ball.indices.length / 3 }, (_, t) => t).find((t) => corners(ball, t)[2]! > 19.5)!;
    const holed = (m: Local): TriMesh => ({ positions: m.positions, indices: m.indices.filter((_, i) => Math.floor(i / 3) !== top) });
    expect(patchOf([holed(more), holed(ball)], SIZES)).toBeNull();
  });
  it('knows a triangle that only passes through a box from one that passes by', () => {
    const min: Vec3 = [-1, -1, -1], max: Vec3 = [1, 1, 1];
    expect(meetsBox([-9, 0, 0, 9, 0, 0, 0, 9, 0], min, max)).toBe(true);
    expect(meetsBox([-9, 0, 2, 9, 0, 2, 0, 9, 2], min, max)).toBe(false);
    // Its box reaches into the box, it does not.
    expect(meetsBox([4, 0, 0, 0, 4, 0, 4, 4, 0], min, max)).toBe(false);
  });
});

describe('what the rest gains', () => {
  it('is worked out so only from cleanup 33 on: a split kept before comes out as it did', () => {
    expect([1, 31, 32, 33, undefined].map(patchesIn)).toEqual([false, false, false, true, true]);
  });
  const known = (mesh: TriMesh): Known => ({ mesh, id: engine.Manifold.reserveIDs(1) }), own = <T,>(m: T): T => m;
  it('is the same lump as from the whole surfaces', () => {
    const model = meshOf(engine.Manifold.sphere(20, 96)), rest = bumped(model, [0, 0, 20], 6, -3), whole = bumped(model, [0, 0, 20], 6, -1);
    const lumps = lumpsGained(engine, own, { whole: known(whole), model: known(model), rest: known(rest) }, 0.05, { marginMm: [1, 3], mostShare: 0.5 })!, asked = solid(whole).intersect(solid(model)).subtract(solid(rest)).decompose().sort((a, b) => b.volume() - a.volume());
    expect(lumps).toHaveLength(1);
    expect(lumps[0]!.volume()).toBeCloseTo(asked[0]!.volume(), 5);
    expect(lumps[0]!.boundingBox().min[2]).toBeCloseTo(asked[0]!.boundingBox().min[2], 4);
  });
  it('is not told from patches where they would be most of the surface', () => {
    const model = meshOf(engine.Manifold.sphere(20, 96)), rest = bumped(model, [0, 0, 20], 6, -3);
    expect(lumpsGained(engine, own, { whole: known(model), model: known(model), rest: known(rest) }, 0.05, { marginMm: [1, 3], mostShare: 0.01 })).toBeNull();
  });
  it('makes the same clean split, but for how the library divides a face', () => {
    const m = meshOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(9, 64).translate([0, 0, 28]))), chosen = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => { const q = corners(m, t); return Number(Math.hypot((q[0]! + q[3]! + q[6]!) / 3, (q[1]! + q[4]! + q[7]!) / 3, (q[2]! + q[5]! + q[8]!) / 3) > 25.03); });
    const sizes: CleanSizes = { fill: true, kind: 'none', gapMm: 0.15, endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5, 4, 3], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5, 1, 2, 3.5] };
    const cut = cutObject(engine, m, chosen).parts, [was, now] = [sizes, { ...sizes, patch: { marginMm: [1, 3], mostShare: 0.5 } }].map((s) => cleanSplit(engine, m, cut, s).parts);
    expect(now!).toHaveLength(was!.length);
    now!.forEach((p, i) => {
      expect(volume(p.mesh)).toBeCloseTo(volume(was![i]!.mesh), 2);
      expect(solid(p.mesh).status()).toBe('NoError');
    });
  });
});
