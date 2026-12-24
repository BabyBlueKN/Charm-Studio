import { describe, expect, it } from 'vitest';
import { aboutGrams, aboutTime, costNote } from './costs';

describe('what a way to print takes', () => {
  it('is rounded as far as an estimate goes, and told as one', () => {
    expect([100, 34 * 60, 59 * 60, 3 * 3600 + 43 * 60, 9 * 3600 + 56 * 60, 33.4 * 3600].map(aboutTime)).toEqual(['≈ 5 min', '≈ 35 min', '≈ 1 h', '≈ 3 h 40 min', '≈ 10 h', '≈ 33 h']);
    expect([0.4, 8.3, 45.4, 94.9, 214, 1240].map(aboutGrams)).toEqual(['≈ 1 g', '≈ 8 g', '≈ 45 g', '≈ 95 g', '≈ 210 g', '≈ 1240 g']);
  });
  it('is exact when it comes from the slicer, and left out while it is not known', () => {
    const c = { seconds: 13320, grams: 211.4, binGrams: 0, changes: 0, plates: 1 };
    expect(costNote({ ...c, about: true })).toBe('≈ 3 h 40 min, 210 g');
    expect(costNote({ ...c, about: false })).toBe('3 h 42 min, 211 g');
    expect(costNote(undefined)).toBeUndefined();
    expect(costNote({ problem: 'too large' })).toBeUndefined();
  });
});
