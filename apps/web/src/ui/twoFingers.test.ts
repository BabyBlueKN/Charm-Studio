import { describe, expect, it } from 'vitest';
import { twoFingers, type Dot, type FlatView } from './twoFingers';

const range = [0.5, 400] as const, view: FlatView = { cx: 3, cy: -2, s: 10 };
/** The point of the picture under a pixel. */
const under = (v: FlatView, [x, y]: Dot): Dot => [v.cx + x / v.s, v.cy - y / v.s];

describe('two fingers on the picture', () => {
  it('slides it by as much as they go, and does not zoom', () => {
    const v = twoFingers(view, [[10, 20], [110, 20]], [[40, 0], [140, 0]], range);
    expect(v.s).toBe(10);
    expect([v.cx, v.cy]).toEqual([0, -4]);
  });
  it('zooms, and what was between them stays between them', () => {
    const from = [[-50, 30], [50, 90]] as const, to = [[-120, 0], [80, 120]] as const, v = twoFingers(view, from, to, range);
    expect(v.s).toBeCloseTo(20, 9);
    const [a, b] = [under(view, [0, 60]), under(v, [-20, 60])];
    expect(a[0]).toBeCloseTo(b[0], 9);
    expect(a[1]).toBeCloseTo(b[1], 9);
  });
  it('stops at the largest and the smallest, still under the fingers, also when they meet in one spot', () => {
    for (const to of [[[0, 0], [9000, 0]], [[7, 7], [7, 7]]] as const) {
      const v = twoFingers(view, [[-10, 0], [10, 0]], to, range), mid: Dot = [(to[0][0] + to[1][0]) / 2, (to[0][1] + to[1][1]) / 2];
      expect(v.s).toBe(to[1][0] === 9000 ? 400 : 0.5);
      expect(under(v, mid)[0]).toBeCloseTo(3, 9);
      expect(under(v, mid)[1]).toBeCloseTo(-2, 9);
    }
  });
});
