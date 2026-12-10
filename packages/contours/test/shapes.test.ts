import { describe, expect, it } from 'vitest';
import { bounds, COOKIE_SHAPES, cookieShape, cookieShapeBox, regionArea, validateRegions } from '../src';

describe('Cookie Cutter Studio shapes', () => {
  for (const s of COOKIE_SHAPES) {
    it(`${s.label}: one valid outline with exactly the requested box (non-default 83 × 47 mm)`, () => {
      const rs = cookieShape(s.id, 83, 47);
      expect(rs).toHaveLength(1);
      expect(rs[0]!.holes).toHaveLength(0);
      expect(regionArea(rs[0]!)).toBeGreaterThan(0);
      const b = bounds(rs)!;
      expect(b.max[0] - b.min[0]).toBeCloseTo(83, 6);
      expect(b.max[1] - b.min[1]).toBeCloseTo(47, 6);
      expect(Math.abs(b.max[0] + b.min[0])).toBeLessThan(1e-6); // centred
      expect(validateRegions(rs).valid).toBe(true);
    });
  }
  it('the default box keeps the proportions and the longest side', () => {
    expect(cookieShapeBox('circle', 70)).toEqual([70, 70]);
    const [w, h] = cookieShapeBox('egg', 70);
    expect(h).toBe(70);
    expect(w).toBeCloseTo(70 * 0.78, 9);
  });
  it('refuses a zero size', () => {
    expect(() => cookieShape('heart', 0, 10)).toThrow(/positive/);
  });
});
