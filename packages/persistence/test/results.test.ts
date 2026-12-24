import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '@charm-studio/document';
import { FontLibrary, isFull, ModelLibrary, PrintingLibrary, ProjectStorage, ResultLibrary, ShapeShelf, sizeOf, sumOf, withRoom, type ResultRoom } from '../src/index';

let n = 0;
const room: ResultRoom = { mostBytes: 10_000, mostEachBytes: 5_000, leaveBytes: 1_000, mostOf: { pegs: 2 } };
const library = (change: Partial<ResultRoom> = {}, name = `results-${n++}`) => new ResultLibrary({ ...room, ...change }, name);
const some = (bytes: number, v = 1) => ({ a: new Uint8Array(bytes).fill(v), b: { list: [1.5, -0, 'x'], none: null } });
const keys = async (l: ResultLibrary) => (await l.list()).map((c) => c.key);
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const browserGives = (quota: number, usage: number) => vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota, usage }) } });

describe('the sum', () => {
  it('is another for every other bit, kind and order, and the same whatever the order of names', () => {
    const a = Float32Array.from([1, 2, 3, 4, 5]), sums = new Set([a, Float32Array.from([1, 2, 3, 4, 6]), new Uint32Array(a.buffer.slice(0)), Float32Array.from([1, 2, 3, 5, 4]), a.slice(0, 4), [...a], [[...a]], '1', 1, -1, 0, -0, NaN, null, true, [], {}, { a: 1 }, { a: '1' }, { b: 1 }, [null], ['', ''], ['']].map(sumOf));
    expect(sums.size).toBe(23);
    expect(sumOf({ a: 1, b: [2, { c: 3, d: undefined }] })).toBe(sumOf({ b: [2, { c: 3 }], a: 1 }));
    expect(sumOf({ ab: 'c' })).not.toBe(sumOf({ a: 'bc' }));
  });
  it('finds one changed bit anywhere, at any length and start', () => {
    for (const long of [1, 15, 16, 17, 33, 64]) {
      const whole = Uint8Array.from({ length: long + 3 }, (_, i) => (37 * i) & 255), v = whole.subarray(3), was = sumOf(v), seen = new Set([was]);
      expect(sumOf(v.slice())).toBe(was);
      for (let i = 0; i < long; i++) for (const bit of [1, 128]) { v[i]! ^= bit; seen.add(sumOf(v)); v[i]! ^= bit; }
      expect(seen.size).toBe(1 + 2 * long);
    }
  });
});

describe('results that are kept', () => {
  it('come back as they were, and survive closing', async () => {
    const l = library({}, 'again'), v = some(100);
    expect(await l.put('k', 'f', 'step', v)).toBe(true);
    const back = (await library({}, 'again').get('k')) as typeof v;
    expect(back).toEqual(v);
    expect(Object.is(back.b.list[1], -0)).toBe(true);
    expect(await l.get('other')).toBeNull();
    expect((await l.list())[0]).toMatchObject({ figure: 'f', kind: 'step', bytes: sizeOf(v) });
  });
  it('come back also when a number in them is none: it has other bits once it was saved', async () => {
    const l = library(), none = Number('0') / Number('0'), v = { a: [none, 1.5], b: Float32Array.from([none, 2]) };
    expect(sumOf(structuredClone(v))).toBe(sumOf(v));
    expect(await l.put('k', 'f', 'step', v)).toBe(true);
    expect(await l.get('k')).toEqual(v);
  });
  it('go when they are too many bytes, the longest unused first', async () => {
    const l = library();
    for (const k of ['a', 'b', 'c']) await l.put(k, 'f', 'step', some(3_000));
    expect(await l.get('a')).not.toBeNull();
    await l.put('d', 'f', 'step', some(3_000));
    expect(await keys(l)).toEqual(['c', 'a', 'd']);
    // Larger than one may be: not kept, and nothing goes for it.
    expect(await l.put('e', 'f', 'step', some(6_000))).toBe(false);
    expect(await keys(l)).toEqual(['c', 'a', 'd']);
  });
  it('of what changes with every slider only the last few of a file', async () => {
    const l = library();
    for (const [k, f] of [['a', 'f'], ['b', 'g'], ['c', 'f'], ['d', 'f']]) await l.put(k!, f!, 'pegs', some(10));
    expect(await keys(l)).toEqual(['b', 'c', 'd']);
    await l.forget('f');
    expect(await keys(l)).toEqual(['b']);
    await l.clear();
    expect(await keys(l)).toEqual([]);
  });
  it('leave room for the designs: older ones go for a new one, and it is not kept when that is not enough', async () => {
    const l = library();
    browserGives(100_000, 0);
    for (const k of ['a', 'b']) await l.put(k, 'f', 'step', some(3_000));
    browserGives(20_000, 17_000);
    expect(await l.put('c', 'f', 'step', some(3_000))).toBe(true);
    expect(await keys(l)).toEqual(['b', 'c']);
    browserGives(20_000, 20_000);
    expect(await l.put('d', 'f', 'step', some(3_000))).toBe(true);
    expect(await keys(l)).toEqual(['d']);
    browserGives(20_000, 25_000);
    expect(await l.put('e', 'f', 'step', some(3_000))).toBe(false);
  });
  it('are never given damaged, and a damaged one goes', async () => {
    const l = library({}, 'spoilt'), db = () => new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('spoilt'); r.onsuccess = () => ok(r.result); });
    await l.put('k', 'f', 'step', some(100));
    const tx = (await db()).transaction('data', 'readwrite');
    tx.objectStore('data').put({ key: 'k', value: some(100, 2) });
    await new Promise((ok) => { tx.oncomplete = ok; });
    expect(await l.get('k')).toBeNull();
    expect(await keys(l)).toEqual([]);
  });
  it('one half alone is never given, and goes', async () => {
    for (const half of ['cards', 'data'] as const) {
      const name = `half-${half}`, l = library({}, name);
      await l.put('k', 'f', 'step', some(100));
      await l.put('whole', 'f', 'step', some(100));
      const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); });
      await new Promise((ok) => { const tx = db.transaction(half, 'readwrite'); tx.objectStore(half).delete('k'); tx.oncomplete = ok; });
      expect(await l.get('k')).toBeNull();
      const left = await Promise.all((['cards', 'data'] as const).map((s) => new Promise<unknown[]>((ok) => { const r = db.transaction(s).objectStore(s).getAllKeys(); r.onsuccess = () => ok(r.result); })));
      db.close();
      expect(left).toEqual([['whole'], ['whole']]);
      expect(await l.get('whole')).toEqual(some(100));
    }
  });
  it('are kept again after the whole store was deleted under them', async () => {
    const l = library({}, 'deleted');
    await l.put('k', 'f', 'step', some(100));
    await new Promise<void>((ok, no) => { const r = indexedDB.deleteDatabase('deleted'); r.onsuccess = () => ok(); r.onerror = r.onblocked = () => no(new Error('It could not be deleted while it was open.')); });
    expect(await l.get('k')).toBeNull();
    expect(await l.put('k', 'f', 'step', some(100, 3))).toBe(true);
    expect(await l.get('k')).toEqual(some(100, 3));
    expect(await keys(l)).toEqual(['k']);
  });
  it('take a storage of their own where the browser has that', async () => {
    const open = vi.fn(async () => ({ indexedDB }));
    vi.stubGlobal('navigator', { storageBuckets: { open } });
    expect(await library().put('k', 'f', 'step', some(10))).toBe(true);
    expect(open).toHaveBeenCalledWith('split-results', { durability: 'relaxed', persisted: false });
  });
  it('fail quietly when the browser refuses', async () => {
    const l = library();
    vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    expect(await l.put('k', 'f', 'step', some(10))).toBe(false);
    expect(await l.get('k')).toBeNull();
    await l.clear();
    await l.forget('f');
  });
  it('a full disk: the older half goes, and the page hears nothing of it', async () => {
    const l = library();
    for (const k of ['a', 'b']) await l.put(k, 'f', 'step', some(100));
    const real = IDBObjectStore.prototype.put, put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...a) { if ((a[0] as { key: string }).key === 'c') throw new DOMException('full', 'QuotaExceededError'); return real.apply(this, a); });
    expect(await l.put('c', 'f', 'step', some(100))).toBe(false);
    put.mockRestore();
    expect(await keys(l)).toEqual(['b']);
  });
});

describe('something of the person’s own', () => {
  const full = () => new DOMException('full', 'QuotaExceededError');
  it('is written once more after the results made room for it, and only then', async () => {
    const clear = vi.fn(async () => undefined);
    let tries = 0;
    expect(await withRoom({ clear }, async () => { if (!tries++) throw full(); return 'there'; })).toBe('there');
    expect([tries, clear.mock.calls.length]).toEqual([2, 1]);
    await expect(withRoom({ clear }, async () => { throw new Error('else'); })).rejects.toThrow('else');
    expect(clear).toHaveBeenCalledTimes(1);
    await expect(withRoom({ clear }, async () => { throw full(); })).rejects.toThrow('full');
    expect([isFull(full()), isFull(new Error('quota'))]).toEqual([true, false]);
  });
  it('the design being worked on, a shape, a font, a printer and a filament get the room of the results', async () => {
    const clear = vi.fn(async () => undefined), real = IDBObjectStore.prototype.put;
    let fails = 0;
    // Each first try finds the disk full.
    const full = () => { fails = 1; vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...a) { if (fails-- > 0) throw new DOMException('full', 'QuotaExceededError'); return real.apply(this, a); }); };
    const storage = new ProjectStorage({ sessionId: 's', dbName: 'room-autosave', results: { clear } });
    full();
    expect(await storage.saveNow(createProject('Design'))).not.toBeNull();
    expect(storage.error).toBeNull();
    const shelf = new ShapeShelf('room-shapes', { clear });
    full();
    expect(await shelf.add([{ name: 'Goat', text: 'drawing', kind: 'cookie', savedAt: new Date(0).toISOString(), picture: null } as never])).toHaveLength(1);
    expect((await shelf.list()).map((c) => c.name)).toEqual(['Goat']);
    const fonts = new FontLibrary('room-fonts', { clear });
    full();
    await fonts.put({ id: 'f', family: 'F', bytes: new ArrayBuffer(4) } as never);
    expect(await fonts.list()).toHaveLength(1);
    const printing = new PrintingLibrary('room-printing', { clear });
    full();
    await printing.putFilament({ id: 'x', slot: { vendor: 'V', name: 'N', type: 'PLA', productId: 'p', colourName: 'Red', colourCode: null, hex: '#FF0000', custom: null } } as never);
    expect(await printing.listFilaments()).toHaveLength(1);
    expect(clear).toHaveBeenCalledTimes(4);
    // Without anything to let go the same failure is told, as before.
    full();
    expect(await new ProjectStorage({ sessionId: 't', dbName: 'room-autosave-2' }).saveNow(createProject('Design'))).toBeNull();
  });
  it('a model that is deleted takes its results with it, and no others', async () => {
    const results = library(), models = new ModelLibrary('with-results', results), data = Uint8Array.from([1, 2, 3]).buffer, id = await models.add('a.glb', data, 'a', null);
    await results.put('a', sumOf(data), 'step', some(10));
    await results.put('b', 'another', 'step', some(10));
    await models.remove(id);
    await vi.waitFor(async () => expect(await keys(results)).toEqual(['b']));
  });
});
