import { describe, expect, it } from 'vitest';
import { paintDab, paintPieces } from '../src';

type P = [number, number, number];
const T: [P, P, P] = [[0, 0, 0], [20, 0, 0], [0, 20, 0]];
/** Its pieces, each with its middle and its area, as the reader of files sees them. */
const pieces = (text: string, t = T) => paintPieces(text, 2)!.map(({ corners, state }) => {
  const [a, b, c] = corners.map((s) => [0, 1, 2].map((k) => s[0] * t[0][k]! + s[1] * t[1][k]! + s[2] * t[2][k]!)) as [P, P, P];
  return { state, mid: [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3) as P, area: Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2 };
});
const areaOf = (text: string, state: number): number => pieces(text).filter((p) => p.state === state).reduce((n, p) => n + p.area, 0);

describe('a round brush inside a triangle', () => {
  it('paints what is under it, and nothing else', () => {
    const text = paintDab(undefined, T, [6, 6, 0], 3, 1, 0.5);
    expect(areaOf(text, 1)).toBeCloseTo(Math.PI * 9, 0);
    for (const p of pieces(text)) if (Math.abs(Math.hypot(p.mid[0] - 6, p.mid[1] - 6) - 3) > 0.5) expect(p.state).toBe(Math.hypot(p.mid[0] - 6, p.mid[1] - 6) < 3 ? 1 : 0);
  });
  it('paints one that lies in it whole, and reaches one whose corners are all outside', () => {
    expect(paintDab(undefined, T, [6, 6, 0], 40, 1, 0.5)).toBe('4');
    expect(paintDab(undefined, T, [6, 6, 0], 40, 2, 0.5)).toBe('8');
    expect(areaOf(paintDab(undefined, T, [10, -1, 0], 2, 1, 0.5), 1)).toBeGreaterThan(1);
    // Over it, but too far away.
    expect(paintDab(undefined, T, [6, 6, 5], 3, 1, 0.5)).toBe('');
  });
  it('paints over what was there, and takes it away again', () => {
    const one = paintDab(undefined, T, [6, 6, 0], 3, 1, 0.5), two = paintDab(one, T, [8, 6, 0], 3, 2, 0.5);
    expect(areaOf(two, 2)).toBeCloseTo(Math.PI * 9, 0);
    expect(areaOf(two, 1)).toBeLessThan(areaOf(one, 1));
    expect(areaOf(two, 1)).toBeGreaterThan(5);
    expect(paintDab(two, T, [6, 6, 0], 40, 0, 0.5)).toBe('');
  });
  it('does not take a text it would misread', () => {
    // Cut into two.
    expect(() => paintDab('401', T, [6, 6, 0], 3, 1, 0.5)).toThrow('cannot be read');
  });
});
