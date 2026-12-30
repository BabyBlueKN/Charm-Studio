/** What stands in an order becomes rows (W-71). The lines are written here as the reader of letters gives them; the pictures are in e2e/order-pictures.spec.ts. */
import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { joinPictures, MAYBE_TWICE, NAMED_TWICE, TOO_MANY, TWICE, TWO_PRICES } from './fromPictures';
import { centsOf, NEW_FILAMENT, type Filament } from './filaments';
import { withMissed, type Box, type Line } from './lines';
import { eachOf, priced, priceOf } from './given';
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
    expect(read.rows.map((r) => [r.item.price, r.cost])).toEqual([['', '$19.99'], ['$21.99', '$21.99']]);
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
  it('marks a row without a price beside others that have one, since its number of rolls may be read wrong too', () => {
    const order = (prices: readonly string[]) => readRows([['PLA Basic Blue', 'x 2'], ['PLA Matte Plum', 'x 2'], ['PLA Basic Red', 'x 1'], ['PETG HF Black', 'x 1']].map(([name, n], i) => line(60 * i, [[0, `Bambu Lab ${name} 1kg`], [700, n!], ...(prices[i] ? [[800, prices[i]] as [number, string]] : [])])), cat).rows.map((r) => r.unsure.length > 0);
    expect(order(['$39.98', '', '', '$18.99'])).toEqual([false, true, true, false]);
    expect(order(['$39.98', '', '', ''])).toEqual([false, true, true, true]);
    // A packing slip has no prices at all.
    expect(order([])).toEqual([false, false, false, false]);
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
  /** Rows of an order with a coloured square before each: the squares are read as high letters. */
  const squares = (noise: number): Line[] => ([['PLA Basic', 'Jade White (10100)', '3', '$59.97'], ['PLA Matte', 'Plum (11204)', '1', '$21.99'], ['PLA Silk+', 'Baby Blue (13603)', '2', '$49.98'], ['PETG HF', 'Black (33102)', '1', '$18.99']] as const).flatMap(([name, colour, n, price], i) => {
    const y = 93 * i, l = line(y + 9, [[80, name]]), high = (text: string, x: number, t: number) => ({ text, sure: 45, box: [x, t, x + 24, t + noise] as Box });
    return [{ ...l, words: [high('N', 40, y), ...l.words] }, line(y + 22, [[820, `x ${n}`], [900, price]]), (() => { const c = line(y + 40, [[80, `${colour} / Filament with spool / 1 kg`]]); return { ...c, words: [high('hs', 0, y + 30), ...c.words] }; })()];
  });
  it('is not misled by the letters it sees in small pictures', () => {
    expect(readRows(squares(45), cat).rows.map((r) => [r.item.colour, r.item.rolls, r.total ?? r.cost, r.unsure])).toEqual([['Jade White', 3, '$59.97', []], ['Plum', 1, '$21.99', []], ['Baby Blue', 2, '$49.98', []], ['Black', 1, '$18.99', []]]);
  });
  it('marks a row that has the numbers of two', () => {
    const [r] = readRows([line(0, [[0, 'Bambu PLA Matte Plum 1kg'], [700, 'x 1'], [820, '$21.99']]), line(26, [[700, 'x 2'], [820, '$49.98']])], cat).rows;
    expect(r!.unsure.join()).toContain('1 and 2');
    const [two] = readRows([line(0, [[0, 'Bambu PLA Matte'], [700, 'x 1']]), line(26, [[0, 'Plum (11204) / Marine Blue (11600)']])], cat).rows;
    expect(two!.unsure.join()).toContain('11204 and 11600');
    // The sign before the number is easily read twice.
    expect(readRows([line(0, [[0, 'Bambu PLA Matte Plum 1kg'], [700, 'Xx 2']])], cat).rows[0]!.item.rolls).toBe(2);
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
  it('keeps the total of a line when the number of rolls is put right', () => {
    const row = (head: string, n: string, price: string) => readRows([line(0, [[0, 'Item'], [700, 'Qty'], [820, head]]), line(50, [[0, 'Bambu PLA Matte Plum 1kg'], [710, n], [820, price]])], cat).rows[0]!;
    const put = (r: PictureRow, rolls: number) => priced(r, { ...r.item, rolls }).item.price;
    const two = row('Line total', '2', '$40.00');
    expect([two.item.price, put(two, 4), put(two, 1)]).toEqual(['$20.00', '$10.00', '$40.00']);
    expect(put(row('Line total', '1', '$40.00'), 4)).toBe('$10.00');
    // A price of one roll stays, and one that is not clear is asked about as soon as there are two.
    expect([put(row('Unit price', '2', '$20.00'), 4), put(row('Price', '1', '$20.00'), 2)]).toEqual(['$20.00', '']);
    // Written by hand, it is the price of one roll from then on.
    const own = { ...two, ...priced(two, { ...two.item, price: '$15.00' }) };
    expect(priced(own, { ...own.item, rolls: 5 }).item.price).toBe('$15.00');
    expect(row('Line total', '12', '$1,234.80').item.price).toBe('$102.90');
  });
  it('divides whole cents, half a cent up', () => {
    expect([['$20.15', 2], ['$23.99', 2], ['20,15 €', 2], ['1.234,50 €', 10], ['$1,000.00', 3]].map(([p, n]) => eachOf(p as string, n as number))).toEqual(['$10.08', '$12.00', '10,08 €', '123,45 €', '$333.33']);
    for (let cents = 1; cents < 30_000; cents += 7) for (let n = 1; n <= 12; n++) if (centsOf(eachOf(`$${(cents / 100).toFixed(2)}`, n)) !== Math.floor((2 * cents + n) / (2 * n))) throw new Error(`${cents} for ${n}`);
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
  it('counts one purchase once when one picture has the price of a roll and the other one that is not clear', () => {
    const at = (price: string, more: { cost?: string; total?: string } = {}, order = '', rolls = 2) => { const s = seen('Blue', rolls, order); return { ...s, item: { ...s.item, price }, ...more }; };
    const joined = (...pages: ReturnType<typeof at>[]) => joinPictures(pages.map((p) => [p])).map((r) => [r.item.rolls, r.item.price, r.cost, r.unsure]);
    expect(joined(at('$20.00'), at('', { cost: '$40.00' }))).toEqual([[2, '$20.00', undefined, [MAYBE_TWICE]]]);
    expect(joined(at('', { cost: '$40.00' }), at('$20.00'))).toEqual([[2, '$20.00', undefined, [MAYBE_TWICE]]]);
    expect(joined(at('', { cost: '$40.00' }), at('', { cost: '$40.00' }))).toEqual([[2, '', '$40.00', [MAYBE_TWICE]]]);
    expect(joined(at('$10.08', { total: '$20.15' }), at('', { cost: '$20.15' }))).toEqual([[2, '$10.08', undefined, [MAYBE_TWICE]]]);
    expect(joined(at('$20.00'), at('$20.00', { total: '$40.00' }))).toEqual([[2, '$20.00', undefined, [TWICE]]]);
    // The currency is kept from whichever picture has it, so that another one is another purchase.
    expect(joined(at('20.00'), at('$20.00'), at('€20,00'))).toEqual([[2, '$20.00', undefined, [TWICE]], [2, '€20,00', undefined, []]]);
    expect(joined(at('', { cost: '40.00' }), at('', { cost: '$40.00' }), at('', { cost: '€40.00' }))).toEqual([[2, '', '$40.00', [MAYBE_TWICE]], [2, '', '€40.00', []]]);
    // Neither price of the one fits the other: two purchases.
    expect(joined(at('$25.00'), at('', { cost: '$40.00' }))).toHaveLength(2);
    // One order, and two prices that do not go together: nobody guesses.
    expect(joined(at('$20.00', {}, 'A'), at('$25.00', {}, 'A'))).toEqual([[2, '', undefined, [TWICE]]]);
  });
  it('gives the right rolls and value for any order, on one picture or two', () => {
    let seed = 20261227;
    const rnd = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
    const usd = (c: number): string => `$${(c / 100).toFixed(2).replace(/(\d)(?=\d{3}\.)/, '$1,')}`, NAMES = ['Bambu PLA Matte Plum 1kg', 'Bambu PLA Basic Blue 1kg', 'Bambu PETG HF Red 1kg'];
    for (let k = 0; k < 300; k++) {
      const order = NAMES.slice(0, 1 + rnd(3)).map((name) => { const rolls = 1 + rnd(12), each = 500 + rnd(9500); return { name, rolls, each, all: rnd(2) ? rolls * each : Math.max(rolls * each - rnd(rolls), 1) }; });
      const modes = Array.from({ length: 1 + rnd(2) }, () => ['Line total', 'Unit price', 'Price', 'Price'][rnd(4)]!), ofAll = modes.map((m) => m === 'Line total' || (m === 'Price' && rnd(2) > 0));
      // A shop that takes cents off the whole line writes no price of one roll with it.
      if (ofAll.includes(false)) for (const o of order) o.all = o.rolls * o.each;
      const summed = rnd(2) > 0;
      const pages = modes.map((head, i) => readRows([line(0, [[0, 'Item'], [700, 'Qty'], [820, head]]), ...order.map((o, j) => line(50 + 50 * j, [[0, o.name], [710, String(o.rolls)], [820, usd(ofAll[i] ? o.all : o.each)]])), ...(summed ? [line(250, [[0, 'Total'], [820, usd(order.reduce((n, o) => n + o.all, 0))]])] : [])], cat).rows.map((r) => ({ ...r, cut: '', order: '' })));
      const what = JSON.stringify({ k, order, modes, ofAll, summed }), rows = joinPictures(pages);
      expect(rows.length, what).toBe(order.length);
      for (const [j, o] of order.entries()) {
        const r = rows[j]!, all = r.cost === undefined ? undefined : r.cost === usd(o.all) ? 'all' as const : 'one' as const;
        expect(r.item.rolls, what).toBe(o.rolls);
        if (r.cost !== undefined && o.rolls > 1) expect(r.item.price, what).toBe('');
        const value = (rolls: number): number => (centsOf(priceOf({ cost: r.cost ?? (r.total === undefined ? r.item.price : undefined), total: r.total, answer: all ?? 'one' }, rolls)) ?? NaN) * rolls;
        // The list keeps the price of one roll, so half a cent a roll can be lost.
        expect(Math.abs(value(o.rolls) - o.all), what).toBeLessThanOrEqual(o.rolls / 2);
        if (r.total !== undefined || all === 'all') { const n = 1 + rnd(12); expect(Math.abs(value(n) - o.all), what).toBeLessThanOrEqual(n / 2); }
        // Counted once of two pictures, and never ticked without someone looking.
        expect(r.unsure.length, what).toBe(pages.length - 1);
      }
    }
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

it('reads fractional kilograms and leaves a weight that cannot be read blank for review', () => {
  const read = (text: string) => readRows([line(0, [[0, 'PLA Black Qty 1 ' + text]])], cat).rows[0]!;
  for (const text of ['.5 kg', ',5 kg']) expect(read(text).item.grams).toBe(500);
  for (const text of ['1 lb', '12 oz', '99999 kg']) {
    const row = read(text);
    expect(row.item.grams).toBe(0);
    expect(row.unsure.join()).toMatch(/weight/i);
  }
  const none = read('');
  expect(none.item.grams).toBe(1000);
  expect(none.unsure.join()).not.toMatch(/weight/i);
});
