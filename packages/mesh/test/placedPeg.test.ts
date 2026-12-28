/**
 * A peg where the rest has room (cleanup 8), on feet made here: a flat pad that is thin all round, with a leg standing on it off its
 * middle. Its sole has the leg behind one part of its face and next to nothing behind the rest, as the soles of a real figure have.
 * And on long strips: one under a curved tail, whose face rises and falls by more than a peg is long, as on a real figure as well.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { CLEANUP, checkMesh, cleanSplit, connect, cutObject, loadEngine, placedIn, triangleArea, volume, type CleanSizes, type CleanSplit, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { readTagged, solidOf, type Tag } from '../src/cleanSplit';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
/** Made with the part, as before cleanup 21. */
const SIZES: CleanSizes = { cleanup: 20, fill: true, kind: 'auto', gapMm: 0.15, endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5, 4, 3], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5, 1, 2, 3.5] };
const meshOf = (s: Manifold): Local => {
  const q = s.refineToLength(1.5).getMesh();
  return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
};
const solid = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** The leg stands at (`legX`, 8), 7 in radius; the pad is 28 wide, 40 long and 8 thick. */
const LEG_Y = 8, LEG_MM = 7, SOLE_MM = 1.5;
const foot = (legX: number): Local => meshOf(engine.Manifold.sphere(1, 96).scale([14, 20, 4]).add(engine.Manifold.cylinder(30, LEG_MM, LEG_MM, 64).translate([legX, LEG_Y, 0])));
/** The sole: the pad below `SOLE_MM`. */
const sole = (m: TriMesh): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number([0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + 2]! / 3, 0) < SOLE_MM));
function split(m: Local, sizes: Partial<CleanSizes> = {}): CleanSplit {
  return cleanSplit(engine, m, cutObject(engine, m, sole(m)).parts, { ...SIZES, ...sizes });
}
/** Where the peg of a sole stands, and how wide it is: from what of the part lies above the pad. */
function pegOf(part: TriMesh): { at: [number, number]; wide: number; top: number } {
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  let top = -Infinity;
  for (let i = 0; i < part.positions.length; i += 3) {
    top = Math.max(top, part.positions[i + 2]!);
    if (part.positions[i + 2]! < 4.2) continue;
    for (let k = 0; k < 2; k++) [min[k], max[k]] = [Math.min(min[k]!, part.positions[i + k]!), Math.max(max[k]!, part.positions[i + k]!)];
  }
  return { at: [(min[0]! + max[0]!) / 2, (min[1]! + max[1]!) / 2], wide: Math.min(max[0]! - min[0]!, max[1]! - min[1]!), top };
}
const skin = (m: Local): number => { let sum = 0; for (let t = 0; t < m.source.length; t++) if (m.source[t]! >= 0) sum += triangleArea(m.positions, m.indices, t); return sum; };

describe('a peg where the rest has room', () => {
  it('came with cleanup 8: 7 is the number of a cut along drawn dots, and is not one of these', () => {
    expect([5, 6, 7, 8, CLEANUP, undefined].map(placedIn)).toEqual([false, false, false, true, true, true]);
  });

  it('a sole with the leg behind its heel gets one, under the leg: before, it had no connector for want of room', () => {
    const m = foot(4), before = split(m, { cleanup: 6 }), now = split(m);
    // As it was: nothing as large as the face has the pad behind it, 2.5 mm thick at most, and so nothing was made.
    expect(before.failed).toBeNull();
    expect(before.parts[0]!.connectors).toEqual([]);
    expect(before.parts[0]!.why).toBe('no-room');
    expect(now.failed).toBeNull();
    const [part, rest] = now.parts as [CleanSplit['parts'][0], CleanSplit['parts'][0]];
    expect(part.chosen).toBe(true);
    expect(part.why).toBeNull();
    expect(part.connectors).toHaveLength(1);
    // The widest of the pegs, as long as a peg is, and its hole deeper by the end gap; narrower than its hole by the gap on each side.
    expect(part.connectors[0]).toMatchObject({ kind: 'peg', depthMm: 4, holeMm: 4.4 });
    expect(part.connectors[0]!.areaMm2).toBeCloseTo(5.7 * 5.7, 0);
    // Under the leg, in its middle: there the rest is furthest from the peg all round.
    const peg = pegOf(part.mesh);
    expect(Math.hypot(peg.at[0] - 4, peg.at[1] - LEG_Y)).toBeLessThan(0.6);
    // It starts where the face lies under the leg, which is cut along the edges of triangles and so not quite level, and is 4 long from there.
    expect(peg.top).toBeGreaterThan(4.6);
    expect(peg.top).toBeLessThan(SOLE_MM + 4.2);
    // Both parts are sound and in one piece each, and the two together are the foot less the room around the peg.
    for (const p of now.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(part.volumeMm3).toBeGreaterThan(before.parts[0]!.volumeMm3 + 100);
    expect(volume(m) - part.volumeMm3 - rest.volumeMm3).toBeGreaterThan(0);
    expect(volume(m) - part.volumeMm3 - rest.volumeMm3).toBeLessThan(40);
    expect(solid(part.mesh).intersect(solid(rest.mesh)).volume()).toBeLessThan(0.01);
    // No skin is touched: the hole stays inside the leg, with a wall beside it and behind it.
    expect(skin(part.mesh) + skin(rest.mesh)).toBeCloseTo(skin(before.parts[0]!.mesh) + skin(before.parts[1]!.mesh), 1);
    const hole = solid(m).subtract(solid(part.mesh)).subtract(solid(rest.mesh)), wall = solid(m).subtract(engine.Manifold.sphere(1, 96).scale([14, 20, 4])).subtract(engine.Manifold.cylinder(30, LEG_MM - 0.75, LEG_MM - 0.75, 64).translate([4, LEG_Y, 0]));
    expect(hole.intersect(wall).volume()).toBeLessThan(0.01);
    // It goes straight in: pulled out the way its peg points, it meets nothing of the rest.
    const [dx, dy, dz] = part.connectors[0]!.down;
    for (const far of [0.5, 2, 5, 12]) expect(solid(part.mesh).translate([-far * dx, -far * dy, -far * dz]).intersect(solid(rest.mesh)).volume()).toBeLessThan(0.01);
  });

  it('the two soles of a pair get the same peg, each under its own leg', () => {
    const right = split(foot(-4)).parts[0]!, left = split(foot(4)).parts[0]!;
    expect(right.connectors.map((c) => [c.kind, c.depthMm, Math.round(c.areaMm2)])).toEqual(left.connectors.map((c) => [c.kind, c.depthMm, Math.round(c.areaMm2)]));
    expect(right.connectors).toHaveLength(1);
    const a = pegOf(right.mesh), b = pegOf(left.mesh);
    expect(a.at[0] + b.at[0]).toBeCloseTo(0, 0);
    expect(a.at[1]).toBeCloseTo(b.at[1], 0);
    expect(Math.abs(a.wide - b.wide)).toBeLessThan(0.4);
    expect(Math.abs(a.top - b.top)).toBeLessThan(0.5);
  });

  it('is as wide as the leg has room for with its wall, and is left out where the leg has none', () => {
    // Other sizes: a wall of 3.8 mm leaves a circle of 3.2 mm around the middle of the leg, which holds the corners of a square of 4, not of 5.
    const thick = split(foot(4), { behindMm: 3.8 }).parts[0]!;
    expect(thick.connectors).toHaveLength(1);
    expect(thick.connectors[0]!.areaMm2).toBeCloseTo(3.7 * 3.7, 0);
    // Only narrow pegs allowed, and long ones: the first of them, as long as it is wide.
    const narrow = split(foot(4), { widthsMm: [3, 2], mostDeepMm: 6 }).parts[0]!;
    expect(narrow.connectors[0]).toMatchObject({ kind: 'peg', depthMm: 3 });
    expect(narrow.connectors[0]!.areaMm2).toBeCloseTo(2.7 * 2.7, 0);
    // A leg thinner than any peg with its wall: no connector, as before.
    const thin = cleanSplit(engine, ...((m): [Local, ReturnType<typeof cutObject>['parts'], CleanSizes] => [m, cutObject(engine, m, sole(m)).parts, SIZES])(meshOf(engine.Manifold.sphere(1, 96).scale([14, 20, 4]).add(engine.Manifold.cylinder(30, 2.5, 2.5, 48).translate([4, LEG_Y, 0]))))).parts[0]!;
    expect(thin.connectors).toEqual([]);
    expect(thin.why).toBe('no-room');
  });

  it('is made for Automatic and for a peg, not where a plug or rectangles were asked for', () => {
    const m = foot(4);
    for (const kind of ['plug', 'bars'] as const) {
      const part = split(m, { kind }).parts[0]!;
      expect(part.connectors).toEqual([]);
      expect(part.why).toBe('no-room');
    }
  });

  /** The most a part shares with the rest, pulled straight out the way its connector points: mm3. */
  const inTheWay = ({ parts: [part, rest] }: CleanSplit): number => {
    const w = part!.connectors[0]!.down, a = solid(part!.mesh), b = solid(rest!.mesh);
    return Math.max(...[0, 0.5, 1, 2, 3, 4, 6, 9, 14, 22].map((s) => a.translate([-s * w[0], -s * w[1], -s * w[2]]).intersect(b).volume()));
  };
  /** The pieces of a part that lie in the rest further than `mm` above the face it was cut along: its pegs, by their middles. */
  const pegsOf = (now: CleanSplit, was: CleanSplit): Vec3[] => solid(now.parts[0]!.mesh).subtract(solid(was.parts[0]!.mesh)).decompose().filter((q) => q.volume() > 20).map((q) => { const { min, max } = q.boundingBox(); return [0, 1, 2].map((k) => (min[k]! + max[k]!) / 2) as Vec3; }).sort((a, b) => a[1] - b[1]);

  it('a strip under a curved tail gets two, far apart, each from where its face lies there: before, it had none', () => {
    // A tail 14 thick, bent by 80 degrees round a middle 60 above it, so it hangs down in between; and the strip along its underside.
    const tail = meshOf(engine.Manifold.revolve(engine.CrossSection.circle(7, 48).translate([60, 0]), 128, 80).rotate([0, 0, -40]).rotate([0, 90, 0])), low = (c: Vec3): boolean => Math.hypot(c[1], c[2]) > 60 + 7 * Math.cos(Math.PI / 4);
    const on = Uint8Array.from({ length: tail.indices.length / 3 }, (_, t) => Number(low([0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + tail.positions[3 * tail.indices[3 * t + c]! + k]! / 3, 0)) as Vec3))), parts = cutObject(engine, tail, on).parts;
    const was = cleanSplit(engine, tail, parts, { ...SIZES, cleanup: 6 }), now = cleanSplit(engine, tail, parts, SIZES), [part, rest] = now.parts as [CleanSplit['parts'][0], CleanSplit['parts'][0]];
    expect(was.parts[0]).toMatchObject({ connectors: [], why: 'no-room' });
    expect(now.failed).toBeNull();
    expect(part).toMatchObject({ why: null, supportMm3: null });
    expect(part.connectors).toHaveLength(1);
    expect(part.connectors[0]).toMatchObject({ kind: 'peg', placed: 2, depthMm: 4, holeMm: 4.4 });
    // 5 wide: the round of the tail leaves no wall around one of 6.
    expect(part.connectors[0]!.areaMm2).toBeCloseTo(2 * 4.7 * 4.7, 0);
    for (const p of now.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    // One on each side of the middle, further apart than three times their width, both in the middle of the strip across.
    const pegs = pegsOf(now, was);
    expect(pegs).toHaveLength(2);
    expect(Math.max(...pegs.map((q) => q[1])) - Math.min(...pegs.map((q) => q[1]))).toBeGreaterThan(3 * 5);
    for (const q of pegs) expect(Math.abs(q[0])).toBeLessThan(1);
    // No skin is touched, and it comes straight out.
    expect(skin(part.mesh) + skin(rest.mesh)).toBeCloseTo(skin(was.parts[0]!.mesh) + skin(was.parts[1]!.mesh), 1);
    expect(inTheWay(now)).toBeLessThan(0.01);
  });

  it.each([['one where the rest has room in one place only', [20]], ['two where it has room in two', [-24, 20]]] as const)('a long strip gets %s', (_, at) => {
    const pad = (posts: readonly number[]): Local => meshOf(posts.reduce((all, y) => all.add(engine.Manifold.cylinder(30, 6, 6, 64).translate([0, y, 0])), engine.Manifold.sphere(1, 96).scale([9, 45, 4]))), strip = (posts: readonly number[], cleanup?: number): CleanSplit => split(pad(posts), cleanup ? { cleanup } : {});
    const was = strip(at, 6), now = strip(at);
    expect(was.parts[0]).toMatchObject({ connectors: [], why: 'no-room' });
    expect(now.parts[0]!.connectors).toHaveLength(1);
    expect(now.parts[0]!.connectors[0]).toMatchObject({ kind: 'peg', placed: at.length });
    pegsOf(now, was).forEach((q, i) => expect(Math.hypot(q[0], q[1] - at[i]!)).toBeLessThan(1));
    expect(pegsOf(now, was)).toHaveLength(at.length);
    expect(inTheWay(now)).toBeLessThan(0.01);
  });

  it('from cleanup 21 is not made with the part: it says where one fits, at the same place, for a loose one or one that prints well', () => {
    const m = foot(4), was = split(m, { cleanup: 6 }), made = split(m), now = split(m, { cleanup: 21 }), [c] = now.parts[0]!.connectors;
    expect(now.parts[0]).toMatchObject({ why: null });
    expect(c).toMatchObject({ kind: 'peg' });
    expect(c!.placed).toBeUndefined();
    expect(c!.places).toHaveLength(1);
    const [q] = c!.places!, old = pegsOf(made, was)[0]!;
    expect(Math.hypot(q!.at[0] - old[0], q!.at[1] - old[1])).toBeLessThan(1);
    // Out of the rest (the leg above) into the sole below it.
    expect(q!.way[2]).toBeCloseTo(-1, 3);
    expect(q!.asked).toBeUndefined();
    expect(split(m, { cleanup: 21, kind: 'peg' }).parts[0]!.connectors[0]!.places![0]).toMatchObject({ asked: true });
    // Nothing stands on the sole and nothing is taken out of the leg.
    for (const [i, p] of now.parts.entries()) expect(p.volumeMm3).toBeCloseTo(was.parts[i]!.volumeMm3, 1);
  });

  it('a splinter that hooks into the rest is given up, so that the sole comes out; a part of it that holds it is not', () => {
    const m = foot(4), cut = cutObject(engine, m, sole(m)).parts, keep = <T>(v: T): T => v;
    /** The sole with a rib up into the leg beside its peg, and a bar on that which reaches sideways into the leg: `wide` thick. */
    const hooked = (wide: number, long: number): CleanSplit['parts'][0]['mesh'][] => {
      const tags: Tag[] = [], [a, b] = cut.map((p) => solidOf(engine, keep, p.mesh, tags)) as [Manifold, Manifold], x = 4 + 4.2;
      const hook = engine.Manifold.cube([wide, wide, 4]).translate([x, LEG_Y - wide / 2, 0]).add(engine.Manifold.cube([wide, long, wide]).translate([x, LEG_Y - long / 2, 4 - wide])).intersect(b);
      return [readTagged(a.add(hook), tags), readTagged(b.subtract(hook), tags)];
    };
    const run = (wide: number, long: number, more: Partial<CleanSizes> = {}): CleanSplit => cleanSplit(engine, m, hooked(wide, long).map((mesh, i) => ({ ...cut[i]!, mesh, volumeMm3: volume(mesh) })), { ...SIZES, fill: false, ...more });
    const small = run(0.5, 2);
    expect(run(0.5, 2, { cleanup: 6 }).parts[0]).toMatchObject({ connectors: [], why: 'no-room' });
    expect(small.parts[0]).toMatchObject({ why: null });
    expect(small.parts[0]!.connectors[0]).toMatchObject({ kind: 'peg', placed: 1 });
    for (const p of small.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(inTheWay(small)).toBeLessThan(0.01);
    // Its skin is all there: what it gave up lay inside.
    expect(skin(small.parts[0]!.mesh)).toBeCloseTo(skin(hooked(0.5, 2)[0]!), 1);
    // A bar that is more than a splinter of the sole holds it, and it stays as it was cut.
    const big = run(1.8, 9), was = hooked(1.8, 9)[0]!;
    expect(big.parts[0]).toMatchObject({ connectors: [], why: 'held' });
    expect(big.parts[0]!.volumeMm3).toBeCloseTo(volume(was), 3);
  });
});
