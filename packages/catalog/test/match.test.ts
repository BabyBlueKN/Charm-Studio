import { describe, expect, it } from 'vitest';
import { bambuCatalog } from '../src/bambu';
import { colourDistance, findSpool, labDistance, nearestSpools, plainSpools } from '../src/index';

describe('colours and spools', () => {
  it('measures differences like the published examples of CIEDE2000', () => {
    // Sharma, Wu, Dalal (2005), table 1: pairs 1, 7, 13, 17 and 25.
    for (const [a, b, d] of [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, 0, 0], [50, -1, 2], 2.3669], [[50, -0.001, 2.49], [50, 0.0011, -2.49], 4.7461],
      [[50, 2.5, 0], [73, 25, -18], 27.1492], [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    ] as const) expect(labDistance(a, b)).toBeCloseTo(d, 4);
    expect(colourDistance('#a1b2c3', '#A1B2C3')).toBe(0);
    expect(colourDistance('#000000', '#ffffff')).toBeCloseTo(100, 1);
  });
  it('finds the nearest plain spool, and never support material or a spool of several colours', () => {
    const all = plainSpools(bambuCatalog.filaments), products = new Map(bambuCatalog.filaments.map((f) => [f.id, f]));
    expect(all.length).toBeGreaterThan(100);
    for (const s of all) {
      expect(products.get(s.productId)!.support).toBeUndefined();
      expect(products.get(s.productId)!.colours.find((c) => c.name === s.colour)!.kind).toBe('single');
    }
    const one = all[40]!, hits = nearestSpools(one.hex, all, 3);
    expect(hits).toHaveLength(3);
    expect(hits[0]!.distance).toBe(0);
    expect(hits[1]!.distance).toBeLessThanOrEqual(hits[2]!.distance);
    expect(findSpool(bambuCatalog.filaments, one.productId, one.colour)).toEqual(one);
    expect(findSpool(bambuCatalog.filaments, one.productId, 'no such colour')).toBeNull();
    expect(nearestSpools('#ffffff', [], 3)).toEqual([]);
  });
});
