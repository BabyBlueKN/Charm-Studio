/** The first layer of a part that is printed on a hidden flat face, set back: with it a layer that comes out wider still goes home. */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, firstLayerBack, loadEngine, measureJoint, sealed, triangleArea, volume, withRoom, type Engine, type SourcedMesh, type TriMesh, type Vec3 } from '../src';

const S = splitterDefaults.jointRoom, F = S.firstLayer, BACK = 8, DOWN: Vec3 = [0, 0, -1], UP: Vec3 = [0, 0, 1];
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const meshOf = (m: Manifold, hidden: (c: Vec3) => boolean): SourcedMesh => {
  const g = m.getMesh(), q = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  return { ...q, source: Int32Array.from({ length: q.indices.length / 3 }, (_, t) => (hidden([0, 1, 2].map((k) => [0, 1, 2].reduce((n, c) => n + q.positions[3 * q.indices[3 * t + c]! + k]! / 3, 0)) as Vec3) ? -1 : t)) };
};
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** A head whose back is cut flat, in hair of 5 mm: that flat face goes on the plate. */
function flatBack(gapMm: number): { part: SourcedMesh; rest: SourcedMesh } {
  const { Manifold: M } = engine, ball = (r: number): Manifold => M.sphere(r, 128).trimByPlane([0, 0, 1], -BACK - (r - 20));
  return { part: meshOf(ball(20).refineToLength(1), ([, , z]) => z < 0), rest: meshOf(M.sphere(25, 128).trimByPlane([0, 0, -1], 0).subtract(ball(20 + gapMm)).refineToLength(1), ([x, y, z]) => z < -1e-4 && Math.hypot(x, y, z) < 22 && z > -BACK - 1) };
}
/** The part as it is printed on its back: the first `highMm` come out `wideMm` wider all round. */
const printed = (part: TriMesh, wideMm = 0.3, highMm = 0.3): Manifold => { const m = solidOf(part); return m.add(m.slice(-BACK + highMm / 2).offset(wideMm, 'Round').extrude(highMm).translate([0, 0, -BACK])); };
/** How far a part still stands out when it first runs into the other on its way in, mm: 0 when it goes home. */
const standsOut = (part: Manifold, rest: TriMesh): number => { const to = solidOf(rest); for (let mm = 6; mm > 0; mm = Math.round(20 * mm - 1) / 20) if (part.translate([0, 0, mm - 0.05]).intersect(to).volume() > 0.01) return mm; return 0; };
const skin = (m: SourcedMesh): number => m.source.reduce((n, s, t) => (s === -1 ? n : n + triangleArea(m.positions, m.indices, t)), 0);
const block = (w: number, hidden: (c: Vec3) => boolean): SourcedMesh => meshOf(engine.Manifold.cube([w, w, 10], true).refineToLength(1), hidden);

describe('the first layer of a part printed on a hidden face', () => {
  it.each([['a cut with a gap of its own', S.rimMm], ['a cut without a gap', 0]])('0.3 mm wider it jams, and set back it goes home: %s', (_, gapMm) => {
    const { part, rest } = flatBack(gapMm), room = withRoom(engine, rest, part, S, { way: UP });
    expect(room.why).toBeNull();
    const back = firstLayerBack(engine, part, DOWN, F)!;
    expect(standsOut(solidOf(part), room.mesh)).toBe(0);
    expect(standsOut(printed(part), room.mesh)).toBeGreaterThan(0);
    expect(standsOut(printed(back.mesh), room.mesh)).toBe(0);
    expect([checkMesh(engine, back.mesh).ready, sealed(back.mesh)]).toEqual([true, true]);
    // It stands as high as before, on most of its face, and lost no more than a ring round that.
    const flat = solidOf(back.mesh).slice(-BACK + 0.05).area() / solidOf(part).slice(-BACK + 0.05).area();
    expect(solidOf(back.mesh).boundingBox().min[2]).toBeCloseTo(-BACK, 5);
    expect(flat).toBeGreaterThan(0.9);
    expect(volume(part) - volume(back.mesh)).toBeCloseTo(back.takenMm3, 1);
    expect(back.takenMm3).toBeLessThan(2 * Math.PI * 20 * 0.6 * F.goneMm);
    // Nothing above it changed: not the seam, not the skin.
    expect(solidOf(back.mesh).trimByPlane(UP, -BACK + F.goneMm).volume()).toBeCloseTo(solidOf(part).trimByPlane(UP, -BACK + F.goneMm).volume(), 2);
    expect(skin(back.mesh)).toBeCloseTo(skin(part), 2);
    expect(measureJoint(back.mesh, room.mesh, S, { way: UP })!.rimMm!).toBeCloseTo(measureJoint(part, room.mesh, S, { way: UP })!.rimMm!, 3);
  });
  it('only where both sides of the edge are hidden: what is seen, and what is beside it, stays', () => {
    // Its face on the plate is hidden, its sides are not; then one of the four is.
    expect(firstLayerBack(engine, block(20, ([, , z]) => z < -4.99), DOWN, F)).toBeNull();
    const one = block(20, ([x, , z]) => z < -4.99 || x > 9.99), back = firstLayerBack(engine, one, DOWN, F)!, from = solidOf(back.mesh).trimByPlane(DOWN, 4.9).boundingBox();
    expect([from.min[0], from.max[1]]).toEqual([expect.closeTo(-10, 4), expect.closeTo(10, 4)]);
    expect(solidOf(back.mesh).slice(-4.95).intersect(engine.CrossSection.square([40, 10], true)).bounds().max[0]).toBeCloseTo(10 - F.backMm, 3);
    expect(skin(back.mesh)).toBeCloseTo(skin(one), 3);
  });
  it('not where it would leave too little to stand on, nor when the part lies another way or stands on a peg', () => {
    const hidden = ([, , z]: Vec3): boolean => z < 4.99;
    expect(firstLayerBack(engine, block(2, hidden), DOWN, F)).toBeNull();
    expect(firstLayerBack(engine, block(10, hidden), DOWN, F)).not.toBeNull();
    expect(firstLayerBack(engine, block(10, hidden), UP, F)).toBeNull();
    const plain = block(10, hidden), pegged = { ...meshOf(solidOf(plain).add(engine.Manifold.cylinder(6, 1, 1, 24).translate([0, 0, -8])), () => true) };
    expect(firstLayerBack(engine, pegged, DOWN, F, { plain })).toBeNull();
  });
  it('leaves the holes in that face as they are', () => {
    const plain = block(10, ([, , z]) => z < 4.99), hole = engine.Manifold.cylinder(6, 1, 1, 32).translate([0, 0, -6]), holed = meshOf(solidOf(plain).subtract(hole), ([, , z]) => z < 4.99), back = firstLayerBack(engine, holed, DOWN, F, { plain })!;
    expect(solidOf(back.mesh).slice(-4.95).intersect(engine.CrossSection.square([4, 4], true)).area()).toBeCloseTo(solidOf(holed).slice(-4.95).intersect(engine.CrossSection.square([4, 4], true)).area(), 4);
  });
});
