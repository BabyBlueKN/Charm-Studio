import { describe, expect, it } from 'vitest';
import { aboutGrams, aboutTime, costNote, moreNote, moreTime } from './costs';

describe('what a way to print takes', () => {
  it('is rounded as far as an estimate goes, and told as one', () => {
    expect([100, 34 * 60, 59 * 60, 3 * 3600 + 43 * 60, 9 * 3600 + 56 * 60, 33.4 * 3600].map(aboutTime)).toEqual(['≈ 5 min', '≈ 35 min', '≈ 1 h', '≈ 3 h 40 min', '≈ 10 h', '≈ 33 h']);
    expect([0.4, 8.3, 45.4, 94.9, 214, 1240].map(aboutGrams)).toEqual(['≈ 1 g', '≈ 8 g', '≈ 45 g', '≈ 95 g', '≈ 210 g', '≈ 1240 g']);
  });
  it('is exact when it comes from the slicer, and left out while it is not known', () => {
    const c = { seconds: 13320, grams: 211.4, binGrams: 0, changes: 0, plates: 1, uses: [] };
    expect(costNote({ ...c, about: true })).toBe('≈ 3 h 40 min, 210 g');
    expect(costNote({ ...c, about: false })).toBe('3 h 42 min, 211 g');
    // Known to be far too low: only the least is said.
    expect(costNote({ ...c, about: true, far: true })).toBe('≈ 3 h 40 min, over 210 g');
    expect(costNote(undefined)).toBeUndefined();
    expect(costNote({ problem: 'too large' })).toBeUndefined();
  });
  it('says how much longer one choice takes, once both are known', () => {
    const c = (min: number) => ({ seconds: 60 * min, grams: 200, binGrams: 0, changes: 0, plates: 1, about: true, uses: [] });
    expect([moreTime(c(410), c(363)), moreTime(c(364), c(363)), moreTime(c(410), c(363), 1.7), moreTime(undefined, c(363)), moreTime(c(363), { problem: 'too large' })]).toEqual(['≈ 45 min more', 'hardly any more time', '≈ 1 h 20 min more', null, null]);
  });
  it('says what a pot or a stand takes more than the block', () => {
    const c = (min: number, grams: number) => ({ seconds: 60 * min, grams, binGrams: 0, changes: 0, plates: 1, about: true, uses: [] });
    expect([moreNote(c(110, 53), c(100, 50)), moreNote(c(101, 53), c(100, 50)), moreNote(c(100, 50.2), c(100, 50)), moreNote(undefined, c(100, 50))]).toEqual(['≈ 10 min, 3 g more', '≈ 3 g more', 'hardly any more', null]);
  });
});
