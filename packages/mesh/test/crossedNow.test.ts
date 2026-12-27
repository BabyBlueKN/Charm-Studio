/** Which crossings a brush may leave: those that were there, between the same two pieces of skin, and none in exchange for one of them. */
import { expect, it } from 'vitest';
import { crossesNow } from '../src/crossedNow';
import { TriTree } from '../src/tree';
import type { Vec3 } from '../src/types';

/** A long flat triangle, and three small ones standing on it: one goes through it, one at its other end is above it, one beside the first. */
const flat = [-10, -3, 0, 10, -3, 0, 0, 6, 0], small = (x: number, z: number): number[] => [x, -1, z + 1, x + 1, -1, z + 1, x + 0.5, -1, z - 1];
const rest = Float32Array.from([...flat, ...small(-5, 0), ...small(5, 2)]), indices = Uint32Array.from({ length: 9 }, (_, i) => i), each = Uint32Array.from(indices);
/** `lift`: how far each of the two small ones goes up. */
function after(lift: [number, number]): boolean {
  const positions = rest.slice(), was = new Map<number, Vec3>(), moved = new Set<number>();
  lift.forEach((by, i) => { if (by) { moved.add(i + 1); for (let v = 3 * i + 3; v < 3 * i + 6; v++) { was.set(v, [rest[3 * v]!, rest[3 * v + 1]!, rest[3 * v + 2]!]); positions[3 * v + 2]! += by; } } });
  return crossesNow({ positions, indices, was, moved, tree: new TriTree(rest, indices), net: { start: each, end: each.map((v) => v + 1), at: each }, leastMm: 1e-5 });
}

it('one that was there may stay, change or go', () => {
  expect(after([0.3, 0])).toBe(false);
  expect(after([3, 0])).toBe(false);
  expect(after([0, 1])).toBe(false);
});
it('a new one is refused, also at a triangle that was crossed before and when the old one goes at the same time', () => {
  expect(after([0, -2])).toBe(true);
  expect(after([3, -2])).toBe(true);
});
