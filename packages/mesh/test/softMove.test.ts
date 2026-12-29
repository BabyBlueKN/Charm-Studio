import { beforeAll, describe, expect, it } from 'vitest';
import { brushArea, checkMesh, connect, loadEngine, neighboursOf, SoftMover, TriTree, type Engine, type TriMesh, type Vec3 } from '../src';

type Mesh = TriMesh & { source: Int32Array };
let engine: Engine, mesh: Mesh, near: Int32Array;
/** An arm, 4 mm thick and 30 long, that stands out of a block. */
beforeAll(async () => {
  engine = await loadEngine();
  const { cube, cylinder } = engine.Manifold, raw = cube([20, 20, 10], true).translate([0, 0, -5]).add(cylinder(31, 2, 2, 32).translate([0, 0, -1])).refineToLength(0.6).getMesh();
  mesh = connect({ positions: Float32Array.from(raw.vertProperties), indices: raw.triVerts });
  near = neighboursOf(mesh.indices, mesh.positions.length / 3);
});
const mid = (m: TriMesh, t: number, k: number): number => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0);
const arm = (): Uint8Array => Uint8Array.from({ length: mesh.indices.length / 3 }, (_, t) => Number(mid(mesh, t, 2) > 1e-4));

describe('an area moved with a soft edge', () => {
  it('goes along whole beyond the soft edge, less towards it, and all beside it stays to the last bit', () => {
    const m = new SoftMover(mesh, arm()), softMm = 10, offset: Vec3 = [3, 0, 1], p = m.moved({ softMm, offset }), seen = { whole: 0, part: 0, stays: 0 };
    for (let v = 0; v < p.length / 3; v++) {
      const [, , z] = [0, 1, 2].map((k) => mesh.positions[3 * v + k]!) as Vec3, by = [0, 1, 2].map((k) => p[3 * v + k]! - mesh.positions[3 * v + k]!) as Vec3;
      if (z <= 1e-6) { expect(by).toEqual([0, 0, 0]); seen.stays++; } else if (z >= softMm + 0.1) { expect(by[0]).toBeCloseTo(3, 4); expect(by[2]).toBeCloseTo(1, 4); seen.whole++; } else { expect(by[0]).toBeGreaterThan(0); expect(by[0]).toBeLessThanOrEqual(3.0001); seen.part++; }
    }
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(100);
    expect(checkMesh(engine, { positions: p, indices: mesh.indices })).toMatchObject({ ready: true, shells: 1, issues: [] });
    expect(m.furthestMm).toBeGreaterThan(29);
  });
  it('keeps a round arm round where it bends: all round it the points go equally far', () => {
    const m = new SoftMover(mesh, arm()), share = m.shares(12), rings = new Map<number, number[]>();
    m.points.forEach((v, i) => { const z = mesh.positions[3 * v + 2]!, r = Math.hypot(mesh.positions[3 * v]!, mesh.positions[3 * v + 1]!); if (z < 12 && r > 1.99) { const key = Math.round(z * 100); rings.set(key, [...(rings.get(key) ?? []), share[i]!]); } });
    const full = [...rings.values()].filter((l) => l.length >= 16);
    expect(full.length).toBeGreaterThan(5);
    for (const l of full) expect(Math.max(...l) - Math.min(...l)).toBeLessThan(0.01);
  });
  it('is nothing for nothing, and comes out the same each time', () => {
    const m = new SoftMover(mesh, arm());
    expect(m.moved({ softMm: 5, offset: [0, 0, 0] })).toEqual(mesh.positions);
    expect(new SoftMover(mesh, arm()).moved({ softMm: 5, offset: [1, 2, 3] })).toEqual(m.moved({ softMm: 5, offset: [1, 2, 3] }));
  });
  it('says when nothing, or everything, is chosen', () => {
    const count = mesh.indices.length / 3;
    expect(() => new SoftMover(mesh, new Uint8Array(count))).toThrow(/Choose what/);
    expect(() => new SoftMover(mesh, new Uint8Array(count).fill(1))).toThrow(/All of the model/);
    expect(() => new SoftMover(mesh, new Uint8Array(3))).toThrow(/another model/);
  });
  it('takes a second on more than a million triangles', () => {
    const n = 720, p = new Float32Array(3 * (n + 1) * (n + 1)), x = new Uint32Array(6 * n * n), on = new Uint8Array(2 * n * n);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) p.set([i * 0.2, j * 0.2, 0], 3 * (j * (n + 1) + i));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1, t = 2 * (j * n + i); x.set([a, a + 1, b, a + 1, b + 1, b], 3 * t); if (Math.hypot(i - n / 2, j - n / 2) < 150) on[t] = on[t + 1] = 1; }
    const sheet = { positions: p, indices: x }, beside = neighboursOf(x, p.length / 3), m = new SoftMover(sheet, on, beside), from = performance.now();
    m.moved({ softMm: 8, offset: [0, 0, 5] });
    // Each move of the pointer asks for this once.
    expect(performance.now() - from).toBeLessThan(1000);
    expect(x.length / 3).toBeGreaterThan(1_000_000);
  }, 60_000);
});

describe('an area under a brush', () => {
  it('is what lies within the brush and hangs together there', () => {
    // A block 0.5 mm beside the arm, joined to it only through the plate.
    const { cube } = engine.Manifold, raw = cube([20, 20, 4], true).translate([0, 0, -2]).add(cube([4, 4, 20], true).translate([-3, 0, 9.5])).add(cube([4, 4, 20], true).translate([1.5, 0, 9.5])).refineToLength(0.5).getMesh();
    const m = connect({ positions: Float32Array.from(raw.vertProperties), indices: raw.triVerts }), beside = neighboursOf(m.indices, m.positions.length / 3), tree = new TriTree(m.positions, m.indices);
    const [, triangle] = tree.near(3.5, 0, 12), on = brushArea(m, beside, tree, [{ triangle, at: [3.5, 0, 12] }], 4.5, new Uint8Array(m.indices.length / 3));
    const took = [...on.keys()].filter((t) => on[t]);
    expect(took.length).toBeGreaterThan(200);
    for (const t of took) { expect(Math.hypot(mid(m, t, 0) - 3.5, mid(m, t, 1), mid(m, t, 2) - 12)).toBeLessThanOrEqual(4.51); expect(mid(m, t, 0)).toBeGreaterThan(-0.6); }
  });
});
