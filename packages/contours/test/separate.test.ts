import { describe, expect, it } from 'vitest';
import { cookieShapes, nearestCookie, rect } from '../src/index';

describe('a picture with more than one cookie', () => {
  const left = rect(-42, -12, -2, 12), right = rect(2, -12, 42, 12);
  it('finds the cookies from left to right, however close they are', () => {
    expect(cookieShapes([right, left])).toHaveLength(2);
    expect(cookieShapes([right, left])[0]!.outer.every((p) => p[0] <= -2)).toBe(true);
  });
  it('a small shape beside a cookie, or one in its opening, is part of that cookie', () => {
    expect(cookieShapes([left, rect(2, 0, 12, 10)])).toHaveLength(1);
    const ring = { outer: rect(-40, -40, 40, 40).outer, holes: [[...rect(-30, -30, 30, 30).outer].reverse()] };
    expect(cookieShapes([ring, rect(-15, -15, 15, 15)])).toHaveLength(1);
  });
  it('a loose piece goes with the cookie it is nearest to', () => {
    expect(nearestCookie([left, right], [[rect(-30, 14, -26, 18)], [rect(4, 14, 8, 18)], [rect(10, -4, 14, 4)]])).toEqual([0, 1, 1]);
  });
});
