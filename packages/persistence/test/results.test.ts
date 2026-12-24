import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isFull, ModelLibrary, ResultLibrary, sizeOf, sumOf, withRoom, type ResultRoom } from '../src/index';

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
  it('a model that is deleted takes its results with it, and no others', async () => {
    const results = library(), models = new ModelLibrary('with-results', results), data = Uint8Array.from([1, 2, 3]).buffer, id = await models.add('a.glb', data, 'a', null);
    await results.put('a', sumOf(data), 'step', some(10));
    await results.put('b', 'another', 'step', some(10));
    await models.remove(id);
    await vi.waitFor(async () => expect(await keys(results)).toEqual(['b']));
  });
});
