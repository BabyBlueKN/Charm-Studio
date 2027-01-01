/** Keeps what the page says our smooth support adds near what Bambu Studio's command line said (2027-01-01): each made-up part was sliced with it and without it. */
import { describe, expect, it } from 'vitest';
import { SUPPORT_CASES, supportCase } from './numberCases';

/** The file with the support less the file without it, as sliced. */
const SLICED: Record<string, { seconds: number; grams: number }> = {
  'a1-disk': { seconds: 939, grams: 4.06 },
  'a1-hem': { seconds: 515, grams: 1.45 },
  'a1-wings': { seconds: 909, grams: 8.4 },
  'a1-bowl': { seconds: 2580, grams: 8.44 },
  'x2d-wings': { seconds: 852, grams: 8.41 },
};
describe('what smooth support adds, against the slicer', () => {
  for (const c of SUPPORT_CASES) {
    it(`${c.what}: grams within 10 %, time no more than 30 % too short or 20 % too long`, () => {
      const sliced = SLICED[c.id]!, said = supportCase(c, true, true).cradles![0]!.lid!;
      expect(said.self).toBe(true);
      expect(said.grams / sliced.grams).toBeGreaterThan(0.9);
      expect(said.grams / sliced.grams).toBeLessThan(1.1);
      expect((60 * said.minutes) / sliced.seconds).toBeGreaterThan(0.7);
      expect((60 * said.minutes) / sliced.seconds).toBeLessThan(1.2);
    });
  }
});
