import { describe, expect, it } from 'vitest';
import { PAINT_LIMITS, paintPieces, paintStates, paintWithin, renumberPaint } from '../src/trianglePaint';

describe('painting inside one triangle', () => {
  it('reads whole triangles and pieces, the largest share first', () => {
    expect(paintStates('4', 16)).toEqual([1]);
    expect(paintStates('8', 16)).toEqual([2]);
    expect(paintStates('0C', 16)).toEqual([3]);
    expect(paintStates('DC', 16)).toEqual([16]);
    // Cut into four: three pieces with 2, one not painted.
    expect(paintStates('88803', 16)).toEqual([2, 0]);
  });
  it('refuses a text that is cut short, too long, too deep, not hexadecimal, or names more than there is', () => {
    for (const bad of ['', '3', '883', '444444', 'x', '4 ', 'C', 'EC', 'FC', '3'.repeat(PAINT_LIMITS.deep + 5), '4'.repeat(PAINT_LIMITS.one + 1), `000${'0'.repeat(20)}F`]) expect(paintStates(bad, 16), bad.slice(0, 20)).toBeNull();
    expect(paintStates('0C', 2)).toBeNull();
  });
  it('gives the pieces other numbers, also where one takes more digits', () => {
    expect(renumberPaint('88803', [0, 1, 5])).toBe('2C2C2C03');
    expect(renumberPaint('2C2C2C03', [0, 1, 2, 3, 4, 2])).toBe('88803');
    expect(() => renumberPaint('88803', [0, 1])).toThrow();
    expect(() => renumberPaint('zz', [0, 1])).toThrow();
  });
  const at = (text: string) => paintPieces(text, 16)!.map(({ corners, state }) => [state, ...corners.map((c) => c.join(' '))]);
  it('knows where the pieces lie, the last one first', () => {
    // In four: the middle piece is written first, then the corners from the last to the first.
    expect(at('48803').map((q) => q[0])).toEqual([0, 2, 2, 1]);
    expect(at('48803')[0]!.slice(1)).toEqual(['0.5 0.5 0', '0 0.5 0.5', '0.5 0 0.5']);
    expect(at('48803')[3]!.slice(1)).toEqual(['1 0 0', '0.5 0.5 0', '0.5 0 0.5']);
    // One cut from the second corner to the middle of the side across.
    expect(at('485')).toEqual([[2, '0.5 0 0.5', '1 0 0', '0 1 0'], [1, '0 1 0', '0 0 1', '0.5 0 0.5']]);
    // Whatever the cuts, the pieces fill the triangle once.
    for (const text of ['48803', '485', '489', '4806', '480A', '4802', '4485034']) if (paintPieces(text, 16)) expect(paintPieces(text, 16)!.reduce((sum, { corners: [a, b, c] }) => sum + Math.abs((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])), 0)).toBeCloseTo(1, 9);
    expect(paintPieces('883', 16)).toBeNull();
  });
  it('paints a smaller triangle as the large one was there', () => {
    const whole = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const, corner = [[1, 0, 0], [0.6, 0.4, 0], [0.6, 0, 0.4]] as const;
    expect(paintWithin('48803', 16, corner, 10, 0.1)).toBe('4');
    expect(paintWithin('48803', 16, whole, 10, 0.1)).toBe('48803');
    expect(paintWithin('0C8803', 16, whole, 10, 0.1)).toBe('0C8803');
    expect(paintWithin('08803', 16, corner, 10, 0.1)).toBe('');
  });
});
