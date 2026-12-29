import { describe, expect, it } from 'vitest';
import { checkTrace, cornersOfTrace, gripOf, pulledTrace, type Trace } from './trace';

const t: Trace = { pic: 'a', ratio: 0.5, wide: 40, x: 10, y: 5, strength: 0.5 }, SRC = 'data:image/jpeg;base64,AA';
describe('a picture to trace', () => {
  it('is taken by a corner, by itself, or not at all', () => {
    expect([gripOf(t, [-9, -4], 2), gripOf(t, [30, 15], 2), gripOf(t, [10, 5], 2), gripOf(t, [10, 30], 2)]).toEqual([0, 2, 'all', null]);
  });
  it('moves, and grows from a corner with the corner across in its place', () => {
    expect(pulledTrace(t, 'all', 3, -2)).toMatchObject({ x: 13, y: 3, wide: 40 });
    ([0, 1, 2, 3] as const).forEach((i) => {
      const at = cornersOfTrace(t)[i]!, far = cornersOfTrace(t)[(i + 2) % 4]!, r = pulledTrace(t, i, (at[0] - far[0]) / 2, (at[1] - far[1]) / 2);
      expect(r.wide).toBeCloseTo(60, 9);
      cornersOfTrace(r)[(i + 2) % 4]!.forEach((v, k) => expect(v).toBeCloseTo(far[k]!, 9));
      // Pulled past the other corner it stays small, not turned over.
      expect(pulledTrace(t, i, -3 * (at[0] - far[0]), -3 * (at[1] - far[1])).wide).toBe(1);
    });
  });
  it('comes back from the browser only when it makes sense', () => {
    expect(checkTrace(t, SRC)).toEqual(t);
    for (const [bad, src] of [[t, 'https://elsewhere/x.png'], [{ ...t, wide: 0 }, SRC], [{ ...t, x: null }, SRC], [{ ...t, ratio: -1 }, SRC], [null, SRC]] as const) expect(checkTrace(bad, src)).toBeNull();
  });
});
