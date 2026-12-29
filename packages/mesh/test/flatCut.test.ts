import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, cutAtPlane, findPlaces, lineOf, lineRing, loadEngine, naturalParts, printablePlane, shellPlane, skinFor, triangleArea, wayOf, type Engine, type Plane, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
type Part = ReturnType<typeof partOf>;
const mid = (m: Part, t: number): Vec3 => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
const areaOf = (part: Part, yes: (t: number) => boolean): number => { let a = 0; for (let t = 0; t < part.indices.length / 3; t++) if (yes(t)) a += triangleArea(part.positions, part.indices, t); return a; };
const D = splitterDefaults, sizes = { ...D.flatCut, overhangDeg: D.wayUp.overhangDeg, supportShare: D.partPlan.supportShare, visibleTimes: D.partPlan.visibleTimes };
const ARM = 5, JOINT: Plane = { normal: [1, 0, 0], point: [38, 15, 40] };

/** The part the plane takes off through the place nearest its point, and what it needs standing on that face. */
function standing(part: Part, plane: Plane) {
  const places = findPlaces(engine, part, plane), far = places.map((q) => Math.hypot(...q.centre.map((v, k) => v - plane.point[k]!)));
  const { parts } = cutAtPlane(engine, part, plane, [places[far.indexOf(Math.min(...far))]!.id]), piece = parts.find((p) => p.cutAt.some((c) => c.side === 'above'))!;
  const l = Math.hypot(...plane.normal);
  return { parts: parts.length, volumeMm3: piece.volumeMm3, ...wayOf(piece.mesh, plane.normal.map((v) => -v / l) as Vec3, sizes) };
}

/**
 * A body of 30 x 30 x 60 with an arm out of its side: 25 mm straight out, then 30 mm straight down, as an arm that hangs from a
 * shoulder. Its joint is a little out from the body, square across the upper arm.
 */
function hanging(): { part: Part; limb: { triangles: Uint8Array; plane: Plane; tip: Vec3; neckMm2: number } } {
  const M = engine.Manifold, rod = (l: number) => M.cylinder(l, ARM, ARM, 48);
  const solid = M.union([M.cube([30, 30, 60]), rod(25).rotate([0, 90, 0]).translate([30, 15, 40]), M.sphere(ARM, 48).translate([55, 15, 40]), rod(30).translate([55, 15, 10])]).refineToLength(1.2);
  const part = partOf(solid), n = part.indices.length / 3;
  return { part, limb: { triangles: Uint8Array.from({ length: n }, (_, t) => Number(mid(part, t)[0] > 38)), plane: JOINT, tip: [55, 15, 10], neckMm2: Math.PI * ARM * ARM } };
}

/** As on a model without a line where the limb joins: no crease counts as one. */
const plain = { ...sizes, ringShare: 2 };

describe('the flat cut of a limb', () => {
  it('finds the crease where a limb joins the body, and puts the seam nearer to it as far as the limb still stands on its cut face', () => {
    const { part, limb } = hanging(), skin = skinFor(part), ring = lineRing(part, limb, sizes, null, skin)!;
    // The crease goes all the way round the arm where it comes out of the body, at x = 30, and lies in one plane.
    expect(ring.openMm).toBeLessThan(0.05 * ring.lineMm);
    expect(ring.lineMm).toBeGreaterThan(0.8 * 2 * Math.PI * ARM);
    expect(ring.unevenMm).toBeLessThan(1);
    expect(ring.plane.point[0]).toBeGreaterThan(29.5);
    expect(ring.plane.point[0]).toBeLessThan(31.5);
    // The sharp edges of the body are no line: they stand out. The crease is one, on the arm's side of it.
    const line = lineOf(skin, null, sizes);
    let inLine = 0;
    for (let t = 0; t < part.indices.length / 3; t++) {
      const x = mid(part, t)[0];
      if (x < 25) expect(line(t)).toBe(0);
      else if (x > 30 && x < 31) inLine = Math.max(inLine, line(t));
    }
    expect(inLine).toBeGreaterThan(0.9);
    // In the crease itself the forearm would hang level over the plate, and the arm has nothing else to lie on. So the plane is
    // turned as without a line, and comes nearer the crease than the joint that was found.
    const cut = printablePlane(part, limb, sizes, null, null, skin)!, far = printablePlane(part, limb, plain, null, null, skin)!;
    expect(cut.supportMm3).toBeLessThan(sizes.freeMm3);
    expect(cut.lies).toBeNull();
    expect(cut.ring!.offMm).toBeLessThan(cut.ring!.offBefore! - 2);
    expect(far.ring).toBeNull();
    expect(standing(part, cut.plane)).toMatchObject({ parts: 2 });
    expect(standing(part, cut.plane).supportMm3).toBeLessThan(sizes.freeMm3);
  });

  it('puts the seam in the crease of a leg that prints on its sole, and says that it lies that way', () => {
    // A leg straight out of the side of the body that ends in a round foot with a flat sole. Its joint was found 7 mm out.
    const M = engine.Manifold, part = partOf(M.union([M.cube([30, 30, 60]), M.cylinder(22, ARM, ARM, 48).rotate([0, 90, 0]).translate([28, 15, 35]), M.sphere(10, 64).translate([58, 15, 35]).trimByPlane([-1, 0, 0], -58)]).refineToLength(1.2));
    const limb = { triangles: Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => Number(mid(part, t)[0] > 37)), plane: { normal: [1, 0, 0] as Vec3, point: [37, 15, 35] as Vec3 }, tip: [58, 15, 35] as Vec3, neckMm2: Math.PI * ARM * ARM };
    const cut = printablePlane(part, limb, sizes)!;
    // The seam lies in the crease, which is the side of the body: the joint lay 7 mm from it.
    expect(cut.ring!.offBefore).toBeGreaterThan(5);
    expect(cut.ring!.offMm).toBeLessThan(0.6);
    expect(cut.ring!.farMm).toBeLessThan(1.5);
    expect(cut.plane.normal[0]).toBeGreaterThan(0.99);
    expect(cut.plane.point[0]).toBeGreaterThan(30.1);
    expect(cut.plane.point[0]).toBeLessThan(31.5);
    // Standing on that face the round of the foot hangs over the plate, however the plane is turned; on its sole the leg needs
    // nothing, and lies on all of the sole.
    expect(cut.supportMm3).toBeGreaterThan(200);
    expect(cut.lies!.supportMm3 + cut.lies!.touchedMm2).toBeLessThan(sizes.freeMm3);
    expect(cut.lies!.contactMm2).toBeGreaterThan(0.8 * Math.PI * 10 * 10);
    expect(cut.lies!.down[0]).toBeGreaterThan(0.99);
    // The cut itself: one leg through one place, which needs as little on its sole.
    const places = findPlaces(engine, part, cut.plane), away = places.map((q) => Math.hypot(...q.centre.map((v, k) => v - cut.plane.point[k]!)));
    const { parts } = cutAtPlane(engine, part, cut.plane, [places[away.indexOf(Math.min(...away))]!.id]), leg = parts.find((p) => p.cutAt.some((c) => c.side === 'above'))!;
    expect(parts).toHaveLength(2);
    expect(wayOf(leg.mesh, cut.lies!.down, sizes).supportMm3).toBeLessThan(sizes.freeMm3);
    expect(standing(part, cut.plane).supportMm3).toBeGreaterThan(200);
    // Without the line, the plane stays where the limb needs least standing on its face: out by the joint.
    expect(printablePlane(part, limb, plain)!.lies).toBeNull();
  });

  it('takes no plane whose cut would run on through more than the limb', () => {
    const { part, limb } = hanging();
    // With no allowance at all for what the line through the skin goes round, every plane is refused.
    expect(printablePlane(part, limb, { ...plain, faceMost: 0.5, faceMm2: 0 })).toBeNull();
    expect(printablePlane(part, limb, plain)).not.toBeNull();
  });

  it('tells the support from the angle of the slicer, and is chosen as before', () => {
    const { part, limb } = hanging(), strict = { ...plain, overhangDeg: 15 }, cut = printablePlane(part, limb, strict)!, told = printablePlane(part, limb, { ...strict, countDeg: 59 })!;
    expect([told.plane, told.turnDeg]).toEqual([cut.plane, cut.turnDeg]);
    expect(cut.supportMm3).toBeGreaterThan(100);
    expect(told.supportMm3).toBeLessThan(0.5 * cut.supportMm3);
  });

  it('is turned at the joint until the limb stands on its cut face without support, where the model has no line there', () => {
    const { part, limb } = hanging(), cut = printablePlane(part, limb, plain);
    expect(cut).not.toBeNull();
    const { plane, before, supportMm3, turnDeg, triangles } = cut!;
    // Square through the joint, the forearm lies level above the plate: it needs support all along.
    expect(before!.supportMm3).toBeGreaterThan(1000);
    expect(supportMm3).toBeLessThan(50);
    // Turned so that the upper arm and the forearm both lean: the face looks out and down.
    expect(turnDeg).toBeGreaterThanOrEqual(30);
    expect(plane.normal[0]).toBeGreaterThan(0.4);
    expect(plane.normal[2]).toBeLessThan(-0.4);
    expect(Math.hypot(...plane.normal)).toBeCloseTo(1, 6);
    // All of the forearm comes off, and nothing of the body.
    for (let t = 0; t < triangles.length; t++) {
      const c = mid(part, t);
      if (c[0] > 49) expect(triangles[t]).toBe(1);
      if (c[0] < 30.5) expect(triangles[t]).toBe(0);
    }
    // The cut itself agrees with the estimate, and takes the arm off in one piece through one place.
    const square = standing(part, limb.plane), turned = standing(part, plane);
    expect(square.supportMm3).toBeGreaterThan(1000);
    expect(turned.parts).toBe(2);
    expect(turned.supportMm3).toBeLessThan(50);
    expect(Math.abs(turned.supportMm3 - supportMm3)).toBeLessThan(30);
    expect(turned.contactMm2).toBeGreaterThan(Math.PI * ARM * ARM);
  });

  it('stays square through the joint when the limb stands well as it is', () => {
    const M = engine.Manifold, part = partOf(M.union(M.cube([30, 30, 60]), M.cylinder(40, ARM, ARM, 48).rotate([0, 90, 0]).translate([30, 15, 40])).refineToLength(1.2));
    const limb = { triangles: Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => Number(mid(part, t)[0] > 38)), plane: JOINT, tip: [70, 15, 40] as Vec3, neckMm2: Math.PI * ARM * ARM };
    const cut = printablePlane(part, limb, sizes)!;
    expect(cut.turnDeg).toBe(0);
    expect(cut.supportMm3).toBeLessThan(5);
    // Moved in toward the body, so that no stub is left standing on it; never into it.
    expect(cut.moveMm).toBeLessThanOrEqual(0);
    expect(cut.plane.point[0]).toBeGreaterThan(30.5);
  });

  it('does not go through an area that is to stay whole', () => {
    const { part, limb } = hanging(), free = printablePlane(part, limb, sizes)!;
    // A patch on the upper arm right where the turned plane would cut.
    const keep = Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => { const c = mid(part, t); return Number(Math.hypot(c[0] - free.plane.point[0], c[2] - free.plane.point[2]) < 6 && c[1] > 15); });
    const cut = printablePlane(part, limb, sizes, null, keep)!;
    let through = 0;
    cut.triangles.forEach((v, t) => { if (keep[t]) through |= v ? 1 : 2; });
    expect(through).not.toBe(3);
  });
});

/** A ball of 20 mm radius with a cap of another colour behind (y up to `wave` mm more or less along its edge). */
function ball(wave: number): { part: Part; shell: Uint8Array } {
  const part = partOf(engine.Manifold.sphere(20, 96).refineToLength(1.2));
  return { part, shell: Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => { const c = mid(part, t); return Number(c[1] > 8 + wave * Math.sin(3 * Math.atan2(c[2], c[0]))); }) };
}

describe('the flat cut of a shell', () => {
  it('lies along its edge when the edge is flat', () => {
    const { part, shell } = ball(0), all = areaOf(part, (t) => !!shell[t]), cut = shellPlane(part, shell, sizes)!;
    expect(cut.plane.normal[1]).toBeGreaterThan(0.98);
    expect(cut.plane.point[1]).toBeGreaterThan(7);
    expect(cut.plane.point[1]).toBeLessThan(9.5);
    expect(cut.unevenMm).toBeLessThan(1);
    expect(cut.leftMm2).toBeLessThan(0.03 * all);
    expect(cut.biteMm2).toBeLessThan(0.05 * all);
    expect(cut.supportMm3).toBeLessThan(5);
    const real = standing(part, cut.plane);
    expect(real.parts).toBe(2);
    expect(real.supportMm3).toBeLessThan(5);
  });

  it('is moved in until the whole of an uneven edge is on the shell, and says what of the body comes off with it', () => {
    const { part, shell } = ball(4), all = areaOf(part, (t) => !!shell[t]), cut = shellPlane(part, shell, sizes)!;
    expect(cut.unevenMm).toBeGreaterThan(3);
    expect(cut.plane.point[1]).toBeGreaterThan(3);
    expect(cut.plane.point[1]).toBeLessThan(5.5);
    expect(cut.leftMm2).toBeLessThan(0.03 * all);
    expect(cut.biteMm2).toBeGreaterThan(100);
    // What comes off is everything beyond the plane.
    cut.triangles.forEach((v, t) => { if (Math.abs(mid(part, t)[1] - cut.plane.point[1]) > 1.5) expect(v).toBe(Number(mid(part, t)[1] > cut.plane.point[1])); });
  });

  it('leaves out what was cut off before, and is one of the natural parts however much of the body it takes', () => {
    const { part, shell } = ball(4), n = part.indices.length / 3;
    // A limb cut off before, out of the middle of the cap.
    const gone = Uint8Array.from({ length: n }, (_, t) => { const c = mid(part, t); return Number(c[1] > 0 && Math.hypot(c[0], c[2]) < 6); });
    const cut = shellPlane(part, shell, sizes, gone)!;
    cut.triangles.forEach((v, t) => { if (gone[t]) expect(v).toBe(0); });
    const paint = Uint8Array.from(shell, (v) => (v ? 1 : 0)), plan = { ...D.partPlan, shellMainShare: 0 };
    expect([...naturalParts(part, [{ kind: 'colour', name: 'Shell', triangles: cut.triangles }], paint, plan)]).toEqual([]);
    expect([...naturalParts(part, [{ kind: 'colour', name: 'Shell', triangles: cut.triangles, plane: cut.plane, flat: true }], paint, plan)]).toEqual([0]);
  });
});
