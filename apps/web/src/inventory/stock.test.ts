/** The stored list (W-71): it never becomes one that cannot be opened again, and one that cannot be read is brought back. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryShelf } from '@charm-studio/persistence';
import { FILAMENTS, gramsLeft, NEW_FILAMENT, withRolls, type Filament } from './filaments';
import { lookAgain, PRINTS_KEY, setShelf, STOCK_KEY } from './room';
import { addRows, removeRow, setLefts, setRolls, setRow, stockNow, takeList, takeStock, useStock } from './stock';
import { loadCatalog, usePrinting } from '../printing/printing';
import { plainCatalogue, rowOf } from './known';
import { plainText, readSent, toSend, type Entry } from './table';

const kept = vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear() });
  vi.stubGlobal('Worker', class { postMessage() {} terminate() {} addEventListener() {} });
  return kept;
});
const f = (colour: string, more: Partial<Filament> = {}): Filament => ({ ...NEW_FILAMENT, more: {}, brand: 'Maker', product: 'PLA', material: 'PLA', colour, ...more });
const entry = (item: Filament, at = 5): Entry<Filament> => ({ key: FILAMENTS.keyOf(item), at, item });
let shelf: InventoryShelf, n = 0;
/** What another window stores: the list as it stands in the browser. */
const put = (raw: string, place = 'filaments') => shelf.change(() => ({ put: { [place]: raw, taken: '1' }, value: null }));
const store = (items: Filament[], joined = false) => put(JSON.stringify({ ...toSend(FILAMENTS, items.map((i) => entry(i))), joined })).then(lookAgain);
const raw = async (place = 'filaments') => (await shelf.read()).kept.get(place) as string;
/** What a new window would open. */
const opens = async () => readSent(FILAMENTS, JSON.parse(await raw()));
const many = (n: number) => Array.from({ length: n }, (_, i) => f(`Colour ${i}`));

beforeEach(async () => { kept.clear(); shelf = new InventoryShelf(`stock-${n++}`); setShelf(shelf); await store([f('Blue'), f('Red')]); });

describe('what is stored can always be opened again', () => {
  it('refuses filaments beyond what a list holds, and changes nothing', async () => {
    await store(many(1999));
    const was = await raw();
    expect(await addRows([f('One'), f('Two')])).toMatchObject({ kept: false, why: expect.stringMatching(/2000 filaments at most/) });
    expect(await raw()).toBe(was);
    expect(await addRows([f('One')])).toMatchObject({ kept: true, why: null });
    expect((await opens())!.size).toBe(2000);
  });
  it('refuses more rolls than a filament can have, new or on the list', async () => {
    expect(await addRows([f('Green', { rolls: 120 })])).toMatchObject({ kept: false, why: expect.stringMatching(/99 is the most/) });
    expect(await addRows([f('Blue', { rolls: 60 }), f('Blue', { rolls: 60 })])).toMatchObject({ kept: false, why: expect.stringMatching(/99 rolls/) });
    expect(stockNow().get(FILAMENTS.keyOf(f('Blue')))!.item!.rolls).toBe(1);
  });
  it('refuses a value it could not read, also by hand, and the row keeps its name', async () => {
    const key = FILAMENTS.keyOf(f('Blue'));
    expect(await setRow(key, f('Sky', { left: 12.5 }), f('Blue'))).toMatchObject({ key, kept: false, why: expect.stringMatching(/cannot be kept/) });
    expect((await opens())!.has(key)).toBe(true);
  });
  it('refuses a joined list that is too long, and keeps its own', async () => {
    await store(many(1500));
    await expect(takeStock(new Map(Array.from({ length: 1500 }, (_, i) => entry(f(`Other ${i}`))).map((e) => [e.key, e])))).rejects.toThrow(/2000/);
    expect((await opens())!.size).toBe(1500);
  });
  it('forgets the oldest removals beyond what is remembered', async () => {
    const gone = Array.from({ length: 5000 }, (_, i) => ({ key: `maker | pla | old ${i}`, at: 5 + i }));
    await put(JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue')), entry(f('Red'))]), removed: gone, joined: true }));
    expect((await removeRow(FILAMENTS.keyOf(f('Blue')))).kept).toBe(true);
    expect((await opens())!.get(FILAMENTS.keyOf(f('Red')))!.item).toBeTruthy();
    expect((await opens())!.get(FILAMENTS.keyOf(f('Blue')))!.item).toBeNull();
  });
  it('cuts long words so that they can be read again', async () => {
    for (const s of [`${'a'.repeat(199)} b`, `${'a'.repeat(199)}😀`]) { const cut = plainText(s); expect(plainText(cut)).toBe(cut); expect((await addRows([f(cut)])).kept).toBe(true); }
    expect((await opens())).not.toBeNull();
  });
});

describe('a list that cannot be read', () => {
  it('is brought back as it was before the last change, and the unread one is kept aside', async () => {
    await addRows([f('Green')]);
    await addRows([f('Plum')]);
    await put('{"half');
    await lookAgain();
    expect([...stockNow().values()].map((e) => e.item!.colour)).toEqual(['Blue', 'Red', 'Green']);
    expect(useStock.getState().back).toMatch(/brought back/);
    // Looking changes nothing; the first change does, and keeps it.
    expect(await raw()).toBe('{"half');
    expect((await addRows([f('Sky')])).kept).toBe(true);
    expect((await opens())!.size).toBe(4);
    expect(await raw('filaments-unread')).toBe('{"half');
  });
  it('without a list from before gives every row and removal that can be read, as they are', async () => {
    const text = JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue', { rolls: 120 })), entry(f('Red', { rolls: 2 })), { key: 'x', at: 0, item: f('Lost') }]), removed: [{ key: 'maker | pla | old', at: 7 }, { key: '', at: 7 }], joined: true });
    setShelf((shelf = new InventoryShelf(`stock-${n++}`)));
    await put(text);
    await lookAgain();
    expect([...stockNow().values()].map((e) => [e.key, e.item?.rolls])).toEqual([['maker | pla | blue', 120], ['maker | pla | red', 2], ['maker | pla | old', undefined]]);
    expect((await addRows([f('Green')])).kept).toBe(true);
    expect(await raw('filaments-unread')).toBe(text);
  });
});

describe('a list of an older version that holds too much', () => {
  const over = async (items: Filament[]) => { const text = JSON.stringify({ ...toSend(FILAMENTS, items.map((i) => entry(i))), removed: [{ key: 'maker | pla | old', at: 7 }], joined: true }); await put(text); await lookAgain(); return text; };
  const blue = FILAMENTS.keyOf(f('Blue'));
  it('is opened as it stands, with its removals, and the person is told', async () => {
    const text = await over([f('Blue', { rolls: 120 }), f('Red', { rolls: 2 })]);
    // A list from before does not take its place: that one is older.
    await put(JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Older'))]), joined: true }), 'filaments-before');
    await addRows([]);
    expect(stockNow().get(blue)!.item!.rolls).toBe(120);
    expect(stockNow().get('maker | pla | old')!.item).toBeNull();
    expect(useStock.getState().over).toMatch(/Blue says 120 rolls\. 99 is the most.*Nothing was cut/);
    expect(await raw()).toBe(text);
  });
  it('is put right step by step, never made worse, and the first one stays aside', async () => {
    const text = await over([f('Blue', { rolls: 120 }), f('Red', { rolls: 110 })]), now = (c: string) => stockNow().get(FILAMENTS.keyOf(f(c)))!.item!;
    expect((await setRow(blue, { ...now('Blue'), rolls: 121 }, now('Blue'))).why).toMatch(/99 is the most/);
    expect((await setRow(blue, withRolls(now('Blue'), 119), now('Blue'), -1)).kept).toBe(true);
    expect(now('Blue').rolls).toBe(119);
    expect((await setRow(blue, { ...now('Blue'), rolls: 12 }, now('Blue'))).kept).toBe(true);
    expect([now('Blue').rolls, now('Red').rolls]).toEqual([12, 110]);
    expect(await raw('filaments-unread')).toBe(text);
    expect((await setRow(FILAMENTS.keyOf(f('Red')), { ...now('Red'), rolls: 11 }, now('Red'))).kept).toBe(true);
    expect(useStock.getState().over).toBeNull();
    expect((await opens())!.get('maker | pla | old')!.item).toBeNull();
  });
  it('with too many filaments keeps all of them, takes no more, and lets some go', async () => {
    await over(many(2100));
    expect(stockNow().size).toBe(2101);
    expect((await addRows([f('One')])).why).toMatch(/2000 filaments at most/);
    expect((await removeRow(FILAMENTS.keyOf(f('Colour 3')))).kept).toBe(true);
    expect([useStock.getState().rows.length, useStock.getState().over]).toEqual([2099, expect.stringMatching(/2099 filaments.*remove 99/)]);
  });
  it('is not joined with the computer until then, so that nothing is lost there', async () => {
    const text = await over([f('Blue', { rolls: 120 })]);
    await expect(takeStock(new Map([entry(f('Other'))].map((e) => [e.key, e])))).rejects.toThrow(/120 rolls/);
    expect(await raw()).toBe(text);
  });
});

describe('several windows', () => {
  const blue = FILAMENTS.keyOf(f('Blue')), row = (c: string) => stockNow().get(FILAMENTS.keyOf(f(c)))?.item;
  /** Another window stores something that this one has not heard of. */
  const other = (items: Filament[]) => put(JSON.stringify({ ...toSend(FILAMENTS, items.map((i) => entry(i))), joined: false }));
  it('a change goes on top of what another one stored before it', async () => {
    void other([f('Blue', { left: 400 }), f('Red'), f('Green')]);
    expect(row('Green')).toBeUndefined();
    expect((await addRows([f('Plum')])).kept).toBe(true);
    expect([row('Blue')!.left, !!row('Green'), !!row('Plum')]).toEqual([400, true, true]);
  });
  it('approved grams are checked against the newest', async () => {
    void other([f('Blue', { left: 400 }), f('Red')]);
    expect((await setLefts([{ key: blue, was: f('Blue'), grams: 300 }])).changed.get(blue)!.left).toBe(400);
    expect(row('Blue')!.left).toBe(400);
  });
  it('a row changed in both keeps both, unless it is the same thing', async () => {
    void other([f('Blue', { left: 400 }), f('Red')]);
    await setRow(blue, f('Blue', { notes: 'shelf' }), f('Blue'));
    expect(row('Blue')).toMatchObject({ left: 400, notes: 'shelf' });
    void other([f('Blue', { left: 200 }), f('Red')]);
    expect((await setRow(blue, f('Blue', { left: 900 }), f('Blue', { left: 400 }))).why).toMatch(/changed in another window/);
    expect((await opens())!.get(blue)!.item!.left).toBe(200);
  });
  it('a step that finds the most or none there is refused, not passed over', async () => {
    await store([f('Blue', { rolls: 99 }), f('Red', { rolls: 0 })]);
    expect((await setRow(blue, f('Blue', { rolls: 99 }), f('Blue', { rolls: 98 }), 1)).why).toMatch(/99 is the most\. Nothing was changed/);
    expect((await setRow(FILAMENTS.keyOf(f('Red')), f('Red', { rolls: 0 }), f('Red'), -1)).why).toMatch(/no roll left/);
  });
  it('two quick steps are two rolls', async () => {
    await Promise.all([setRow(blue, f('Blue', { rolls: 2 }), f('Blue'), 1), setRow(blue, f('Blue', { rolls: 2 }), f('Blue'), 1)]);
    expect(row('Blue')!.rolls).toBe(3);
  });
  it('says that nothing was changed when the browser does not store it', async () => {
    const was = await raw(), real = IDBObjectStore.prototype.put;
    for (const [name, says] of [['QuotaExceededError', /no room left.*Nothing was changed/], ['UnknownError', /Nothing was changed/]] as const) {
      const broken = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) { if (k === 'revision') throw new DOMException('no', name); return real.call(this, v, k); });
      expect(await addRows([f('Green')])).toMatchObject({ kept: false, why: expect.stringMatching(says) });
      broken.mockRestore();
    }
    expect([await raw(), row('Green')]).toEqual([was, undefined]);
  });
});

describe('the list of before 2026-12-27, outside the store', () => {
  const text = JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue', { rolls: 3 }))]), joined: true });
  beforeEach(() => { shelf = new InventoryShelf(`stock-${n++}`); setShelf(shelf); kept.set(STOCK_KEY, text); });
  it('is taken over once, and stays beside it as it was', async () => {
    await Promise.all([lookAgain(), addRows([f('Green')])]);
    expect([...(await opens())!.values()].map((e) => [e.item!.colour, e.item!.rolls])).toEqual([['Blue', 3], ['Green', 1]]);
    expect([kept.has(STOCK_KEY), kept.get(`${STOCK_KEY}-moved`)]).toEqual([false, text]);
    // A window with the app from before writes there again: that does not take the place of the newer list.
    kept.set(STOCK_KEY, text);
    setShelf(shelf);
    await lookAgain();
    expect(stockNow().size).toBe(2);
  });
  it('stays where it is when it could not be stored, can be looked at, and is taken over later', async () => {
    const broken = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('no', 'QuotaExceededError'); });
    await lookAgain();
    expect([kept.get(STOCK_KEY), useStock.getState().rows.map((r) => r.item.rolls), useStock.getState().off]).toEqual([text, [3], expect.stringMatching(/Nothing was changed/)]);
    expect((await addRows([f('Green')])).kept).toBe(false);
    broken.mockRestore();
    expect((await addRows([f('Green')])).kept).toBe(true);
    expect([stockNow().size, useStock.getState().off]).toEqual([2, null]);
  });
  it('brings the prints that wait, and keeps a list of them that it cannot read', async () => {
    kept.set(PRINTS_KEY, '{"half');
    await addRows([f('Green')]);
    expect(await raw('prints')).toBe('{"half');
    const { noteJob } = await import('./waiting');
    await noteJob({ subject: 'a', name: 'A', about: true, uses: [{ of: { productId: null, vendor: 'Maker', name: 'PLA', colourName: 'Blue', hex: '#0A2989' }, grams: 5 }] });
    expect(await raw('prints-unread')).toBe('{"half');
  });
});

describe('undo', () => {
  const blue = FILAMENTS.keyOf(f('Blue')), row = (c: string) => stockNow().get(FILAMENTS.keyOf(f(c)))?.item;
  it('puts back only the rows it changed', async () => {
    const done = await setLefts([{ key: blue, was: f('Blue'), grams: 300 }]);
    await addRows([f('Green')]);
    await setRow(FILAMENTS.keyOf(f('Red')), f('Red', { left: 70 }), f('Red'));
    expect(await done.undo()).toEqual({ kept: true, why: null, skipped: 0 });
    expect([row('Blue')!.left, row('Red')!.left, !!row('Green')]).toEqual([null, 70, true]);
  });
  it('leaves a row alone that is gone or was set to something else since, and says so', async () => {
    const red = FILAMENTS.keyOf(f('Red')), done = await setLefts([{ key: blue, was: f('Blue'), grams: 300 }, { key: red, was: f('Red'), grams: 200 }]);
    await removeRow(blue);
    expect(await done.undo()).toEqual({ kept: true, why: null, skipped: 1 });
    expect([row('Blue'), row('Red')!.left]).toEqual([undefined, null]);
  });
  it('gives back what that change did, on top of what was done since, and only once', async () => {
    const more = await setRow(blue, f('Blue', { rolls: 2 }), f('Blue'), 1), used = await setLefts([{ key: blue, was: f('Blue', { rolls: 2 }), grams: 1700 }]);
    await setRow(blue, f('Blue', { rolls: 3 }), f('Blue', { rolls: 2 }), 1);
    expect(gramsLeft(row('Blue')!)).toBe(2700);
    await Promise.all([used.undo(), used.undo()]);
    await used.undo();
    expect([row('Blue')!.rolls, gramsLeft(row('Blue')!)]).toEqual([3, 3000]);
    await more.undo();
    expect([row('Blue')!.rolls, gramsLeft(row('Blue')!)]).toEqual([2, 2000]);
    // Of rolls that were added, those stay that came since.
    const added = await addRows([f('Green', { rolls: 2 })]);
    await setRow(FILAMENTS.keyOf(f('Green')), f('Green', { rolls: 3 }), f('Green', { rolls: 2 }), 1);
    await added.undo();
    expect(row('Green')!.rolls).toBe(1);
  });
  it('can be asked for again when it could not be stored', async () => {
    const done = await addRows([f('Green')]), broken = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('no', 'QuotaExceededError'); });
    expect(await done.undo()).toMatchObject({ kept: false, why: expect.stringMatching(/Nothing was changed/) });
    broken.mockRestore();
    expect(await done.undo()).toEqual({ kept: true, why: null, skipped: 0 });
    expect(row('Green')).toBeUndefined();
  });
  it('gives a row its old name back', async () => {
    const done = await setRow(blue, f('Sky'), f('Blue'));
    await setRow(done.key, f('Sky', { rolls: 2 }), f('Sky'), 1);
    await done.undo();
    expect([row('Blue')!.rolls, row('Sky')]).toEqual([2, undefined]);
  });
  it('takes away what was added, and brings back what was removed', async () => {
    const added = await addRows([f('Green'), f('Blue')]), gone = await removeRow(FILAMENTS.keyOf(f('Red')));
    await added.undo();
    expect([row('Green'), row('Blue')!.rolls, row('Red')]).toEqual([undefined, 1, undefined]);
    await gone.undo();
    expect(row('Red')).toEqual(f('Red'));
  });
});

describe('two purchases of one filament', () => {
  const blues = () => [...stockNow().values()].filter((e) => e.item?.colour === 'Blue').map((e) => [e.item!.rolls, e.item!.price, e.item!.bought]);
  it('stay two when they cost another price, or were bought elsewhere or on another day', async () => {
    await store([]);
    await addRows([f('Blue', { price: '$19.99', bought: '2026-12-01' }), f('Blue', { price: '$24.99', bought: '2026-12-20' })], true);
    expect(blues()).toEqual([[1, '$19.99', '2026-12-01'], [1, '$24.99', '2026-12-20']]);
    // The same purchase again goes to its own row, however the price is written.
    await addRows([f('Blue', { price: '24,99', bought: '2026-12-20', rolls: 2 })]);
    expect(blues()).toEqual([[1, '$19.99', '2026-12-01'], [3, '$24.99', '2026-12-20']]);
  });
  it('in two currencies are never one, in whatever order they come', async () => {
    const [none, usd, eur] = ['19.99', '$19.99', '€19,99'];
    for (const order of [[none, usd, eur], [none, eur, usd], [usd, none, eur], [usd, eur, none], [eur, none, usd], [eur, usd, none]]) for (const together of [false, true]) {
      await store([]);
      if (together) await addRows(order.map((price) => f('Blue', { price: price! }))); else for (const price of order) await addRows([f('Blue', { price: price! })]);
      const rows = blues(), what = order.join(' ');
      expect(rows.map((r) => r[0]).sort(), what).toEqual([1, 2]);
      expect(rows.map((r) => (r[1] as string).replace(/[\d.,]/g, '')).sort(), what).toEqual(['$', '€']);
    }
    // The same amount written otherwise is one purchase; another one is not, also from a thousand on.
    await store([]);
    await addRows([f('Blue', { price: '19.99 USD' }), f('Blue', { price: '$19.99' }), f('Blue', { price: '$1,234.50' }), f('Blue', { price: '1.234,50 $' }), f('Blue', { price: '20' }), f('Blue', { price: '$20.00' })]);
    expect(blues().map((r) => r[0])).toEqual([2, 2, 2]);
  });
  it('new rolls go to their own purchase, not to another one that is used up', async () => {
    await store([]);
    await addRows([f('Blue', { price: '$19.99', rolls: 0 }), f('Blue', { price: '$24.99' })], true);
    await addRows([f('Blue', { price: '$24.99' })]);
    expect(blues()).toEqual([[0, '$19.99', ''], [2, '$24.99', '']]);
  });
  it('have together the rolls that are set where filaments are chosen, and keep their prices', async () => {
    await loadCatalog();
    const p = plainCatalogue(usePrinting.getState().catalog!).find((x) => x.name === 'Bambu PLA Basic')!, c = p.colours.find((x) => x.name === 'Blue')!, known = { productId: p.id, colour: c.name };
    const start = [[1, '$19.99'], [1, '$24.99'], [3, '$22.00']] as const, now = () => blues().map((r) => [r[0], r[1]]), sum = () => now().reduce((n, r) => n + (r[0] as number), 0);
    const again = async () => { await store([]); await addRows(start.map(([rolls, price]) => ({ ...rowOf(p, c), rolls, price })), true); };
    for (const n of [1, 2, 3, 4, 5, 6, 40, 150]) { await again(); expect(await setRolls(known, n), String(n)).toMatchObject({ kept: true, why: null }); expect(sum(), String(n)).toBe(n); expect(now().map((r) => r[1])).toEqual(start.map((s) => s[1])); }
    await again();
    const done = await setRolls(known, 1);
    expect(now()).toEqual([[0, '$19.99'], [0, '$24.99'], [1, '$22.00']]);
    // More again go to the one that is in use, and Undo puts back every purchase.
    await done.undo();
    expect(now()).toEqual(start.map((s) => [...s]));
    await setRolls(known, 3);
    expect(now()).toEqual([[0, '$19.99'], [0, '$24.99'], [3, '$22.00']]);
    await setRolls(known, 4);
    expect(now()).toEqual([[0, '$19.99'], [0, '$24.99'], [4, '$22.00']]);
    // More than the rows can have is refused, not cut.
    expect(await setRolls(known, 300)).toMatchObject({ kept: false, why: expect.stringMatching(/Nothing was changed/) });
    expect(sum()).toBe(4);
  });
  it('that look alike stay two when they are approved together', async () => {
    await store([]);
    await addRows([f('Blue'), f('Blue')], true);
    expect(blues()).toEqual([[1, '', ''], [1, '', '']]);
  });
  it('a row that is used up takes the new rolls with their own price', async () => {
    await store([f('Blue', { rolls: 0, price: '$19.99', shop: 'Old' })]);
    await addRows([f('Blue', { price: '$24.99' })]);
    expect([blues(), stockNow().get(FILAMENTS.keyOf(f('Blue')))!.item!.shop]).toEqual([[[1, '$24.99', '']], '']);
  });
  it('a list with the numbers someone has finds the row of each purchase', async () => {
    await store([]);
    await addRows([f('Blue', { price: '1.00' }), f('Blue', { price: '2.00' })], true);
    await takeList([f('Blue', { price: '2.00', rolls: 5 })]);
    expect(blues()).toEqual([[1, '1.00', ''], [5, '2.00', '']]);
  });
});

describe('rolls of another weight', () => {
  it('are another row, so that nothing is counted wrong', async () => {
    await addRows([f('Blue', { grams: 250 })]);
    const blue = [...stockNow().values()].filter((e) => e.item!.colour === 'Blue').map((e) => [e.item!.rolls, gramsLeft(e.item!)]);
    expect(blue).toEqual([[1, 1000], [1, 250]]);
    await addRows([f('Blue', { grams: 250 }), f('Blue')]);
    expect([...stockNow().values()].filter((e) => e.item!.colour === 'Blue').map((e) => gramsLeft(e.item!))).toEqual([2000, 500]);
  });
});

describe('approved grams', () => {
  const key = FILAMENTS.keyOf(f('Blue')), second = `${key}\n2`;
  const two = () => put(JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue', { price: '1' })), { key: second, at: 5, item: f('Blue', { price: '2', shop: 'B' }) }]), joined: false })).then(lookAgain);
  it('go to exactly that row, and change nothing else of it', async () => {
    await two();
    expect(await setLefts([{ key: second, was: f('Blue', { price: '2', shop: 'B' }), grams: 300 }])).toMatchObject({ kept: true, changed: new Map() });
    expect([...stockNow().values()].map((e) => [e.item!.price, gramsLeft(e.item!)])).toEqual([['1', 1000], ['2', 300]]);
    expect(stockNow().get(second)!.item).toMatchObject({ shop: 'B', rolls: 1 });
  });
  it('are asked about again when the row was changed or removed meanwhile, and nothing is changed', async () => {
    await two();
    const was = f('Blue', { price: '2', shop: 'B' }), first = { key, was: f('Blue', { price: '1' }), grams: 10 };
    await setRow(second, { ...was, rolls: 2 }, was);
    expect((await setLefts([first, { key: second, was, grams: 300 }])).changed).toEqual(new Map([[second, { ...was, rolls: 2 }]]));
    await removeRow(second);
    expect((await setLefts([first, { key: second, was, grams: 300 }])).changed).toEqual(new Map([[second, null]]));
    expect([...stockNow().values()].map((e) => gramsLeft(e.item!))).toEqual([1000]);
  });
});
