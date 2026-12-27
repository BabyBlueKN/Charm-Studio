import { describe, expect, it } from 'vitest';
import { shareDefaults as R } from '@charm-studio/defaults';
import { shareCost, shareParts, type SharePart } from '../src';

const part = (hours: number, colours: number[], second = hours): SharePart => ({ seconds: [3600 * hours, 3600 * second], colours });
const times = (parts: SharePart[], at: number[]): number[] => [0, 1].map((k) => parts.reduce((n, p, i) => (at[i] === k ? n + p.seconds[k]! / 3600 : n), 0));

describe('a figure over two printers', () => {
  it('has both ready at about the same time', () => {
    const parts = [part(5, [1]), part(3, [2]), part(2, [3]), part(1, [4]), part(1, [5])];
    expect(times(parts, shareParts(parts, [4, 5], R)!)).toEqual([6, 6]);
  });
  it('keeps parts of one colour together where that costs little time', () => {
    const parts = [part(2, [1]), part(2, [2]), part(2, [1]), part(2, [2])], at = shareParts(parts, [4, 5], R)!;
    expect([at[0], at[1]]).toEqual([at[2], at[3]]);
    expect(at[0]).not.toBe(at[1]);
  });
  it('never gives a printer more colours than it holds, or a part that does not fit', () => {
    const parts = [part(1, [1]), part(1, [2]), part(1, [3]), part(6, [4, 5]), part(1, [6], Infinity)], at = shareParts(parts, [2, 5], R)!;
    expect(new Set(parts.flatMap((p, i) => (at[i] === 0 ? p.colours : []))).size).toBeLessThanOrEqual(2);
    expect(at[4]).toBe(0);
    expect(shareParts([part(Infinity, [1])], [4, 5], R)).toBeNull();
  });
  it('comes close to the best with many parts too', () => {
    const parts = Array.from({ length: 13 }, (_, i) => part(1 + ((i * 7) % 5) / 2, [1 + (i % 4)])), quick = shareParts(parts, [4, 5], { ...R, exact: 0 })!, best = shareParts(parts, [4, 5], { ...R, exact: 13 })!;
    expect(shareCost(parts, quick, [4, 5], R)).toBeLessThan(1.05 * shareCost(parts, best, [4, 5], R));
  });
});
