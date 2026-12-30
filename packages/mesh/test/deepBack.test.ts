import type { CrossSection, Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { leansOf } from '../src/deepBack';
import { checkMesh, connect, cutInlay, engineBytes, hangsOut, loadEngine, startsInAir, triangleArea, withoutSpecks, type Engine, type TriMesh, type Vec3 } from '../src';

const S = D.deepInlay, keep = (s: CrossSection): CrossSection => s;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const cornersOf = (m: TriMesh, t: number): Vec3[] => [0, 1, 2].map((j) => { const i = 3 * m.indices[3 * t + j]!; return [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!]; });
type Model = ReturnType<typeof partOf>;
/** What of a model lies within so much of the z axis, or on the lash, and faces up. */
const eyeOn = (m: Model, wide: number, lash = false): Uint8Array => Uint8Array.from(m.source, (t) => { const q = cornersOf(m, t), [x, y, z] = [0, 1, 2].map((k) => (q[0]![k]! + q[1]![k]! + q[2]![k]!) / 3) as Vec3; return Number(z > 0 && (Math.hypot(x, y) < wide || (lash && x > 0 && x < 5.5 && Math.abs(y) < 0.45 && Math.hypot(x, y, z) > 20.05))); });
/** A ball of 40 mm with an eye of 8 mm on top, and a lash that reaches out 1.4 mm past its edge with air under it. */
function lashed(): { model: Model; chosen: Uint8Array } {
  const lash = engine.Manifold.cube([3, 0.8, 0.6]).translate([2.4, -0.4, 19.75]), model = partOf(engine.Manifold.sphere(20, 96).add(lash).refineToLength(0.5));
  return { model, chosen: eyeOn(model, 4, true) };
}
const cut = (model: Model, chosen: Uint8Array, more: object = {}) => cutInlay(engine, model, chosen, { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm, whole: D.wholeMark.outline, mostAstray: D.inlayAstray, deep: S, ...more }, { ...D.inlayPlug, skinMm: D.inlaySkinMm });

describe('the deep flat back of an eye', () => {
  it('goes so deep by the size of the eye that its seen edge is far from the plate, and nothing of it begins in the air', () => {
    const { model, chosen } = lashed(), made = cut(model, chosen), [eye, head] = made.parts, solid = solidOf(eye!.mesh), box = solid.boundingBox();
    expect(made.way[2]).toBeGreaterThan(0.99);
    expect(made.deep!.short).toBe(false);
    expect(made.deep!.thickMm).toBeGreaterThan(4.7);
    expect(made.deep!.thickMm).toBeLessThan(7);
    expect(box.max[2] - box.min[2]).toBeCloseTo(made.deep!.thickMm, 0);
    for (const p of made.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    const l = Math.hypot(made.way[0], made.way[1]), upright = solid.rotate([0, 0, (-Math.atan2(made.way[1], made.way[0]) * 180) / Math.PI]).rotate([0, (-Math.atan2(l, made.way[2]) * 180) / Math.PI, 0]);
    expect(startsInAir(upright, keep)).toEqual([]);
    expect(hangsOut(upright, keep)).toBeLessThan(S.hangsMm2);
    // It comes straight off.
    const rest = solidOf(head!.mesh);
    for (const by of [0, 0.3, 1, 3, 6]) expect(solid.translate(made.way.map((v) => v * by) as Vec3).intersect(rest).volume()).toBeLessThan(0.02);
  });

  it('would begin in the air at that lash without the filling under it', () => {
    const { model, chosen } = lashed(), old = cut(model, chosen, { deep: undefined }), solid = solidOf(old.parts[0]!.mesh);
    expect(old.deep).toBeUndefined();
    expect(hangsOut(solid, keep)).toBeGreaterThan(S.hangsMm2);
  });

  it('is filled under its lash only: nothing of the filling shows from in front', () => {
    const { model, chosen } = lashed(), eye = cut(model, chosen).parts[0]!.mesh;
    let shows = 0;
    for (let t = 0; t < eye.source!.length; t++) {
      if (eye.source![t]! >= 0) continue;
      const [a, b, c] = cornersOf(eye, t) as [Vec3, Vec3, Vec3], up = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      if (up > 0.2 * triangleArea(eye.positions, eye.indices, t)) shows += up;
    }
    expect(shows).toBeLessThan(0.02);
  });

  it('is not made where that filling would stand in the open, as between an arm and the body it hangs off', () => {
    // An eye with a tongue on a short post, 0.5 to 1.8 mm off the ball.
    const post = engine.Manifold.cylinder(3.5, 1.5, 1.5, 32).translate([0, 0, 18]), whole = engine.Manifold.sphere(20, 96).add(post).add(engine.Manifold.cube([7, 1.6, 1]).translate([0, -0.8, 20.5])), model = partOf(whole.refineToLength(0.5));
    const chosen = Uint8Array.from(model.source, (t) => { const q = cornersOf(model, t), [x, y, z] = [0, 1, 2].map((k) => (q[0]![k]! + q[1]![k]! + q[2]![k]!) / 3) as Vec3; return Number(z > 0 && (Math.hypot(x, y) < 4 || Math.hypot(x, y, z) > 20.05)); });
    const inOpen = (made: ReturnType<typeof cut>): number => solidOf(made.parts[0]!.mesh).subtract(whole).volume();
    const filled = cut(model, chosen, { deep: { ...S, openShare: undefined } }), made = cut(model, chosen);
    expect(filled.deep).toBeDefined();
    expect(inOpen(filled)).toBeGreaterThan(3);
    expect(made.deep).toBeUndefined();
    expect(inOpen(made)).toBeLessThan(0.05);
    for (const p of made.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
  });

  it('has the room of its own number behind the seen edge, and none at the edge', () => {
    const model = partOf(engine.Manifold.sphere(20, 96).refineToLength(0.5)), chosen = eyeOn(model, 4), made = cut(model, chosen), eye = solidOf(made.parts[0]!.mesh), rest = solidOf(made.parts[1]!.mesh);
    const deep = 17.5, a = eye.slice(deep), hole = solidOf(model).slice(deep).subtract(rest.slice(deep)), wide = (s: CrossSection): number => Math.sqrt(s.area() / Math.PI);
    expect(wide(hole) - wide(a)).toBeGreaterThan(S.gapMm - 0.012);
    expect(wide(hole) - wide(a)).toBeLessThan(S.gapMm + 0.015);
    // Seen from in front the head keeps its skin right up to the eye.
    const seen = (m: Manifold): CrossSection => m.trimByPlane([0, 0, 1], 19.4).project();
    expect(seen(solidOf(model)).subtract(seen(eye).add(seen(rest))).area()).toBeLessThan(0.05);
    // Its sides close by 3 degrees as they go down.
    expect((wide(eye.slice(18.5)) - wide(eye.slice(16.5))) / 2).toBeCloseTo(Math.tan((S.closeDeg * Math.PI) / 180), 1);
    expect(wide(eye.slice(18.5))).toBeGreaterThan(wide(eye.slice(16.5)) + 0.05);
  });

  it('leaves no skin down in the pocket: all that counts as skin lies on the model', () => {
    const model = partOf(engine.Manifold.sphere(20, 96).refineToLength(0.5));
    for (const { mesh } of cut(model, eyeOn(model, 4)).parts) {
      // The faces of the ball lie up to 0.02 mm inside its round; the room under the ledge is further down than that.
      const off = Array.from(mesh.source!, (s, t) => (s < 0 ? 0 : 20 - Math.min(...cornersOf(mesh, t).map((q) => Math.hypot(...q)))));
      expect(off.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(0.03);
    }
  });

  it('goes less deep where the body is thin, keeps the wall behind it, and tells so', () => {
    const model = partOf(engine.Manifold.sphere(20, 96).subtract(engine.Manifold.sphere(15.5, 64)).refineToLength(0.7)), outer = eyeOn(model, 4), chosen = outer.map((v, t) => (v && Math.hypot(...cornersOf(model, t)[0]!) > 18 ? 1 : 0)), made = cut(model, chosen), low = solidOf(made.parts[0]!.mesh).boundingBox().min[2];
    expect(made.deep).toMatchObject({ short: true });
    expect(low - S.endGapMm - 15.5).toBeGreaterThan(S.wallMm - 0.05);
  });

  it('goes by the size of the eye, not of the figure: twice as large, twice as deep', () => {
    const at = (k: number): number => { const model = partOf(engine.Manifold.sphere(20 * k, 96).refineToLength(0.7 * k)); return cut(model, eyeOn(model, 4 * k)).deep!.thickMm; };
    expect(at(1.6) / at(1)).toBeCloseTo(1.6, 1);
  });
});

describe('a back that leans', () => {
  it('leaves less of the face nearly flat when it is asked for: the way out stays, and the socket leans with it', () => {
    const model = partOf(engine.Manifold.sphere(20, 96).refineToLength(0.5)), chosen = eyeOn(model, 4), flat = cut(model, chosen), made = cut(model, chosen, { deep: { ...S, lean: D.leanBack } }), { up, leanDeg, flatShares, hangsMm2 } = made.deep!, [eye, head] = made.parts, solid = solidOf(eye!.mesh), rest = solidOf(head!.mesh);
    expect(flat.deep!.up).toBeUndefined();
    expect(leanDeg).toBeGreaterThanOrEqual(25);
    expect(flatShares![1]).toBeLessThan(flatShares![0] - 0.3);
    expect(hangsMm2).toBeLessThan(S.hangsMm2);
    expect(made.way).toEqual(flat.way);
    expect((Math.acos(up![0] * made.way[0] + up![1] * made.way[1] + up![2] * made.way[2]) * 180) / Math.PI).toBeCloseTo(leanDeg!, 1);
    for (const p of made.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    // All of its back lies in one plane, square to `up`, and the floor of the socket lies the same way, by its room under that.
    const under = (m: TriMesh, by: number): number => { let mm2 = 0; for (let t = 0; t < m.source!.length; t++) { const q = cornersOf(m, t), at = q.map((p) => p[0] * up![0] + p[1] * up![1] + p[2] * up![2]); if (at.every((v) => Math.abs(v - low - by) < 0.01)) mm2 += triangleArea(m.positions, m.indices, t); } return mm2; };
    let low = Infinity;
    for (let i = 0; i < eye!.mesh.positions.length; i += 3) low = Math.min(low, eye!.mesh.positions[i]! * up![0] + eye!.mesh.positions[i + 1]! * up![1] + eye!.mesh.positions[i + 2]! * up![2]);
    expect(under(eye!.mesh, 0)).toBeGreaterThan(0.9 * made.areaMm2);
    expect(under(head!.mesh, -S.endGapMm)).toBeGreaterThan(0.9 * made.areaMm2);
    for (const by of [0, 0.3, 1, 3, 6]) expect(solid.translate(made.way.map((v) => v * by) as Vec3).intersect(rest).volume()).toBeLessThan(0.02);
  });

  it('lets go of what each try made, so that a large figure does not fill the library', async () => {
    const model = partOf(engine.Manifold.sphere(20, 96).refineToLength(0.22)), chosen = eyeOn(model, 4), sizes = { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm, whole: D.wholeMark.outline, mostAstray: D.inlayAstray };
    const held = async (deep: object): Promise<number> => { const own = await loadEngine(); expect(cutInlay(own, model, chosen, { ...sizes, deep: { ...S, ...deep } }, null).deep).toBeDefined(); return engineBytes(own); };
    expect(model.source.length).toBeGreaterThan(200_000);
    // A flat one and a leaning one, each with its own copies of the ball, take hardly more room than the flat one alone.
    const one = await held({}), both = await held({ lean: D.leanBack });
    expect(both).toBeLessThan(1.25 * one);
  }, 120_000);

  it('is flat unless a leaning one is asked for, also where a flat one hangs out', () => {
    const { model, chosen } = lashed();
    expect(cut(model, chosen).deep!.leanDeg).toBeUndefined();
  });

  it('takes only a lean that leaves nothing hanging', () => {
    // A post that leans over by 55 degrees: upright on its own way at 10 it does not hang out by more than 45.
    const tan = Math.tan((55 * Math.PI) / 180), post = engine.Manifold.cube([6, 6, 12], true).transform([1, 0, 0, 0, 0, 1, 0, 0, tan, 0, 1, 0, 0, 0, 0, 1]), edge = [[-12, -3], [-6, -3], [-6, 3], [-12, 3]] as const, own = <T>(v: T): T => v;
    expect(hangsOut(post, keep)).toBeGreaterThan(5);
    const [first] = leansOf(post, edge, -2, -3, [{ n: [0, 0, 1], mm2: 1 }], 20, S.hangsMm2, D.leanBack, own, keep);
    expect(first!.hangsMm2).toBeLessThanOrEqual(S.hangsMm2);
    expect(first!.up[0]).toBeGreaterThan(0.2);
  });
});

it('gives no filament change to a speck of a colour: under 0.05 mm3 as deep as a printed line', () => {
  expect(D.project.leastPatchMm2 * D.project.nozzleMm).toBeGreaterThan(0.05);
  const model = partOf(engine.Manifold.cube([10, 10, 5]).refineToLength(0.4)), paint = Uint8Array.from(model.source, (t) => { const q = cornersOf(model, t); return q.every((p) => Math.hypot(p[0] - 5, p[1] - 5, p[2] - 5) < 0.45) ? 2 : q.every((p) => p[2] > 4.99 && p[0] < 3) ? 3 : 1; });
  expect(new Set(paint)).toEqual(new Set([1, 2, 3]));
  expect(new Set(withoutSpecks(model, paint, D.project.leastPatchMm2))).toEqual(new Set([1, 3]));
});
