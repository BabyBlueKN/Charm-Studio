import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { goFor, partTints } from './apart';

describe('telling parts apart', () => {
  it('gives no two parts the same colour while there are enough', () => {
    // As after a split into 11: numbers with holes, two of them 8 and 16 apart.
    const parts = [1, 2, 4, 5, 6, 8, 12, 13, 20, 21, 28].map((number) => ({ key: `p${number}`, number }));
    expect(new Set(partTints(parts).values()).size).toBe(parts.length);
    const many = Array.from({ length: 40 }, (_, i) => ({ key: `${i}`, number: i + 1 }));
    expect(partTints(many).size).toBe(40);
  });
  it('keeps the colour of a number that nobody else has', () => {
    const tints = partTints([{ key: 'b', number: 3 }, { key: 'a', number: 1 }]);
    expect(tints.get('a')).toBe(splitterDefaults.partColours[0]);
    expect(tints.get('b')).toBe(splitterDefaults.partColours[2]);
  });
  it('moves a long part further, within limits', () => {
    expect(goFor({ min: [0, 0, 0], max: [5, 5, 5] }, [0, 1, 0], 15, 200)).toBe(15);
    expect(goFor({ min: [0, 0, 0], max: [26, 84, 44] }, [0, 1, 0], 15, 200)).toBeCloseTo(84 * splitterDefaults.apartOwn);
    expect(goFor({ min: [0, 0, 0], max: [10, 900, 10] }, [0, 2, 0], 15, 200)).toBeCloseTo(200 * splitterDefaults.apartMost);
  });
});
