import type { CrossSection, Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { checkMesh, connect, cutInlay, hangsOut, loadEngine, startsInAir, triangleArea, withoutSpecks, type Engine, type TriMesh, type Vec3 } from '../src';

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

it('gives no filament change to a speck of a colour: under 0.05 mm3 as deep as a printed line', () => {
  expect(D.project.leastPatchMm2 * D.project.nozzleMm).toBeGreaterThan(0.05);
  const model = partOf(engine.Manifold.cube([10, 10, 5]).refineToLength(0.4)), paint = Uint8Array.from(model.source, (t) => { const q = cornersOf(model, t); return q.every((p) => Math.hypot(p[0] - 5, p[1] - 5, p[2] - 5) < 0.45) ? 2 : q.every((p) => p[2] > 4.99 && p[0] < 3) ? 3 : 1; });
  expect(new Set(paint)).toEqual(new Set([1, 2, 3]));
  expect(new Set(withoutSpecks(model, paint, D.project.leastPatchMm2))).toEqual(new Set([1, 3]));
});
