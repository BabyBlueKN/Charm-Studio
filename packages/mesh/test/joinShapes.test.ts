/** Shapes added to an opened model or taken away from it, on bodies whose volumes are known. */
import { beforeAll, expect, it } from 'vitest';
import { checkMesh, joinShapes, loadEngine, volume, type Engine, type JoinShape } from '../src';
import { box, invert, sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const named = (m: { positions: Float32Array; indices: Uint32Array }, name: string, hole = false): JoinShape => ({ positions: m.positions, indices: m.indices, name, hole });
const ball = sphere(10, 48), model = named(ball, 'Ball'), block = named(box(8, 8, 30, -4, -4, 0), 'Box'), sound = (r: { positions: Float32Array; indices: Uint32Array }): void => { const h = checkMesh(engine, r); expect(h.ready).toBe(true); expect(h.issues).toEqual([]); };

it('joins, cuts out and keeps the overlap, and the volumes add up', () => {
  const a = volume(ball), b = volume(block), join = joinShapes(engine, [model, block], 'join'), cut = joinShapes(engine, [model, block], 'cut'), keep = joinShapes(engine, [model, block], 'keep');
  for (const r of [join, cut, keep]) { sound(r); expect(volume(r)).toBeCloseTo(r.volumeMm3, 2); }
  expect(cut.volumeMm3 + keep.volumeMm3).toBeCloseTo(a, 3);
  expect(join.volumeMm3 + keep.volumeMm3).toBeCloseTo(a + b, 3);
  // A hole among the chosen parts is cut out when they are joined.
  expect(joinShapes(engine, [model, { ...block, hole: true }], 'join').volumeMm3).toBeCloseTo(cut.volumeMm3, 6);
});
it('leaves the skin away from the join as it is, and knows of every triangle where it is from', () => {
  const r = joinShapes(engine, [model, block], 'cut'), key = (m: { positions: Float32Array; indices: Uint32Array }, t: number): string => [0, 1, 2].map((k) => [...m.positions.subarray(3 * m.indices[3 * t + k]!, 3 * m.indices[3 * t + k]! + 3)].join()).sort().join(' '), there = new Map(Array.from(r.shape, (_, t) => [key(r, t), t]));
  let same = 0;
  for (let t = 0; t < ball.indices.length / 3; t++) {
    if (![0, 1, 2].every((k) => ball.positions[3 * ball.indices[3 * t + k]! + 2]! < -1)) continue;
    const at = there.get(key(ball, t));
    expect(at).toBeDefined();
    expect([r.shape[at!], r.triangle[at!]]).toEqual([0, t]);
    same++;
  }
  expect(same).toBeGreaterThan(500);
  // The walls of the hole are the box: its points lie on it.
  let walls = 0;
  r.shape.forEach((s, t) => { if (s !== 1) return; walls++; for (let k = 0; k < 3; k++) { const v = 3 * r.indices[3 * t + k]!; expect(Math.max(Math.abs(r.positions[v]!), Math.abs(r.positions[v + 1]!))).toBeLessThan(4.0001); } });
  expect(walls).toBeGreaterThan(5);
});
it('says in words what cannot be done', () => {
  const far = named(box(5, 5, 5, 40, 0, 0), 'Far'), open = named({ positions: ball.positions, indices: ball.indices.slice(3) }, 'Open');
  expect(() => joinShapes(engine, [model, far], 'join')).toThrow('do not touch');
  expect(() => joinShapes(engine, [model, far], 'cut')).toThrow('nothing to cut out');
  expect(() => joinShapes(engine, [model, far], 'keep')).toThrow('do not overlap');
  expect(() => joinShapes(engine, [open, block], 'join')).toThrow('"Open" has holes');
  expect(() => joinShapes(engine, [named(box(2, 2, 2, -1, -1, -1), 'Small'), model], 'cut')).toThrow('Nothing would be left');
  expect(() => joinShapes(engine, [model], 'join')).toThrow('two parts');
  expect(() => joinShapes(engine, [{ ...model, hole: true }, { ...block, hole: true }], 'join')).toThrow('holes');
  // A model that is inside out holds less than nothing.
  expect(() => joinShapes(engine, [named(invert(ball), 'Turned'), block], 'join')).toThrow();
});
const both = (...all: { positions: Float32Array; indices: Uint32Array }[]): { positions: Float32Array; indices: Uint32Array } => {
  let n = 0;
  return { indices: Uint32Array.from(all.flatMap((m) => { const from = n; n += m.positions.length / 3; return [...m.indices].map((i) => i + from); })), positions: Float32Array.from(all.flatMap((m) => [...m.positions])) };
};
it('refuses a shape whose own pieces run into each other, and names it', () => {
  const twin = named(both(box(10, 10, 10), box(10, 10, 10, 6, 5, 4)), 'Twin'), small = named(box(4, 4, 4, -2, 1, 1), 'Small');
  expect(checkMesh(engine, twin).issues.map((i) => i.kind)).toContain('overlapping-shells');
  for (const way of ['join', 'cut', 'keep'] as const) expect(() => joinShapes(engine, [twin, small], way), way).toThrow('"Twin" already has pieces that run into each other');
  expect(() => joinShapes(engine, [named(box(10, 10, 10, 1, 1, 1), 'Block'), twin], 'cut')).toThrow('"Twin" already has pieces');
  // Pieces that stand apart, and one that is hollow, are as good as before.
  sound(joinShapes(engine, [named(both(box(10, 10, 10), box(10, 10, 10, 20, 0, 0)), 'Pair'), small], 'cut'));
  sound(joinShapes(engine, [named(both(box(10, 10, 10), invert(box(4, 4, 4, 5, 5, 5))), 'Hollow'), small], 'join'));
});
it('a surface that ran through itself before may stay so, away from the cut and across it', () => {
  // A long bar whose end was pushed back through its own side.
  const m = sphere(10, 24), positions = m.positions.slice();
  for (let v = 0; v < positions.length; v += 3) if (positions[v + 2]! > 9.5) positions[v + 2] = -14;
  const bent = named({ positions, indices: m.indices }, 'Bent'), before = checkMesh(engine, bent);
  expect(before.issues.map((i) => i.kind)).toEqual(['self-intersecting']);
  for (const tool of [named(box(6, 30, 3, 6, -15, -1), 'Side'), named(box(30, 30, 3, 0, -15, -11), 'Across')]) {
    const r = joinShapes(engine, [bent, tool], 'cut');
    expect(checkMesh(engine, r).ready).toBe(true);
  }
});
