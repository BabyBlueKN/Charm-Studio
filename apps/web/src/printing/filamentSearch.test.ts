import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mergeVendors } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { vendorData } from '@charm-studio/catalog/vendors';
import { ownedProducts } from './ownedFilaments';
import { coloursFor, parseRecent, RECENT_MAX, searchFilaments, withRecent } from './filamentSearch';

const list = mergeVendors(bambuCatalog, vendorData).filaments;
const find = (text: string, brand = '', material = '') => searchFilaments(list, { text, brand, material });

describe('filament search', () => {
  it('finds by name, other names of a product, brand and material', () => {
    expect(find('polylite pla')[0]!.name).toBe('PolyLite PLA');
    expect(find('g-flex')[0]!.name).toBe('Polymaker G-Flex PETG');
    expect(find('polyterra').map((f) => f.name)).toContain('Panchroma Matte PLA');
    expect(find('', 'SUNLU').every((f) => f.vendor === 'SUNLU')).toBe(true);
    expect(find('', '', 'PETG').every((f) => f.type === 'PETG')).toBe(true);
    expect(find('no such filament')).toEqual([]);
    expect(find('')).toHaveLength(list.length);
  });

  it('finds by colour and puts that colour first', () => {
    const hits = find('polylite pla teal');
    expect(hits.length).toBeGreaterThan(0);
    for (const f of hits) {
      const c = coloursFor(f, 'polylite pla teal');
      expect(c.matching).toBeGreaterThan(0);
      expect(c.colours[0]!.name.toLowerCase()).toContain('teal');
      expect(c.colours).toHaveLength(f.colours.length);
    }
  });

  it('puts names that start with the search first', () => {
    const names = find('bambu pla').map((f) => f.name);
    expect(names[0]).toMatch(/^Bambu PLA/);
    expect(find('polylite')[0]!.name).toBe('PolyLite PLA');
  });

  it('always has PLA on top, among all brands and on the own list', () => {
    const own = ownedProducts(list, [{ productId: 'GFG02', colour: 'Black', rolls: 1 }, { productId: 'GFA00', colour: 'Black', rolls: 1 }]);
    expect(own).toHaveLength(2);
    for (const all of [list, [...list].reverse(), own, [...own].reverse()]) for (const text of ['', 'black']) {
      const kinds = searchFilaments(all, { text, brand: '', material: '' }).map((p) => (p.support ? 'support' : p.type)), last = kinds.lastIndexOf('PLA'), other = kinds.findIndex((t) => t !== 'PLA');
      expect(last).toBeGreaterThanOrEqual(0);
      expect(other).toBe(last + 1);
    }
  });

  it('keeps the recent list short, without doubles, and survives broken storage', () => {
    let r = parseRecent('{broken');
    expect(r).toEqual([]);
    expect(parseRecent('[1,{"productId":"GFA00","colour":"Red","x":1},null]')).toEqual([{ productId: 'GFA00', colour: 'Red' }]);
    for (let i = 0; i < 9; i++) r = withRecent(r, { productId: `p${i}`, colour: 'Red' });
    expect(r).toHaveLength(RECENT_MAX);
    r = withRecent(r, { productId: 'p5', colour: 'Red' });
    expect(r.map((x) => x.productId)).toEqual(['p5', 'p8', 'p7', 'p6', 'p4', 'p3']);
  });

  it('writes the picker styles with colour tokens only', () => {
    const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
    const css = read('../ui/filamentPicker.css');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i);
    const tokens = read('../workspace.css') + read('../styles.css') + read('../ui/visual.css');
    for (const m of css.matchAll(/var\((--[\w-]+)/g)) expect(tokens, m[1]!).toContain(`${m[1]!}:`);
  });
});

it('puts a PLA colour match ahead of a PETG name match', () => {
  const f = list.find((p) => p.type === 'PLA' && p.colours.length && !p.support)!;
  const pla = { ...f, name: 'Basic', colours: [{ ...f.colours[0]!, name: 'Silk White' }] };
  const petg = { ...f, type: 'PETG', name: 'Silk PETG' };
  expect(searchFilaments([petg, pla], { text: 'silk', brand: '', material: '' })[0]).toBe(pla);
});
