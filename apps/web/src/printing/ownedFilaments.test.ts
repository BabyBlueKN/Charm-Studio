import { describe, expect, it } from 'vitest';
import { mergeVendors } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { vendorData } from '@charm-studio/catalog/vendors';
import { ownedFileText, ownedProducts, parseOwned, readList, withRolls } from './ownedFilaments';

const all = mergeVendors(bambuCatalog, vendorData).filaments;
const names = (r: ReturnType<typeof readList>) => r.found.map((o) => `${all.find((f) => f.id === o.productId)!.name} / ${o.colour} x${o.rolls}`);

describe('the list of own filaments (W-23a)', () => {
  it('reads an order by its colour codes, with the number of rolls', () => {
    const order = `Items Qty Price\nPLA Matte\nSKU: A01-R4-1.75-1000-SPLFREE\nVariant: Dark Red (11202) / Refill / 1kg\n2\n$19.99\nPLA Silk+\nSKU: A06-R2-1.75-1000-SPL\nVariant: Pink (13207) / Filament with spool / 1 kg\n1\nVariant: Moon Dust (99999) / 1kg 1`;
    const r = readList(order, all);
    expect(names(r)).toEqual(['Bambu PLA Matte / Dark Red x2', 'Bambu PLA Silk+ / Pink x1']);
    expect(r.unknown).toEqual(['Variant: Moon Dust (99999) / 1kg 1']);
  });

  it('reads one filament on each line, and tells similar names apart', () => {
    const r = readList('Bambu PLA Tough+ Silver\nPLA Silk+ Baby Blue x3\n2 rolls PLA Basic blue\nbambu pla matte plum\nUnicorn PLA Rainbow', all);
    expect(names(r)).toEqual(['Bambu PLA Tough+ / Silver x1', 'Bambu PLA Silk+ / Baby Blue x3', 'Bambu PLA Basic / Blue x2', 'Bambu PLA Matte / Plum x1']);
    expect(r.unknown).toEqual(['Unicorn PLA Rainbow']);
  });

  it('every filament is found by its own name and colour', () => {
    const wrong: string[] = [];
    for (const f of all.filter((x) => x.vendor === 'Bambu Lab' || x.vendor === 'Polymaker')) for (const c of f.colours) {
      const r = readList(`${f.name} ${c.name}`, all);
      const got = r.found[0] && all.find((x) => x.id === r.found[0]!.productId);
      if (got?.name !== f.name || r.found[0]!.colour !== c.name) wrong.push(`${f.name} ${c.name} -> ${names(r).join()}`);
    }
    expect(wrong).toEqual([]);
  });

  it('saves to a file and reads it back; narrows the catalogue; drops what is broken', () => {
    const list = readList('PLA Matte Plum x2\nPLA Matte Charcoal\nPETG HF Cream', all).found;
    expect(readList(ownedFileText(list, all), all)).toEqual({ found: list, unknown: [] });
    expect(ownedProducts(all, list).map((f) => [f.name, f.colours.length])).toEqual([['Bambu PETG HF', 1], ['Bambu PLA Matte', 2]]);
    expect(withRolls(list, list[0]!.productId, 'Plum', 0)).toHaveLength(2);
    expect(parseOwned('[{"productId":"a","colour":"b","rolls":-4},{"productId":1},null]')).toEqual([{ productId: 'a', colour: 'b', rolls: 1 }]);
    expect(parseOwned('{')).toEqual([]);
  });
});
