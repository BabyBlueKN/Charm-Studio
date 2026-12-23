import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { connect, cutAlongLoop, loadEngine, pickModel, pickPart, placeDots, SEAM_SIZES, seamSkin, thingAt, type Engine, type Picked, type PickModel, type PickSizes, type TriMesh, type Vec3 } from '../src';
import { neighboursOf } from '../src/regions';
import { SmallestCut } from '../src/minCut';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const sizes: PickSizes = { ...D.pick, mostColours: D.filaments.most, limbs: D.limbs, limbEdge: { ...D.limbEdge, outlineMm: D.partPlan.outlineMm }, loop: D.edgeCut };

const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
const mid = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
const near = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A rod with round ends of radius r from a to b, how far inside a place lies, mm. */
const rod = (a: Vec3, b: Vec3, r: number) => (q: Vec3): number => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0]! + (q[1] - a[1]) * d[1]! + (q[2] - a[2]) * d[2]!) / (d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2)));
  return r - near(q, [a[0] + t * d[0]!, a[1] + t * d[1]!, a[2] + t * d[2]!]);
};
const LEGS = { left: rod([20, 0, 55], [24, 0, 12], 11), right: rod([-20, 0, 55], [-24, 0, 12], 11) }, ARMS = { left: rod([20, 0, 95], [70, 0, 85], 8), right: rod([-20, 0, 95], [-70, 0, 85], 8) };
const BODY = rod([0, 0, 65], [0, 0, 90], 28), HEAD = rod([0, 0, 135], [0, 0, 137], 24), PARTS = [BODY, HEAD, LEGS.left, LEGS.right, ARMS.left, ARMS.right];
/** All of them, running into each other over about `soft` mm without a crease. It is alike from the front and the back, so the way it looks, -y, is told. */
const smooth = (parts: readonly ((q: Vec3) => number)[], edge: number, soft = 5): TriMesh => meshOf(engine.Manifold.levelSet((q) => soft * Math.log(parts.reduce((s, f) => s + Math.exp(f(q as Vec3) / soft), 0)), { min: [-90, -45, -10], max: [90, 45, 175] }, edge));
const FRONT: Vec3 = [0, -1, 0], SKIN = [90, 140, 220], RED = [220, 40, 40], BLACK = [20, 20, 20], WHITE = [250, 250, 250];
const painted = (mesh: TriMesh, colour: (q: Vec3) => readonly number[]): Uint8Array => Uint8Array.from(Array.from({ length: mesh.indices.length / 3 }, (_, t) => colour(mid(mesh, t))).flat());

/** The area is what `yes` says, to within `share` of it. */
function isAbout(mesh: TriMesh, r: Picked, model: PickModel, yes: (q: Vec3) => boolean, share: number): void {
  const { triangleMm2 } = model.inner!.tree;
  let want = 0, wrong = 0;
  r.on.forEach((v, t) => { const w = yes(mid(mesh, t)); if (w) want += triangleMm2[t]!; if (w !== !!v) wrong += triangleMm2[t]!; });
  expect(want).toBeGreaterThan(0);
  expect(wrong / want).toBeLessThan(share);
}
/** In how many pieces some of the skin lies. */
function pieces(mesh: TriMesh, on: (t: number) => boolean): number {
  const by = neighboursOf(mesh.indices, mesh.positions.length / 3), n = mesh.indices.length / 3, seen = new Uint8Array(n);
  let count = 0;
  for (let s = 0; s < n; s++) {
    if (seen[s] || !on(s)) continue;
    count++;
    seen[s] = 1;
    const todo = [s];
    for (const t of todo) for (let k = 0; k < 3; k++) { const o = by[3 * t + k]!; if (o >= 0 && !seen[o] && on(o)) { seen[o] = 1; todo.push(o); } }
  }
  return count;
}
const whole = (mesh: TriMesh, r: Picked): void => { expect(pieces(mesh, (t) => !!r.on[t])).toBe(r.areas.length); expect(pieces(mesh, (t) => !r.on[t])).toBe(1); };

describe('a figure of one colour whose limbs run smoothly into the body', () => {
  let mesh: TriMesh, model: PickModel;
  beforeAll(() => { mesh = smooth(PARTS, 2); model = pickModel(mesh, sizes, { front: FRONT }); });

  it.each([['Left leg', [24, -11, 25]], ['Right leg', [-24, -11, 25]], ['Left arm', [55, -8, 88]], ['Right arm', [-55, -8, 88]], ['Head', [0, -24, 140]]] as [string, Vec3][])('takes the %s to its joint with one click', (name, at) => {
    const r = pickPart(model, { add: [at] });
    expect(r.reason).toBeNull();
    expect(r.areas.map((a) => a.name)).toEqual([name]);
    expect(r.areas[0]!.edges).toHaveLength(1);
    const side = Math.sign(at[0]);
    if (name.endsWith('leg')) isAbout(mesh, r, model, (q) => side * q[0] > 5 && q[2] < 43, 0.3);
    if (name.endsWith('arm')) isAbout(mesh, r, model, (q) => side * q[0] > 31 && q[2] > 60 && q[2] < 110, 0.3);
    whole(mesh, r);
  });

  it('says that a click on the body is on the body, and one beside the model on nothing', () => {
    expect(pickPart(model, { add: [[0, 28, 75]] })).toMatchObject({ areas: [], reason: 'body', missed: [{ point: 0, reason: 'body' }] });
    expect(pickPart(model, { add: [[300, 0, 0]] })).toMatchObject({ areas: [], reason: 'off-model' });
    expect(pickPart(model, { add: [-1] }).reason).toBe('off-model');
    expect(pickPart(model, { add: [] }).reason).toBe('no-point');
  });

  it('gives two limbs as two areas, each with its own edge, and keeps what is right when one point is not', () => {
    const r = pickPart(model, { add: [[24, -11, 25], [-55, -8, 88], [300, 0, 0]] });
    expect(r.areas.map((a) => a.name).sort()).toEqual(['Left leg', 'Right arm']);
    for (const a of r.areas) expect(a.edges).toHaveLength(1);
    expect(r).toMatchObject({ reason: 'off-model', missed: [{ point: 2, reason: 'off-model' }] });
    whole(mesh, r);
  });

  it('leaves no slivers, holes or islands when a point is left out', () => {
    const foot = pickPart(model, { add: [[24, -11, 12]], out: [[23, -11, 36]] });
    expect(foot.reason).toBeNull();
    expect(foot.areas).toHaveLength(1);
    expect(foot.on[pickPart(model, { add: [[23, -11, 36]] }).areas[0]!.triangles.find((t) => near(mid(mesh, t), [23, -11, 36]) < 3)!]).toBe(0);
    whole(mesh, foot);
  });

  it('tells a limb that was not found from the body with a second point', () => {
    const { inner } = model, blind: PickModel = { things: [], reason: null, inner: { ...inner!, things: [], raw: [], at: new Int32Array(inner!.at.length).fill(-1) } };
    const r = pickPart(blind, { add: [[24, -11, 25]], out: [[0, -28, 80]] });
    expect(r.areas).toHaveLength(1);
    isAbout(mesh, r, model, (q) => q[0] > 5 && q[2] < 43, 0.45);
    whole(mesh, r);
  });

  it('has the clicked point in every area it gives, also at the end of a limb', () => {
    const { inner } = model, blind: PickModel = { things: [], reason: null, inner: { ...inner!, things: [], raw: [], at: new Int32Array(inner!.at.length).fill(-1) } };
    for (let t = 0; t < inner!.at.length; t += 997) {
      const r = pickPart(blind, { add: [t], out: [[0, 28, 75]] });
      if (!r.reason) expect(r.on[t]).toBe(1);
    }
  });

  it('says so when points contradict each other', () => {
    expect(pickPart(model, { add: [100], out: [100] })).toMatchObject({ areas: [], reason: 'clash' });
  });

  it('gives the same for the same points, and lights up what it then gives', () => {
    const points = { add: [[24, -11, 12]] as Vec3[], out: [[23, -11, 36]] as Vec3[] }, a = pickPart(model, points), again = pickPart(pickModel(mesh, sizes, { front: FRONT }), points);
    expect(again.on).toEqual(a.on);
    expect(again.areas).toEqual(a.areas);
    expect(pickPart(model, { ...points, light: true }).on).toEqual(a.on);
    expect(model.things[thingAt(model, [24, -11, 25])]!.name).toBe('Left leg');
  });

  it('gives an edge that dots can be put on and that cuts the limb off', () => {
    const { edges, way } = pickPart(model, { add: [[55, -8, 88]] }).areas[0]!, line = edges[0]!.points;
    const { dots, offMm } = placeDots(seamSkin(mesh, { ...SEAM_SIZES, ...D.seam, groove: 0 }), line, D.placeDots, { ...SEAM_SIZES, ...D.seam });
    expect(dots.length).toBeGreaterThanOrEqual(D.placeDots.first);
    expect(offMm).toBeLessThan(2);
    const cut = cutAlongLoop(engine, mesh, line, undefined, way);
    expect(cut).toBeTruthy();
  });
});

describe('a painted figure', () => {
  let mesh: TriMesh, model: PickModel;
  const BELLY = (q: Vec3): boolean => q[1] < -15 && Math.hypot(q[0] / 15, (q[2] - 75) / 22) < 1, eye = (q: Vec3): number => (q[1] < 0 ? Math.hypot(Math.abs(q[0]) - 9, q[2] - 142) : 99), ARM = (q: Vec3): boolean => q[0] > 33 && q[2] > 60;
  beforeAll(() => {
    mesh = smooth(PARTS, 1.4);
    model = pickModel(mesh, sizes, { colours: painted(mesh, (q) => (eye(q) < 3 ? BLACK : eye(q) < 5 ? WHITE : BELLY(q) || ARM(q) ? RED : SKIN)) });
  });

  it('takes a patch flush with the skin, an eye of two colours and a limb of its own colour whole', () => {
    const belly = pickPart(model, { add: [[0, -28, 75]] }), left = pickPart(model, { add: [[9, -22, 142]] }), arm = pickPart(model, { add: [[55, -8, 88]] });
    expect([belly, left, arm].map((r) => r.areas.map((a) => a.name))).toEqual([['Belly'], ['Left eye'], ['Left arm']]);
    isAbout(mesh, belly, model, BELLY, 0.1);
    isAbout(mesh, left, model, (q) => eye(q) < 5 && q[0] > 0, 0.2);
    isAbout(mesh, arm, model, ARM, 0.1);
    for (const r of [belly, left, arm]) whole(mesh, r);
  });

  it('takes the eyes along with the head, and leaves one out as a whole', () => {
    const head = pickPart(model, { add: [[0, 0, 161]] }), without = pickPart(model, { add: [[0, 0, 161]], out: [[9, -22, 142]] }), [t] = pickPart(model, { add: [[9, -22, 142]] }).areas[0]!.triangles;
    expect([head.on[t!], without.on[t!]]).toEqual([1, 0]);
    expect(without.areas[0]).toMatchObject({ name: 'Head' });
    expect(without.areas[0]!.edges).toHaveLength(2);
  });
});

describe('things that stand out', () => {
  it('takes an ear, and joins two limbs that touch into one area', () => {
    const { Manifold } = engine, ball = Manifold.sphere(40, 96), ear = Manifold.cylinder(26, 9, 2, 48).translate([15, 0, 34]);
    const legs = [-1, 1].map((s) => Manifold.cylinder(50, 9, 9, 48).translate([s * 8.9, 0, -80]));
    const mesh = meshOf(Manifold.union([ball, ear, ...legs]).refineToLength(2.5)), model = pickModel(mesh, sizes);
    const e = pickPart(model, { add: [[20, 0, 50]] });
    expect(e.reason).toBeNull();
    isAbout(mesh, e, model, (q) => q[2] > 33 && Math.hypot(...q) > 40.5, 0.2);
    whole(mesh, e);
    const both = pickPart(model, { add: [[-8.9, -9, -60], [8.9, -9, -60]] });
    expect(both.areas).toHaveLength(1);
    isAbout(mesh, both, model, (q) => q[2] < -36, 0.15);
    whole(mesh, both);
  });

  it('never throws on what is no proper model', () => {
    const none = { positions: new Float32Array(0), indices: new Uint32Array(0) }, odd = { positions: Float32Array.from([0, 0, NaN, 1, 0, 0, 0, 1, 0, 0, 0, 1]), indices: Uint32Array.from([0, 1, 2, 0, 1, 3, 0, 2, 3, 1, 2, 3]) };
    for (const m of [none, odd, { ...odd, indices: Uint32Array.from([0, 1, 2, 9, 9, 9, 0, 1, 2, 0, 1, 3]) }]) expect(pickPart(pickModel(m, sizes), { add: [0] })).toMatchObject({ areas: [], reason: 'bad-mesh' });
    // Open, flat, or with triangles of no size: whatever comes out, it comes out.
    const flat = { positions: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3, 0, 0, 1, 2, 2, 2]) };
    expect(() => pickPart(pickModel(flat, sizes), { add: [0], out: [1] })).not.toThrow();
    const box = meshOf(engine.Manifold.cube([10, 10, 10]));
    expect(() => pickPart(pickModel(box, sizes), { add: [0, [10, 5, 5]], out: [3] })).not.toThrow();
  });
});

describe('SmallestCut', () => {
  it('finds the cheapest way between the sides', () => {
    // Four in a row; the tie in the middle is the weakest.
    const cut = new SmallestCut(4, 3);
    cut.tie(0, 10, 0); cut.join(0, 1, 3, 3); cut.join(1, 2, 1, 1); cut.join(2, 3, 3, 3); cut.tie(3, 0, 10);
    expect(Array.from(cut.run(), Number)).toEqual([1, 1, 0, 0]);
  });
});
