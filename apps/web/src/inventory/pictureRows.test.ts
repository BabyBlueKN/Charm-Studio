/** What stands in an order becomes rows (W-71). The lines are written here as the reader of letters gives them; the pictures are in e2e/order-pictures.spec.ts. */
import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { TWICE, joinPictures } from './fromPictures';
import { NEW_FILAMENT, type Filament } from './filaments';
import { dayIn, readRows, withMissed, type Box, type Line, type PictureRow } from './pictureRows';
import { markOf } from './readBefore';

/** One line of print: pieces that start at `x`, letters 10 wide and 20 high. `slope`: down for each point to the right. */
const line = (y: number, pieces: readonly [x: number, text: string][], { sure = 95, slope = 0 } = {}): Line => ({
  slope,
  words: pieces.flatMap(([x, text]) => { let at = x; return text.split(' ').map((w) => { const l = at, down = slope * l, box: Box = [l, y + down, l + 10 * w.length, y + 20 + down]; at += 10 * (w.length + 1); return { text: w, sure, box }; }); }),
});
const short = (rows: readonly PictureRow[]): string[] => rows.map(({ item: i }) => `${i.brand} ${i.product} ${i.colour} x${i.rolls}${i.price ? ` ${i.price}` : ''}`);
const table = (more: { slope?: number } = {}): Line[] => [
  line(0, [[0, 'Order date Dec 14, 2026']], more),
  line(60, [[0, 'Item'], [700, 'Qty'], [800, 'Price']], more),
  line(110, [[0, 'Bambu Lab PLA Basic Blue 1kg'], [700, '2'], [800, '$19.99']], more),
  line(160, [[0, 'Bambu Lab PLA Matte Plum 1kg'], [700, '1'], [800, '$21.99']], more),
  line(210, [[0, 'Hardened steel nozzle 0.4 mm'], [700, '1'], [800, '$12.00']], more),
  line(260, [[600, 'Total'], [800, '$73.97']], more),
];

describe('a picture of an order', () => {
  it('gives the filaments with their rolls, price and day, and leaves the other things out', () => {
    const read = readRows(table(), cat);
    expect(short(read.rows)).toHaveLength(2);
    expect(read.rows.map((r) => [r.item.brand, r.item.product, r.item.colour, r.item.rolls])).toEqual([['Bambu Lab', 'PLA Basic', 'Blue', 2], ['Bambu Lab', 'PLA Matte', 'Plum', 1]]);
    expect(read.rows.every((r) => /19[.,]99|21[.,]99/.test(r.item.price))).toBe(true);
    expect(read.bought).toBe('2026-12-14');
    expect(read.rows.every((r) => r.item.bought === '2026-12-14')).toBe(true);
  });
  it('reads a paper that lies askew the same', () => {
    expect(short(readRows(table({ slope: 0.02 }), cat).rows)).toEqual(short(readRows(table(), cat).rows));
  });
  it('marks what was hard to read instead of trusting it', () => {
    const rows = readRows([line(0, [[0, 'Bambu Lab PLA Basic Blue 1kg'], [700, 'Qty: 1']], { sure: 30 })], cat).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.unsure.length).toBeGreaterThan(0);
  });
  it('does not take a maker it does not know for Bambu Lab', () => {
    const [r] = readRows([line(0, [[0, 'Nordlicht PETG 1.75mm 1kg'], [700, 'Qty: 1'], [820, '$23.00']]), line(30, [[0, 'Color: Fjord Blue']])], cat).rows;
    expect(r!.item).toMatchObject({ brand: 'Nordlicht', colour: 'Fjord Blue' });
  });
  it('reads a name that stands between the two lines beside it', () => {
    const rows = readRows([['Mandarin Orange (11300)', 'PLA Matte', 'x 2', '$17.99'], ['Beige (10201)', 'PLA Basic', 'x 5', '$16.99']].flatMap(([colour, name, n, price], i) => [line(100 * i, [[300, colour!]]), line(100 * i + 11, [[0, name!], [700, n!], [800, price!]]), line(100 * i + 23, [[300, 'Refill / 1 kg']])]), cat).rows;
    expect(rows.map((r) => [r.item.product, r.item.colour, r.item.rolls, r.item.price])).toEqual([['PLA Matte', 'Mandarin Orange', 2, '$17.99'], ['PLA Basic', 'Beige', 5, '$16.99']]);
  });
  it('finds the rolls before the name, and at the right side of a wide column', () => {
    expect(readRows([line(0, [[0, '2x Bambu PLA Matte Plum']])], cat).rows[0]!.item.rolls).toBe(2);
    expect(readRows([line(0, [[0, 'Filament'], [600, 'Qty'], [900, 'Price']]), line(40, [[0, 'Bambu PLA Matte Plum'], [780, '6'], [900, '$19.99']])], cat).rows[0]!.item.rolls).toBe(6);
  });
  it('has no rows for a picture without filament', () => {
    expect(readRows([line(0, [[0, 'Paper towels, 6 double rolls'], [700, '1'], [800, '$7.97']])], cat).rows).toEqual([]);
    expect(readRows([], cat)).toMatchObject({ rows: [], bought: '' });
  });
  it('knows the day in the ways shops write it', () => {
    for (const t of ['Dec 14, 2026', '14 December 2026', '2026-12-14']) expect(dayIn(t), t).toBe('2026-12-14');
    expect(dayIn('no day here')).toBe('');
  });
  it('adds from the second reading only what the first has passed over', () => {
    const a = line(0, [[0, 'PLA Basic Blue']]), b = line(50, [[0, 'PLA Matte Plum']]);
    expect(withMissed([a], [a, b]).flatMap((l) => l.words.map((w) => w.text)).join(' ')).toBe('PLA Basic Blue PLA Matte Plum');
  });
});

describe('several pictures', () => {
  const seen = (colour: string, rolls: number, order: string) => ({ item: { ...NEW_FILAMENT, more: {}, brand: 'Bambu Lab', product: 'PLA Basic', colour, rolls } as Filament, unsure: [] as string[], box: [0, 0, 1, 1] as Box, cut: '', order });
  it('counts a filament on two pictures of one order once, and says so', () => {
    const [r, ...none] = joinPictures([[seen('Blue', 2, 'A1')], [seen('Blue', 2, 'A1')]]);
    expect([r!.item.rolls, r!.unsure, none]).toEqual([2, [TWICE], []]);
  });
  it('adds it up from two orders', () => {
    const all = joinPictures([[seen('Blue', 2, 'A1')], [seen('Blue', 1, 'B7'), seen('Red', 1, 'B7')]]);
    expect(all.map((r) => r.item.rolls)).toEqual([3, 1]);
    expect(all[0]!.unsure).toHaveLength(1);
  });
  it('knows the same order again in any order of its rows, and not another one', () => {
    const rows = (l: readonly [string, number][]) => l.map(([c, n], id) => ({ id, item: seen(c, n, '').item, unsure: [], on: true }));
    expect(markOf(rows([['Blue', 2], ['Red', 1]]))).toBe(markOf(rows([['Red', 1], ['Blue', 2]])));
    expect(markOf(rows([['Blue', 2]]))).not.toBe(markOf(rows([['Blue', 3]])));
  });
});
