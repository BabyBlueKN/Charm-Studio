import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, cutObject, inRegion, joinsOf, loadEngine, regionsAt, regionTree, type Engine, type ObjectPart, type TriMesh } from '../src/index';
import { triangleArea } from '../src/topology';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const join = (...l: TriMesh[]): TriMesh => {
  const positions: number[] = [], indices: number[] = [];
  for (const m of l) {
    const at = positions.length / 3;
    positions.push(...m.positions);
    indices.push(...Array.from(m.indices, (i) => i + at));
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
};
const moved = (m: TriMesh, by: [number, number, number]): TriMesh => ({ positions: m.positions.map((v, i) => v + by[i % 3]!), indices: m.indices });
const turned = (m: TriMesh): TriMesh => ({ positions: m.positions, indices: m.indices.map((_, i) => m.indices[i - (i % 3) + [0, 2, 1][i % 3]!]!) });
/** A ball of radius 12 on one of 50, as one closed surface. */
function ballOnBall(): TriMesh {
  const m = sphere(1, 70), p = m.positions;
  for (let i = 0; i < p.length; i += 3) {
    const to = p[i + 2]!, inside = 55 * 55 * (to * to - 1) + 144, far = inside > 0 && to > 0 ? Math.max(50, 55 * to + Math.sqrt(inside)) : 50;
    for (let k = 0; k < 3; k++) p[i + k]! *= far;
  }
  return connect(m);
}
const meshOf = (s: ReturnType<Engine['Manifold']['cube']>): TriMesh => {
  const q = s.refineToLength(1.5).getMesh();
  return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
};
const pick = (m: TriMesh, yes: (c: [number, number, number]) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) =>
  Number(yes([0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as [number, number, number])));
/** Area of the skin on a part that was chosen (1) or not (0). */
const skin = ({ mesh }: ObjectPart, chosen: Uint8Array, kind: number): number => mesh.source.reduce((s, from, t) => s + (from >= 0 && chosen[from] === kind ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0);
const sum = (r: { parts: { volumeMm3: number }[] }): number => r.parts.reduce((s, p) => s + p.volumeMm3, 0);

describe('cutObject', () => {
  it('takes a ball off a ball, and the cut reaches the skin only at the edge between them', () => {
    const m = ballOnBall(), chosen = pick(m, (c) => Math.hypot(...c) > 50.05), r = cutObject(engine, m, chosen);
    expect(r.gates.failed).toEqual([]);
    expect(r.parts.map((p) => p.chosen)).toEqual([true, false]);
    // Between a cut straight across where they meet and the whole small ball.
    expect(r.parts[0]!.volumeMm3).toBeGreaterThan(4000);
    expect(r.parts[0]!.volumeMm3).toBeLessThan(7240);
    // The skin of the part is what was chosen, but for the triangles at the edge.
    expect(skin(r.parts[0]!, chosen, 0) / skin(r.parts[0]!, chosen, 1)).toBeLessThan(0.06);
    expect(skin(r.parts[1]!, chosen, 1) / skin(r.parts[0]!, chosen, 1)).toBeLessThan(0.06);
  });
  it('takes out something painted on, and several places at once', () => {
    const m = connect(sphere(50, 80)), r = cutObject(engine, m, pick(m, (c) => Math.abs(c[2]) > 42));
    expect(r.gates.failed).toEqual([]);
    expect(r.parts.map((p) => p.chosen)).toEqual([true, true, false]);
    expect(Math.abs(r.parts[0]!.volumeMm3 / r.parts[1]!.volumeMm3 - 1)).toBeLessThan(0.1);
  });
  it('takes a straight block along behind an object, with room around it', () => {
    const m = ballOnBall(), chosen = pick(m, (c) => Math.hypot(...c) > 50.05), flat = cutObject(engine, m, chosen), r = cutObject(engine, m, chosen, undefined, { depthMm: 10, gapMm: 0.2 }), tight = cutObject(engine, m, chosen, undefined, { depthMm: 10, gapMm: 0 });
    expect(r.parts.map((p) => p.chosen)).toEqual([true, false]);
    expect(r.blocked).toBe(false);
    for (const p of r.parts) expect(checkMesh(engine, p.mesh).issues).toEqual([]);
    // It ends flat, the gap short of 10 mm below its edge, and the skin is the same as before.
    const low = (p: ObjectPart): number => p.mesh.positions.reduce((a, v, i) => (i % 3 === 2 ? Math.min(a, v) : a), Infinity), rim = low(flat.parts[0]!);
    expect(low(r.parts[0]!)).toBeGreaterThan(rim - 9.9);
    expect(low(r.parts[0]!)).toBeLessThan(rim - 9.5);
    expect(skin(r.parts[0]!, chosen, 1)).toBeCloseTo(skin(flat.parts[0]!, chosen, 1), 0);
    // Nothing is lost without a gap. With one, the room is missing, and the hole is the same.
    expect(sum(tight)).toBeCloseTo(sum(flat), 0);
    expect(sum(r)).toBeLessThan(sum(tight) - 50);
    expect(r.parts[1]!.volumeMm3).toBeCloseTo(tight.parts[1]!.volumeMm3, 0);
    // Still known as one joint.
    expect(joinsOf(r.parts.map((p) => p.mesh as never)).map((j) => j.parts)).toEqual([[0, 1]]);
    // The object does not run into the rest, where it is and on the way out.
    const solid = (p: ObjectPart) => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: p.mesh.positions, triVerts: p.mesh.indices }));
    const [a, b] = r.parts.map(solid);
    for (const up of [0, 0.5, 3, 8, 15]) expect(a!.translate([0, 0, up]).intersect(b!).volume()).toBeLessThan(0.5);
  });
  it('says how deep it can go when that would come out on the other side', () => {
    const m = ballOnBall(), chosen = pick(m, (c) => Math.hypot(...c) > 50.05);
    expect(() => cutObject(engine, m, chosen, undefined, { depthMm: 120, gapMm: 0.15 })).toThrow(/Here it can be 9\d(\.5)? mm at most/);
    // Two cuts towards the middle of a ball would meet there.
    const ball = connect(sphere(50, 80));
    expect(() => cutObject(engine, ball, pick(ball, (c) => c[2] > 42 || c[0] > 42), undefined, { depthMm: 45, gapMm: 0.15 })).toThrow('would meet');
  });
  it('gives the same parts every time', () => {
    const m = ballOnBall(), chosen = pick(m, (c) => Math.hypot(...c) > 50.05), [a, b] = [cutObject(engine, m, chosen), cutObject(engine, m, chosen)];
    expect(a.parts.map((p) => [...p.mesh.positions])).toEqual(b.parts.map((p) => [...p.mesh.positions]));
  });
  it('keeps a hollow space in the part around it, and loose bodies whole', () => {
    const m = connect(join(sphere(50, 60), turned(sphere(15, 24)), moved(sphere(8, 24), [80, 0, 0]))), r = cutObject(engine, m, pick(m, (c) => c[2] > 42 && c[0] < 60));
    expect(r.gates.failed).toEqual([]);
    expect(r.parts).toHaveLength(2);
    const before = cutObject(engine, m, pick(m, (c) => c[0] > 60));
    expect(before.parts[0]!.volumeMm3).toBeGreaterThan(2000);
    expect(before.parts[0]!.volumeMm3).toBeLessThan(2145);
    expect(sum(r)).toBeCloseTo(sum(before), 0);
  });
  it('splits off a small object chosen together with a large one', () => {
    const m = connect(sphere(50, 70)), r = cutObject(engine, m, pick(m, (c) => c[2] > 10 || c[2] < -47));
    expect(r.parts.map((p) => p.chosen)).toEqual([true, true, false]);
    expect(r.parts[1]!.volumeMm3).toBeGreaterThan(500);
  });
  it('leaves what comes loose as parts of their own, each in its place', () => {
    const { Manifold } = engine, arm = (way: number): ReturnType<typeof Manifold.cylinder> => Manifold.cylinder(60, 10, 10, 32).rotate([0, way * 90, 0]).translate([way * 30, 0, 0]);
    const m = meshOf(Manifold.union([Manifold.sphere(40, 48), arm(1), arm(-1)])), r = cutObject(engine, m, pick(m, (c) => Math.abs(c[0]) > 50 && Math.abs(c[0]) < 80));
    expect(r.parts.map((p) => p.chosen)).toEqual([true, true, false, false, false]);
    for (const { mesh } of r.parts.filter((_, i) => i !== 2)) {
      const x = mesh.positions.filter((_, i) => i % 3 === 0);
      expect(Math.sign(Math.min(...x))).toBe(Math.sign(Math.max(...x)));
    }
  });
  it('does not cut into an object beside a narrow gap', () => {
    const { Manifold } = engine, finger = Manifold.cube([10, 20, 40]);
    for (const gap of [0.1, 0.3, 0.6]) {
      const m = meshOf(Manifold.union([Manifold.cube([60, 20, 10]), finger.translate([0, 0, 5]), finger.translate([10 + gap, 0, 5])])), chosen = pick(m, (c) => c[2] > 14 && c[0] < 10 + gap / 2), r = cutObject(engine, m, chosen);
      expect(r.parts).toHaveLength(2);
      expect(skin(r.parts[1]!, chosen, 1) / skin(r.parts[0]!, chosen, 1)).toBeLessThan(0.02);
    }
  });
  it('cuts part of a loose body and part of another at once', () => {
    const m = connect(join(sphere(50, 50), moved(sphere(10, 30), [80, 0, 0]))), r = cutObject(engine, m, pick(m, (c) => (c[0] > 60 ? c[2] > 3 : c[2] > 0)));
    expect(r.parts.map((p) => p.chosen)).toEqual([true, true, false]);
  });
  it('leaves no splinters when the model has few, large triangles', () => {
    const m = connect(sphere(50, 12)), r = cutObject(engine, m, pick(m, (c) => c[2] > 46));
    expect(r.parts.map((p) => p.chosen)).toEqual([true, false]);
  });
  it('cuts blocks of any proportions', () => {
    const { Manifold } = engine;
    for (const [x, y, z] of [[30, 60, 60], [20, 60, 60], [30, 50, 50], [20, 80, 50], [60, 30, 60], [60, 60, 20]] as const) {
      const q = Manifold.union([Manifold.cube([x + 40, y + 40, 10]), Manifold.cube([x, y, z]).translate([20, 20, 9])]).refineToLength(2).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
      const r = cutObject(engine, m, pick(m, (c) => c[2] > 10.01));
      expect(r.parts).toHaveLength(2);
      expect(Math.abs(r.parts[0]!.volumeMm3 / (x * y * (z - 1)) - 1)).toBeLessThan(0.1);
    }
  }, 120_000);
  it('goes through the wall of a hollow model, and takes a hollow inside the object along', () => {
    const low = (p: ObjectPart): number => p.mesh.positions.reduce((v, z, i) => (i % 3 === 2 ? Math.max(v, z) : v), -Infinity);
    const thin = connect(join(sphere(50, 70), turned(sphere(48, 70)))), open = cutObject(engine, thin, pick(thin, (c) => c[2] > 20 && Math.hypot(...c) > 49));
    expect(open.parts.map((p) => p.chosen)).toEqual([true, false]);
    expect(low(open.parts[1]!)).toBeLessThan(25);
    const m = connect(join(sphere(50, 70), turned(moved(sphere(15, 24), [0, 0, 25])))), r = cutObject(engine, m, pick(m, (c) => c[2] > 0 && Math.hypot(...c) > 45));
    expect(r.parts).toHaveLength(2);
    expect(low(r.parts[1]!)).toBeLessThan(25);
    expect(r.gates.failed).toEqual([]);
  });
  it('can cut a very large model', () => {
    const m = connect(sphere(400, 40)), r = cutObject(engine, m, pick(m, (c) => c[2] > 0));
    expect(r.parts).toHaveLength(2);
  }, 120_000);
  it('a loose body stands out as a whole', () => {
    const m = connect(join(sphere(50, 60), moved(sphere(10, 30), [80, 0, 0]))), tree = regionTree(m), on = pick(m, (c) => c[0] > 60), { regions, best } = regionsAt(tree, on.lastIndexOf(1));
    expect([...inRegion(tree, regions[best]!)]).toEqual([...on]);
  });
  it('says so when nothing or everything is chosen', () => {
    const m = connect(sphere(50, 20));
    expect(() => cutObject(engine, m, new Uint8Array(m.indices.length / 3))).toThrow('Choose something');
    expect(() => cutObject(engine, m, new Uint8Array(m.indices.length / 3).fill(1))).toThrow('Everything is chosen');
  });
});

it('cuts a colour out although a speck of it lies far away on the rest, as on a painted model', () => {
  const m = connect(ballOnBall()), mid = (t: number): number[] => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0));
  const on = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(mid(t)[2]! > 51));
  // One painted triangle at the bottom of the large ball: a speck far from the small ball, which no cut there can take along.
  let low = 0;
  for (let t = 0; t < on.length; t++) if (mid(t)[2]! < mid(low)[2]!) low = t;
  on[low] = 1;
  const { parts } = cutObject(engine, m, on);
  expect(parts.map((p) => p.chosen).sort()).toEqual([false, true]);
  for (const p of parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
});
