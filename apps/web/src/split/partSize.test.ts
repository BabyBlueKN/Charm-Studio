import { describe, expect, it } from 'vitest';
import { packChoice } from '@charm-studio/mesh';
import { lengthsFor } from '../state/units';
import { sizeOf, sizeText, skinBoxes, tooLarge } from './partSize';

/** Four triangles side by side along x, each 10 wide, 5 deep and 2 high. */
const mesh = {
  positions: Float32Array.from([0, 1, 2, 3].flatMap((i) => [10 * i, 0, 0, 10 * i + 10, 5, 0, 10 * i, 0, 2])),
  indices: Uint32Array.from({ length: 12 }, (_, i) => i), source: Int32Array.from([0, 1, 2, 3]),
};
const of = (...t: number[]): string => packChoice(mesh, Uint8Array.from([0, 1, 2, 3], (i) => (t.includes(i) ? 1 : 0)));

describe('the size of a part', () => {
  it('is written with one decimal, in the unit that is set, and as about when it is not cut yet', () => {
    expect(sizeText(lengthsFor('mm'), [12, 8.44, 30.25])).toBe('12.0 × 8.4 × 30.3 mm');
    expect(sizeText(lengthsFor('mm'), [12, 8.44, 30.25], true)).toMatch(/^about 12\.0/);
    expect(sizeText(lengthsFor('in'), [25.4, 50.8, 12.7])).toBe('1.00 × 2.00 × 0.50 in');
  });
  it('of a plan is that of the skin each part gets: what an earlier part takes is not counted, and one left out is measured by itself', () => {
    const boxes = skinBoxes(mesh, [{ object: of(0), on: true }, { object: of(0, 1), on: true }, { object: of(0, 1, 2), on: false }, { object: '', on: true }]);
    expect(boxes.map((b) => b && sizeOf(b))).toEqual([[10, 5, 2], [10, 5, 2], [30, 5, 2], null]);
    expect(boxes[1]!.min).toEqual([10, 0, 0]);
  });
  it('is too large only when it fits on no side', () => {
    const plate = { name: 'p', widthMm: 200, depthMm: 200, heightMm: 100 };
    expect([tooLarge([50, 50, 180], plate), tooLarge([150, 150, 150], plate)]).toEqual([false, true]);
  });
});
