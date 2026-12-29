import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrintCost } from '../export/shownPart';
import { lessWords } from './paintWords';
import { howWords, keepHows, lastHow } from './partHow';
import { partLines } from './platesPicture';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
afterEach(() => store.clear());
const part = (id: string, name: string, sizeMm: [number, number, number], hides = false) => ({ id, name, hexes: ['#FF0000'], painted: false, sizeMm, flat: true, ...(hides && { hides: true as const }) });
const cost = (minutes: number, grams: number): PrintCost => ({ seconds: 60 * minutes, grams, binGrams: 0, changes: 0, plates: 1, about: true, uses: [] });

describe('how a part prints', () => {
  it('says it in words', () => {
    expect(howWords({})).toBe('');
    expect(howWords({ support: 'none', walls: 4, smooth: true, seam: true })).toBe('No support, 4 walls, smooth top, seam on hidden faces');
  });
  it('knows what was used last for one of the same name and size, however it lies', () => {
    keepHows([part('a 0', 'Wheel', [10, 20, 30.2]), part('a 1', 'Door', [5, 5, 5])], { 'a 0': { walls: 4, seam: true } });
    expect(lastHow(part('b 7', 'wheel', [30, 10, 20], true), undefined)).toEqual({ walls: 4, seam: true });
    // It is not known which faces of this one are hidden.
    expect(lastHow(part('b 7', 'wheel', [30, 10, 20]), undefined)).toEqual({ walls: 4 });
    expect(lastHow(part('b 7', 'Wheel', [30, 10, 20]), { walls: 4 })).toBeNull();
    expect(lastHow(part('b 7', 'Wheel', [60, 20, 40]), undefined)).toBeNull();
    expect(lastHow(part('b 7', 'Door', [5, 5, 5]), undefined)).toBeNull();
    keepHows([part('a 0', 'Wheel', [10, 20, 30])], {});
    expect(lastHow(part('b 7', 'Wheel', [30, 10, 20]), undefined)).toBeNull();
  });
  it('does not trust what the browser kept', () => {
    for (const text of ['{', '[]', 'null', '{"wheel 10x20x30":5}', '{"wheel 10x20x30":{"walls":99,"support":"all","smooth":"yes"}}']) { store.set('charm-studio:print-part-how', text); expect(lastHow(part('a', 'Wheel', [10, 20, 30]), undefined), text).toBeNull(); }
  });
  it('tells what painting saves or takes', () => {
    expect(lessWords(cost(50, 10), cost(60, 12.1))).toBe('About 10 min and 2.1 g less than without painting.');
    expect(lessWords(cost(62, 11), cost(60, 12))).toBe('About 2 min more, 1 g less than without painting.');
    expect(lessWords(cost(60, 13), cost(60, 12))).toBe('About 1 g more than without painting.');
    expect(lessWords(cost(60, 12), cost(60, 12))).toBe('As much as without painting.');
    expect(lessWords({ problem: 'no' }, cost(1, 1))).toBe('');
  });
  it('lists the parts of a plate once each', () => {
    expect(partLines(['Wheel', 'Wheel 2', 'Wheel 3', 'Door', 'Room 101'])).toEqual(['3 × Wheel', 'Door', 'Room 101']);
    expect(partLines(['a', 'b', 'c', 'd'], 3)).toEqual(['a', 'b', 'and 2 more']);
  });
});
