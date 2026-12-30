import { describe, expect, it } from 'vitest';
import type { PrintCost } from '../export/shownPart';
import { wasteWords } from './WasteLine';

const name = (i: number): string => ['Head', 'Body', 'Tail'][i] ?? 'Another part', mm = (v: number): string => `${Math.round(v)} mm`;
const cost = (parts: { part: number; changes: number; share: number }[], band: { from: number; to: number } | null = null, more: object = {}): PrintCost => ({ changes: 143, seconds: 36000, grams: 100, binGrams: 0, plates: 1, about: true, uses: [], waste: { time: 0.3, weight: 0.45, parts, band }, ...more });
const line = (c: PrintCost): string | undefined => wasteWords(c, name, mm)?.line;

describe('what the changes of color cost', () => {
  it('names the part that most of it is for, and the height where that is a small piece', () => {
    const parts = [{ part: 0, changes: 100, share: 0.7 }, { part: 1, changes: 43, share: 0.3 }];
    expect(line(cost(parts))).toBe('About 140 color changes cost 3 h and 45 g, mostly for Head.');
    expect(line(cost(parts, { from: 12, to: 20 }))).toBe('About 140 color changes cost 3 h and 45 g, mostly for Head, 12 mm to 20 mm up.');
    expect(wasteWords(cost(parts), name, mm)!.parts).toEqual(['Head: about 100 changes, 2 h 10 min.', 'Body: about 45 changes, 55 min.']);
  });
  it('says how many share it where none stands out', () => {
    expect(line(cost([{ part: 0, changes: 80, share: 0.55 }, { part: 1, changes: 63, share: 0.45 }]))).toMatch(/, spread over 2 parts\.$/);
    expect(line(cost([0, 1, 2].map((part) => ({ part, changes: 47, share: 1 / 3 }))))).toMatch(/, spread over 3 parts\.$/);
  });
  it('has no part to name where there is one alone', () => {
    const one = [{ part: 0, changes: 143, share: 1 }];
    expect(line(cost(one))).toBe('About 140 color changes cost 3 h and 45 g.');
    expect(line(cost(one, { from: 12, to: 20 }))).toBe('About 140 color changes cost 3 h and 45 g, mostly 12 mm to 20 mm up.');
  });
  it('follows the figures of the slicer once they are there, by the same shares', () => {
    expect(line(cost([{ part: 0, changes: 143, share: 1 }], null, { about: false, seconds: 18000, grams: 50 }))).toBe('About 140 color changes cost 1 h 30 min and 23 g.');
  });
  it('is silent when nothing changes, or nothing is known', () => {
    expect(line(cost([], null, { changes: 0, waste: undefined }))).toBeUndefined();
    expect([wasteWords(undefined, name, mm), wasteWords({ problem: 'does not fit' }, name, mm)]).toEqual([null, null]);
  });
});
