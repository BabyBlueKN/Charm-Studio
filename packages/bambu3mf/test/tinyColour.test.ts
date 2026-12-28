import { describe, expect, it } from 'vitest';
import { tinyColourDefaults as R } from '@charm-studio/defaults';
import { tinyColours } from '../src';

/** A wall 40 mm long and `high` mm high in strips `wide` mm wide, or in bands lying across it; every `nth` one is painted 2. */
function wall(high: number, wide: number, nth: number, across = false) {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [], n = Math.round((across ? high : 40) / wide);
  for (let i = 0; i < n; i++) {
    const [a, b] = [i * wide, (i + 1) * wide], q = positions.length / 3;
    positions.push(...(across ? [0, 0, a, 40, 0, a, 40, 0, b, 0, 0, b] : [a, 0, 0, b, 0, 0, b, 0, high, a, 0, high]));
    indices.push(q, q + 1, q + 2, q, q + 2, q + 3);
    paint.push(...(i % nth === 0 ? [2, 2] : [0, 0]));
  }
  return { positions, indices, paint, filament: 1 };
}
describe('colours in tiny loops', () => {
  it('are found in upright stripes 2 mm wide, as in the print with holes and blobs', () => {
    expect(tinyColours(wall(10, 2, 4), R)).toEqual([{ filament: 2, heightMm: 10 }]);
  });
  it('are not found in wide stripes, bands along the layers, something very low, or one colour', () => {
    expect(tinyColours(wall(10, 5, 4), R)).toEqual([]);
    expect(tinyColours(wall(10, 2, 3, true), R)).toEqual([]);
    expect(tinyColours(wall(1, 2, 4), R)).toEqual([]);
    expect(tinyColours({ ...wall(10, 2, 4), paint: undefined }, R)).toEqual([]);
  });
});
