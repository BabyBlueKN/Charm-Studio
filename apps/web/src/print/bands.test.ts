import { describe, expect, it } from 'vitest';
import { fillPlaceDefaults } from '@charm-studio/defaults';
import { MOST_BOXES } from '@charm-studio/render';
import { layerColors, rampAt, sameEverywhere } from './bands';

const ends = { min: 0.08, max: 0.28 };
describe('colors for how a part prints', () => {
  it('shows thin layers at one end of the colors and thick ones at the other, each at its height', () => {
    const { low, high, colours } = layerColors((z) => (z < 5 ? 0.28 : 0.08), 10, -3, ends) as { low: number; high: number; colours: Uint8Array }, at = (share: number): number[] => { const i = 3 * Math.floor((share * colours.length) / 3); return [...colours.subarray(i, i + 3)]; };
    expect([low, high]).toEqual([-3, 7]);
    expect(at(0)).toEqual(rampAt(1));
    expect(at(0.49)).toEqual(rampAt(1));
    expect(at(0.51)).toEqual(rampAt(0));
    expect(at(0.999)).toEqual(rampAt(0));
  });
  it('is one color for even layers', () => {
    const { colours } = layerColors(() => 0.2, 10, 0, ends);
    expect(new Set(Array.from({ length: colours.length / 3 }, (_, i) => colours.subarray(3 * i, 3 * i + 3).join())).size).toBe(1);
  });
  it('knows whether layers differ at all, but for the first one on the plate', () => {
    expect(sameEverywhere([[0, 0.25, 0.25, 0.25, 0.25, 0.2, 40, 0.2], [0, 0.25, 0.25, 0.25, 0.25, 0.2, 12, 0.2]], 0.25)).toBe(0.2);
    expect(sameEverywhere([[0, 0.2, 0.2, 0.2, 10, 0.2, 20, 0.12]], 0.2)).toBeNull();
    expect(sameEverywhere([[0, 0.2, 40, 0.2], [0, 0.12, 40, 0.12]], 0.2)).toBeNull();
    // Even layers, said without heights.
    expect(sameEverywhere([[0, 0.2]], 0.2)).toBe(0.2);
    expect(sameEverywhere([], 0.2)).toBeNull();
  });
  it('has room on the graphics card for every denser place of a part, and one by hand', () => {
    expect(fillPlaceDefaults.find.most + 1).toBeLessThanOrEqual(MOST_BOXES);
  });
});
