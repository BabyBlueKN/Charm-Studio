import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { cutAlongLoop, hitOn, loadEngine, pegParts, SEAM_SIZES, seamSkin, seamThrough, type Engine, type Seam, type SeamSkin, type TriMesh, type Vec3 } from '../src';
import { sphere } from './shapes';
import { oneLoose, onePost } from './onePost';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const DEG = Math.PI / 180, NO_GROOVE = { ...SEAM_SIZES, groove: 0 };
/** A flat plate of square cells, each two triangles, the edges along x and y and one slant. */
function plate(): TriMesh {
  const N = 90, s = 0.7, p: number[] = [], x: number[] = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) p.push(i * s, j * s, 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; x.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
  return { positions: Float32Array.from(p), indices: Uint32Array.from(x) };
}
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], times = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** How far the line turns at the point nearest to `at`, over two points either side, seen along `up`, degrees. */
function turnAt({ points: q, closed }: Seam, at: Vec3, up: Vec3): number {
  const i = q.reduce((b, p, k) => (Math.hypot(...minus(p, at)) < Math.hypot(...minus(q[b]!, at)) ? k : b), 0), n = q.length, of = (k: number): Vec3 => q[closed ? (k + n) % n : Math.min(n - 1, Math.max(0, k))]!;
  const flat = (w: Vec3): Vec3 => { const d = times(w, up); return [w[0] - d * up[0], w[1] - d * up[1], w[2] - d * up[2]]; }, a = flat(minus(of(i), of(i - 2))), b = flat(minus(of(i + 2), of(i)));
  return Math.acos(Math.min(1, times(a, b) / Math.hypot(...a) / Math.hypot(...b))) / DEG;
}
const UP: Vec3 = [0, 0, 1], C: Vec3 = [31.3, 31.6, 0];
/** Three dots on the plate, the line turning by `turn` at the middle one. */
const bent = (turn: number, way: number, mm = 18): Vec3[] => [[C[0] - mm * Math.cos(way * DEG), C[1] - mm * Math.sin(way * DEG), 0], C, [C[0] + mm * Math.cos((way + turn) * DEG), C[1] + mm * Math.sin((way + turn) * DEG), 0]];

describe('corners of a seam drawn dot by dot', () => {
  it('keeps turns of 55° and more on a flat plate, however they lie to its triangles', () => {
    const skin = seamSkin(plate());
    for (const turn of [55, 56, 60, 75, 90, 120, 150, 175]) for (let way = 0; way < 360; way += 15) {
      const seam = seamThrough(skin, bent(turn, way), false);
      expect(seam.corners, `${turn} at ${way}`).toHaveLength(1);
      expect(seam.points[seam.corners[0]!]).toEqual(C);
      expect(Math.abs(turnAt(seam, C, UP) - turn), `${turn} at ${way}`).toBeLessThan(1);
    }
  });

  it('is smooth through a dot where it turns less, and still goes through it', () => {
    const skin = seamSkin(plate());
    for (const turn of [10, 30, 54]) for (let way = 0; way < 360; way += 30) {
      const seam = seamThrough(skin, bent(turn, way), false);
      expect(seam.corners).toEqual([]);
      expect(Math.min(...seam.points.map((q) => Math.hypot(...minus(q, C))))).toBeLessThan(1e-3);
      // A step either side is about a millimetre of a curve that turns by all of it over some 18 mm.
      for (const q of seam.points.slice(2, -2)) expect(turnAt(seam, q, UP), `${turn} at ${way}`).toBeLessThan(turn / 3 + 1);
    }
  });

  it('keeps corners on a ball, and none where the line goes straight on round it', () => {
    const ball = sphere(12, 96), skin = seamSkin(ball, NO_GROOVE), onBall = (a: number, b: number): Vec3 => { const u: Vec3 = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]; return hitOn(skin.tree, [50 * u[0], 50 * u[1], 50 * u[2]], [-u[0], -u[1], -u[2]])!; };
    for (const [a, b] of [[0.3, 0.2], [1.9, -0.5], [4, 0.9]] as const) for (const turn of [0, 30, 53, 57, 90, 120, 175]) for (let way = 0; way < 360; way += 45) {
      // Two ways along great circles from the middle dot.
      const at = onBall(a, b), up = at.map((v) => v / Math.hypot(...at)) as Vec3, e: Vec3 = [-Math.sin(a), Math.cos(a), 0], f: Vec3 = [up[1] * e[2] - up[2] * e[1], up[2] * e[0] - up[0] * e[2], up[0] * e[1] - up[1] * e[0]];
      const far = (deg: number): Vec3 => { const w = [0, 1, 2].map((k) => Math.cos(0.8) * up[k]! + Math.sin(0.8) * (Math.cos(deg * DEG) * e[k]! + Math.sin(deg * DEG) * f[k]!)) as Vec3; return hitOn(skin.tree, w.map((v) => 50 * v) as Vec3, w.map((v) => -v) as Vec3)!; };
      const seam = seamThrough(skin, [far(way + 180), at, far(way + turn)], false, NO_GROOVE);
      expect(seam.corners.length, `${turn} at ${way}`).toBe(turn >= 55 ? 1 : 0);
      if (turn >= 55) expect(Math.abs(turnAt(seam, at, up) - turn), `${turn} at ${way}`).toBeLessThan(1);
      for (const q of seam.points) expect(Math.abs(Math.hypot(...q) - 12)).toBeLessThan(0.1);
    }
  });

  it('still follows a groove, through a dot at a corner of it too', () => {
    // A crease 1.4 mm deep in a block, going along x and then along y.
    const M = engine.Manifold, crease = (x: boolean) => M.cube([2, 2, 20]).translate([-1, -1, 0]).rotate([0, 0, 45]).rotate(x ? [0, 90, 0] : [-90, 0, 0]);
    const g = M.cube([50, 50, 8]).subtract(M.union([crease(true).translate([10, 20, 8]), crease(false).translate([30, 20, 8])])).refineToLength(1.2).getMesh();
    const skin = seamSkin({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), seam = seamThrough(skin, [[12, 20.3, 7], [30, 20, 6.6], [30.3, 38, 7]], false);
    expect(seam.corners).toHaveLength(1);
    for (const q of seam.points) expect(q[2]).toBeLessThan(6.8);
    const at = seam.points[seam.corners[0]!]!;
    expect(Math.hypot(at[0] - 30, at[1] - 20)).toBeLessThan(0.5);
    expect(turnAt(seam, at, UP)).toBeGreaterThan(75);
  });

  const meshed = (m: Manifold): TriMesh => { const g = m.getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };
  /** How far the middle of a step of the line lies off the skin at most: half the thickness where it goes through a thin part. */
  const offSkin = (skin: SeamSkin, { points: q }: Seam): number => Math.max(...q.slice(1).map((b, i) => { const mid = b.map((v, k) => (v + q[i]![k]!) / 2) as Vec3; return skin.tree.nearest(...mid); }));

  it('goes over the rim of a thin ear or fin, never through it, the shortest way', () => {
    const M = engine.Manifold;
    for (const thick of [1, 2, 4, 6]) {
      const ear = seamSkin(meshed(M.sphere(1, 96).scale([12, thick / 2, 15]).refineToLength(1.2)), NO_GROOVE), fin = seamSkin(meshed(M.cube([40, thick, 30]).refineToLength(1.2)), NO_GROOVE);
      for (const [x, z, u, w] of [[0, 8, 2, 5], [-6, 3, 5, 6], [7, 0, 6, -4], [-3, -9, 4, 2]] as const) {
        const y = (a: number, b: number): number => (thick / 2) * Math.sqrt(1 - (a / 12) ** 2 - (b / 15) ** 2), dots: Vec3[] = [[x, y(x, z), z], [u, -y(u, w), w]], line = seamThrough(ear, dots, false, NO_GROOVE);
        expect(offSkin(ear, line), `ear ${thick}`).toBeLessThan(0.15);
        expect(line.lengthMm).toBeLessThan(seamThrough(ear, dots, false, { ...NO_GROOVE, cornerDeg: 0 }).lengthMm * 1.01);
      }
      const over = seamThrough(fin, [[15, 0, 20], [25, thick, 20]], false, NO_GROOVE);
      expect(offSkin(fin, over), `fin ${thick}`).toBeLessThan(0.15);
      expect(Math.abs(over.lengthMm - Math.hypot(10, 20 + thick))).toBeLessThan(0.2);
    }
  });

  it('goes the short way round a box of twelve triangles, and keeps a corner whose dot is there twice', () => {
    const skin = seamSkin(meshed(engine.Manifold.cube([20, 20, 20])), NO_GROOVE), belt = seamThrough(skin, [[9, 0, 10], [20, 9, 10], [11, 20, 10], [0, 11, 10]], true, NO_GROOVE);
    expect(belt.corners).toEqual([]);
    expect(Math.abs(belt.lengthMm - 80)).toBeLessThan(0.5);
    const flat = seamSkin(plate()), [a, b, c] = bent(90, 20) as [Vec3, Vec3, Vec3], twice = seamThrough(flat, [a, b, [...b], c], false);
    expect(twice.corners).toHaveLength(1);
    expect(Math.abs(turnAt(twice, C, UP) - 90)).toBeLessThan(1);
  });

  it('cuts a thin ear across where a loop is drawn like an arch over it, not along the ear', () => {
    const M = engine.Manifold;
    for (const [thick, top] of [[3, 27.5], [4, 28.5], [4, 29], [5, 30]] as const) {
      const head = meshed(M.union([M.sphere(20, 96).refineToLength(2), M.sphere(1, 96).scale([9, thick / 2, 14]).refineToLength(2).translate([0, 0, 26])])), skin = seamSkin(head, NO_GROOVE);
      const on = (x: number, z: number, side: 1 | -1): Vec3 => [x, side * (thick / 2) * Math.sqrt(1 - (x / 9) ** 2 - ((z - 26) / 14) ** 2), z];
      const seam = seamThrough(skin, [on(-5, 24, 1), on(0, top, 1), on(5, 24, 1), on(5, 24, -1), on(0, top, -1), on(-5, 24, -1)], true, NO_GROOVE);
      expect(Math.abs(seam.plane!.normal[2]), `${thick} mm, ${top}`).toBeGreaterThan(0.9);
      const cut = cutAlongLoop(engine, head, seam.points, undefined, undefined, false, null, null, null, { corners: seam.corners, across: seam.plane!.normal });
      expect(cut.gates.passed).toBe(true);
      expect(cut.plane.normal[2]).toBeGreaterThan(0.9);
      expect(cut.parts[0].volumeMm3).toBeLessThan(cut.parts[1].volumeMm3 / 10);
    }
  }, 60_000);

  it('ends on a damaged skin, and makes no loop of fewer than three places', () => {
    const ball = sphere(12, 48);
    for (const every of [100_000, 20]) {
      const x = ball.indices.slice();
      for (let t = 7; t < x.length / 3; t += every) [x[3 * t], x[3 * t + 1]] = [x[3 * t + 1]!, x[3 * t]!];
      const skin = seamSkin({ ...ball, indices: x }, NO_GROOVE), at = (i: number): Vec3 => { const a = i * 2.4, z = 11 * Math.sin(i * 1.7), r = Math.sqrt(144 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
      for (let i = 0; i < 40; i++) expect(seamThrough(skin, [at(i), at(i + 1), at(i + 2)], true, NO_GROOVE).points.flat().every(Number.isFinite)).toBe(true);
    }
    const skin = seamSkin(ball, NO_GROOVE), a: Vec3 = [12, 0, 0], b: Vec3 = [0, 12, 0];
    for (const dots of [[a, b, b], [a, b, a], [a, a, b, b], [a, a, a]]) {
      const seam = seamThrough(skin, dots, true, NO_GROOVE);
      expect([seam.closed, seam.flat]).toEqual([false, false]);
      for (const q of seam.points) expect(skin.tree.nearest(...q)).toBeLessThan(0.1);
    }
  });

  it('leaves the line of a cut kept before as it was', () => {
    const skin = seamSkin(plate()), old = seamThrough(skin, bent(90, 20), false, { ...SEAM_SIZES, cornerDeg: 0 });
    expect(old.corners).toEqual([]);
    expect(Math.round(old.lengthMm * 1e4) / 1e4).toMatchInlineSnapshot(`39.7665`);
  });

  it('cuts with the corners kept', () => {
    const M = engine.Manifold, g = M.cylinder(60, 10, 10, 64).refineToLength(1.5).getMesh(), post: TriMesh = { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) };
    const skin = seamSkin(post, NO_GROOVE), dots = [0, 1, 2, 3, 4, 5].map((i): Vec3 => [10 * Math.cos((i * Math.PI) / 3), 10 * Math.sin((i * Math.PI) / 3), i % 2 ? 38 : 48]);
    const seam = seamThrough(skin, dots, true, NO_GROOVE);
    expect(seam.corners).toHaveLength(6);
    const cut = cutAlongLoop(engine, post, seam.points, undefined, undefined, false, null, null, null, { corners: seam.corners, across: seam.plane!.normal });
    expect(cut.gates.passed).toBe(true);
    // The cut face reaches the skin at each corner itself.
    const { positions: p, indices: x, source } = cut.parts[0].mesh;
    for (const c of seam.corners.map((i) => seam.points[i]!)) {
      let least = Infinity;
      source.forEach((s, t) => { if (s < 0) for (let k = 0; k < 3; k++) { const v = 3 * x[3 * t + k]!; least = Math.min(least, Math.hypot(p[v]! - c[0], p[v + 1]! - c[1], p[v + 2]! - c[2])); } });
      expect(least).toBeLessThan(0.1);
    }
    // Its peg stands square to the flat floor, seen from either part (peg layout 3).
    const parts = cut.parts.map((q) => q.mesh);
    for (const list of [parts, [...parts].reverse()]) {
      const { joints } = pegParts(engine, list, splitterDefaults.pegs, [], { layout: 4 }), pegs = joints.flatMap((j) => j.pegs);
      expect(pegs.length).toBeGreaterThan(0);
      for (const q of pegs) expect(Math.abs(times(q.way, cut.plane.normal))).toBeGreaterThan(0.999);
      expect(Math.abs(times(onePost(pegParts(engine, list, splitterDefaults.pegs, [], { layout: 12 })).way, cut.plane.normal))).toBeGreaterThan(0.999);
      expect(Math.abs(times(oneLoose(pegParts(engine, list, splitterDefaults.pegs)).way, cut.plane.normal))).toBeGreaterThan(0.999);
    }
  });
});
