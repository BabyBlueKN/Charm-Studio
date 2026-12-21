import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, cutAtPlane, findPlaces, loadEngine, naturalParts, printablePlane, shellPlane, triangleArea, wayOf, type Engine, type Plane, type Vec3 } from '../src';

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

describe('the flat cut of a limb', () => {
  it('is turned at the joint until the limb stands on its cut face without support', () => {
    const { part, limb } = hanging(), cut = printablePlane(part, limb, sizes);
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
