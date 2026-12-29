import { describe, expect, it } from 'vitest';
import type { Spool } from '@charm-studio/catalog';
import { alikeOffers, alikeSaving, insteadOf, LESS, type AlikeInput } from './alike';

const spool = (hex: string, type = 'PLA'): Spool => ({ productId: 'p', vendor: '', product: '', type, finish: 'Matte', colour: hex, code: '', hex }) as Spool;
/** Two reds that look alike, and a blue. */
const input = (more: Partial<AlikeInput> = {}): AlikeInput => ({
  hexes: ['#c00000', '#c80808', '#0000c0'], share: [0.2, 0.5, 0.3], left: [], to: [1, 2, 3], spools: [spool('#c00000'), spool('#c80808'), spool('#0000c0')], have: () => true, mains: null, meets: { colours: [], parts: [] }, ...more,
});

describe('alike shades as one filament', () => {
  it('offers two that look alike, into the one that covers more, and never a different colour', () => {
    expect(alikeOffers(input())).toEqual([{ from: 1, into: 2, hexes: ['#c00000'] }]);
  });
  it('keeps the one at home, also when it covers less', () => {
    expect(alikeOffers(input({ have: (f) => f === 1 }))).toEqual([{ from: 2, into: 1, hexes: ['#c80808'] }]);
  });
  it('offers nothing for shades that meet on the figure, or of another material', () => {
    expect(alikeOffers(input({ meets: { colours: [['#c80808', '#c00000']], parts: [] } }))).toEqual([]);
    expect(alikeOffers(input({ spools: [spool('#c00000'), spool('#c80808', 'PETG'), spool('#0000c0')] }))).toEqual([]);
  });
  it('goes by the parts that sit against each other when each part has one colour', () => {
    const mains = new Map([['a', 0], ['b', 1], ['c', 2]]);
    // The colours meet somewhere, but not as they are printed.
    expect(alikeOffers(input({ mains, meets: { colours: [['#c00000', '#c80808']], parts: [['a', 'c']] } }))).toHaveLength(1);
    expect(alikeOffers(input({ mains, meets: { colours: [], parts: [['b', 'a']] } }))).toEqual([]);
    // A shade that no part is printed in is not asked about.
    expect(alikeOffers(input({ mains: new Map([['a', 0], ['c', 2]]) }))).toEqual([]);
  });
  it('says what it saves, and that it is one less to load when that is all', () => {
    const cost = (changes: number, grams: number) => ({ changes, grams }) as Parameters<typeof alikeSaving>[0];
    expect(alikeSaving(undefined, cost(1, 1))).toBeNull();
    expect(alikeSaving(cost(143, 80), cost(20, 60.4))).toBe('Saves about 120 changes and 20 g.');
    expect(alikeSaving(cost(2, 60), cost(1, 60))).toBe('Saves about 1 change.');
    expect(alikeSaving(cost(2, 60), cost(2, 61))).toBe(LESS);
    expect(insteadOf(3, 1, 2)).toEqual([2, 2, 3]);
  });
});
