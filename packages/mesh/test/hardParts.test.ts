/** Which parts of a plan would catch, told from the plan alone: an end and a whole slice come off, a clasp with three claws does not. */
import { describe, expect, it } from 'vitest';
import { HardParts, type TriMesh } from '../src/index';

/** A round thing: rings of points up the axis, `at` giving how far out and how high, closed at both ends. */
function turned(at: readonly (readonly [number, number])[], round = 48): TriMesh {
  const p: number[] = [], x: number[] = [];
  for (const [r, z] of at) for (let k = 0; k < round; k++) p.push(r * Math.cos((2 * Math.PI * k) / round), r * Math.sin((2 * Math.PI * k) / round), z);
  for (let i = 0; i + 1 < at.length; i++) for (let k = 0; k < round; k++) { const a = i * round + k, b = i * round + ((k + 1) % round); x.push(a, b, a + round, b, b + round, a + round); }
  const low = p.length / 3, high = low + 1, top = (at.length - 1) * round;
  p.push(0, 0, at[0]![1], 0, 0, at.at(-1)![1]);
  for (let k = 0; k < round; k++) x.push(low, (k + 1) % round, k, high, top + k, top + ((k + 1) % round));
  return { positions: Float32Array.from(p), indices: Uint32Array.from(x) };
}
const column = Array.from({ length: 61 }, (_, i) => [10, i] as const), sizes = { ways: 80, triangles: 40000, cell: 0.025 };
/** Whose each triangle is: -1 or the part `of` says for the height of its middle. */
const owners = (m: TriMesh, of: (z: number, way: number) => number): Int32Array => Int32Array.from({ length: m.indices.length / 3 }, (_, t) => { const q = [0, 1, 2].map((k) => 3 * m.indices[3 * t + k]!), mid = (e: number) => q.reduce((a, i) => a + m.positions[i + e]!, 0) / 3; return of(mid(2), Math.atan2(mid(1), mid(0))); });

describe('parts that catch', () => {
  it('tells a clasp round a column from an end and a slice of it that come off', () => {
    const m = turned(column), hard = new HardParts(m, sizes), claw = (way: number): boolean => Math.cos(3 * way) > 0;
    const [end, slice, clasp] = hard.catches(owners(m, (z, way) => (z > 50 ? 0 : z > 35 && z < 45 ? 1 : z > 15 && z < 30 && claw(way) ? 2 : -1)), 3);
    expect(end!).toBeLessThan(0.05);
    expect(slice!).toBeLessThan(0.08);
    // Whichever way it is pulled, a claw is behind something.
    expect(clasp!).toBeGreaterThan(0.1);
    expect(clasp!).toBeGreaterThan(3 * end!);
  });
  it('says nothing of a part without skin, and the same however often it is asked', () => {
    const m = turned(column), hard = new HardParts(m, sizes), owner = owners(m, (z) => (z > 45 ? 1 : -1)), first = hard.catches(owner, 2);
    expect(first[0]).toBeNull();
    expect(hard.catches(owner, 2)).toEqual(first);
    expect(new HardParts(m, sizes).catches(owner, 2)).toEqual(first);
  });
  it('says the same of a larger print of the model', () => {
    const m = turned(column), owner = owners(m, (z, way) => (z > 15 && z < 30 && Math.cos(3 * way) > 0 ? 0 : -1)), large = { positions: m.positions.map((v) => 2 * v), indices: m.indices };
    expect(new HardParts(large, sizes).catches(owner, 1)[0]!).toBeCloseTo(new HardParts(m, sizes).catches(owner, 1)[0]!, 5);
  });
  it('looks at an even choice of a large model and finds about the same', () => {
    const m = turned(column), owner = owners(m, (z) => (z > 20 && z < 30 ? 0 : -1)), all = new HardParts(m, sizes).catches(owner, 1)[0]!, some = new HardParts(m, { ...sizes, triangles: m.indices.length / 9, cell: 0.05 }).catches(owner, 1)[0]!;
    expect(Math.abs(some - all)).toBeLessThan(0.15);
  });
});
