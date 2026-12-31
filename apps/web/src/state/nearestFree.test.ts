import { expect, it } from 'vitest';
import type { Aabb } from '@charm-studio/core';
import { nearestFree } from './nearestFree';

const box = (x: number, y: number, w: number, d: number): Aabb => ({ min: [x - w / 2, y - d / 2, 0], max: [x + w / 2, y + d / 2, 20] });
it('a new shape stands in the middle, else at the nearest free place, never in another one', () => {
  expect(nearestFree([], [20, 20, 20])).toEqual([0, 0, 0]);
  expect(nearestFree([box(0, 0, 20, 20)], [20, 20, 20])).toEqual([25, 0, 0]);
  // A wide figure in the middle: in front of it, where one sees it, not far out beside its arms.
  expect(nearestFree([box(0, 0, 128, 72)], [20, 20, 20])).toEqual([0, -50, 0]);
  const all = [box(0, 0, 20, 20)];
  for (let i = 0; i < 12; i++) { const [x, y] = nearestFree(all, [20, 20, 20]); for (const b of all) expect(x + 10 <= b.min[0] || x - 10 >= b.max[0] || y + 10 <= b.min[1] || y - 10 >= b.max[1]).toBe(true); all.push(box(x, y, 20, 20)); }
  expect(Math.max(...all.map((b) => Math.hypot((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2)))).toBeLessThan(60);
});
