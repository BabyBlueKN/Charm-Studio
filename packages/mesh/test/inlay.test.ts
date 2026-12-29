import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { CLEANUP, checkMesh, connect, cutInlay, engineBytes, inlaysIn, loadEngine, pegParts, MeshError, triangleArea, volume, wayOf, type Engine, type TriMesh, type Vec3 } from '../src';
import { TriTree } from '../src/tree';
import { onePost } from './onePost';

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
    // Nothing is lost but the room between the walls and under the back: the hole is deeper than the plug by the end gap.
    const gone = volume(part) - volume(inlay!.mesh) - volume(body!.mesh);
    expect(gone).toBeGreaterThan(sizes.endGapMm * cut.areaMm2);
    expect(gone).toBeLessThan(1.3 * sizes.gapMm * 2 * Math.PI * 7 * (cut.depthMm + 4) + 1.2 * sizes.endGapMm * Math.PI * 49);
  });

  it('that is refused at every depth leaves no room behind in the library: each try is freed before the next', async () => {
    // A library of its own, as its memory never gets less. A large piece, so that each try that stayed would show: 232 MB with all 30 of them, 112 without.
    const fresh = await loadEngine(), part = partOf(fresh.Manifold.sphere(20, 96).refineToLength(0.4)), chosen = Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => { const c = mid(part, t); return Number(c[1] > 0 && Math.hypot(c[0], c[2]) < 15); });
    expect(() => cutInlay(fresh, part, chosen, { ...sizes, mostAstray: -1, depthsMm: Array.from({ length: 30 }, (_, i) => 3 + i / 100) })).toThrow(MeshError);
    expect(engineBytes(fresh)).toBeLessThan(170 * 2 ** 20);
  }, 120_000);

  it('takes no peg: it sits in its seat, and nothing comes through its face', () => {
    // An eye or a mouth is tapered and glued into its seat, and needs no peg (owner, 2026-12-21). Pegs look across the room under
    // the back of the plug, as they do under a limb cut along its edge, and know an inlay by the upright walls of its hole.
    const { part, chosen } = eye(), cut = cutInlay(engine, part, chosen, sizes), parts = cut.parts.map((p) => p.mesh);
    const { parts: out, joints } = pegParts(engine, parts, D.pegs);
    expect(joints).toHaveLength(1);
    expect(joints[0]).toMatchObject({ pegs: [], why: 'seated' });
    // No hole in either: the parts are the ones that went in, the face of the eye whole.
    out.forEach((p, i) => expect(p).toBe(parts[i]));
    // Nor for a model kept before layout 2, which does not look across that room.
    const older = pegParts(engine, parts, D.pegs, [], { layout: 1 });
    expect(older.joints.every((q) => !q.pegs.length)).toBe(true);
    older.parts.forEach((p, i) => expect(p).toBe(parts[i]));
    // Asked for by hand, one square peg goes in its flat back, as deep into the eye as into the body, and stays inside the eye.
    onePost(pegParts(engine, parts, D.pegs, [], { layout: 12, joints: () => ({ mode: 'on' }) }), Math.max(sizes.endGapMm, sizes.gapMm));
    // From layout 13 a loose one, or where the eye is too thin for that a piece of filament.
    expect(pegParts(engine, parts, D.pegs, [], { joints: () => ({ mode: 'on' }) }).joints[0]).toMatchObject({ why: null, prints: 'loose' });
    const hand = pegParts(engine, parts, D.pegs, [], { layout: 4, joints: () => ({ mode: 'on' }) }), peg = hand.joints[0]!.pegs[0]!;
    expect(hand.joints[0]!.pegs).toHaveLength(1);
    expect(peg.widthMm).toBeGreaterThanOrEqual(3);
    expect(peg.apartMm).toBeCloseTo(Math.max(sizes.endGapMm, sizes.gapMm), 3);
    for (const p of hand.parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    let own = 0, all = 0;
    hand.parts[0]!.source.forEach((from, t) => { if (from >= 0) own += triangleArea(hand.parts[0]!.positions, hand.parts[0]!.indices, t); });
    parts[0]!.source.forEach((from, t) => { if (from >= 0) all += triangleArea(parts[0]!.positions, parts[0]!.indices, t); });
    expect(own).toBeCloseTo(all, 3);
  });

  it('sits in a hole that is deeper than it is: room under its back and beside its walls, touching only along the edge at the surface', () => {
    const { part, chosen } = eye(), cut = cutInlay(engine, part, chosen, sizes), [plug, hole] = cut.parts, inlay = solidOf(plug!.mesh), body = solidOf(hole!.mesh);
    // The numbers are those of the pegs: 0.15 mm beside, 0.4 mm at the end.
    expect(sizes.endGapMm).toBe(D.pegs.endGapMm);
    const gap = sizes.gapMm, end = Math.max(sizes.endGapMm, gap), edge = Math.sqrt(400 - 49), back = plug!.mesh.positions.reduce((low, y, i) => (i % 3 === 1 ? Math.min(low, y) : low), Infinity);
    expect(inlay.intersect(body).volume()).toBeLessThan(1e-3);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    // How far every face of the cut on the plug is from the body, at its corners, the middles of its sides and its own middle: under
    // the back, beside the slant, beside the upright walls below the strip where the two touch, and in that strip.
    const { positions: p, indices: x, source } = plug!.mesh, tree = new TriTree(hole!.mesh.positions, hole!.mesh.indices);
    const least = { back: Infinity, slant: Infinity, upright: Infinity }, count = { back: 0, slant: 0, upright: 0, seam: 0 };
    let seam = 0;
    for (let t = 0; t < source.length; t++) {
      if (source[t]! >= 0) continue;
      const q = [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }) as [Vec3, Vec3, Vec3];
      const size = triangleArea(p, x, t);
      if (size < 1e-6) continue;
      // Which way it faces along the way out (y): -1 the back, about -0.7 the slant, 0 an upright wall.
      const faces = ((q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2])) / (2 * size);
      const kind = faces < -0.99 ? 'back' : faces < -0.3 ? 'slant' : Math.abs(faces) < 0.3 ? 'upright' : null;
      if (!kind) continue;
      const at = [...q, ...[0, 1, 2].map((k): Vec3 => [0, 1, 2].map((c) => (q[k]![c]! + q[(k + 1) % 3]![c]!) / 2) as Vec3), [0, 1, 2].map((c) => (q[0][c]! + q[1][c]! + q[2][c]!) / 3) as Vec3];
      for (const c of at) {
        const far = tree.nearest(c[0], c[1], c[2]);
        if (kind === 'upright' && c[1] > edge - 0.1) { seam = Math.max(seam, far); count.seam++; }
        // Below the strip, and further below it than the gap: nearer than that, the lower edge of the strip is what is nearest.
        else if (kind !== 'upright' || c[1] < edge - sizes.ledgeMm - gap - 0.1) { least[kind] = Math.min(least[kind], far); count[kind]++; }
      }
    }
    expect(count.back).toBeGreaterThan(20);
    expect(count.slant).toBeGreaterThan(100);
    expect(count.upright).toBeGreaterThan(100);
    expect(count.seam).toBeGreaterThan(50);
    // Under the back, at every point of it that is further from its edge than the end gap: there the floor of the hole is nearest.
    let under = Infinity, deepest = 0, spots = 0;
    for (let a = -6; a <= 6; a += 0.4) for (let b = -6; b <= 6; b += 0.4) if (Math.hypot(a, b) < 7 - sizes.taperMm - end - 0.2) { const far = tree.nearest(a, back, b); under = Math.min(under, far); deepest = Math.max(deepest, far); spots++; }
    expect(spots).toBeGreaterThan(300);
    expect(under).toBeGreaterThan(end - 0.005);
    expect(deepest).toBeLessThan(end + 0.005);
    // Beside the slant, and at the edge of the back, where the slant of the hole is nearest: the gap, square to the slant.
    expect(least.back).toBeGreaterThanOrEqual(gap);
    expect(least.slant).toBeGreaterThanOrEqual(gap);
    expect(least.slant).toBeLessThan(gap + 0.03);
    expect(least.upright).toBeGreaterThanOrEqual(gap);
    expect(least.upright).toBeLessThan(gap + 0.03);
    // Along the edge at the surface the two touch as before: no gap shows.
    expect(seam).toBeLessThan(0.02);
    // The floor of the hole is flat, and lies the end gap behind the back of the plug.
    let floor = Infinity;
    for (let t = 0; t < hole!.mesh.source.length; t++) if (hole!.mesh.source[t]! < 0) for (let k = 0; k < 3; k++) floor = Math.min(floor, hole!.mesh.positions[3 * hole!.mesh.indices[3 * t + k]! + 1]!);
    expect(floor).toBeCloseTo(back - end, 1);
    // Out along its way nothing is in the way. Pushed in, nothing stops it for less than the room beside the slant, seen along the
    // way (the gap times root 2); the floor is only reached after the end gap. Sideways the walls stop it.
    for (const d of [0.5, 2, 6]) expect(inlay.translate([0, d, 0]).intersect(body).volume()).toBeLessThan(0.01);
    expect(inlay.translate([0, -(gap * Math.SQRT2 - 0.05), 0]).intersect(body).volume()).toBeLessThan(0.01);
    expect(inlay.translate([0, -(end - 0.05), 0]).intersect(body).volume()).toBeLessThan(0.3 * cut.areaMm2 * (end - 0.05));
    expect(inlay.translate([0, -(end + 0.2), 0]).intersect(body).volume()).toBeGreaterThan(0.2 * cut.areaMm2);
    expect(inlay.translate([sizes.gapMm + 0.3, 0, 0]).intersect(body).volume()).toBeGreaterThan(0.5);
    // The hole is wider than the inlay by the gap beside its upright walls: a slice of the room halfway down.
    const at = Math.sqrt(400 - 49) - 1.2, slab = engine.Manifold.cube([40, 0.2, 40], true).translate([0, at, 0]);
    const room = slab.intersect(solidOf(part)).subtract(inlay).subtract(body), ring = Math.PI * ((7 + sizes.gapMm) ** 2 - 7 ** 2) * 0.2;
    expect(room.volume()).toBeGreaterThan(0.6 * ring);
    expect(room.volume()).toBeLessThan(1.5 * ring);
    // And under the back: all of a slice between the back and the floor of the hole is room, a little wider than the back.
    const below = engine.Manifold.cube([40, end - 0.1, 40], true).translate([0, back - end / 2, 0]).intersect(solidOf(part)).subtract(inlay).subtract(body);
    expect(below.volume()).toBeGreaterThan(cut.areaMm2 * (end - 0.1));
    expect(below.volume()).toBeLessThan(1.25 * cut.areaMm2 * (end - 0.1));
    // With no gap beside it asked for, the hole is still deeper than the plug: its slant goes on down to its floor, so the room
    // is a little narrower than the back. With no room at all asked for, the two fill the ball.
    const snug = cutInlay(engine, part, chosen, { ...sizes, gapMm: 0 }), lost = volume(part) - volume(snug.parts[0]!.mesh) - volume(snug.parts[1]!.mesh);
    expect(lost).toBeGreaterThan(0.85 * sizes.endGapMm * snug.areaMm2);
    expect(lost).toBeLessThan(sizes.endGapMm * snug.areaMm2);
    expect(checkMesh(engine, snug.parts[1]!.mesh)).toMatchObject({ ready: true, shells: 1 });
    const tight = cutInlay(engine, part, chosen, { ...sizes, gapMm: 0, endGapMm: 0 });
    expect(volume(tight.parts[0]!.mesh) + volume(tight.parts[1]!.mesh)).toBeCloseTo(volume(part), 1);
    // The end gap is never less than the gap beside the walls.
    const wide = cutInlay(engine, part, chosen, { ...sizes, gapMm: 0.5, endGapMm: 0.1 });
    let wideFloor = Infinity;
    for (let t = 0; t < wide.parts[1]!.mesh.source.length; t++) if (wide.parts[1]!.mesh.source[t]! < 0) for (let k = 0; k < 3; k++) wideFloor = Math.min(wideFloor, wide.parts[1]!.mesh.positions[3 * wide.parts[1]!.mesh.indices[3 * t + k]! + 1]!);
    expect(wideFloor).toBeCloseTo(back - 0.5, 1);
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

// Lead review of PR 177, finding 1 (after PR 186, the flat seat, took cleanup 3): inlays come with cleanup 4, and a split kept with
// cleanup 1, 2 or 3 is made again as it was, without one.
describe('inlays by cleanup', () => {
  it('are cut only for a split kept with cleanup 4 or later, as a new split is', () => {
    // 5 since CX-41 (the foot of a limb cut along a line), which changes nothing here.
    expect(CLEANUP).toBeGreaterThanOrEqual(4);
    expect(inlaysIn(CLEANUP)).toBe(true);
    expect([1, 2, 3].map(inlaysIn)).toEqual([false, false, false]);
    expect(inlaysIn(4)).toBe(true);
    expect(inlaysIn(undefined)).toBe(true);
  });
});
