import { holdDefaults } from '@charm-studio/defaults';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrintCost } from '../export/shownPart';
import { timeWords } from './paintWords';
import { broughtWords, howFrom, howWords, keepHows, lastHow } from './partHow';
import { partLines } from './platesPicture';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
afterEach(() => store.clear());
const part = (id: string, name: string, sizeMm: [number, number, number], hides = false) => ({ id, name, hexes: ['#FF0000'], painted: false, sizeMm, flat: true, ...(hides && { hides: true as const }) });
const cost = (minutes: number, grams: number): PrintCost => ({ seconds: 60 * minutes, grams, binGrams: 0, changes: 0, plates: 1, about: true, uses: [] });

describe('how a part prints', () => {
  it('says it in words', () => {
    expect(howWords({})).toBe('');
    expect(howWords({ support: 'none', walls: 4, smooth: true, seam: true, foot: true })).toBe('No support, 4 walls, smooth top, seam on hidden faces, brim and joined foot');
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
  it('knows its layers and its filling again, but not its turn on a plate', () => {
    const p = part('a 0', 'Wheel', [10, 20, 30]), how = { walls: 4, own: { follow_layers: '1', follow_fine: '20', print_turn: '2' } } as const;
    expect(howWords(how)).toBe('Its own layers, 4 walls');
    keepHows([p], { 'a 0': how });
    expect(lastHow(p, undefined)).toEqual({ walls: 4, own: { follow_layers: '1', follow_fine: '20' } });
    expect(lastHow(p, how)).toBeNull();
    // Called alike, but finer now.
    expect(lastHow(p, { walls: 4, own: { follow_layers: '1', follow_fine: '0' } })).not.toBeNull();
    // A turn alone is nothing to be known again.
    keepHows([p], { 'a 0': { own: { print_turn: '1' } } });
    expect([lastHow(p, undefined), howWords({ own: { print_turn: '1' } })]).toEqual([null, '']);
    store.set('charm-studio:print-part-how', '{"wheel 10x20x30":{"own":{"follow_layers":"9","fill_range":"no","fill_places":"strong","enable_prime_tower":"0"}}}');
    expect(lastHow(p, undefined)).toEqual({ own: { fill_places: 'strong' } });
  });
  it('does not trust what the browser kept', () => {
    for (const text of ['{', '[]', 'null', '{"wheel 10x20x30":5}', '{"wheel 10x20x30":{"walls":99,"support":"all","smooth":"yes"}}']) { store.set('charm-studio:print-part-how', text); expect(lastHow(part('a', 'Wheel', [10, 20, 30]), undefined), text).toBeNull(); }
  });
  it('tells what painting saves or takes, in time only', () => {
    expect(timeWords(cost(50, 10), cost(60, 12.1))).toBe('About 10 min less than without painting.');
    expect(timeWords(cost(62, 11), cost(60, 12))).toBe('About 2 min more than without painting.');
    expect(timeWords(cost(60, 13), cost(60, 12))).toBe('About as long as without painting.');
    expect(timeWords({ problem: 'no' }, cost(1, 1))).toBe('');
  });
  it('lists the parts of a plate once each', () => {
    expect(partLines(['Wheel', 'Wheel 2', 'Wheel 3', 'Door', 'Room 101'])).toEqual(['3 × Wheel', 'Door', 'Room 101']);
    expect(partLines(['a', 'b', 'c', 'd'], 3)).toEqual(['a', 'b', 'and 2 more']);
  });
});

it('brings the settings of a part along from its own page: in the rows of the list where there is one, else as they were', () => {
  expect(howFrom({ wall_loops: '4', layer_height: '0.12', print_turn: '2' })).toEqual({ walls: 4, own: { layer_height: '0.12' } });
  expect(howWords({ own: { layer_height: '0.12' } })).toBe('Its own layers');
  // Its own come before those of all, and a level of filling takes the place of a number.
  expect(howFrom({ wall_loops: '4', sparse_infill_density: '30%' }, { wall_loops: '9', fill_places: 'strong', ironing_type: 'top' })).toEqual({ smooth: true, own: { wall_loops: '9', fill_places: 'strong' } });
  expect(howFrom({}, { joined_foot: '1', brim_type: 'outer_only', brim_width: String(holdDefaults.brimMm) })).toEqual({ foot: true });
  const own = howFrom({}, { joined_foot: '1', brim_type: 'no_brim', top_shell_layers: '7' }).own;
  expect(broughtWords(own)).toBe('Solid layers on top: 7. Brim: none. Joined foot: yes.');
  expect(howWords({ own })).toBe('Settings of its design');
  expect([howFrom({}), broughtWords({ fill_places: 'strong' })]).toEqual([{}, '']);
});
