/** A part larger than the plate cut into a grid: how many pieces, that they slide into each other, and what goes with what. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { connect, loadEngine, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { boxOf, countsFor, countsOf, evenCuts, gridCut, piecesOf, planesOf, type GridCounts, type GridCut, type GridCuts, type GridSizes } from '../src/gridCut';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const SIZES: GridSizes = { most: 6, edgeMm: 3, rails: [{ rootMm: 6, headMm: 9, deepMm: 4.5 }, { rootMm: 4.5, headMm: 7, deepMm: 3.5 }, { rootMm: 3, headMm: 5, deepMm: 2.5 }], wallMm: 2, leastLongMm: 10, mostLongMm: 40, apartMm: 40, mouthMm: 0.4, leastMm3: 300, leastThickMm: 3, asideShare: 0.1, holdShare: 0.25 };
const GAPS = { gapMm: 0.15, endGapMm: 0.4 }, PLATE = { widthMm: 256, depthMm: 200, heightMm: 250 };
type Local = TriMesh & { source: Int32Array };
const meshOf = (s: Manifold): Local => { const q = s.getMesh(); return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); };
const solid = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const block = (x: number, y: number, z: number, at: Vec3 = [0, 0, 0]): Manifold => engine.Manifold.cube([x, y, z]).translate(at);
const cut = (m: Local, cuts: GridCounts | GridCuts, mostMm: Vec3 = [250, 194, 244]): GridCut => gridCut(engine, m, { cuts: Array.isArray(cuts) ? evenCuts(cuts) : cuts, ...GAPS, mostMm }, SIZES);
const shared = (a: TriMesh, b: TriMesh, by: Vec3 = [0, 0, 0]): number => solid(b).translate(by).intersect(solid(a)).volume();

describe('how many pieces', () => {
  const box = (x: number, y: number, z: number) => ({ min: [0, 0, 0] as Vec3, max: [x, y, z] as Vec3 });
  it('takes the fewest that fit, the plate either way round', () => {
    expect(countsFor(box(100, 100, 100), PLATE, SIZES)).toEqual([1, 1, 1]);
    expect(countsFor(box(190, 245, 100), PLATE, SIZES)).toEqual([1, 1, 1]);
    expect(countsFor(box(300, 180, 500), PLATE, SIZES)).toEqual([2, 1, 3]);
    expect(countsFor(box(3000, 180, 500), PLATE, SIZES)).toBeNull();
  });
  it('lays them evenly, and counts them', () => {
    const cuts = evenCuts([4, 1, 2]);
    expect(cuts).toEqual({ up: [0.5], layers: [{ x: [0.25, 0.5, 0.75], y: [] }, { x: [0.25, 0.5, 0.75], y: [] }] });
    expect([countsOf(cuts), piecesOf(cuts), planesOf(cuts).length, planesOf(cuts)[4]]).toEqual([[4, 1, 2], 8, 7, { k: 0, layer: 1, index: 0, share: 0.25 }]);
  });
});

describe('the cut', () => {
  // The middle bar has a short branch across one cut. Only its right face carries a rail.
  const branched = (left: boolean) => meshOf(block(600, 20, 40).add(block(30, 12, 40, [280, 19, 0]))
    .add(block(112, 20, 40, [left ? 198 : 290, 30, 0])));
  const nearLimit = (m: Local) => gridCut(engine, m, { cuts: evenCuts([3, 1, 1]), ...GAPS, mostMm: [100, 206, 100] }, { ...SIZES, railReachMm: 4.5 });
  // The right half carries the rail below the level cut. Only the tips stick up through it.
  const tipped = (width: number, tips: number) => {
    const bar = block(400, 20, 40);
    const m = meshOf(engine.Manifold.union([bar, ...Array.from({ length: tips }, (_, i) => block(4, 4, 4, [220 + 10 * i, 8, 38]))]));
    const cuts = { up: [40 / 42], layers: [{ x: [0.5], y: [] }, { x: [], y: [] }] };
    let passes = 0;
    const result = gridCut(engine, m, { cuts, ...GAPS, mostMm: [width, 100, 100] }, {
      ...SIZES, railReachMm: 4.5,
      // One upright joint, so each rail pass reads this size once.
      get leastLongMm() { passes++; return SIZES.leastLongMm; },
    });
    return { result, trials: passes - 1 }; // Leave out the final build.
  };
  it('skips rail trials for tips that leave the footprint and assembly order alone', () => {
    const { result, trials } = tipped(206, 6);
    expect(result.joined).toBe(6);
    expect(trials).toBe(0);
  });
  it('takes in a tip when the rail alone already exceeds the limit', () => {
    const { result } = tipped(202, 1);
    expect(result.joined).toBe(1);
    const { min, max } = boxOf(result.parts[1]!.mesh);
    expect([max[0] - min[0], max[2]]).toEqual([204.5, 42]);
  });
  it('checks the neighbor when a roof inside the new footprint would move the rail', () => {
    // The small tab joins first. The roof then makes the left tower come last,
    // moving the 4.5 mm rail from the 48 mm tower to the 52 mm tower.
    const m = meshOf(block(47, 40, 60).add(block(54, 40, 50, [46, 0, 0]))
      .add(block(50, 20, 5, [0, 10, 55])).add(block(12, 10, 4, [30, 39, 0]))
      .add(block(12.5, 4, 4, [38, 48, 0])));
    const cuts = { up: [], layers: [{ x: [0.48], y: [] }] };
    const run = (width: number) => gridCut(engine, m, { cuts, ...GAPS, mostMm: [width, 53, 100] }, { ...SIZES, railReachMm: 4.5 });
    expect(run(53).joined).toBe(1);
    const roomy = run(57);
    expect(roomy.joined).toBe(2);
    expect(roomy.parts[0]!.railRoots).toEqual([{ axis: 0, at: 48, out: -1 }]);
  });
  it('keeps the old join on replay and checks the finished width on a new cut', () => {
    const m = branched(true), old = cut(m, [3, 1, 1], [100, 206, 100]), next = nearLimit(m);
    const widths = (g: GridCut) => g.parts.map(({ mesh }) => boxOf(mesh).max[0] - boxOf(mesh).min[0]);
    expect(old.joined).toBe(1);
    expect(Math.max(...widths(old))).toBe(206.5);
    expect(next.joined).toBe(0);
    expect(Math.max(...widths(next))).toBeLessThanOrEqual(206);
    expect(next.parts.some((p) => p.railRoots?.length)).toBe(true);
  });
  it('joins a sliver when the opposite side has a groove and the rail starts inside the joined width', () => {
    const result = nearLimit(branched(false));
    expect(result.joined).toBe(1);
    expect(result.parts[1]!.railRoots).toEqual([{ axis: 0, at: 400, out: 1 }]);
  });
  it('joins a sliver at the plate limit when only the other piece carries a rail', () => {
    const m = meshOf(block(390, 20, 40).add(block(30, 12, 40, [300, 19, 0])).add(block(142, 20, 40, [188, 30, 0])));
    const cuts = { up: [], layers: [{ x: [190 / 390], y: [] }] };
    const result = gridCut(engine, m, { cuts, ...GAPS, mostMm: [202, 100, 100] }, { ...SIZES, railReachMm: 4.5 });
    expect(result.joined).toBe(1);
    expect(result.parts.map((p) => p.railRoots)).toEqual([[{ axis: 0, at: 190, out: 1 }], undefined]);
  });
  it('makes a block of eight pieces that go together straight down, one after another', () => {
    const m = meshOf(block(120, 100, 80)), { parts, joints, joined } = cut(m, [2, 2, 2]);
    expect([parts.length, joined]).toEqual([8, 0]);
    const side = joints.filter((j) => !j.level);
    expect([side.length, joints.filter((j) => j.level && !j.bare).length]).toEqual([8, 4]);
    expect(side.every((j) => j.rails >= 1)).toBe(true);
    // In place nothing lies in anything else; each comes down from above past those before it in its layer.
    for (let i = 0; i < 8; i++) for (let j = 0; j < i; j++) for (const up of parts[i]!.cell[2] === parts[j]!.cell[2] ? [0, 1, 5, 20, 41] : [0]) expect(shared(parts[j]!.mesh, parts[i]!.mesh, [0, 0, up])).toBeLessThan(0.05);
    // Held to the side: pulled away by more than the gap, a rail meets its groove.
    for (const { parts: [a, b] } of side) { const [p, q] = [parts[a]!, parts[b]!], k = p.cell.findIndex((v, i) => v !== q.cell[i]); expect(shared(p.mesh, q.mesh, [0, 1, 2].map((i) => (i === k ? 1 : 0)) as Vec3)).toBeGreaterThan(1); }
  });
  it('opens no groove in the skin where there are layers', () => {
    const m = meshOf(block(120, 60, 80)), { parts } = cut(m, [2, 1, 2]);
    // Skin that is still there: all of it, 120 x 60 twice and the walls.
    const skin = parts.reduce((s, { mesh: { positions: p, indices: x, source } }) => { for (let t = 0; t < source.length; t++) if (source[t]! >= 0) { const [a, b, c] = [0, 1, 2].map((k) => 3 * x[3 * t + k]!) as Vec3, u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!); s += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; } return s; }, 0);
    expect(skin).toBeCloseTo(2 * (120 * 60 + 120 * 80 + 60 * 80), 0);
  });
  it('holds a round body, and leaves a face that hangs in the air flat', () => {
    // Two towers joined by an arm high up: the cut goes through the arm only.
    const towers = block(40, 40, 100).add(block(40, 40, 100, [80, 0, 0])).add(block(60, 20, 15, [30, 10, 70])), { parts, joints } = cut(meshOf(towers), [2, 1, 1]);
    expect([parts.length, joints.map((j) => j.rails)]).toEqual([2, [0]]);
    const ball = meshOf(engine.Manifold.sphere(60, 64)), { parts: halves, joints: [one] } = cut(ball, [2, 1, 2]);
    expect(halves).toHaveLength(4);
    expect(one!.rails).toBeGreaterThan(0);
  });
  it('opens the groove in the underside where a skirt has no room for it at the waist', () => {
    const skirt = block(120, 120, 40).add(block(10, 10, 40, [55, 55, 40])), { parts, joints } = cut(meshOf(skirt), [2, 1, 2]), low = joints.find((j) => parts[j.parts[0]]!.cell[2] === 0 && !j.level)!;
    expect(low.rails).toBe(2);
    const [a, b] = low.parts.map((i) => parts[i]!.mesh) as [Local, Local];
    for (const up of [0, 1, 10, 41]) expect(shared(a, b, [0, 0, up])).toBeLessThan(0.05);
    expect(shared(a, b, [1, 0, 0])).toBeGreaterThan(1);
  });
  it('gives a sliver to the piece it hangs on', () => {
    // A second bar beside the first ends 1.5 mm past the plane, joined to it only on the near side.
    const m = meshOf(block(100, 20, 40).add(block(30, 12, 40, [0, 19, 0])).add(block(51.5, 20, 40, [0, 30, 0]))), { parts, joints, joined } = cut(m, [2, 1, 1]);
    expect([parts.length, joined, joints.length]).toEqual([2, 1, 1]);
    expect(boxOf(parts[0]!.mesh).max[0]).toBeGreaterThan(51.4);
    expect(joints[0]!.rails).toBe(1);
    for (const up of [0, 1, 10, 41]) expect(shared(parts[0]!.mesh, parts[1]!.mesh, [0, 0, up])).toBeLessThan(0.05);
  });
  it('gives a sliver that hangs over the next piece to the one beside it, and that one comes later', () => {
    // A roof on the near tower reaches 2 mm past the plane, over the top of the far one.
    const m = meshOf(block(49, 40, 60).add(block(52, 20, 5, [0, 10, 55])).add(block(52, 40, 50, [48, 0, 0]))), { parts, joints, joined } = cut(m, [2, 1, 1]);
    expect([parts.length, joined, parts.map((p) => p.cell[0])]).toEqual([2, 1, [1, 0]]);
    expect(joints[0]!.rails).toBeGreaterThan(0);
    for (const up of [0, 1, 4, 10, 30, 61]) expect(shared(parts[0]!.mesh, parts[1]!.mesh, [0, 0, up])).toBeLessThan(0.05);
  });
  it('gives what is cut off from the main piece to the one it is held by, where that still fits', () => {
    // In the upper layer a block reaches past the plane, beside the far piece but not joined to it.
    const body = meshOf(block(120, 60, 40).add(block(40, 60, 40, [20, 0, 40])).add(block(40, 40, 40, [60, 20, 40])).add(block(30, 15, 15, [50, 0, 50]))), { parts, joined } = cut(body, [2, 1, 2]);
    expect([parts.length, joined]).toEqual([4, 1]);
    expect(boxOf(parts.find((p) => p.cell.join() === '0,0,1')!.mesh).max[0]).toBeCloseTo(80, 3);
    // Held by a thread it would break off.
    const thread = meshOf(block(120, 60, 40).add(block(40, 60, 40, [20, 0, 40])).add(block(40, 40, 40, [60, 20, 40])).add(block(20, 15, 15, [61, 0, 50])).add(block(3, 3, 3, [59, 5, 55])));
    expect(cut(thread, [2, 1, 2]).parts).toHaveLength(5);
    // On a smaller printer the two together have no room: it stays one of its own. The plate counts either way round.
    expect(cut(body, [2, 1, 2], [60, 60, 60]).parts).toHaveLength(4);
    const tight = cut(body, [2, 1, 2], [59, 59, 60]);
    expect([tight.parts.length, tight.joined]).toEqual([5, 0]);
  });
  it('names a piece that lies in a hollow of another, since neither comes down past the other', () => {
    // A finger reaches past the plane between a floor and a roof.
    const jaw = block(60, 40, 10, [60, 0, 0]).add(block(60, 40, 10, [60, 0, 50])).add(block(30, 40, 60, [90, 0, 0])), { parts, joined, caught } = cut(meshOf(block(60, 40, 60).add(jaw).add(block(30, 10, 10, [50, 15, 25]))), [2, 1, 1]);
    expect([parts.length, joined, caught.length]).toEqual([3, 0, 1]);
    const [finger, round] = caught[0]!.map((i) => boxOf(parts[i]!.mesh)) as [ReturnType<typeof boxOf>, ReturnType<typeof boxOf>];
    expect([finger.max[0], round.max[0]].map(Math.round)).toEqual([80, 120]);
  });
  it('knows where only the end of a rail stands on a piece', () => {
    const { joints, parts } = cut(meshOf(block(120, 60, 80)), [2, 1, 2]), foot = joints.filter((j) => j.level && j.bare);
    expect(foot.length).toBeGreaterThan(0);
    for (const { parts: [a, b], level, rails, areaMm2 } of foot) { expect([level, rails, areaMm2 < 200]).toEqual([true, 0, true]); expect(parts[a]!.cell.filter((v, k) => v !== parts[b]!.cell[k])).toHaveLength(2); }
  });
  it('divides each layer in its own way: one that stays whole stands on two that hold each other', () => {
    const m = meshOf(block(120, 60, 80)), { parts, joints } = cut(m, { up: [0.5], layers: [{ x: [0.3], y: [] }, { x: [], y: [] }] });
    expect(parts.map((p) => [p.cell, boxOf(p.mesh).max[2]].flat())).toEqual([[0, 0, 0, 40], [1, 0, 0, 40], [0, 0, 1, 80]]);
    expect(boxOf(parts[0]!.mesh).max[0]).toBeGreaterThanOrEqual(36);
    expect(joints.filter((j) => !j.level).map((j) => [j.parts, j.rails > 0])).toEqual([[[0, 1], true]]);
    expect(joints.filter((j) => j.level).map((j) => j.parts)).toEqual([[0, 2], [1, 2]]);
  });
  it('asks for cuts in their order, inside the part, and for two pieces at least', () => expect(() => cut(meshOf(block(10, 10, 10)), [1, 1, 1])).toThrow('two pieces'));
  it.each([[{ up: [0.5], layers: [{ x: [], y: [] }] }], [{ up: [], layers: [{ x: [0.6, 0.4], y: [] }] }], [{ up: [1.2], layers: [{ x: [], y: [] }, { x: [], y: [] }] }]])('refuses %j', (cuts) => expect(() => cut(meshOf(block(10, 10, 10)), cuts)).toThrow('two pieces'));
});
