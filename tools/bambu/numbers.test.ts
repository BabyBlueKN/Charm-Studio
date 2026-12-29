/** Keeps the hours and grams of the Print page near what Bambu Studio's command line said for made-up files (`numbers-check.ts`, 2026-12-29). */
import { describe, expect, it } from 'vitest';
import { madeCase, NUMBER_CASES } from './numberCases';

/** Minutes, grams, purge with support, and changes, as sliced. */
const SLICED: Record<string, { minutes: number; grams: number; changes: number }> = {
  'a1-wings': { minutes: 46.4, grams: 11, changes: 0 },
};
describe('the numbers of the Print page against the slicer', () => {
  for (const c of NUMBER_CASES) {
    const said = SLICED[c.id];
    if (said) it(`${c.what}: within 10 %`, () => {
      const e = madeCase(c, true).estimate!, sum = (of: (p: (typeof e)[number]) => number): number => e.reduce((n, p) => n + of(p), 0);
      expect(sum((p) => p.seconds) / 60 / said.minutes).toBeGreaterThan(0.9);
      expect(sum((p) => p.seconds) / 60 / said.minutes).toBeLessThan(1.1);
      expect(sum((p) => p.grams) / said.grams).toBeGreaterThan(0.9);
      expect(sum((p) => p.grams) / said.grams).toBeLessThan(1.1);
      expect(Math.abs(sum((p) => p.changes) - said.changes)).toBeLessThanOrEqual(Math.max(2, 0.03 * said.changes));
    });
  }
});
