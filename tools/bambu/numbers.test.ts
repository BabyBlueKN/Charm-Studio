/** Keeps the hours and grams of the Print page near what Bambu Studio's command line said for made-up files (`numbers-check.ts`, 2027-01-01, with the least walls and filling of every profile). */
import { describe, expect, it } from 'vitest';
import { madeCase, NUMBER_CASES } from './numberCases';

/** Minutes, grams and changes of all plates, as sliced. */
const SLICED: Record<string, { minutes: number; grams: number; changes: number }> = {
  'a1-balanced-by-color': { minutes: 75.7, grams: 20.6, changes: 2 },
  'a1-balanced-figure': { minutes: 277.1, grams: 39.5, changes: 0 },
  'a1-bowl': { minutes: 25.5, grams: 4.4, changes: 0 },
  'a1-by-color': { minutes: 100.2, grams: 39.8, changes: 3 },
  'a1-figure': { minutes: 226.1, grams: 38.3, changes: 0 },
  'a1-fine-many': { minutes: 90.6, grams: 7.2, changes: 0 },
  'a1-fine-one': { minutes: 45.2, grams: 3.5, changes: 0 },
  'a1-fine-two': { minutes: 961.6, grams: 103.5, changes: 141 },
  'a1-many': { minutes: 95.9, grams: 38.7, changes: 0 },
  'a1-mixed': { minutes: 75.4, grams: 19.3, changes: 0 },
  'a1-one': { minutes: 38.4, grams: 15.7, changes: 0 },
  'a1-quality-by-color': { minutes: 105.2, grams: 20.8, changes: 2 },
  'a1-quality-figure': { minutes: 370.1, grams: 39.1, changes: 0 },
  'a1-speed-by-color': { minutes: 54.1, grams: 20.3, changes: 2 },
  'a1-speed-figure': { minutes: 240.9, grams: 39.0, changes: 0 },
  'a1-steps': { minutes: 23.1, grams: 6.5, changes: 0 },
  'a1-support': { minutes: 75.9, grams: 19.1, changes: 0 },
  'a1-tiny': { minutes: 26.8, grams: 5.4, changes: 0 },
  'a1-turns': { minutes: 853.5, grams: 297.2, changes: 360 },
  'a1-two': { minutes: 301.5, grams: 98.7, changes: 123 },
  'a1-ultra-by-color': { minutes: 152.2, grams: 20.9, changes: 2 },
  'a1-ultra-figure': { minutes: 403.6, grams: 39.5, changes: 0 },
  'a1-wings': { minutes: 49.0, grams: 12.4, changes: 0 },
  'h3c-figure': { minutes: 152.6, grams: 38.3, changes: 0 },
  'h3c-figure-easy': { minutes: 270.1, grams: 86.2, changes: 236 },
  'h3c-leg': { minutes: 44.2, grams: 13.7, changes: 0 },
  'x2d-balanced-by-color': { minutes: 75.0, grams: 19.9, changes: 2 },
  'x2d-balanced-figure': { minutes: 197.9, grams: 39.5, changes: 0 },
  'x2d-by-color': { minutes: 102.3, grams: 39.2, changes: 3 },
  'x2d-fine-many': { minutes: 88.4, grams: 7.1, changes: 0 },
  'x2d-fine-three': { minutes: 1742.7, grams: 197.9, changes: 282 },
  'x2d-four': { minutes: 481.6, grams: 157.1, changes: 369 },
  'x2d-many': { minutes: 84.3, grams: 38.6, changes: 0 },
  'x2d-one': { minutes: 28.1, grams: 15.6, changes: 0 },
  'x2d-quality-by-color': { minutes: 111.5, grams: 20.1, changes: 2 },
  'x2d-quality-figure': { minutes: 314.7, grams: 39.0, changes: 0 },
  'x2d-speed-by-color': { minutes: 56.6, grams: 19.6, changes: 2 },
  'x2d-speed-figure': { minutes: 161.0, grams: 39.0, changes: 0 },
  'x2d-turns': { minutes: 299.3, grams: 123.6, changes: 360 },
  'x2d-two': { minutes: 79.1, grams: 17.4, changes: 123 },
  'x2d-ultra-by-color': { minutes: 160.3, grams: 20.2, changes: 2 },
  'x2d-ultra-figure': { minutes: 361.4, grams: 39.5, changes: 0 },
};
describe('the numbers of the Print page against the slicer', () => {
  for (const c of NUMBER_CASES) {
    it(`${c.what}: within 10 %`, () => {
      const said = SLICED[c.id]!;
      const e = madeCase(c, true).estimate!, sum = (of: (p: (typeof e)[number]) => number): number => e.reduce((n, p) => n + of(p), 0);
      expect(sum((p) => p.seconds) / 60 / said.minutes).toBeGreaterThan(0.9);
      expect(sum((p) => p.seconds) / 60 / said.minutes).toBeLessThan(1.1);
      expect(sum((p) => p.grams) / said.grams).toBeGreaterThan(0.9);
      expect(sum((p) => p.grams) / said.grams).toBeLessThan(1.1);
      expect(Math.abs(sum((p) => p.changes) - said.changes)).toBeLessThanOrEqual(Math.max(2, (c.letsGo ? 0.1 : 0.03) * said.changes));
    });
  }
});
