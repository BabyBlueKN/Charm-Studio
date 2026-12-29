import { describe, expect, it } from 'vitest';
import type { PrintCost } from '../export/shownPart';
import { bestSaving, savedBy, savedWords } from './savings';

const cost = (changes: number, hours: number, grams: number, about = true): PrintCost => ({ changes, seconds: 3600 * hours, grams, binGrams: 0, plates: 1, about, uses: [] });

describe('fewer changes of color', () => {
  it('is said when changes, time and filament are saved', () => {
    const saved = savedBy(cost(143, 6, 80), cost(20, 4.8, 50));
    expect(saved).toMatchObject({ changes: 123, grams: 30 });
    expect(savedWords(saved!)).toBe('Saves about 120 changes, 1 h 10 min and 30 g.');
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
    const row = (id: string, seconds: number | null) => ({ id, saved: seconds === null ? null : { changes: 20, seconds, grams: 1 } });
    expect(bestSaving([row('a', 700), row('b', null), row('c', 900)])?.id).toBe('c');
    expect(bestSaving([row('b', null)])).toBeNull();
  });
});
