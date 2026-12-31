/** Surfaces cut down to what lies round the one place where they differ, and what a rest gains worked out from that: against the whole. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { cleanSplit, connect, cutObject, loadEngine, volume, type CleanSizes, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { lumpsGained, type Known } from '../src/gained';
import { cutNear } from '../src/nearCut';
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

describe('a cut near the cutter', () => {
  const model = (): Local => meshOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(5, 48).translate([0, 0, 28])), 1), knob = (m: TriMesh): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => { const q = corners(m, t); return Number(Math.hypot((q[0]! + q[3]! + q[6]!) / 3, (q[1]! + q[4]! + q[7]!) / 3, (q[2]! + q[5]! + q[8]!) / 3) > 25.03); });
  const near = { marginMm: [1, 3], mostShare: 0.5 };
  it('leaves the same pieces as a cut of the whole, and every triangle far from it as it was', () => {
    const m = model(), id = engine.Manifold.reserveIDs(1), cutter = engine.Manifold.cube([14, 14, 14], true).translate([0, 0, 30]), cut = cutNear(engine, own, m, id, cutter, near)!, [inside, outside] = solid(m).split(cutter);
    expect([cut.taken.length, cut.left.length]).toEqual([1, 1]);
    expect(volume(cut.taken[0]!.mesh)).toBeCloseTo(inside.volume(), 2);
    expect(volume(cut.left[0]!.mesh)).toBeCloseTo(outside.volume(), 2);
    for (const { mesh } of [...cut.taken, ...cut.left]) {
      expect(solid(mesh).status()).toBe('NoError');
      mesh.source.forEach((s, t) => { if (s < 0) return; const lies = corners(mesh, t); if (lies[2]! < 15) expect(lies).toEqual(corners(m, s)); });
    }
    const far = (q: Local): number => q.source.filter((s, t) => s >= 0 && corners(q, t)[2]! < 15).length;
    expect(far(cut.left[0]!.mesh)).toBe(Array.from(m.source).filter((_, t) => corners(m, t)[2]! < 15).length);
  });
  it('puts the rest back also when something is made one with it', () => {
    const m = model(), id = engine.Manifold.reserveIDs(1), cut = cutNear(engine, own, m, id, engine.Manifold.cube([14, 14, 14], true).translate([0, 0, 30]), near)!, bit = engine.Manifold.cube([1, 1, 2], true).translate([0, 0, 23]);
    const with1 = cut.whole(cut.patch.add(bit))!, asked = solid(cut.left[0]!.mesh).add(bit);
    expect(volume(with1)).toBeCloseTo(asked.volume(), 2);
    expect(solid(with1).status()).toBe('NoError');
  });
  it('tells a piece that comes loose from the rest, which can still be put back', () => {
    // Under a cutter with a gap in it a slice hangs on nothing.
    const m = model(), id = engine.Manifold.reserveIDs(1), box = engine.Manifold.cube([14, 14, 14], true).translate([0, 0, 30]), cutter = box.subtract(engine.Manifold.cube([20, 20, 1], true).translate([0, 0, 29])), cut = cutNear(engine, own, m, id, cutter, near)!, asked = solid(m).subtract(cutter).decompose().map((q) => q.volume()).sort((a, b) => a - b);
    expect(cut.left.map((q) => volume(q.mesh)).sort((a, b) => a - b).map((v) => v.toFixed(2))).toEqual(asked.map((v) => v.toFixed(2)));
    expect(asked).toHaveLength(2);
    const with1 = cut.whole(cut.patch.add(engine.Manifold.cube([1, 1, 2], true).translate([0, 0, 23])))!;
    expect(solid(with1).status()).toBe('NoError');
    expect(volume(with1)).toBeGreaterThan(asked[1]!);
  });
  it('keeps a hollow that has no part in it as a piece of its own', () => {
    const m = connect({ ...meshOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(5, 48).translate([0, 0, 28])).subtract(engine.Manifold.sphere(6, 48).translate([0, 0, -10])), 1) });
    const cut = cutNear(engine, own, m, engine.Manifold.reserveIDs(1), engine.Manifold.cube([14, 14, 14], true).translate([0, 0, 30]), near)!, volumes = cut.left.map((q) => volume(q.mesh)).sort((a, b) => b - a);
    expect(volumes).toHaveLength(2);
    expect(volumes[1]).toBeLessThan(-800);
  });
  it('is none where the piece goes on out of the block in two, or where it would be most of the body', () => {
    // A bar cut through its middle: two halves, each with a border of its own.
    const bar = meshOf(engine.Manifold.cylinder(80, 5, 5, 48, true), 1), slab = engine.Manifold.cube([12, 12, 4], true);
    expect(cutNear(engine, own, bar, engine.Manifold.reserveIDs(1), slab, near)).toBeNull();
    expect(cutNear(engine, own, model(), engine.Manifold.reserveIDs(1), engine.Manifold.sphere(24, 32), near)).toBeNull();
  });
  it('comes out of the whole cut the same but for how the library divides a face', () => {
    const m = model(), chosen = knob(m), [was, now] = [undefined, near].map((n) => cutObject(engine, m, chosen, undefined, null, false, n).parts);
    expect(now!.map((p) => p.chosen)).toEqual(was!.map((p) => p.chosen));
    now!.forEach((p, i) => { expect(p.volumeMm3).toBeCloseTo(was![i]!.volumeMm3, 2); expect(solid(p.mesh).status()).toBe('NoError'); });
  });
  const own = <T,>(m: T): T => m;
});
