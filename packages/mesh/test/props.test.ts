import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { printCheckDefaults, propDefaults, splitterDefaults, standDefaults } from '../../defaults/src/index';
import { checkMesh, connect, loadEngine, printCheck, propsFor, propTestPiece, standing, steady, steadyWords, volume, type Engine, type PropSizes, type StandSizes, type Steadied, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { growthOf, judge } from '../src/stand';
import { triangleArea } from '../src/topology';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const filament = (name: 'PLA' | 'PETG'): { stand: StandSizes; sizes: PropSizes } => ({ stand: { ...standDefaults.sizes, ...standDefaults.filaments[name] }, sizes: { ...propDefaults.sizes, ...propDefaults.filaments[name] } });
const { stand, sizes } = filament('PLA'), way = { ...splitterDefaults.wayUp, supportShare: splitterDefaults.partPlan.supportShare, visibleTimes: splitterDefaults.partPlan.visibleTimes }, DOWN: Vec3 = [0, 0, -1];
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }));
/** A made-up part; `cut` says from the middle of a triangle and the way it looks whether it is a cut face. */
const partOf = (m: Manifold, cut: (at: Vec3, normal: Vec3) => boolean): Local => {
  const g = m.getMesh(), { positions: p, indices: x } = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  const source = Int32Array.from({ length: x.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => [...p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)]) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n);
    return cut(a.map((v, k) => (v + b[k]! + c[k]!) / 3) as Vec3, n.map((v) => v / l) as Vec3) ? -1 : t;
  });
  return { positions: p, indices: x, source };
};
/** An arm that leans to +x. Its cut face is the foot, 7 mm wide, and a slope of 45 degrees up to 10 mm; the rest is its skin. */
const armShape = (): Manifold => {
  const at = (x0: number, x1: number, z: number): Vec3[] => [[x0, 0, z], [x1, 0, z], [x1, 14, z], [x0, 14, z]];
  return engine.Manifold.union([engine.Manifold.hull([...at(0, 7, 0), ...at(0, 17, 10)]), engine.Manifold.hull([...at(0, 17, 10), ...at(22, 36, 60)])]);
};
const isCut = ([, , z]: Vec3, n: Vec3): boolean => z < 10 && n[2] < -0.5;
const arm = (shape = armShape()): Local => partOf(shape, isCut);

/** What has to be true of every prop: exact solids, one piece, nothing in the way, no support, and the part as it was. */
function sound(part: Local, got: Steadied, s: PropSizes, st: StandSizes): void {
  expect(got.stands.verdict).toBe('stands');
  expect(judge(growthOf(got.mesh, st), st, [], got.brimMm ? s.brimCountsMm : 0).verdict).toBe('stands');
  expect(checkMesh(engine, got.mesh)).toMatchObject({ ready: true, shells: checkMesh(engine, part).shells, issues: [] });
  const body = solidOf(part), all = solidOf(got.mesh);
  expect(body.subtract(all).volume()).toBeLessThan(0.01); // nothing of the part is lost
  let extra = 0;
  for (const p of got.props) {
    const prop = solidOf(p.mesh), bite = prop.intersect(body).volume(), neck = p.hidden ? s.neckMm : s.skinNeckMm;
    expect(prop.decompose()).toHaveLength(1);
    expect(prop.boundingBox().min[2]).toBeCloseTo(0, 4);
    // Only the neck goes into the part, and no further than it should.
    expect(bite).toBeGreaterThan(0);
    expect(bite).toBeLessThan(2.5 * neck * neck * s.intoMm);
    // Without its neck it keeps clear: what is left of it a little way from the part is all but the neck.
    const near = engine.Manifold.cube([3, 3, 3], true).translate(p.at);
    expect(prop.subtract(near).minGap(body, 3)).toBeGreaterThan(0.9 * Math.min(s.clearMm, s.sideGapMm, s.gapLayers * s.layerMm));
    expect(p.grams).toBeCloseTo(((prop.volume() - bite) * st.gramsPerCm3) / 1000, 3);
    expect(printCheck(connect(p.mesh), DOWN, printCheckDefaults).issues).toEqual([]);
    extra += prop.volume() - bite;
  }
  expect(all.volume() - body.volume()).toBeCloseTo(extra, 1);
  expect(got.grams).toBeCloseTo((extra * st.gramsPerCm3) / 1000, 2);
}

describe('props', () => {
  it.each(['PLA', 'PETG'] as const)('hold a leaning arm by its cut face, on the side it leans to (%s)', (name) => {
    const f = filament(name), part = arm();
    expect(standing(part, f.stand).verdict).not.toBe('stands');
    const got = propsFor(engine, part, f.stand, f.sizes)!;
    expect(got.brimMm).toBe(0);
    expect(got.props).toHaveLength(1);
    expect(got.props[0]!.hidden).toBe(true);
    expect(got.props[0]!.at[0]).toBeGreaterThan(8);
    expect(got.grams).toBeLessThan(1.5);
    sound(part, got, f.sizes, f.stand);
    // What was made is no skin and no triangle of the part: -1, as a cut face; the rest keeps its number.
    const skin = new Set(part.source);
    expect(got.mesh.source.every((s) => s === -1 || skin.has(s))).toBe(true);
    const seen = (m: Local): number => m.source.reduce((sum, s, t) => (s < 0 ? sum : sum + triangleArea(m.positions, m.indices, t)), 0);
    expect(seen(got.mesh)).toBeCloseTo(seen(part), 1);
  });
  it('stands on whole layers, a gap of so many below the part', () => {
    const got = propsFor(engine, arm(), stand, { ...sizes, gapLayers: 3 })!;
    for (const p of got.props) if (p.normal[2] < -0.65) expect(((p.heightMm - stand.firstLayerMm) / sizes.layerMm) % 1).toBeCloseTo(0, 4);
    sound(arm(), got, { ...sizes, gapLayers: 3 }, stand);
  });
  it('never sits in a peg hole, nor in the way of the peg', () => {
    // The slope is nearly all hole: a peg goes in square to it, in the middle.
    const n: Vec3 = [Math.SQRT1_2, 0, -Math.SQRT1_2], peg = (long: number, r: number): Manifold => engine.Manifold.cylinder(long, r, r, 48, true).rotate([0, 135, 0]).translate([12, 7, 5]);
    const part = arm(armShape().subtract(peg(12, 3)));
    expect(checkMesh(engine, part).ready).toBe(true);
    const got = propsFor(engine, part, stand, sizes)!, hole = peg(12, 3).intersect(armShape());
    sound(part, got, sizes, stand);
    for (const p of got.props) {
      expect(solidOf(p.mesh).intersect(hole).volume()).toBeLessThan(1e-3);
      const d = [p.at[0] - 12, p.at[1] - 7, p.at[2] - 5], along = d[0]! * n[0] + d[2]! * n[2];
      expect(Math.sqrt(d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2 - along ** 2)).toBeGreaterThan(3 + sizes.keepMm);
    }
  });
  it('keeps off the triangles it is told to', () => {
    const part = arm(), off = Uint8Array.from(part.source, (s) => Number(s < 0)), got = propsFor(engine, part, stand, sizes, off);
    for (const p of got?.props ?? []) expect(p.hidden).toBe(false);
    if (got) sound(part, got, sizes, stand);
    expect(propsFor(engine, part, stand, sizes, new Uint8Array(off.length).fill(1), 1)).toBeNull();
  });
  it('marks the skin last: a brim first, then a small neck', () => {
    const part = partOf(armShape(), () => false), order: string[] = [];
    const first = propsFor(engine, part, stand, sizes, null, 2), all = propsFor(engine, part, stand, { ...sizes, brimCountsMm: 0 });
    if (first) { expect(first.props).toEqual([]); expect(first.brimMm).toBe(sizes.brimMm); order.push('brim'); }
    expect(all!.props.length).toBeGreaterThan(0);
    expect(all!.props.every((p) => !p.hidden)).toBe(true);
    sound(part, all!, sizes, stand);
  });
  it('holds an upright wall from the side', () => {
    // A thin tall post, no slope anywhere: every side is a cut face.
    const post = engine.Manifold.cube([7, 7, 60]), part = partOf(post, (_, n) => Math.abs(n[2]) < 0.1), got = propsFor(engine, part, stand, sizes)!;
    expect(standing(part, stand).verdict).not.toBe('stands');
    expect(got.props.length).toBeGreaterThan(0);
    for (const p of got.props) expect(Math.abs(p.normal[2])).toBeLessThan(0.1);
    sound(part, got, sizes, stand);
  });
  it('refuses a part that does not lie on the plate', () => {
    expect(() => propsFor(engine, arm(armShape().translate([0, 0, 3])), stand, sizes)).toThrow('lie on the plate');
  });
  it('gives back a part that stands as it is, and says when nothing helps', () => {
    const cube = partOf(engine.Manifold.cube([20, 20, 20]), () => true);
    expect(propsFor(engine, cube, stand, sizes)).toMatchObject({ props: [], brimMm: 0, grams: 0, mesh: cube });
    const ball = sphere(20, 64, [0, 0, 20]);
    expect(propsFor(engine, { ...ball, source: new Int32Array(ball.indices.length / 3).fill(-1) }, stand, sizes, null, 1)).toBeNull();
  });
});

describe('all of it for one part', () => {
  const run = (part: Local, s = sizes, waySizes = propDefaults.way as { tries: number; flatDeg: number; nearMm: number; leastMm2: number; moreMm3: number; moreSkinMm2: number }) => steady(engine, part, stand, way, waySizes, s);
  it('leaves alone what stands, and turns before it props', () => {
    expect(run(partOf(engine.Manifold.cube([20, 20, 20]), () => false))).toMatchObject({ what: 'nothing', made: null, down: DOWN });
    const t = run(partOf(engine.Manifold.union([engine.Manifold.cube([5, 5, 40]).translate([-2.5, -2.5, 0]), engine.Manifold.cube([50, 12, 5]).translate([-25, -6, 40])]), () => false));
    expect(t).toMatchObject({ what: 'turn', made: null });
    expect(t.down[2]).toBeCloseTo(1, 3);
    expect(t.stands.verdict).toBe('stands');
    expect(steadyWords(t)).toMatch(/^Small foot for its height .* Turned on another side it should stand by itself\.$/);
  });
  it('props the part when no other way up is allowed, and the pieces add up', () => {
    const r = run(arm(), sizes, { ...propDefaults.way, tries: 0 });
    expect(r.what).toBe('prop');
    expect(r.now.stands.verdict).not.toBe('stands');
    expect(r.made!.props.length).toBeGreaterThan(0);
    expect(r.stands).toEqual(r.made!.stands);
    expect(steadyWords(r)).toMatch(/^It leans out: .* As it lies it should stand with a prop \(right, 0\.\d g\)\. Break it off and cut the stub flush/);
  });
  it('is honest about what nothing holds', () => {
    const ball = sphere(20, 64, [0, 0, 20]), r = run({ ...ball, source: Int32Array.from({ length: ball.indices.length / 3 }, (_, t) => t) });
    expect(['none', 'prop', 'brim']).toContain(r.what);
    if (r.what === 'none') expect(r.made).toBeNull();
    else expect(r.stands.verdict).toBe('stands');
    // A pin 60 mm high and 0.6 mm thick bends whatever is done to its foot.
    const pin = run(partOf(engine.Manifold.sphere(1, 24).add(engine.Manifold.cylinder(60, 0.3, 0.3, 16)).translate([0, 0, 1]), () => false), sizes, { ...propDefaults.way, tries: 0 });
    expect(pin).toMatchObject({ what: 'none', made: null });
    expect(steadyWords(pin)).toContain('No side, brim or prop that was tried holds it');
  });
});

it.each(['PLA', 'PETG'] as const)('the test piece has every neck and gap, marked, in closed bars that stand (%s)', (name) => {
  const f = filament(name), { necksMm, gapLayers } = propDefaults.test, { mesh, props } = propTestPiece(engine, f.stand, f.sizes, necksMm, gapLayers);
  expect(props).toHaveLength(2 * necksMm.length * gapLayers.length);
  expect(checkMesh(engine, mesh)).toMatchObject({ ready: true, shells: gapLayers.length, issues: [] });
  expect(standing(mesh, f.stand).verdict).toBe('stands');
  expect(props.filter((p) => p.below).map((p) => +p.gapMm.toFixed(3))).toEqual(gapLayers.flatMap((g) => necksMm.map(() => +(g * f.sizes.layerMm).toFixed(3))));
  expect(volume(mesh) / 1000).toBeLessThan(25);
  // Another list of sizes gives another piece.
  expect(propTestPiece(engine, f.stand, f.sizes, [0.7], [1, 2]).props.map((p) => p.neckMm)).toEqual([0.7, 0.7, 0.7, 0.7]);
});

it('takes a few seconds for a part of 200 000 triangles', () => {
  const part = arm(armShape().refine(Math.ceil(Math.sqrt(202_000 / (arm().indices.length / 3))))), t = performance.now(), got = propsFor(engine, part, stand, sizes), ms = performance.now() - t;
  expect(part.indices.length / 3).toBeGreaterThan(200_000);
  expect(got!.props.length).toBeGreaterThan(0);
  console.log(`props: ${part.indices.length / 3} triangles in ${ms.toFixed(0)} ms`);
  expect(ms).toBeLessThan(40_000); // 3 to 8 s on a busy PC
}, 90_000);
