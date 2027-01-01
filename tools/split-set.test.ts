import { describe, expect, it } from 'vitest';
import { FIGURES } from '../packages/mesh/test/figures';
// @ts-expect-error a plain script without types
import { countsOf, figureIds, shareOf, tableOf } from './split-set.mjs';

describe('the script of the split test set', () => {
  it('knows the figures of the set, and shares each out once', () => {
    const ids = figureIds() as string[];
    expect(ids).toEqual(FIGURES.map((f) => f.id));
    expect([1, 2, 3, 4, 5, 6].flatMap((n) => shareOf(ids, `${n}/6`) as string[]).sort()).toEqual([...ids].sort());
    expect(() => shareOf(ids, '7/6')).toThrow('2/6');
  });
  it('counts a result, and keeps the figures aside in a table of their own', () => {
    const part = { want: 'Hat', got: 'Brown, top', alike: 0.97, seamMm: 0.4, cut: 'flat', flatMm2: 90, flat: true, wantsFlat: true, openEdges: 0, supportMm3: 3 }, body = { ...part, want: null, got: 'Body', seamMm: null, cut: 'taper', wantsFlat: false, supportMm3: 400 };
    const result = { id: 'one', aside: false, wanted: 2, right: 1, body, lost: 0, open: [], problem: null, parts: [part, { ...part, want: 'Shoe', got: null, seamMm: null, cut: null, flat: false, supportMm3: null }, { ...part, want: null, got: 'Spot', openEdges: 3 }] };
    expect(countsOf(result)).toMatchObject({ right: 1, missing: ['Shoe'], extra: ['Spot'], seam: 0.4, tapered: 0, cut: 1, flatCut: ['Hat'], flat: 1, asked: 1, closed: 2, made: 3, free: 2, laid: 3 });
    const text = tableOf([result, { ...result, id: 'two', aside: true }], ['three']) as string;
    expect(text).toContain('| one | 2 | 1 | Shoe | Spot | 0.4, 0.4 | 0 of 1 | 1 of 1 | 2 of 3 | 2 of 3 |');
    expect(text.indexOf('| two |')).toBeGreaterThan(text.indexOf('Kept aside'));
    expect(text).toContain('**Without a result:** three.');
    expect(text).toContain('- one: cut flat through the seam: Hat');
  });
});
