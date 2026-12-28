/** Which order parts come off in, thought through without cutting: a lock before a face, and a top between two arms. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { cleanerOrder, connect, frontAndBack, leftOver, loadEngine, neighboursOf, pullOrders, skinAstray, triangleArea, type Engine, type TriMesh, type Vec3 } from '../src';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const sizes = D.pullOrder, pull = { ...D.pull, ...D.loosePull, pegGapMm: D.pegs.gapMm };
const boxes = (list: readonly (readonly [Vec3, Vec3])[]): TriMesh => { const { Manifold: M } = engine, q = M.union(list.map(([a, b]) => M.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]]).translate(a))).refineToLength(0.8).getMesh(); return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); };
const pick = (m: TriMesh, yes: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes([0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as Vec3)));
const area = (m: TriMesh, on: Uint8Array): number => on.reduce((s, v, t) => s + (v ? triangleArea(m.positions, m.indices, t) : 0), 0);
const none = (m: TriMesh): Uint8Array => new Uint8Array(m.indices.length / 3);

describe('skin on the wrong part', () => {
  it('is none where nothing is in the way, and what lies behind something where it is', () => {
    // A lid on a block, and a shelf of the block over half the lid.
    const open = boxes([[[-10, -10, -10], [10, 10, 0]], [[-10, -10, 0], [10, 10, 4]]]), lid = pick(open, (c) => c[2] > 0.01);
    expect(skinAstray(open, neighboursOf(open.indices, open.positions.length / 3), lid, none(open), [0, 0, 1], sizes).farMm2).toBeLessThan(1);
    const m = boxes([[[-10, -10, -10], [10, 10, 0]], [[-10, -10, 0], [10, 6, 4]], [[-10, 8, -1], [10, 10, 8]], [[-10, 0, 6], [10, 9, 8]]]), on = pick(m, (c) => c[2] > 0.01 && c[2] < 4.01 && c[1] < 6.01), near = neighboursOf(m.indices, m.positions.length / 3);
    const up = skinAstray(m, near, on, none(m), [0, 0, 1], sizes), side = skinAstray(m, near, on, none(m), [0, -1, 0], sizes);
    // 6 mm of the 20 mm wide top lie under the shelf.
    expect(up.farMm2).toBeGreaterThan(90);
    expect(up.farMm2).toBeLessThanOrEqual(up.mm2);
    expect(side.farMm2).toBeLessThan(5);
    // What nobody sees does not count, but is told.
    expect(skinAstray(m, near, on, none(m), [0, 0, 1], sizes, none(m))).toEqual({ mm2: up.mm2, farMm2: 0 });
    // With the shelf off, up is as good.
    expect(skinAstray(m, near, on, pick(m, (c) => c[1] > 6.01 || c[2] > 4.01), [0, 0, 1], sizes).farMm2).toBeLessThan(5);
  });
});

it('the order that leaves less is found, and taken only when it is clearly better', () => {
  // A face between walls and a roof, on a floor, with a lock that hangs down 2 mm in front of its upper half. The hood goes first.
  const m = boxes([[[-10, -16, -4], [10, 9, 0]], [[-7, -4, 0], [7, 6, 12]], [[-9, -4, 0], [-7, 8, 12]], [[7, -4, 0], [9, 8, 12]], [[-9, 6, 0], [9, 8, 12]], [[-9, -8, 12], [9, 8, 14]], [[-9, -8, 5], [9, -6, 12]]]);
  const face = pick(m, (c) => c[2] > 0.01 && c[2] < 11.99 && Math.abs(c[0]) < 7 && Math.abs(c[1] + 4) < 0.01), hood = pick(m, (c) => c[2] > 0.01 && !(c[2] < 11.99 && Math.abs(c[0]) < 7 && Math.abs(c[1] + 4) < 0.01)), sum = pullOrders(m, neighboursOf(m.indices, m.positions.length / 3), none(m), pull, sizes);
  const [first, last] = [sum([hood, face]), sum([face, hood])];
  expect(last - first).toBeGreaterThan(sizes.gainMm2);
  expect(cleanerOrder([last, first], sizes)).toBe(1);
  expect(cleanerOrder([20, 5], sizes)).toBe(1);
  expect(cleanerOrder([5, 20], sizes)).toBe(0);
  expect(cleanerOrder([20, 18], sizes)).toBe(0);
  expect(cleanerOrder([3, 0.5], sizes)).toBe(0);
});

it('skin that a cut left on the wrong part is found by where it lies on the file, seen, and off the line', () => {
  const ball = connect(sphere(10, 40)), n = ball.indices.length / 3, mesh = { ...ball, source: Int32Array.from({ length: n }, (_, t) => t) }, all = new Uint8Array(n).fill(1);
  const above = (z: number): Uint8Array => pick(ball, (c) => c[2]! > z), on = above(0), least = { nearMm: 0.2, enough: 10 };
  // Cut lower than it was chosen: a band of the rest came off with it.
  const cutAt = (z: number) => [1, 0].map((side) => { const ts = [...above(z)].flatMap((v, t) => (v === side ? [t] : [])); return { chosen: side === 1, mesh: { positions: ball.positions, indices: Uint32Array.from(ts.flatMap((t) => [0, 1, 2].map((k) => ball.indices[3 * t + k]!))), source: Int32Array.from(ts) } }; });
  const band = area(ball, on.map((v, t) => Number(above(-4)[t] !== v)));
  expect(leftOver(mesh, on, cutAt(-4), least, () => all)).toBeCloseTo(band, 3);
  expect(leftOver(mesh, on, cutAt(4), least, () => all)).toBeGreaterThan(200); // the same the other way round
  expect(leftOver(mesh, on, cutAt(0), least, () => all)).toBe(0);
  // What nobody sees does not count, and is not looked for where it is too little anyway.
  expect(leftOver(mesh, on, cutAt(-4), least, () => new Uint8Array(n))).toBe(0);
  expect(leftOver(mesh, on, cutAt(-4), { ...least, nearMm: 6 }, () => { throw new Error('not needed'); })).toBe(0);
});
it('a top between two arms is divided by an upright plane, where both halves come off', () => {
  // A trunk, and an arm at each side of its front half.
  const m = boxes([[[-12, -12, -6], [12, 12, 0]], [[-6, -5, 0], [6, 5, 14]], [[-9, -5, 0], [-6, 1, 14]], [[6, -5, 0], [9, 1, 14]]]), top = pick(m, (c) => c[2] > 0.01 && c[2] < 13.99 && Math.abs(c[0]) < 6.01), near = neighboursOf(m.indices, m.positions.length / 3), two = frontAndBack(m, near, top, none(m), [0, -1, 0], sizes)!;
  expect(two).not.toBeNull();
  // Together the top, nothing twice.
  expect(Array.from(top, (v, t) => two.front[t]! + two.back[t]! - v).every((v) => v === 0)).toBe(true);
  for (const half of [two.front, two.back]) expect(area(m, half)).toBeGreaterThanOrEqual(sizes.halfShare * area(m, top) - 1e-3);
  // The sides behind the arms go backward.
  expect(two.back.every((v, t) => !v || !pick(m, (c) => c[1] < -4.99)[t])).toBe(true);
  expect(skinAstray(m, near, two.back, none(m), [0, 1, 0], sizes).farMm2).toBeLessThan(1);
  expect(frontAndBack(m, near, top, none(m), [0, -1, 0], { ...sizes, halfShare: 0.6 })).toBeNull();
  // Nor is a half planned that the cut would refuse.
  expect(frontAndBack(m, near, top, none(m), [0, -1, 0], { ...sizes, halfWrong: -1 })).toBeNull();
}, 60_000);
