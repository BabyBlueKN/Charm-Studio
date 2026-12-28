/** The quick preview of a plan, on a ball: every triangle in one piece, neighbours that meet, and edges that are awkward to close. */
import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, neighboursOf, type TriMesh, type Vec3 } from '../src/index';
import { closeLoop, evenPlan, leastSkin, piecesTouched, planLoops, planPieces, type PlanPiece } from '../src/planPieces';
import { sphere } from './shapes';

const SIZES = splitterDefaults.planPieces, R = 20, ball = connect(sphere(R, 60)), n = ball.indices.length / 3, mesh = { ...ball, source: Int32Array.from({ length: n }, (_, t) => t) };
const beside = neighboursOf(ball.indices, ball.positions.length / 3);
const middle = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as Vec3;
const owners = (of: (c: Vec3) => number): Int32Array => Int32Array.from({ length: n }, (_, t) => of(middle(ball, t)));
/** Sides without a triangle beyond them. */
const openSides = (m: TriMesh): number => Array.from(neighboursOf(m.indices, m.positions.length / 3)).filter((v) => v < 0).length;
const volume = (m: TriMesh): number => { let v = 0; const { positions: p, indices: x } = m; for (let t = 0; t < x.length; t += 3) { const [a, b, c] = [x[t]!, x[t + 1]!, x[t + 2]!].map((i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]) as [Vec3, Vec3, Vec3]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
const cap = owners((c) => (c[2] > 12 ? 0 : -1));
const by = (list: PlanPiece[], part: number): PlanPiece => list.find((p) => p.part === part)!;

describe('the pieces of a plan', () => {
  it('has every triangle in exactly one piece, with its own colour, and closes them', () => {
    const list = planPieces(mesh, beside, cap, SIZES), from = list.flatMap((p) => Array.from(p.mesh.source).filter((s) => s >= 0));
    expect(list.map((p) => p.part)).toEqual([-1, 0]);
    expect(from.sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, t) => t));
    for (const p of list) { expect(p.open).toBe(0); expect(openSides(p.mesh)).toBe(0); expect(volume(p.mesh)).toBeGreaterThan(0); }
    // One skin seen from both sides: together they are the ball again.
    expect(volume(list[0]!.mesh) + volume(list[1]!.mesh)).toBeCloseTo(volume({ positions: evenPlan(mesh, beside, cap, SIZES), indices: mesh.indices }), 1);
    expect(by(list, 0).out![2]).toBeGreaterThan(0.95);
    expect(by(list, -1).out![2]).toBeLessThan(-0.95);
  });
  it('gives both sides of an edge the same points', () => {
    const list = planPieces(mesh, beside, cap, SIZES), points = list.map(({ mesh: m }) => new Set(Array.from({ length: m.positions.length / 3 }, (_, i) => Array.from(m.positions.subarray(3 * i, 3 * i + 3)).join())));
    const both = [...points[0]!].filter((q) => points[1]!.has(q)).length, edge = planLoops(mesh, beside, cap).get(0)!.loops[0]!.length;
    expect(both).toBeGreaterThanOrEqual(edge);
  });
  it('evens a ragged line out, moves nothing far, and turns no triangle over', () => {
    // As fine as a real figure. Its points lie in rows, so a line that jumps between two rows is ragged.
    const fine = connect(sphere(R, 260)), many = fine.indices.length / 3, near = neighboursOf(fine.indices, fine.positions.length / 3), q = fine.positions, x = fine.indices;
    const jumps = Int32Array.from({ length: many }, (_, t) => { const c = middle(fine, t); return c[2] > 12 + 0.25 * Math.sin(97 * Math.atan2(c[1], c[0])) ? 0 : -1; }), line = planLoops(fine, near, jumps).get(0)!.loops[0]!, p = evenPlan(fine, near, jumps, SIZES);
    const rough = (at: Float32Array): number => line.reduce((s, v, i) => { const a = line.at(i - 1)!, b = line[(i + 1) % line.length]!; return s + Math.hypot(...[0, 1, 2].map((k) => at[3 * v + k]! - (at[3 * a + k]! + at[3 * b + k]!) / 2)); }, 0);
    expect(rough(p)).toBeLessThan(0.5 * rough(q));
    let far = 0, turned = 0;
    for (let i = 0; i < p.length; i += 3) far = Math.max(far, Math.hypot(p[i]! - q[i]!, p[i + 1]! - q[i + 1]!, p[i + 2]! - q[i + 2]!));
    const face = (at: Float32Array, t: number): Vec3 => { const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => at[3 * x[3 * t + k]! + d]!)) as [Vec3, Vec3, Vec3], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!); return [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!]; };
    for (let t = 0; t < many; t++) { const a = face(q, t), b = face(p, t); if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0) turned++; }
    expect(far).toBeGreaterThan(0.05);
    expect(far).toBeLessThanOrEqual(SIZES.mostMm + 1e-4);
    expect(turned).toBe(0);
  });
  it('closes a ring at both its edges, and a plan of one piece needs nothing', () => {
    const ring = planPieces(mesh, beside, owners((c) => (Math.abs(c[2]) < 6 ? 0 : -1)), SIZES), one = by(ring, 0);
    expect(planLoops(mesh, beside, owners((c) => (Math.abs(c[2]) < 6 ? 0 : -1))).get(0)!.loops).toHaveLength(2);
    expect(openSides(one.mesh)).toBe(0);
    expect(one.out).toBeNull();
    const [whole] = planPieces(mesh, beside, new Int32Array(n).fill(-1), SIZES);
    expect(whole!.mesh.indices).toHaveLength(3 * n);
  });
  it('closes parts that meet in one point, and three that meet', () => {
    const quarters = planPieces(mesh, beside, owners((c) => (c[0] > 0 === c[1] > 0 ? 0 : -1)), SIZES), three = planPieces(mesh, beside, owners((c) => (c[2] > 5 ? 0 : c[0] > 0 ? 1 : -1)), SIZES);
    for (const p of [...quarters, ...three]) { expect(p.open).toBe(0); expect(openSides(p.mesh)).toBe(0); }
  });
  it('leaves an edge open that ends where the model is open', () => {
    // A bowl: nothing above the cut, and a part that reaches its rim.
    const kept = Array.from({ length: n }, (_, t) => t).filter((t) => middle(ball, t)[2] < 5), bowl = connect({ positions: ball.positions, indices: Uint32Array.from(kept.flatMap((t) => [...ball.indices.subarray(3 * t, 3 * t + 3)])) }), many = bowl.indices.length / 3;
    const near = neighboursOf(bowl.indices, bowl.positions.length / 3), owner = Int32Array.from({ length: many }, (_, t) => (middle(bowl, t)[0] > 0 ? 0 : -1)), list = planPieces({ ...bowl, source: Int32Array.from({ length: many }, (_, t) => t) }, near, owner, SIZES);
    expect(by(list, 0).open).toBeGreaterThan(0);
    expect(list.reduce((s, p) => s + p.mesh.source.filter((v) => v >= 0).length, 0)).toBe(many);
  });
  it('makes only the pieces asked for, just as in all of them', () => {
    const all = planPieces(mesh, beside, cap, SIZES), one = planPieces(mesh, beside, cap, SIZES, new Set([0]));
    expect(one).toHaveLength(1);
    expect(one[0]!.mesh.source.filter((v) => v >= 0).join()).toBe(by(all, 0).mesh.source.filter((v) => v >= 0).join());
    expect(volume(one[0]!.mesh)).toBeCloseTo(volume(by(all, 0).mesh), 3);
  });
});

describe('a closing skin', () => {
  it('fills a bent, a hollow and a very long edge without a gap', () => {
    const round = (many: number, of: (a: number) => Vec3): Vec3[] => Array.from({ length: many }, (_, i) => of((2 * Math.PI * i) / many));
    for (const loop of [round(40, (a) => [10 * Math.cos(a), 10 * Math.sin(a), 4 * Math.cos(2 * a)]), round(50, (a) => { const r = 6 + 5 * Math.cos(3 * a); return [r * Math.cos(a), r * Math.sin(a), 0]; }), round(1500, (a) => [30 * Math.cos(a), 30 * Math.sin(a), Math.sin(9 * a)]), round(3, (a) => [Math.cos(a), Math.sin(a), 0])]) {
      const { triangles, more } = closeLoop(loop, SIZES), points = [...loop, ...more];
      expect(openSides({ positions: Float32Array.from(points.flat()), indices: Uint32Array.from(triangles.flat()) })).toBe(loop.length);
    }
  });
  it('takes the least skin of a hollow edge: it stays inside', () => {
    const l: Vec3[] = [[0, 0, 0], [10, 0, 0], [10, 2, 0], [2, 2, 0], [2, 10, 0], [0, 10, 0]], area = leastSkin(l).reduce((s, [a, b, c]) => s + Math.abs((l[b]![0] - l[a]![0]) * (l[c]![1] - l[a]![1]) - (l[b]![1] - l[a]![1]) * (l[c]![0] - l[a]![0])) / 2, 0);
    expect(area).toBeCloseTo(36);
  });
});

it('knows which pieces a correction touches', () => {
  const three = (up: number): Int32Array => owners((c) => (c[2] > up ? 0 : c[2] < -12 ? 1 : -1));
  expect([...piecesTouched(mesh, three(12), three(10))].sort()).toEqual([-1, 0]);
  expect(piecesTouched(mesh, three(12), three(12)).size).toBe(0);
});
