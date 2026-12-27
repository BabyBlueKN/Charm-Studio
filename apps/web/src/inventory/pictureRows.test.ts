/** What stands in an order becomes rows (W-71). The lines are written here as the reader of letters gives them; the pictures are in e2e/order-pictures.spec.ts. */
import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { joinPictures, NAMED_TWICE, TOO_MANY, TWICE, TWO_PRICES } from './fromPictures';
import { NEW_FILAMENT, type Filament } from './filaments';
import { withMissed, type Box, type Line } from './lines';
import { priceOf } from './given';
import { dayIn, readRows, weightIn, type PictureRow } from './pictureRows';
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
    // Something else is in the sum, so it does not say whether two rolls or one cost $19.99.
    expect(read.rows.map((r) => [r.item.price, r.cost])).toEqual([['', '$19.99'], ['$21.99', undefined]]);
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
    expect(rows.map((r) => [r.item.product, r.item.colour, r.item.rolls, r.cost])).toEqual([['PLA Matte', 'Mandarin Orange', 2, '$17.99'], ['PLA Basic', 'Beige', 5, '$16.99']]);
  });
  it('finds the rolls before the name, and at the right side of a wide column', () => {
    expect(readRows([line(0, [[0, '2x Bambu PLA Matte Plum']])], cat).rows[0]!.item.rolls).toBe(2);
    expect(readRows([line(0, [[0, 'Filament'], [600, 'Qty'], [900, 'Price']]), line(40, [[0, 'Bambu PLA Matte Plum'], [780, '6'], [900, '$19.99']])], cat).rows[0]!.item.rolls).toBe(6);
  });
  it('reads what a roll weighs, and says when that is in doubt', () => {
    for (const [t, grams] of [['1 kg', 1000], ['1,000 g', 1000], ['1.000 g', 1000], ['0.75 kg', 750], ['0,250 kg', 250], ['250g', 250], ['1kg spool, 1000 g', 1000]] as const) expect(weightIn(t), t).toEqual({ grams, unsure: null });
    for (const [t, grams] of [['1 250 g', 250], ['1 kg and 250 g', 1000], ['5 g', 5], ['0.001 g', 1]] as const) { const w = weightIn(t)!; expect([w.grams, !!w.unsure], t).toEqual([grams, true]); }
    expect(weightIn('PLA Matte 1.75 mm')).toBeNull();
    const [r] = readRows([line(0, [[0, 'Bambu PLA Matte Plum 1,000 g'], [700, 'Qty: 1'], [820, '$19.99']])], cat).rows;
    expect([r!.item.grams, r!.unsure]).toEqual([1000, []]);
  });
  it('asks whose price it is without doubting the filament', () => {
    const [r] = readRows([line(0, [[0, 'Bambu PLA Matte Plum 1kg'], [700, 'Qty: 2'], [820, '$19.99']])], cat).rows;
    expect([r!.unsure, r!.item.price, r!.cost]).toEqual([[], '', '$19.99']);
    expect([priceOf({ cost: '$40.00' }, 2), priceOf({ cost: '$40.00', answer: 'one' }, 2), priceOf({ cost: '40,00 €', answer: 'all' }, 2), priceOf({ cost: '$40.00' }, 1), priceOf({ cost: '$23.99', answer: 'all' }, 2)]).toEqual(['', '$40.00', '20,00 €', '$40.00', '$12.00']);
  });
  it('knows the price of a whole line by its heading or its words, and that of one roll too', () => {
    const table = (head: string, at = 820) => readRows([line(0, [[0, 'Item'], [700, 'Qty'], [820, head]]), line(50, [[0, 'Bambu PLA Matte Plum 1kg'], [710, '2'], [at, '$40.00']])], cat).rows.map((r) => [r.item.rolls, r.item.price, r.cost]);
    for (const h of ['Line total', 'Total', 'Amount', 'Gesamt']) expect(table(h), h).toEqual([[2, '$20.00', undefined]]);
    expect(table('Unit price')).toEqual([[2, '$40.00', undefined]]);
    // At the right side of the last column, far from its heading.
    expect(table('Price each', 1100)).toEqual([[2, '$40.00', undefined]]);
    expect(table('Price')).toEqual([[2, '', '$40.00']]);
    const said = (price: string) => readRows([line(0, [[0, 'Bambu PLA Matte Plum 1kg'], [700, 'Qty: 2'], [820, price]])], cat).rows.map((r) => r.item.price);
    expect([said('$40.00 total'), said('$20.00 each')]).toEqual([['$20.00'], ['$20.00']]);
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
  const seen = (colour: string, rolls: number, order: string, grams = 1000) => ({ item: { ...NEW_FILAMENT, more: {}, brand: 'Bambu Lab', product: 'PLA Basic', colour, rolls, grams } as Filament, unsure: [] as string[], asks: [] as string[], box: [0, 0, 1, 1] as Box, cut: '', order });
  it('counts a filament on two pictures of one order once, and says so', () => {
    const [r, ...none] = joinPictures([[seen('Blue', 2, 'A1')], [seen('Blue', 2, 'A1')]]);
    expect([r!.item.rolls, r!.unsure, none]).toEqual([2, [TWICE], []]);
  });
  it('keeps two orders as two purchases, and counts each once however many pictures there are', () => {
    const rolls = (pages: string[]) => joinPictures(pages.map((o) => [seen('Blue', 1, o)])).map((r) => [r.order, r.item.rolls, r.unsure]);
    expect(rolls(['A', 'B', 'B'])).toEqual([['A', 1, []], ['B', 1, [TWICE]]]);
    expect(rolls(['B', 'A', 'B'])).toEqual([['B', 1, [TWICE]], ['A', 1, []]]);
    // One whose order was not read can be any of them.
    expect(rolls(['', 'A', 'B'])).toEqual([['A', 1, [TWICE]], ['B', 1, []]]);
  });
  it('adds up what one picture names twice, but not beyond what a filament can have', () => {
    const rows = (a: number, b: number) => joinPictures([[seen('Blue', a, 'A'), seen('Blue', b, 'A')]]).map((r) => [r.item.rolls, r.unsure]);
    expect(rows(2, 3)).toEqual([[5, [NAMED_TWICE]]]);
    expect(rows(60, 60)).toEqual([[60, [TOO_MANY]], [60, [TOO_MANY]]]);
  });
  it('keeps two prices apart when no order was read, and asks when one order names both', () => {
    const at = (price: string, order: string, cost?: string) => { const s = seen('Blue', 2, order); return { ...s, item: { ...s.item, price }, ...(cost && { cost }) }; };
    expect(joinPictures([[at('$20.00', '')], [at('$25.00', '')]]).map((r) => [r.item.rolls, r.item.price])).toEqual([[2, '$20.00'], [2, '$25.00']]);
    expect(joinPictures([[at('', '', '$40.00')], [at('', '', '$50.00')]]).map((r) => r.cost)).toEqual(['$40.00', '$50.00']);
    expect(joinPictures([[at('$20.00', 'A'), at('$25.00', 'A')]]).map((r) => [r.item.rolls, r.item.price, r.asks])).toEqual([[4, '', [TWO_PRICES]]]);
    // Seen on two pictures: the clear one counts.
    expect(joinPictures([[at('', 'A', '$40.00')], [at('$20.00', 'A')]]).map((r) => [r.item.price, r.cost])).toEqual([['$20.00', undefined]]);
  });
  it('keeps rolls of another weight apart', () => {
    expect(joinPictures([[seen('Blue', 1, 'A', 250), seen('Blue', 1, 'A', 1000)]]).map((r) => [r.item.rolls, r.item.grams, r.unsure])).toEqual([[1, 250, []], [1, 1000, []]]);
  });
  it('knows the same order again in any order of its rows, and not another one', () => {
    const rows = (l: readonly [string, number][]) => l.map(([c, n], id) => ({ id, item: seen(c, n, '').item, unsure: [], on: true }));
    expect(markOf(rows([['Blue', 2], ['Red', 1]]))).toBe(markOf(rows([['Red', 1], ['Blue', 2]])));
    expect(markOf(rows([['Blue', 2]]))).not.toBe(markOf(rows([['Blue', 3]])));
  });
});
