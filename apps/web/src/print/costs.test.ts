import { describe, expect, it } from 'vitest';
import { aboutGrams, aboutTime, changeNote, costNote, layerTimes, littleSaved, moreNote, moreTime } from './costs';
import type { PrintCost } from '../export/shownPart';

describe('what a way to print takes', () => {
  it('is rounded as far as an estimate goes, and told as one', () => {
    expect([100, 34 * 60, 59 * 60, 3 * 3600 + 43 * 60, 9 * 3600 + 56 * 60, 33.4 * 3600].map(aboutTime)).toEqual(['≈ 5 min', '≈ 35 min', '≈ 1 h', '≈ 3 h 40 min', '≈ 10 h', '≈ 33 h']);
    expect([0.4, 8.3, 45.4, 94.9, 214, 1240].map(aboutGrams)).toEqual(['≈ 1 g', '≈ 8 g', '≈ 45 g', '≈ 95 g', '≈ 210 g', '≈ 1240 g']);
  });
  it('is exact when it comes from the slicer, and left out while it is not known', () => {
    const c = { seconds: 13320, grams: 211.4, binGrams: 0, changes: 0, plates: 1, uses: [] };
    expect(costNote({ ...c, about: true })).toBe('≈ 3 h 40 min, 210 g');
    expect(costNote({ ...c, about: false })).toBe('3 h 42 min, 211 g');
    expect(costNote(undefined)).toBeUndefined();
    expect(costNote({ problem: 'too large' })).toBeUndefined();
  });
  it('says how much longer one choice takes, once both are known', () => {
    const c = (min: number) => ({ seconds: 60 * min, grams: 200, binGrams: 0, changes: 0, plates: 1, about: true, uses: [] });
    expect([moreTime(c(410), c(363)), moreTime(c(364), c(363)), moreTime(c(410), c(363), 1.7), moreTime(undefined, c(363)), moreTime(c(363), { problem: 'too large' })]).toEqual(['≈ 45 min more', 'hardly any more time', '≈ 1 h 20 min more', null, null]);
  });
  it('says what variable layers take before they are chosen, and where on the slider they take least', () => {
    const c = (min: number) => ({ seconds: 60 * min, grams: 200, binGrams: 0, changes: 0, plates: 1, about: true, uses: [] });
    expect(layerTimes(c(170), { 50: c(280), 100: c(180) }, 50, false)).toEqual({ words: 'Variable: ≈ 1 h 50 min more, or ≈ 10 min more at “Faster”.', place: 100 });
    // A small part, where the slider changes hardly anything, and parts that keep even layers.
    expect(layerTimes(c(30), { 50: c(38), 100: c(31) }, 50, false)).toEqual({ words: 'Variable: ≈ 10 min more.', place: null });
    expect(layerTimes(c(170), { 50: c(170), 100: c(170) }, 50, false)).toEqual({ words: 'Variable: hardly any more time.', place: null });
    // Switched on already: only what the fastest place saves.
    expect(layerTimes(c(280), { 100: c(180) }, 50, true)).toEqual({ words: '≈ 1 h 40 min less at “Faster”.', place: 100 });
    expect(layerTimes(c(185), { 100: c(180) }, 90, true)).toBeNull();
    // Not all of it known, or not to be worked out.
    expect([layerTimes(c(170), { 50: c(280), 100: undefined }, 50, false), layerTimes(undefined, { 100: c(1) }, 50, true), layerTimes(c(1), { 100: { problem: 'too large' } }, 50, true)]).toEqual([null, null, null]);
  });
  it('says what a pot or a stand takes more than the block', () => {
    const c = (min: number, grams: number) => ({ seconds: 60 * min, grams, binGrams: 0, changes: 0, plates: 1, about: true, uses: [] });
    expect([moreNote(c(110, 53), c(100, 50)), moreNote(c(101, 53), c(100, 50)), moreNote(c(100, 50.2), c(100, 50)), moreNote(undefined, c(100, 50))]).toEqual(['≈ 10 min, 3 g more', '≈ 3 g more', 'hardly any more', null]);
  });
  it('gives the difference of the two figures that stand beside it', () => {
    const c = (min: number, grams: number, about = true) => ({ seconds: 60 * min, grams, about, binGrams: 0, changes: 0, plates: 1, uses: [] });
    // 26 and 48.4 minutes are shown as 25 and 50: 25 more, not 20.
    expect([costNote(c(26, 10)), costNote(c(48.4, 13.4)), changeNote(c(48.4, 13.4), c(26, 10))]).toEqual(['≈ 25 min, 10 g', '≈ 50 min, 13 g', '≈ 25 min and 3 g more']);
    // Both sides of an hour, less time and more weight, and figures of the slicer.
    expect(changeNote(c(268, 72), c(171, 46))).toBe('≈ 1 h 40 min and 26 g more');
    expect(changeNote(c(26, 12), c(48.4, 10))).toBe('≈ 25 min less, 2 g more');
    expect(changeNote(c(52.4, 9.94, false), c(46.6, 9.5, false))).toBe('5 min and 0.4 g more');
    // What is shown as the same is the same.
    expect(changeNote(c(27.4, 10.4), c(23, 9.6))).toBe('about the same');
    expect(changeNote(undefined, c(1, 1))).toBeNull();
    // For any two: what was before and the difference make what is now.
    const read = (t: string | undefined): number[] => { const m = /(?:(\d+) h ?)?(?:(\d+) min)?, (\d+) g/.exec(t!)!; return [60 * Number(m[1] ?? 0) + Number(m[2] ?? 0), Number(m[3])]; };
    for (let i = 0; i < 400; i++) {
      const a = c(5 + 1.7 * i, 1 + 0.83 * i), b = c(5 + ((i * 97) % 700), 1 + ((i * 41) % 300)), [t0, g0] = read(costNote(a)), [t1, g1] = read(costNote(b)), said = changeNote(b, a)!;
      const h = /(\d+) h/.exec(said), m = /(\d+) min/.exec(said), g = /([\d.]+) g/.exec(said);
      expect(60 * Number(h?.[1] ?? 0) + Number(m?.[1] ?? 0)).toBe(Math.abs(t1! - t0!));
      expect(Number(g?.[1] ?? 0)).toBe(Math.abs(g1! - g0!));
    }
  });
});
it('says where Speed is hardly worth it, and nothing while a time is not known', () => {
  const takes = (minutes: number): PrintCost => ({ seconds: 60 * minutes, grams: 30, binGrams: 0, changes: 0, plates: 1, about: true, uses: [] });
  expect(littleSaved(takes(95), takes(100))).toBe('Speed saves hardly any time here.');
  expect(littleSaved(takes(75), takes(100))).toBeNull();
  expect(littleSaved(undefined, takes(100))).toBeNull();
  expect(littleSaved({ problem: 'no' }, takes(100))).toBeNull();
});
