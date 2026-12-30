import { describe, expect, it } from 'vitest';
import type { PrintCost } from '../export/shownPart';
import { bestSaving, fasterBy, savedBy, savedWords } from './savings';

const cost = (changes: number, hours: number, grams: number, about = true): PrintCost => ({ changes, seconds: 3600 * hours, grams, binGrams: 0, plates: 1, about, uses: [] });

describe('fewer changes of color', () => {
  it('is said when changes, time and filament are saved, with both before and after', () => {
    const saved = savedBy(cost(143, 6, 80), cost(20, 4.8, 50));
    expect(saved).toMatchObject({ changes: 123, grams: 30 });
    expect(savedWords(saved!)).toBe('Now about 6 h and 80 g, then 4 h 50 min and 50 g. 120 changes fewer.');
  });
  it('is not said for what an estimate cannot tell apart, or for what takes more filament', () => {
    expect(savedBy(cost(40, 6, 80), cost(35, 4, 50))).toBeNull();
    expect(savedBy(cost(100, 6, 80), cost(20, 5.6, 60))).toBeNull();
    expect(savedBy(cost(100, 6, 80), cost(20, 4, 90))).toBeNull();
    expect(savedBy(undefined, cost(20, 4, 90))).toBeNull();
    expect(savedBy(cost(100, 6, 80), { problem: 'does not fit' })).toBeNull();
  });
  it('asks for more against a figure of the slicer', () => {
    expect(savedBy(cost(100, 6, 80), cost(20, 5.1, 60))).not.toBeNull();
    expect(savedBy(cost(100, 6, 80, false), cost(20, 5.1, 60))).toBeNull();
  });
  it('takes the one that saves most time', () => {
    const row = (id: string, hours: number | null) => ({ id, saved: hours === null ? null : savedBy(cost(100, 6, 80), cost(20, hours, 60)) });
    expect(bestSaving([row('a', 5), row('b', null), row('c', 4)])?.id).toBe('c');
    expect(bestSaving([row('b', null)])).toBeNull();
  });
});
describe('another profile', () => {
  it('is said for the time it wins, with no word on changes', () => {
    expect(savedWords(fasterBy(cost(0, 9, 60), cost(0, 6, 58))!)).toBe('Now about 9 h and 60 g, then 6 h and 58 g. 3 h less.');
    expect(fasterBy(cost(0, 9, 60), cost(0, 8.5, 58))).toBeNull();
    expect(fasterBy(cost(0, 0.4, 6), cost(0, 0.3, 6))).toBeNull();
  });
});
