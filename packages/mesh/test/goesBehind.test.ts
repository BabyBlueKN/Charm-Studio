import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { bendAcross, checkMesh, climbsOver, connect, cutObject, loadEngine, neighboursOf, sideBehind, TriTree, volume, type Engine, type Vec3 } from '../src';
import { SEAM_SIZES, seamSkin, seamThrough } from '../src/seam';

const LINES = splitterDefaults.cutTools.besideLineMm.map((bandMm) => ({ ...splitterDefaults.planFix.line, bandMm })), S = splitterDefaults.goesBehind, R = 20, ARM = 5, AT = -22;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

/** A post, 20 mm in radius and 100 tall, with an arm down its front from 88 to `low` mm, grown 3 mm deep into it. */
function postWithArm(low: number) {
  const M = engine.Manifold, ball = (z: number) => M.sphere(ARM, 32).translate([0, AT, z]), g = M.union([M.cylinder(100, R, R, 96), M.hull([ball(low), ball(88)])]).refineToLength(1.5).getMesh();
  const mesh = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), { positions: p, indices: x } = mesh;
  const front = Uint8Array.from({ length: x.length / 3 }, (_, t) => { const q = [0, 1].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3); return Math.hypot(q[0]!, q[1]!) > R + 0.03 ? 1 : 0; });
  return { mesh, front };
}
const on = (deg: number, z: number): Vec3 => [R * Math.sin((deg * Math.PI) / 180), -R * Math.cos((deg * Math.PI) / 180), z];
const out = (q: Vec3): Vec3 => [q[0], q[1], 0];
/** The line round the post at a height, over the arm between its first dot and its last. */
const dots = (z: number): Vec3[] => [25, 80, 140, 200, 260, 335].map((d) => on(d, z));

describe('a line that goes behind something grown together with the part', () => {
  it('draws the arc of a round body between two dots', () => {
    for (const q of bendAcross(on(-25, 50), on(25, 50), out(on(-25, 0)), out(on(25, 0)), 40)) expect(Math.hypot(q[0], q[1])).toBeCloseTo(R, 1);
    const flat = bendAcross([0, 0, 0], [10, 0, 0], [0, 0, 1], [0, 0, 1], 5);
    expect(flat[2]).toEqual([5, 0, 0]);
  });
  it('finds what stands out over the bend between two dots, and nothing on the bare post', () => {
    const { mesh, front } = postWithArm(20), tree = new TriTree(mesh.positions, mesh.indices), over = (a: number, b: number) => climbsOver(tree, on(a, 50), on(b, 50), out(on(a, 0)), out(on(b, 0)), S);
    const o = over(-25, 25)!;
    expect(o.riseMm).toBeCloseTo(-AT + ARM - R, 0);
    expect(front[o.triangle]).toBe(1);
    // Over the arm it is shown on the round of the post, and beside it on its skin.
    for (const q of o.shown) expect(Math.hypot(q[0], q[1])).toBeCloseTo(R, 0);
    expect(o.skin[o.top]![1]).toBeCloseTo(AT - ARM, 0);
    expect(o.shown[o.from]![0]).toBeGreaterThan(-ARM - 1);
    expect(o.shown[o.to]![0]).toBeLessThan(ARM + 1);
    for (const [a, b] of [[60, 80], [60, 120], [90, 180], [20, 60]] as const) expect(over(a, b), `${a} to ${b}`).toBeNull();
  });
  it('says next to nothing on bodies with nothing before them: boxes, flat ovals, folds, strands (review of PR 404)', () => {
    const N = 720, box = (w: number, d: number) => (a: number): [number, number] => { const k = Math.min(w / 2 / Math.abs(Math.cos(a) || 1e-9), d / 2 / Math.abs(Math.sin(a) || 1e-9)); return [k * Math.cos(a), k * Math.sin(a)]; };
    const round = (r: (a: number) => number) => (a: number): [number, number] => [r(a) * Math.cos(a), r(a) * Math.sin(a)], oval = (w: number, d: number) => (a: number): [number, number] => [(w / 2) * Math.cos(a), (d / 2) * Math.sin(a)];
    let all = 0, some = 0;
    for (const r of [box(40, 40), box(40, 24), oval(40, 16), oval(40, 24), round((a) => 22 + 0.75 * Math.cos(12 * a)), round((a) => 22 + 1.25 * Math.cos(8 * a)), round((a) => 22 + 2.5 * Math.cos(8 * a)), round((a) => 20 + Math.abs(Math.sin(10 * a)))]) {
      const ring = Array.from({ length: N }, (_, i) => r((2 * Math.PI * i) / N)), at = (i: number): Vec3 => [...ring[i % N]!, 0], way = (i: number): Vec3 => { const a = at(i + N - 1), b = at(i + 1); return [b[1] - a[1], a[0] - b[0], 0]; };
      const tree = new TriTree(Float32Array.from([-5, 5].flatMap((z) => ring.flatMap(([x, y]) => [x, y, z]))), Uint32Array.from(ring.flatMap((_, i) => { const j = (i + 1) % N; return [i, j, j + N, i, j + N, i + N]; })));
      for (let dots = 4; dots <= 12; dots++) for (let turn = 0; turn < 3; turn++) for (let i = 0; i < dots; i++) {
        const [a, b] = [i, i + 1].map((k) => Math.round((N * (k + turn / 3 + 0.13)) / dots)) as [number, number];
        all++;
        if (climbsOver(tree, at(a), at(b), way(a), way(b), S)) some++;
      }
    }
    expect(all).toBe(1728);
    expect(some).toBeLessThan(0.01 * all);
  });
  it('leaves alone what hangs before the part with air between: that is looked behind', () => {
    const M = engine.Manifold, bar = (y: number) => { const ball = (z: number) => M.sphere(ARM, 32).translate([0, y, z]), g = M.union([M.cylinder(100, R - 1.5, R - 1.5, 96), M.hull([ball(20), ball(88)])]).refineToLength(1.5).getMesh(); return new TriTree(Float32Array.from(g.vertProperties), Uint32Array.from(g.triVerts)); };
    // The dots stand 1.5 mm out, as on the folds of a skirt, so that the bend between them runs through the air before its hollows.
    const over = (y: number) => climbsOver(bar(y), on(-25, 50), on(25, 50), out(on(-25, 0)), out(on(25, 0)), S);
    expect(over(AT - 6)).toBeNull();
    expect(over(AT)).not.toBeNull();
  });
  it('takes the folds of a skirt for skin of the part itself', () => {
    // Folds 3 mm deep, twelve round the post: between two dots in the hollows a fold stands out, but rises slowly.
    const M = engine.Manifold, g = M.extrude([Array.from({ length: 360 }, (_, i): [number, number] => { const a = (i * Math.PI) / 180, r = R - 1.5 * Math.cos(12 * a); return [r * Math.cos(a), r * Math.sin(a)]; })], 100).refineToLength(1.5).getMesh();
    const tree = new TriTree(Float32Array.from(g.vertProperties), Uint32Array.from(g.triVerts)), hollow = (deg: number, z: number): Vec3 => on(deg, z).map((v, k) => (k < 2 ? (v * (R - 1.5)) / R : v)) as Vec3;
    for (const [a, b] of [[0, 30], [0, 60], [-30, 30]] as const) expect(climbsOver(tree, hollow(a, 50), hollow(b, 50), out(on(a, 0)), out(on(b, 0)), S), `${a} to ${b}`).toBeNull();
    expect(climbsOver(tree, hollow(0, 50), hollow(30, 50), out(on(0, 0)), out(on(30, 0)), { ...S, stepShare: { one: 0, both: 0 } })).not.toBeNull();
  });
  it('cuts the post behind the arm, and the arm stays whole on the side with more of it', () => {
    for (const z of [40, 75]) {
      const { mesh, front } = postWithArm(20), near = neighboursOf(mesh.indices, mesh.positions.length / 3), tree = new TriTree(mesh.positions, mesh.indices), skin = seamSkin(mesh, SEAM_SIZES), points = dots(z), [a, b] = [points.at(-1)!, points[0]!];
      const over = climbsOver(tree, a, b, out(a), out(b), S)!, line = [...seamThrough(skin, points, false, { ...SEAM_SIZES, groove: 0 }).points, ...over.shown.slice(1, -1)], by = line.map((_, i) => (i < line.length - over.shown.length + 1 ? null : { mm: S.reachShare * 17, out: over.out[i - (line.length - over.shown.length + 1)]! })), side = sideBehind(mesh, near, line, by, front, S, LINES)!;
      const cut = cutObject(engine, mesh, side.on, undefined, null, true), high = (m: { positions: Float32Array }, k: number, s: 1 | -1): number => s * Math.max(...Array.from(m.positions).filter((_, i) => i % 3 === k).map((v) => s * v));
      expect(cut.parts).toHaveLength(2);
      const armed = cut.parts.find((p) => high(p.mesh, 1, -1) < -R - 5)!, bare = cut.parts.find((p) => p !== armed)!;
      for (const p of cut.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
      expect(armed.volumeMm3 + bare.volumeMm3).toBeCloseTo(volume(mesh), -1);
      // The arm goes up at 40 mm and down at 75 mm, all of it.
      expect(high(armed.mesh, 2, z === 40 ? -1 : 1)).toBeCloseTo(z === 40 ? 15 : 93, 0);
      // The other part has none of it, and ends at the line.
      expect(high(bare.mesh, 1, -1)).toBeGreaterThan(-R - 0.5);
      expect(Math.abs(high(bare.mesh, 2, z === 40 ? 1 : -1) - z)).toBeLessThan(1.5);
    }
  }, 60_000);
  it('goes behind an arm that lies on the folds of a skirt, and touches only the tops of them', () => {
    const deep = (a: number): number => R - 1.5 * Math.cos(12 * a), M = engine.Manifold, ball = (z: number) => M.sphere(8, 48).translate([0, -R - 7.5, z]);
    const skirt = M.extrude([Array.from({ length: 360 }, (_, i): [number, number] => { const a = ((i + 15) * Math.PI) / 180, r = deep(a); return [r * Math.cos(a), r * Math.sin(a)]; })], 100), g = M.union([skirt, M.hull([ball(20), ball(80)])]).refineToLength(1.5).getMesh();
    const mesh = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), { positions: p, indices: x } = mesh;
    const front = Uint8Array.from({ length: x.length / 3 }, (_, t) => { const [u, v] = [0, 1].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as [number, number]; return Math.hypot(u, v) > deep(Math.atan2(v, u)) + 0.05 ? 1 : 0; });
    const near = neighboursOf(x, p.length / 3), tree = new TriTree(p, x), at = (deg: number): Vec3 => { const a = ((deg - 90) * Math.PI) / 180, r = deep(a); return [r * Math.cos(a), r * Math.sin(a), 55]; }, [a, b] = [at(-45), at(45)];
    const over = climbsOver(tree, a, b, out(a), out(b), S)!, own = Array.from({ length: 541 }, (_, i) => at(45 + i / 2)), line = [...own, ...over.shown.slice(1, -1)], long = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const side = sideBehind(mesh, near, line, line.map((_, i) => (i < 540 ? null : { mm: S.reachShare * long, out: over.out[i - 540]! })), front, S, LINES)!;
    // All of the arm goes with the lower part, which it is joined to more; all else is parted at the line.
    let wrong = 0;
    for (let t = 0; t < front.length; t++) { const z = (p[3 * x[3 * t]! + 2]! + p[3 * x[3 * t + 1]! + 2]! + p[3 * x[3 * t + 2]! + 2]!) / 3, low = side.on[t] === side.on[front.indexOf(1)]; if (front[t] ? !low : Math.abs(z - 55) > 1.5 && low !== z < 55) wrong++; }
    expect(wrong).toBe(0);
    expect(side.on.reduce((n, v, t) => n + (front[t] ? v : 0), 0)).toBe(side.frontIn ? front.reduce((n, v) => n + v, 0) : 0);
  });
  it('says so when the line does not go all the way round', () => {
    const { mesh, front } = postWithArm(20), near = neighboursOf(mesh.indices, mesh.positions.length / 3);
    const half = Array.from({ length: 41 }, (_, i) => on(25 + 3 * i, 50));
    expect(sideBehind(mesh, near, half, [], front, S, LINES)).toBeNull();
    expect(sideBehind(mesh, near, half, [], new Uint8Array(front.length), S, LINES)).toBeNull();
  });
});
