import { describe, expect, it } from 'vitest';
import { checkFilament, makeSetup, mergeVendors, printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { vendorData } from '@charm-studio/catalog/vendors';
import { commands, createProject, DocumentStore, parseProject, serializeProject } from '@charm-studio/document';
import { FILAMENTS, NEW_FILAMENT, type Filament } from './filaments';
import { readGiven, type Reading } from './given';
import { canChoose, fromRolls, matchRow, materialIn, plainCatalogue, resolve, rowOf, slotColor, spoolOfSlot, withOwn } from './known';

const cat = mergeVendors(bambuCatalog, vendorData), all = plainCatalogue(cat);
const row = (over: Partial<Filament>): Filament => ({ ...NEW_FILAMENT, more: {}, ...over });
const one = (over: Partial<Filament>) => resolve([{ key: 'a', item: row(over) }], cat, all, true).refs.get('a')!;
const nameOf = (id: string | undefined) => all.find((f) => f.id === id)?.name;

describe('rows and the catalog (W-71)', () => {
  it('every filament of the catalog is found again by its own row', () => {
    const wrong: string[] = [];
    for (const f of all) for (const c of f.colours) { const m = matchRow(rowOf(f, c), all).known; if (m?.productId !== f.id || m.colour !== c.name) wrong.push(`${f.name} ${c.name} -> ${nameOf(m?.productId)} ${m?.colour}`); }
    expect(wrong).toEqual([]);
  });
  it('finds it the way people write it, and takes nothing that is only near', () => {
    for (const over of [{ brand: 'Bambu', product: 'PLA Matte', colour: 'plum' }, { brand: 'Bambu Lab', product: 'Matte', material: 'PLA', colour: 'Plum' }, { product: 'Bambu PLA Matte', colour: 'Plum' }, { brand: 'Bambu Lab', product: 'PLA Matte', code: '11204' }, { product: 'PLA Matte', colour: 'Plum', code: '11204' }])
      expect(nameOf(matchRow(row(over), all).known?.productId), JSON.stringify(over)).toBe('Bambu PLA Matte');
    for (const over of [{ brand: 'Acme', product: 'PLA Matte', colour: 'Plum' }, { brand: 'Acme', product: 'PLA Matte', code: '11204' }, { brand: 'Bambu Lab', product: 'PLA Matte', colour: 'Dusty Plum' }, { product: 'Nice', code: '11204' }])
      expect(matchRow(row(over), all).known, JSON.stringify(over)).toBeNull();
  });
  it('the material is the one that is named, and a filled one is never the plain one', () => {
    expect(['PLA', 'pla+', 'Silk PLA', 'PLA-CF', 'PETG HF', 'TPU 95A', 'Unknownium', 'Superfil', 'PLA CF10'].map((s) => materialIn(s, cat))).toEqual(['PLA', 'PLA', 'PLA', 'PLA-CF', 'PETG', 'TPU', null, null, expect.not.stringMatching(/^PLA$/) as unknown]);
  });
});

describe('what the catalog does not know', () => {
  it('prints with the general settings of its material, at their temperature', () => {
    const { product, own, spool } = one({ brand: 'Acme', product: 'PLA Glow', material: 'PLA', colour: 'Plum', hex: ['#7A3E9D'] }), c = product.own!.custom!;
    expect([own, product.vendor, product.name, spool.hex, canChoose(product)]).toEqual([true, 'Acme', 'Acme PLA Glow', ['#7A3E9D'], true]);
    expect((c.nozzleTempC.min + c.nozzleTempC.max) / 2).toBe(220);
    const slot = slotFor(product, spool);
    expect([slot.productId, slot.custom, slot.vendor, slot.hex]).toEqual([null, c, 'Acme', '#7A3E9D']);
    const more = withOwn(cat, [product]), s = new DocumentStore(createProject('x')), a = commands.addPrimitive(s, 'box', {}), b = commands.addPrimitive(s, 'box', {});
    commands.printWith(s, [a], slot); commands.printWith(s, [b], slot);
    expect(s.project.printing.filaments).toHaveLength(1);
    // In a file and back, and found among one's own again.
    expect(spoolOfSlot(more, parseProject(serializeProject(s.project)).printing.filaments[0])).toEqual({ productId: product.id, colour: 'Plum' });
    expect(plainCatalogue(more)).toBe(all);
  });
  it('finds one without a color name in a design saved when that was spelled another way', () => {
    const { product, spool } = one({ brand: 'Acme', product: 'PLA Glow', material: 'PLA', colour: '', code: '', hex: ['#7A3E9D'] }), slot = slotFor(product, spool), more = withOwn(cat, [product]);
    expect(slot.colourName).toBe('Unnamed color');
    expect(slotColor(more, { ...slot, colourName: 'Unnamed colo\u0075r' })).toEqual({ product, color: spool });
    expect(slotColor(more, { ...slot, colourName: 'Other' })).toBeNull();
    for (const colourName of ['Unnamed color', 'Unnamed colo\u0075r']) expect(spoolOfSlot(more, { ...slot, colourName })).toEqual({ productId: product.id, colour: 'Unnamed color' });
  });
  it('another color of a known filament prints as that filament', () => {
    const { product, spool, own } = one({ brand: 'Bambu Lab', product: 'PLA Basic', colour: 'Special Edition', hex: ['#123456'] }), slot = slotFor(product, spool);
    expect([own, slot.productId, slot.custom, slot.hex, slot.colourName]).toEqual([true, 'GFA00', null, '#123456', 'Special Edition']);
    const printer = makeSetup(printerById(cat, 'N2S')!, 0.4);
    for (const s of [slot, slotFor(one({ brand: 'Acme', product: 'PLA Glow', material: 'PLA', colour: 'Plum' }).product, null)]) expect(checkFilament(cat, printer, { ...s, id: 'x' }).issues.filter((i) => i.severity === 'error')).toEqual([]);
  });
  it('guesses a color from its name and says so; without a material nobody can print it', () => {
    expect(one({ brand: 'Acme', product: 'PLA', colour: 'Dusty Charcoal' })).toMatchObject({ guessed: true, own: true });
    const odd = one({ brand: 'Acme', product: 'Mystery', colour: 'Plum' });
    expect([canChoose(odd.product), odd.product.own!.custom]).toEqual([false, null]);
  });
});

describe('the list of before, and what is given', () => {
  it('keeps every roll with its time, also one the catalog has no longer', () => {
    const got = fromRolls([{ productId: 'GFA00', colour: 'Jade White', rolls: 2, at: 7 }, { productId: 'gone-1', colour: 'Sky', rolls: 1, at: 3 }, { productId: 'GFA00', colour: 'Black', rolls: 0, at: 9 }], all);
    expect([...got.values()].map((e) => [e.item?.brand, e.item?.product, e.item?.colour, e.item?.rolls, e.at])).toEqual([['Bambu Lab', 'PLA Basic', 'Jade White', 2, 7], ['', 'gone-1', 'Sky', 1, 3], [undefined, undefined, undefined, undefined, 9]]);
    for (const e of got.values()) if (e.item) expect(e.key).toBe(FILAMENTS.keyOf(e.item));
  });
  it('an order adds rolls and keeps the lines it does not know apart; a CSV is the stock', () => {
    const order = readGiven('Bambu PLA Matte Plum x2\nUnicorn PLA Rainbow x3', cat) as Reading;
    expect([order.stock, order.rows.map((r) => [r.item.brand, r.item.product, r.item.colour, r.item.rolls, r.on])]).toEqual([false, [['Bambu Lab', 'PLA Matte', 'Plum', 2, true], ['', 'Unicorn PLA Rainbow', '', 3, false]]]);
    const csv = readGiven('Brand;Product;Color;Rolls\nAcme;PLA Glow;Sky;3\nAcme;PLA Glow;Mint;lots', cat) as Reading;
    expect([csv.stock, csv.rows.length, csv.bad.length]).toEqual([true, 1, 1]);
  });
});
