/**
 * A peg where the rest has room (cleanup 8), on feet made here: a flat pad that is thin all round, with a leg standing on it off its
 * middle. Its sole has the leg behind one part of its face and next to nothing behind the rest, as the soles of a real figure have.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { CLEANUP, checkMesh, cleanSplit, connect, cutObject, loadEngine, placedIn, triangleArea, volume, type CleanSizes, type CleanSplit, type Engine, type TriMesh } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const SIZES: CleanSizes = { fill: true, kind: 'auto', gapMm: 0.15, endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5, 4, 3], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5, 1, 2, 3.5] };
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
  it('came with cleanup 8, the newest: 7 is the number of a cut along drawn dots, and is not one of these', () => {
    expect(CLEANUP).toBe(8);
    expect([5, 6, 7, 8, undefined].map(placedIn)).toEqual([false, false, false, true, true]);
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
    // Other sizes: a wall of 4 mm leaves a circle of 3 mm around the middle of the leg, which holds the corners of a square of 4, not of 5.
    const thick = split(foot(4), { behindMm: 4 }).parts[0]!;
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
});
