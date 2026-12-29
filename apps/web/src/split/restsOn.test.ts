import { expect, it } from 'vitest';
import { restArea, restsStill } from './restsOn';

/** A block of 20 x 10 x 6 mm, with its underside at `z` in the corners given. */
const block = (z: [number, number, number, number]): number[] => [0, 0, z[0], 20, 0, z[1], 20, 10, z[2], 0, 10, z[3], 0, 0, 6, 20, 0, 6, 20, 10, 6, 0, 10, 6, 10, 5, 0];
it('measures what a part stands on', () => {
  expect(restArea(block([0, 0, 0, 0]), [0, 0, -1])).toBeCloseTo(200, 6);
  expect(restArea(block([0, 0, 0, 0]), [1, 0, 0])).toBeCloseTo(60, 6);
  expect(restArea([0, 0, 0, 1, 0, 1, 0, 1, 1], [0, 0, -1])).toBe(0);
});
it('a side that is as it was, or a little smaller, stays; one that was cut away does not', () => {
  const flat = block([0, 0, 0, 0]);
  expect(restsStill(flat, block([0, 0, 0, 0.5]), [0, 0, -1])).toBe(true);
  expect(restsStill(flat, block([-2, 0, 0, 0]), [0, 0, -1])).toBe(false);
  // Another side of it is not touched by that.
  expect(restsStill(flat, block([-2, 0, 0, 0]), [0, 0, 1])).toBe(true);
  // It lay on a point from the start.
  expect(restsStill(block([-2, 0, 0, 0]), block([-3, 0, 0, 0]), [0, 0, -1])).toBe(true);
});
