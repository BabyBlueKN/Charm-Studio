import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutInlay, loadEngine, pegParts, MeshError, triangleArea, volume, wayOf, type Engine, type TriMesh, type Vec3 } from '../src';

const D = splitterDefaults, sizes = { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const mid = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
/** A ball of 20 mm radius with an eye in front: all of its skin within `wide` mm of the line through its middle along y. */
function eye(wide = 7): { part: ReturnType<typeof partOf>; chosen: Uint8Array } {
  const part = partOf(engine.Manifold.sphere(20, 96).refineToLength(1));
  return { part, chosen: Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => { const c = mid(part, t); return Number(c[1] > 0 && Math.hypot(c[0], c[2]) < wide); }) };
}

describe('an inlay: something small in the surface, cut straight back', () => {
  it('has upright walls and a flat back, and prints face up on that back without support', () => {
    const { part, chosen } = eye(), cut = cutInlay(engine, part, chosen, sizes), [inlay, body] = cut.parts;
    expect(cut.parts).toHaveLength(2);
    expect(inlay!.chosen).toBe(true);
    expect(cut.gates.passed).toBe(true);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    // Straight back along the way it faces, to the deepest back the defaults ask for.
    expect(cut.way[1]).toBeGreaterThan(0.999);
    expect(cut.depthMm).toBe(sizes.depthsMm[0]);
    let low = Infinity, back = 0, own = 0, all = 0;
    const m = inlay!.mesh;
    for (let i = 1; i < m.positions.length; i += 3) low = Math.min(low, m.positions[i]!);
    for (let t = 0; t < m.indices.length / 3; t++) {
      const a = triangleArea(m.positions, m.indices, t);
      if ([0, 1, 2].every((k) => m.positions[3 * m.indices[3 * t + k]! + 1]! < low + 1e-3)) back += a;
      if (m.source[t]! >= 0 && chosen[m.source[t]!]) own += a;
    }
    chosen.forEach((v, t) => { if (v) all += triangleArea(part.positions, part.indices, t); });
    // The lowest point of the eye is its edge, at y = sqrt(20² - 7²); the back is flat and lies 3 mm behind that.
    expect(low).toBeGreaterThan(Math.sqrt(400 - 49) - 3 - 0.3);
    expect(low).toBeLessThan(Math.sqrt(400 - 49) - 3 + 0.3);
    expect(back).toBeCloseTo(cut.areaMm2, 3);
    // Narrower than the outline by the slant of the seat, all round.
    expect(cut.share).toBeGreaterThan(0.55);
    expect(cut.share).toBeLessThan(0.9);
    expect(cut.areaMm2).toBeGreaterThan(Math.PI * (7 - sizes.taperMm - 0.5) ** 2);
    expect(cut.areaMm2).toBeLessThan(Math.PI * (7 - sizes.taperMm + 0.5) ** 2);
    // It has the eye's own skin, all but what smoothing its outline moved.
    expect(own).toBeGreaterThan(0.93 * all);
    // Face up on its back: nothing hangs over.
    const up = wayOf(m, [0, -1, 0], D.wayUp);
    expect(up.supportMm3).toBeLessThan(1);
    expect(up.contactMm2).toBeGreaterThan(0.9 * cut.areaMm2);
    // Nothing is lost but the room between the walls.
    const gone = volume(part) - volume(inlay!.mesh) - volume(body!.mesh);
    expect(gone).toBeGreaterThan(0);
    expect(gone).toBeLessThan(1.3 * sizes.gapMm * 2 * Math.PI * 7 * (cut.depthMm + 4));
  });

  it('takes one square peg in its flat back, though it is thin', () => {
    // The back of an eye with its 45 degree seat counts as flat, so it gets one large peg, shallow enough for a thin eye (Squirtle's
    // eyes are under 6 mm thick: small pegs found no room there).
    const { part, chosen } = eye(), cut = cutInlay(engine, part, chosen, sizes);
    const { joints } = pegParts(engine, cut.parts.map((p) => p.mesh), D.pegs);
    expect(joints).toHaveLength(1);
    expect(joints[0]!.why).toBeNull();
    expect(joints[0]!.pegs).toHaveLength(1);
    expect(joints[0]!.pegs[0]!.widthMm).toBeGreaterThanOrEqual(3);
  });

  it('sits in a hole with the same slant, touches it only at the surface and on the seat, and comes straight out', () => {
    const { part, chosen } = eye(), cut = cutInlay(engine, part, chosen, sizes), inlay = solidOf(cut.parts[0]!.mesh), body = solidOf(cut.parts[1]!.mesh);
    expect(inlay.intersect(body).volume()).toBeLessThan(0.01);
    // Out along its way nothing is in the way; pushed in, the seat stops it at once; sideways the walls do.
    for (const d of [0.5, 2, 6]) expect(inlay.translate([0, d, 0]).intersect(body).volume()).toBeLessThan(0.01);
    expect(inlay.translate([0, -0.3, 0]).intersect(body).volume()).toBeGreaterThan(0.2 * cut.areaMm2);
    expect(inlay.translate([sizes.gapMm + 0.3, 0, 0]).intersect(body).volume()).toBeGreaterThan(0.5);
    // The hole is wider than the inlay by the gap beside its upright walls: a slice of the room halfway down.
    const at = Math.sqrt(400 - 49) - 1.2, slab = engine.Manifold.cube([40, 0.2, 40], true).translate([0, at, 0]);
    const room = slab.intersect(solidOf(part)).subtract(inlay).subtract(body), ring = Math.PI * ((7 + sizes.gapMm) ** 2 - 7 ** 2) * 0.2;
    expect(room.volume()).toBeGreaterThan(0.6 * ring);
    expect(room.volume()).toBeLessThan(1.5 * ring);
    // With no gap asked for, the two fill the ball.
    const tight = cutInlay(engine, part, chosen, { ...sizes, gapMm: 0 });
    expect(volume(tight.parts[0]!.mesh) + volume(tight.parts[1]!.mesh)).toBeCloseTo(volume(part), 1);
  });

  it('takes a shallower back where the body is thin, and refuses what it cannot cut so', () => {
    const M = engine.Manifold, pick = (part: ReturnType<typeof partOf>, wide: number): Uint8Array => Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => { const c = mid(part, t); return Number(c[1] > 0 && Math.hypot(c[0], c[2]) < wide); });
    // A plate 3.5 mm thick: room for 2 mm and what must stay behind it, not for 3.
    const plate = partOf(M.cube([40, 3.5, 40], true).translate([0, -1.75, 0]).refineToLength(1));
    const onPlate = Uint8Array.from({ length: plate.indices.length / 3 }, (_, t) => { const c = mid(plate, t); return Number(c[1] > -0.01 && Math.hypot(c[0], c[2]) < 7); });
    expect(cutInlay(engine, plate, onPlate, sizes).depthMm).toBe(2);
    // A plate of 1.5 mm has room for none: nothing is cut, and it says why.
    const thin = partOf(M.cube([40, 1.5, 40], true).translate([0, -0.75, 0]).refineToLength(1));
    const onThin = Uint8Array.from({ length: thin.indices.length / 3 }, (_, t) => { const c = mid(thin, t); return Number(c[1] > -0.01 && Math.hypot(c[0], c[2]) < 7); });
    expect(() => cutInlay(engine, thin, onThin, sizes)).toThrowError(MeshError);
    // A rod that stands out of the ball is no inlay; nor is half the ball, which faces every way.
    const rod = partOf(M.union(M.sphere(20, 96), M.cylinder(40, 4, 4, 48).rotate([-90, 0, 0])).refineToLength(1));
    expect(() => cutInlay(engine, rod, Uint8Array.from({ length: rod.indices.length / 3 }, (_, t) => Number(mid(rod, t)[1] > 21)), sizes)).toThrowError(MeshError);
    // Nor is what stands out further than `mostHigh` allows for its width: the eye itself, were less allowed.
    const round = eye();
    expect(() => cutInlay(engine, round.part, round.chosen, { ...sizes, mostHigh: 0.05 })).toThrowError(/stands out too far/);
    const { part } = eye();
    expect(() => cutInlay(engine, part, pick(part, 40).map((v, t) => Number(v || mid(part, t)[1] > -15)), sizes)).toThrowError(MeshError);
    expect(() => cutInlay(engine, part, new Uint8Array(part.indices.length / 3), sizes)).toThrowError(/Choose something/);
  });
});
