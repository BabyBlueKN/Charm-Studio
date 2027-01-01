/** Keeps the hours and grams of the Print page near what Bambu Studio's command line said for made-up files (`numbers-check.ts`, 2026-12-29). */
import { describe, expect, it } from 'vitest';
import { madeCase, NUMBER_CASES } from './numberCases';

/** Minutes, grams and changes of all plates, as sliced. */
const SLICED: Record<string, { minutes: number; grams: number; changes: number }> = {
  'a1-bowl': { minutes: 25.6, grams: 4.4, changes: 0 },
  'a1-by-color': { minutes: 95.0, grams: 35.2, changes: 3 },
  'a1-figure': { minutes: 208.6, grams: 34.4, changes: 0 },
  'a1-fine-many': { minutes: 76.9, grams: 5.9, changes: 0 },
  'a1-fine-one': { minutes: 40.8, grams: 3.0, changes: 0 },
  'a1-fine-two': { minutes: 959.2, grams: 103.2, changes: 141 },
  'a1-many': { minutes: 89.3, grams: 34.2, changes: 0 },
  'a1-mixed': { minutes: 73.0, grams: 17.1, changes: 0 },
  'a1-one': { minutes: 36.0, grams: 13.9, changes: 0 },
  'a1-steps': { minutes: 23.6, grams: 6.5, changes: 0 },
  'a1-support': { minutes: 70.9, grams: 17.2, changes: 0 },
  'a1-tiny': { minutes: 25.1, grams: 4.3, changes: 0 },
  'a1-turns': { minutes: 842.4, grams: 289.5, changes: 360 },
  'a1-two': { minutes: 299.1, grams: 97.3, changes: 123 },
  'a1-wings': { minutes: 46.3, grams: 11.0, changes: 0 },
  'h3c-figure': { minutes: 140.9, grams: 34.4, changes: 0 },
  'h3c-figure-easy': { minutes: 257.4, grams: 82.3, changes: 236 },
  'h3c-leg': { minutes: 43.4, grams: 12.8, changes: 0 },
  'x2d-by-color': { minutes: 96.6, grams: 34.7, changes: 3 },
  'x2d-fine-many': { minutes: 75.7, grams: 5.8, changes: 0 },
  'x2d-fine-three': { minutes: 1742.7, grams: 197.9, changes: 282 },
  'x2d-four': { minutes: 476.8, grams: 155.5, changes: 369 },
  'x2d-many': { minutes: 79.1, grams: 34.1, changes: 0 },
  'x2d-one': { minutes: 26.2, grams: 13.9, changes: 0 },
  'x2d-turns': { minutes: 288.8, grams: 115.9, changes: 360 },
  'x2d-two': { minutes: 76.2, grams: 16.1, changes: 123 },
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
