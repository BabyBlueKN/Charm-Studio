import { describe, expect, it } from 'vitest';
import { mergeVendors } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { vendorData } from '@charm-studio/catalog/vendors';
import { withRead, ownedFileText, ownedProducts, parseOwned, readList, withRolls } from './ownedFilaments';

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

  const one = (text: string) => names(readList(text, all));
  it('never takes post codes, prices, dates or other numbers for filaments or rolls', () => {
    const order = 'Bambu PLA Matte - Plum (11204) / Refill / 1 kg\nQty: 1\nPLA Silk+ - Pink (13207) / 1 kg\nQty: 3\n';
    for (const line of ['Brooklyn, NY 11201', 'Long Island City, NY 11101', 'Atlanta, GA 30301', '12101 Berlin', 'Invoice: 12100', 'Tel 718 555 12100', 'Total: 7 rolls', '17 December 2026'])
      expect(one(order + line), line).toEqual(['Bambu PLA Matte / Plum x1', 'Bambu PLA Silk+ / Pink x3']);
    const plum: [string, number][] = [
      ['(11204) / Refill / 1kg\r\n2\r\n$19.99', 2], ['(11204) / Refill / 1kg\n1\n$19.99\nTotal: 7 rolls', 1], ['(11204) / Refill / 1kg\n20% off\n2', 2],
      ['(11204) 1kg\n25 EUR', 1], ['(11204) 1kg\n17 December 2026', 1], ['(11204) 1kg\n12/17/2026', 1], ['(11204) / Refill / 1kg\n$19.99 USD\n2', 2],
      ['3 x 19.99', 3], ['2 x 1kg', 2], ['2x1kg', 2], ['\n11204', 1], ['\t2\t$19.99', 2], [', 3', 3], [' 3', 3], [' (x3)', 3], [',x3', 3], [' 1.75mm 1kg', 1], ['(11204) / 1kg 2 19.99', 2],
    ];
    for (const [rest, n] of plum) expect(one(`PLA Matte Plum ${rest}`), rest).toEqual([`Bambu PLA Matte / Plum x${n}`]);
    expect(one('Bambu PLA Matte Plum\nVariant: Plum (11204) / Refill / 1kg\n1')).toEqual(['Bambu PLA Matte / Plum x1']);
    expect(one('PLA Matte Plum 11204 x2, Dark Red 11202')).toEqual(['Bambu PLA Matte / Plum x2', 'Bambu PLA Matte / Dark Red x1']);
    expect(one('PLA Basic Black 13600 JPY')).toEqual(['Bambu PLA Basic / Black x1']);
    expect(one('Variant: Plum (11204) / Refill / 1kg\r\n2\r\n$19.99\r\nPLA Silk+ Pink x3')).toEqual(['Bambu PLA Matte / Plum x2', 'Bambu PLA Silk+ / Pink x3']);
  });

  it('says so instead of guessing: other brands, other shades, unknown names', () => {
    for (const line of ['Anycubic PLA Silk Gold', 'eSUN PLA Matte Dark Red', 'Jayo PETG Basic Black', 'Generic ABS Black', 'Bambu PLA Basic Light Blue', 'Bambu PETG HF Dark Blue', 'PLA Tough+ Dark Gray']) {
      const r = readList(line, all);
      expect([names(r), r.unknown], line).toEqual([[], [line]]);
    }
    const r = readList('PLA Matte\nVariant: Plum (11204) / 1kg\n1\nUnicorn PLA Rainbow\nThank you for your order', all);
    expect([names(r), r.unknown]).toEqual([['Bambu PLA Matte / Plum x1'], ['Unicorn PLA Rainbow']]);
    expect(one('PLA Matte Plum, Dark Red and Charcoal x2')).toEqual(['Bambu PLA Matte / Plum x1', 'Bambu PLA Matte / Dark Red x1', 'Bambu PLA Matte / Charcoal x2']);
    expect(one('PLA-Matte plum\nBambu Lab PETG HF grey')).toEqual(['Bambu PLA Matte / Plum x1', 'Bambu PETG HF / Gray x1']);
  });

  it('an order adds rolls, a saved list sets them; a long text does not stop the page', () => {
    const list = readList('PLA Matte Plum x3', all).found;
    expect(withRead(list, readList('PLA Matte Plum', all))[0]!.rolls).toBe(4);
    expect(withRead(list, readList(ownedFileText(list, all), all))[0]!.rolls).toBe(3);
    for (const line of ['Variant: Plum (11204) / 1kg\n', 'Variant: Moon (99999) / 1kg\n', 'some other words here\n']) {
      const t = performance.now();
      readList(line.repeat(20_000), all);
      expect(performance.now() - t, line).toBeLessThan(5_000);
    }
  });

  it('every filament is found by its own name and colour', () => {
    const wrong: string[] = [];
    for (const f of all.filter((x) => x.name !== 'Elegoo PLA')) for (const c of f.colours) {
      const r = readList(`${f.name} ${c.name}`, all);
      const got = r.found[0] && all.find((x) => x.id === r.found[0]!.productId);
      if (got?.name !== f.name || r.found[0]!.colour !== c.name) wrong.push(`${f.name} ${c.name} -> ${names(r).join()}`);
    }
    expect(wrong).toEqual([]);
  });

  it('saves to a file and reads it back; narrows the catalogue; drops what is broken', () => {
    const list = readList('PLA Matte Plum x2\nPLA Matte Charcoal\nPETG HF Cream', all).found;
    expect(readList(ownedFileText(list, all), all)).toEqual({ found: list, unknown: [], saved: true });
    expect(ownedProducts(all, list).map((f) => [f.name, f.colours.length])).toEqual([['Bambu PETG HF', 1], ['Bambu PLA Matte', 2]]);
    expect(withRolls(list, list[0]!.productId, 'Plum', 0)).toHaveLength(2);
    expect(parseOwned('[{"productId":"a","colour":"b","rolls":-4},{"productId":1},null]')).toEqual([{ productId: 'a', colour: 'b', rolls: 1 }]);
    expect(parseOwned('{')).toEqual([]);
  });
});
