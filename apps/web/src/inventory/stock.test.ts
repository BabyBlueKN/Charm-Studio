/** The stored list (W-71): it never becomes one that cannot be opened again, and one that cannot be read is brought back. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FILAMENTS, gramsLeft, NEW_FILAMENT, withRolls, type Filament } from './filaments';
import { addRows, removeRow, setLefts, setRolls, setRow, STOCK_KEY, stockNow, takeList, takeStock, useStock } from './stock';
import { loadCatalog, usePrinting } from '../printing/printing';
import { plainCatalogue, rowOf } from './known';
import { plainText, readSent, toSend, type Entry } from './table';

/** The page is closed. */
const { kept, leave } = vi.hoisted(() => {
  const gone: (() => void)[] = [];
  vi.stubGlobal('addEventListener', (what: string, f: () => void) => { if (what === 'pagehide') gone.push(f); });
  vi.stubGlobal('removeEventListener', () => undefined);
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear() });
  vi.stubGlobal('Worker', class { postMessage() {} terminate() {} addEventListener() {} });
  return { kept, leave: () => gone.forEach((f) => f()) };
});
const f = (colour: string, more: Partial<Filament> = {}): Filament => ({ ...NEW_FILAMENT, more: {}, brand: 'Maker', product: 'PLA', material: 'PLA', colour, ...more });
const entry = (item: Filament, at = 5): Entry<Filament> => ({ key: FILAMENTS.keyOf(item), at, item });
const store = (items: Filament[], joined = false): void => void kept.set(STOCK_KEY, JSON.stringify({ ...toSend(FILAMENTS, items.map((i) => entry(i))), joined }));
/** What a new window would open. */
const opens = () => readSent(FILAMENTS, JSON.parse(kept.get(STOCK_KEY)!));
const many = (n: number) => Array.from({ length: n }, (_, i) => f(`Colour ${i}`));

const real = globalThis.navigator;
beforeEach(() => { kept.clear(); useStock.setState({ back: null }); store([f('Blue'), f('Red')]); });

describe('what is stored can always be opened again', () => {
  it('refuses filaments beyond what a list holds, and changes nothing', async () => {
    store(many(1999));
    const was = kept.get(STOCK_KEY);
    expect(await addRows([f('One'), f('Two')])).toMatchObject({ kept: false, why: expect.stringMatching(/2000 filaments at most/) });
    expect(kept.get(STOCK_KEY)).toBe(was);
    expect(await addRows([f('One')])).toMatchObject({ kept: true, why: null });
    expect(opens()!.size).toBe(2000);
  });
  it('refuses more rolls than a filament can have, new or on the list', async () => {
    expect(await addRows([f('Green', { rolls: 120 })])).toMatchObject({ kept: false, why: expect.stringMatching(/99 is the most/) });
    expect(await addRows([f('Blue', { rolls: 60 }), f('Blue', { rolls: 60 })])).toMatchObject({ kept: false, why: expect.stringMatching(/99 rolls/) });
    expect(stockNow().get(FILAMENTS.keyOf(f('Blue')))!.item!.rolls).toBe(1);
  });
  it('refuses a value it could not read, also by hand, and the row keeps its name', async () => {
    const key = FILAMENTS.keyOf(f('Blue'));
    expect(await setRow(key, f('Sky', { left: 12.5 }), f('Blue'))).toMatchObject({ key, kept: false, why: expect.stringMatching(/cannot be kept/) });
    expect(opens()!.has(key)).toBe(true);
  });
  it('refuses a joined list that is too long, and keeps its own', async () => {
    store(many(1500));
    await expect(takeStock(new Map(Array.from({ length: 1500 }, (_, i) => entry(f(`Other ${i}`))).map((e) => [e.key, e])))).rejects.toThrow(/2000/);
    expect(opens()!.size).toBe(1500);
  });
  it('forgets the oldest removals beyond what is remembered', async () => {
    const gone = Array.from({ length: 5000 }, (_, i) => ({ key: `maker | pla | old ${i}`, at: 5 + i }));
    kept.set(STOCK_KEY, JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue')), entry(f('Red'))]), removed: gone, joined: true }));
    expect((await removeRow(FILAMENTS.keyOf(f('Blue')))).kept).toBe(true);
    expect(opens()!.get(FILAMENTS.keyOf(f('Red')))!.item).toBeTruthy();
    expect(opens()!.get(FILAMENTS.keyOf(f('Blue')))!.item).toBeNull();
  });
  it('cuts long words so that they can be read again', async () => {
    for (const s of [`${'a'.repeat(199)} b`, `${'a'.repeat(199)}😀`]) { const cut = plainText(s); expect(plainText(cut)).toBe(cut); expect((await addRows([f(cut)])).kept).toBe(true); }
    expect(opens()).not.toBeNull();
  });
});

describe('a list that cannot be read', () => {
  it('is brought back as it was before the last change, and the unread one is kept aside', async () => {
    await addRows([f('Green')]);
    await addRows([f('Plum')]);
    kept.set(STOCK_KEY, '{"half');
    expect([...stockNow().values()].map((e) => e.item!.colour)).toEqual(['Blue', 'Red', 'Green']);
    expect(useStock.getState().back).toMatch(/brought back/);
    // Looking changes nothing; the first change does, and keeps it.
    expect(kept.get(STOCK_KEY)).toBe('{"half');
    expect((await addRows([f('Sky')])).kept).toBe(true);
    expect(opens()!.size).toBe(4);
    expect([...kept.values()]).toContain('{"half');
  });
  it('without a list from before gives every row and removal that can be read, as they are', async () => {
    const raw = JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue', { rolls: 120 })), entry(f('Red', { rolls: 2 })), { key: 'x', at: 0, item: f('Lost') }]), removed: [{ key: 'maker | pla | old', at: 7 }, { key: '', at: 7 }], joined: true });
    kept.set(STOCK_KEY, raw);
    expect([...stockNow().values()].map((e) => [e.key, e.item?.rolls])).toEqual([['maker | pla | blue', 120], ['maker | pla | red', 2], ['maker | pla | old', undefined]]);
    expect((await addRows([f('Green')])).kept).toBe(true);
    expect([...kept.values()]).toContain(raw);
  });
});

describe('a list of an older version that holds too much', () => {
  const over = (items: Filament[]) => { const raw = JSON.stringify({ ...toSend(FILAMENTS, items.map((i) => entry(i))), removed: [{ key: 'maker | pla | old', at: 7 }], joined: true }); kept.set(STOCK_KEY, raw); return raw; };
  const blue = FILAMENTS.keyOf(f('Blue'));
  it('is opened as it stands, with its removals, and the person is told', async () => {
    const raw = over([f('Blue', { rolls: 120 }), f('Red', { rolls: 2 })]);
    // A list from before does not take its place: that one is older.
    kept.set(`${STOCK_KEY}-before`, JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Older'))]), joined: true }));
    await addRows([]);
    expect(stockNow().get(blue)!.item!.rolls).toBe(120);
    expect(stockNow().get('maker | pla | old')!.item).toBeNull();
    expect(useStock.getState().over).toMatch(/Blue says 120 rolls\. 99 is the most.*Nothing was cut/);
    expect(kept.get(STOCK_KEY)).toBe(raw);
  });
  it('is put right step by step, never made worse, and the first one stays aside', async () => {
    const raw = over([f('Blue', { rolls: 120 }), f('Red', { rolls: 110 })]), now = (c: string) => stockNow().get(FILAMENTS.keyOf(f(c)))!.item!;
    expect((await setRow(blue, { ...now('Blue'), rolls: 121 }, now('Blue'))).why).toMatch(/99 is the most/);
    expect((await setRow(blue, withRolls(now('Blue'), 119), now('Blue'), -1)).kept).toBe(true);
    expect(now('Blue').rolls).toBe(119);
    expect((await setRow(blue, { ...now('Blue'), rolls: 12 }, now('Blue'))).kept).toBe(true);
    expect([now('Blue').rolls, now('Red').rolls]).toEqual([12, 110]);
    expect(kept.get(`${STOCK_KEY}-unread`)).toBe(raw);
    expect((await setRow(FILAMENTS.keyOf(f('Red')), { ...now('Red'), rolls: 11 }, now('Red'))).kept).toBe(true);
    expect(useStock.getState().over).toBeNull();
    expect(opens()!.get('maker | pla | old')!.item).toBeNull();
  });
  it('with too many filaments keeps all of them, takes no more, and lets some go', async () => {
    over(many(2100));
    expect(stockNow().size).toBe(2101);
    expect((await addRows([f('One')])).why).toMatch(/2000 filaments at most/);
    expect((await removeRow(FILAMENTS.keyOf(f('Colour 3')))).kept).toBe(true);
    expect([useStock.getState().rows.length, useStock.getState().over]).toEqual([2099, expect.stringMatching(/2099 filaments.*remove 99/)]);
  });
  it('is not joined with the computer until then, so that nothing is lost there', async () => {
    const raw = over([f('Blue', { rolls: 120 })]);
    await expect(takeStock(new Map([entry(f('Other'))].map((e) => [e.key, e])))).rejects.toThrow(/120 rolls/);
    expect(kept.get(STOCK_KEY)).toBe(raw);
  });
});

describe('several windows', () => {
  /** What another window does while this one waits for its turn. */
  const other = async (work: () => void) => { let go = (): void => undefined; const held = navigator.locks.request('charm-studio:inventory', () => new Promise<void>((r) => { go = r; })); await new Promise((r) => setTimeout(r, 5)); return async () => { work(); go(); await held; }; };
  const blue = FILAMENTS.keyOf(f('Blue')), row = (c: string) => stockNow().get(FILAMENTS.keyOf(f(c)))?.item;
  it('take turns: what another one stored before the turn of this one stays', async () => {
    const go = await other(() => store([f('Blue', { left: 400 }), f('Red'), f('Green')]));
    const mine = addRows([f('Plum')]);
    await go();
    expect((await mine).kept).toBe(true);
    expect([row('Blue')!.left, !!row('Green'), !!row('Plum')]).toEqual([400, true, true]);
  });
  it('approved grams are checked in that same turn', async () => {
    const go = await other(() => store([f('Blue', { left: 400 }), f('Red')]));
    const mine = setLefts([{ key: blue, was: f('Blue'), grams: 300 }]);
    await go();
    expect((await mine).changed.get(blue)!.left).toBe(400);
    expect(row('Blue')!.left).toBe(400);
  });
  it('a row changed in both keeps both, unless it is the same thing', async () => {
    let go = await other(() => store([f('Blue', { left: 400 }), f('Red')]));
    let mine = setRow(blue, f('Blue', { notes: 'shelf' }), f('Blue'));
    await go();
    await mine;
    expect(row('Blue')).toMatchObject({ left: 400, notes: 'shelf' });
    go = await other(() => store([f('Blue', { left: 200 }), f('Red')]));
    mine = setRow(blue, f('Blue', { left: 900 }), f('Blue', { left: 400 }));
    await go();
    expect((await mine).why).toMatch(/changed in another window/);
    expect(row('Blue')!.left).toBe(200);
  });
  it('two quick steps are two rolls', async () => {
    await Promise.all([setRow(blue, f('Blue', { rolls: 2 }), f('Blue'), 1), setRow(blue, f('Blue', { rolls: 2 }), f('Blue'), 1)]);
    expect(row('Blue')!.rolls).toBe(3);
  });
  it('is not lost when the page is closed before its turn comes, and is done once', async () => {
    const go = await other(() => undefined), more = setRow(blue, f('Blue', { rolls: 2 }), f('Blue'), 1);
    expect(row('Blue')!.rolls).toBe(1);
    leave();
    expect(row('Blue')!.rolls).toBe(2);
    await go();
    expect((await more).kept).toBe(true);
    expect(row('Blue')!.rolls).toBe(2);
  });
  it('is refused, and written over nothing, while what another window stored has not arrived', async () => {
    const before = localStorage.getItem('charm-studio:inventory-filaments'), named = vi.spyOn(navigator.locks, 'query').mockResolvedValue({ held: [{ name: 'charm-studio:inventory:1000000000' }], pending: [] });
    const [done, left] = [await addRows([f('Green')]), await setLefts([{ key: FILAMENTS.keyOf(f('Blue')), was: f('Blue'), grams: 300 }])];
    for (const r of [done, left]) expect([r.kept, r.why]).toEqual([false, expect.stringContaining('still saving. Nothing was changed.')]);
    expect(localStorage.getItem('charm-studio:inventory-filaments')).toBe(before);
    named.mockRestore();
    expect((await addRows([f('Green')])).kept).toBe(true);
  });
  it('works without locks, and when they are refused', async () => {
    vi.stubGlobal('navigator', {});
    expect((await addRows([f('Green')])).kept).toBe(true);
    vi.stubGlobal('navigator', { locks: { request: () => Promise.reject(new DOMException('no', 'SecurityError')) } });
    expect((await addRows([f('Plum')])).kept).toBe(true);
    vi.stubGlobal('navigator', real);
    expect([!!row('Green'), !!row('Plum')]).toEqual([true, true]);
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
  it('leaves a row that was changed since, also back to the same, and says so', async () => {
    const red = FILAMENTS.keyOf(f('Red')), done = await setLefts([{ key: blue, was: f('Blue'), grams: 300 }, { key: red, was: f('Red'), grams: 200 }]);
    await setRow(blue, f('Blue', { left: 250 }), f('Blue', { left: 300 }));
    await setRow(blue, f('Blue', { left: 300 }), f('Blue', { left: 250 }));
    expect(await done.undo()).toEqual({ kept: true, why: null, skipped: 1 });
    expect([row('Blue')!.left, row('Red')!.left]).toEqual([300, null]);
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
    store([]);
    await addRows([f('Blue', { price: '$19.99', bought: '2026-12-01' }), f('Blue', { price: '$24.99', bought: '2026-12-20' })], true);
    expect(blues()).toEqual([[1, '$19.99', '2026-12-01'], [1, '$24.99', '2026-12-20']]);
    // The same purchase again goes to its own row, however the price is written.
    await addRows([f('Blue', { price: '24,99', bought: '2026-12-20', rolls: 2 })]);
    expect(blues()).toEqual([[1, '$19.99', '2026-12-01'], [3, '$24.99', '2026-12-20']]);
  });
  it('in two currencies are never one, in whatever order they come', async () => {
    const [none, usd, eur] = ['19.99', '$19.99', '€19,99'];
    for (const order of [[none, usd, eur], [none, eur, usd], [usd, none, eur], [usd, eur, none], [eur, none, usd], [eur, usd, none]]) for (const together of [false, true]) {
      store([]);
      if (together) await addRows(order.map((price) => f('Blue', { price: price! }))); else for (const price of order) await addRows([f('Blue', { price: price! })]);
      const rows = blues(), what = order.join(' ');
      expect(rows.map((r) => r[0]).sort(), what).toEqual([1, 2]);
      expect(rows.map((r) => (r[1] as string).replace(/[\d.,]/g, '')).sort(), what).toEqual(['$', '€']);
    }
    // The same amount written otherwise is one purchase; another one is not, also from a thousand on.
    store([]);
    await addRows([f('Blue', { price: '19.99 USD' }), f('Blue', { price: '$19.99' }), f('Blue', { price: '$1,234.50' }), f('Blue', { price: '1.234,50 $' }), f('Blue', { price: '20' }), f('Blue', { price: '$20.00' })]);
    expect(blues().map((r) => r[0])).toEqual([2, 2, 2]);
  });
  it('new rolls go to their own purchase, not to another one that is used up', async () => {
    store([]);
    await addRows([f('Blue', { price: '$19.99', rolls: 0 }), f('Blue', { price: '$24.99' })], true);
    await addRows([f('Blue', { price: '$24.99' })]);
    expect(blues()).toEqual([[0, '$19.99', ''], [2, '$24.99', '']]);
  });
  it('have together the rolls that are set where filaments are chosen, and keep their prices', async () => {
    await loadCatalog();
    const p = plainCatalogue(usePrinting.getState().catalog!).find((x) => x.name === 'Bambu PLA Basic')!, c = p.colours.find((x) => x.name === 'Blue')!, known = { productId: p.id, colour: c.name };
    const start = [[1, '$19.99'], [1, '$24.99'], [3, '$22.00']] as const, now = () => blues().map((r) => [r[0], r[1]]), sum = () => now().reduce((n, r) => n + (r[0] as number), 0);
    const again = async () => { store([]); await addRows(start.map(([rolls, price]) => ({ ...rowOf(p, c), rolls, price })), true); };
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
    store([]);
    await addRows([f('Blue'), f('Blue')], true);
    expect(blues()).toEqual([[1, '', ''], [1, '', '']]);
  });
  it('a row that is used up takes the new rolls with their own price', async () => {
    store([f('Blue', { rolls: 0, price: '$19.99', shop: 'Old' })]);
    await addRows([f('Blue', { price: '$24.99' })]);
    expect([blues(), stockNow().get(FILAMENTS.keyOf(f('Blue')))!.item!.shop]).toEqual([[[1, '$24.99', '']], '']);
  });
  it('a list with the numbers someone has finds the row of each purchase', async () => {
    store([]);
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
  const two = () => kept.set(STOCK_KEY, JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue', { price: '1' })), { key: second, at: 5, item: f('Blue', { price: '2', shop: 'B' }) }]), joined: false }));
  it('go to exactly that row, and change nothing else of it', async () => {
    two();
    expect(await setLefts([{ key: second, was: f('Blue', { price: '2', shop: 'B' }), grams: 300 }])).toMatchObject({ kept: true, changed: new Map() });
    expect([...stockNow().values()].map((e) => [e.item!.price, gramsLeft(e.item!)])).toEqual([['1', 1000], ['2', 300]]);
    expect(stockNow().get(second)!.item).toMatchObject({ shop: 'B', rolls: 1 });
  });
  it('are asked about again when the row was changed or removed meanwhile, and nothing is changed', async () => {
    two();
    const was = f('Blue', { price: '2', shop: 'B' }), first = { key, was: f('Blue', { price: '1' }), grams: 10 };
    await setRow(second, { ...was, rolls: 2 }, was);
    expect((await setLefts([first, { key: second, was, grams: 300 }])).changed).toEqual(new Map([[second, { ...was, rolls: 2 }]]));
    await removeRow(second);
    expect((await setLefts([first, { key: second, was, grams: 300 }])).changed).toEqual(new Map([[second, null]]));
    expect([...stockNow().values()].map((e) => gramsLeft(e.item!))).toEqual([1000]);
  });
});
