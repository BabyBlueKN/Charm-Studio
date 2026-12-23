import { describe, expect, it } from 'vitest';
import { PAINT_LIMITS, paintStates, renumberPaint } from '../src/trianglePaint';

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
});
