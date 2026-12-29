import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { bendAcross, checkMesh, climbsOver, connect, cutObject, insideLine, loadEngine, neighboursOf, sideBehind, TriTree, volume, type Engine, type Vec3 } from '../src';
import { SEAM_SIZES, seamSkin, seamThrough } from '../src/seam';

const S = splitterDefaults.goesBehind, R = 20, ARM = 5, AT = -22;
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
      const over = climbsOver(tree, a, b, out(a), out(b), S)!, line = [...seamThrough(skin, points, false, { ...SEAM_SIZES, groove: 0 }).points, ...over.skin.slice(1, -1)];
      const inside = insideLine(mesh, near, tree, line, null, splitterDefaults.planFix.line)!, side = sideBehind(mesh, near, inside, front, S)!;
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
  it('says so when a side falls to pieces', () => {
    const { mesh, front } = postWithArm(20), near = neighboursOf(mesh.indices, mesh.positions.length / 3), { positions: p, indices: x } = mesh;
    // Both ends of the post, with nothing between them.
    const ends = Uint8Array.from(front, (_, t) => { const z = (p[3 * x[3 * t]! + 2]! + p[3 * x[3 * t + 1]! + 2]! + p[3 * x[3 * t + 2]! + 2]!) / 3; return z < 10 || z > 94 ? 1 : 0; });
    expect(sideBehind(mesh, near, ends, front, S)).toBeNull();
  });
});
