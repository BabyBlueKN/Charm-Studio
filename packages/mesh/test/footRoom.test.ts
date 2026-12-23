/** The strip under a tail keeps clear of the peg at the end of the tail (CX-60): made-up shapes only. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { CURVE_CUT_SIZES, cutLargeSeat, keepFeet, loadEngine, pegParts, sealed, triangleArea, volume, type Engine, type TriMesh, type Vec3 } from '../src';

type Local = TriMesh & { source: Int32Array };
const LONG = 40, SIZES = { ...D.footRoom, gapMm: D.pegs.gapMm }, SEAT = { ...CURVE_CUT_SIZES, ...D.curveCut, ...D.largeSeat, gapMm: D.pegs.gapMm };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

/** A round tail along x, cut off flat at x = 40, with a strip of colour along its underside up to that end. */
function tail(radius: number): { mesh: Local; on: Uint8Array } {
  const solid = engine.Manifold.cylinder(LONG, radius, radius, 96).rotate([0, 90, 0]).refineToLength(1), { vertProperties, triVerts } = solid.getMesh();
  solid.delete();
  const positions = Float32Array.from(vertProperties), indices = Uint32Array.from(triVerts), n = indices.length / 3, source = new Int32Array(n), on = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    const q = [0, 1, 2].map((k) => { const v = 3 * indices[3 * t + k]!; return [positions[v]!, positions[v + 1]!, positions[v + 2]!] as Vec3; });
    const end = q.every((p) => p[0] > LONG - 1e-3);
    source[t] = end ? -1 : t;
    on[t] = Number(!end && q.every((p) => p[0] > 9.9 && Math.atan2(Math.abs(p[1]), -p[2]) < 0.72));
  }
  return { mesh: { positions, indices, source }, on };
}
const solidOf = (m: TriMesh) => { const mesh = new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }); mesh.merge(); return new engine.Manifold(mesh); };
const shared = (a: TriMesh, b: TriMesh, by: Vec3): number => { const [p, q] = [solidOf(a).translate(by), solidOf(b)]; return p.intersect(q).volume(); };
const skin = ({ mesh }: { mesh: Local }): number => mesh.source.reduce((s, v, t) => (v < 0 ? s : s + triangleArea(mesh.positions, mesh.indices, t)), 0);
/** Whether the foot of the smallest peg stands wholly in the part, somewhere on the end of the tail. */
function footFits(part: TriMesh): boolean {
  const solid = solidOf(part), { radiusMm: r, deepMm } = SIZES;
  for (let z = -2; z <= 3; z += 0.25) {
    const foot = engine.Manifold.cylinder(deepMm - 0.1, r, r, 48).rotate([0, 90, 0]).translate([LONG - deepMm, 0, z]);
    if (foot.intersect(solid).volume() > 0.999 * foot.volume()) return true;
  }
  return false;
}

describe('room for the foot of a peg beside a tapered seat', () => {
  it('leaves the body the material for it, and the strip all of its colour and its way out', () => {
    const { mesh, on } = tail(4.6), cut = cutLargeSeat(engine, mesh, on, SEAT), was = [cut.parts[0]!, cut.parts[1]!] as const;
    expect(footFits(was[1].mesh)).toBe(false);
    const [piece, rest] = keepFeet(engine, mesh, on, was, cut.way, SIZES);
    expect(footFits(rest.mesh)).toBe(true);
    // Within 0.1 mm² of about 1,000: the rounding along the rim.
    expect(Math.abs(skin(piece) - skin(was[0]))).toBeLessThan(0.1);
    expect(Math.abs(skin(rest) - skin(was[1]))).toBeLessThan(0.1);
    for (const p of [piece, rest]) expect(sealed(p.mesh)).toBe(true);
    // Only a step at the end: the seat stays as it was elsewhere.
    expect(piece.volumeMm3).toBeLessThan(was[0].volumeMm3);
    expect(piece.volumeMm3).toBeGreaterThan(0.8 * was[0].volumeMm3);
    for (const far of [0, 0.5, 2, 6]) expect(shared(piece.mesh, rest.mesh, cut.way.map((v) => far * v) as Vec3)).toBeLessThan(0.01);
  }, 60_000);

  it('keeps the peg on the end of the tail, with its hole in the part that goes on there', () => {
    const { mesh, on } = tail(4.6), cut = cutLargeSeat(engine, mesh, on, SEAT), was = [cut.parts[0]!, cut.parts[1]!] as const, [, rest] = keepFeet(engine, mesh, on, was, cut.way, SIZES);
    const { vertProperties, triVerts } = engine.Manifold.cylinder(20, 5, 7, 96).rotate([0, 90, 0]).translate([LONG, 0, 0]).refineToLength(1).getMesh(), positions = Float32Array.from(vertProperties), indices = Uint32Array.from(triVerts);
    const tip: Local = { positions, indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => ([0, 1, 2].every((k) => positions[3 * indices[3 * t + k]!]! < LONG + 1e-3) ? -1 : t)) };
    // The tail lies so for printing that the peg would be turned with an edge down, for which there is too little wall: it stays as it was.
    const joined = (body: Local) => pegParts(engine, [body, tip], D.pegs, [], { down: () => [0.15, -0.98, -0.12], layout: 5 });
    expect(joined(was[1].mesh).joints[0]!.posts ?? []).toHaveLength(0);
    const { joints, parts } = joined(rest.mesh), post = joints[0]!.posts![0]!, peg = post.widthMm ** 2 * post.lengthMm;
    expect(post).toMatchObject({ on: 0, into: 1, widthMm: 3 });
    expect(volume(parts[0]!) - volume(rest.mesh)).toBeGreaterThan(0.6 * peg);
    expect(volume(tip) - volume(parts[1]!)).toBeGreaterThan(peg);
    for (const far of [0, 2]) expect(shared(parts[0]!, parts[1]!, [-far, 0, 0])).toBeLessThan(0.01);
  }, 180_000);

  it('changes nothing where there is room already, where there is none for a peg, or at the end where the strip goes on', () => {
    for (const [radius, end] of [[9, null], [3.4, null], [4.6, { normal: [1, 0, 0] as Vec3, point: [LONG, 0, 0] as Vec3 }]] as const) {
      const { mesh, on } = tail(radius), cut = cutLargeSeat(engine, mesh, on, SEAT), was = [cut.parts[0]!, cut.parts[1]!] as const, made = keepFeet(engine, mesh, on, was, cut.way, SIZES, end);
      expect(made[0], `radius ${radius}`).toBe(was[0]);
      expect(made[1]).toBe(was[1]);
    }
  }, 60_000);
});
