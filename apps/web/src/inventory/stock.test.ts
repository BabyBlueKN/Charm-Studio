/** The stored list (W-71): it never becomes one that cannot be opened again, and one that cannot be read is brought back. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FILAMENTS, gramsLeft, NEW_FILAMENT, type Filament } from './filaments';
import { addRows, removeRow, setLefts, setRow, STOCK_KEY, stockNow, takeStock, useStock, whyNot } from './stock';
import { plainText, readSent, toSend, type Entry } from './table';

const kept = vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear() });
  vi.stubGlobal('Worker', class { postMessage() {} terminate() {} addEventListener() {} });
  return kept;
});
const f = (colour: string, more: Partial<Filament> = {}): Filament => ({ ...NEW_FILAMENT, more: {}, brand: 'Maker', product: 'PLA', material: 'PLA', colour, ...more });
const entry = (item: Filament, at = 5): Entry<Filament> => ({ key: FILAMENTS.keyOf(item), at, item });
const store = (items: Filament[], joined = false): void => void kept.set(STOCK_KEY, JSON.stringify({ ...toSend(FILAMENTS, items.map((i) => entry(i))), joined }));
/** What a new window would open. */
const opens = () => readSent(FILAMENTS, JSON.parse(kept.get(STOCK_KEY)!));
const many = (n: number) => Array.from({ length: n }, (_, i) => f(`Colour ${i}`));

beforeEach(() => { kept.clear(); store([f('Blue'), f('Red')]); });

describe('what is stored can always be opened again', () => {
  it('refuses filaments beyond what a list holds, and changes nothing', () => {
    store(many(1999));
    const was = kept.get(STOCK_KEY);
    expect(addRows([f('One'), f('Two')]).kept).toBe(false);
    expect(whyNot()).toMatch(/2000 filaments at most/);
    expect(kept.get(STOCK_KEY)).toBe(was);
    expect(addRows([f('One')]).kept).toBe(true);
    expect(whyNot()).toBeNull();
    expect(opens()!.size).toBe(2000);
  });
  it('refuses more rolls than a filament can have, new or on the list', () => {
    expect(addRows([f('Green', { rolls: 120 })]).kept).toBe(false);
    expect(addRows([f('Blue', { rolls: 60 }), f('Blue', { rolls: 60 })]).kept).toBe(false);
    expect(whyNot()).toMatch(/99 rolls/);
    expect(stockNow().get(FILAMENTS.keyOf(f('Blue')))!.item!.rolls).toBe(1);
  });
  it('refuses a value it could not read, also by hand, and the row keeps its name', () => {
    const key = FILAMENTS.keyOf(f('Blue'));
    expect(setRow(key, f('Sky', { left: 12.5 }))).toEqual({ key, kept: false });
    expect(opens()!.has(key)).toBe(true);
  });
  it('refuses a joined list that is too long, and keeps its own', () => {
    store(many(1500));
    expect(() => takeStock(new Map(Array.from({ length: 1500 }, (_, i) => entry(f(`Other ${i}`))).map((e) => [e.key, e])))).toThrow(/2000/);
    expect(opens()!.size).toBe(1500);
  });
  it('forgets the oldest removals beyond what is remembered', () => {
    const gone = Array.from({ length: 5000 }, (_, i) => ({ key: `maker | pla | old ${i}`, at: 5 + i }));
    kept.set(STOCK_KEY, JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue')), entry(f('Red'))]), removed: gone, joined: true }));
    expect(removeRow(FILAMENTS.keyOf(f('Blue')))).toBe(true);
    expect(opens()!.get(FILAMENTS.keyOf(f('Red')))!.item).toBeTruthy();
    expect(opens()!.get(FILAMENTS.keyOf(f('Blue')))!.item).toBeNull();
  });
  it('cuts long words so that they can be read again', () => {
    for (const s of [`${'a'.repeat(199)} b`, `${'a'.repeat(199)}😀`]) { const cut = plainText(s); expect(plainText(cut)).toBe(cut); expect(addRows([f(cut)]).kept).toBe(true); }
    expect(opens()).not.toBeNull();
  });
});

describe('a list that cannot be read', () => {
  it('is brought back as it was before the last change, and the unread one is kept aside', () => {
    addRows([f('Green')]);
    addRows([f('Plum')]);
    kept.set(STOCK_KEY, '{"half');
    expect([...stockNow().values()].map((e) => e.item!.colour)).toEqual(['Blue', 'Red', 'Green']);
    expect(opens()!.size).toBe(3);
    expect([...kept.values()]).toContain('{"half');
    expect(useStock.getState().back).toMatch(/brought back/);
  });
  it('without a list from before gives every row that can be read', () => {
    kept.set(STOCK_KEY, JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue', { rolls: 120 })), entry(f('Red', { rolls: 2 })), { key: 'x', at: 0, item: f('Lost') }]), joined: true }));
    expect([...stockNow().values()].map((e) => [e.item!.colour, e.item!.rolls])).toEqual([['Blue', 99], ['Red', 2]]);
    expect(addRows([f('Green')]).kept).toBe(true);
    expect(opens()!.size).toBe(3);
  });
});

describe('rolls of another weight', () => {
  it('are another row, so that nothing is counted wrong', () => {
    addRows([f('Blue', { grams: 250 })]);
    const blue = [...stockNow().values()].filter((e) => e.item!.colour === 'Blue').map((e) => [e.item!.rolls, gramsLeft(e.item!)]);
    expect(blue).toEqual([[1, 1000], [1, 250]]);
    addRows([f('Blue', { grams: 250 }), f('Blue')]);
    expect([...stockNow().values()].filter((e) => e.item!.colour === 'Blue').map((e) => gramsLeft(e.item!))).toEqual([2000, 500]);
  });
});

describe('approved grams', () => {
  const key = FILAMENTS.keyOf(f('Blue')), second = `${key}\n2`;
  const two = () => kept.set(STOCK_KEY, JSON.stringify({ ...toSend(FILAMENTS, [entry(f('Blue', { price: '1' })), { key: second, at: 5, item: f('Blue', { price: '2', shop: 'B' }) }]), joined: false }));
  it('go to exactly that row, and change nothing else of it', () => {
    two();
    expect(setLefts([{ key: second, was: f('Blue', { price: '2', shop: 'B' }), grams: 300 }])).toEqual({ kept: true, changed: new Map() });
    expect([...stockNow().values()].map((e) => [e.item!.price, gramsLeft(e.item!)])).toEqual([['1', 1000], ['2', 300]]);
    expect(stockNow().get(second)!.item).toMatchObject({ shop: 'B', rolls: 1 });
  });
  it('are asked about again when the row was changed or removed meanwhile, and nothing is changed', () => {
    two();
    const was = f('Blue', { price: '2', shop: 'B' }), first = { key, was: f('Blue', { price: '1' }), grams: 10 };
    setRow(second, { ...was, rolls: 2 });
    expect(setLefts([first, { key: second, was, grams: 300 }]).changed).toEqual(new Map([[second, { ...was, rolls: 2 }]]));
    removeRow(second);
    expect(setLefts([first, { key: second, was, grams: 300 }]).changed).toEqual(new Map([[second, null]]));
    expect([...stockNow().values()].map((e) => gramsLeft(e.item!))).toEqual([1000]);
  });
});
