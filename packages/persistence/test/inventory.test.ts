import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InventoryShelf, NotStored } from '../src/index';

let n = 0;
const name = () => `inventory-${n++}`, plus = (kept: ReadonlyMap<string, unknown>) => ({ put: { rolls: (Number(kept.get('rolls')) || 0) + 1 }, value: Number(kept.get('rolls')) || 0 });
afterEach(() => vi.restoreAllMocks());

describe('the Inventory in the browser', () => {
  it('works on the newest, one change after another, over all windows', async () => {
    const db = name(), windows = [new InventoryShelf(db), new InventoryShelf(db), new InventoryShelf(db)];
    await Promise.all(Array.from({ length: 60 }, (_, i) => windows[i % 3]!.change(plus)));
    const { kept, revision } = await windows[0]!.read();
    expect([kept.get('rolls'), revision]).toEqual([60, 60]);
  });
  it('writes nothing when the work refuses, and says so with its own words', async () => {
    const shelf = new InventoryShelf(name());
    await shelf.change(plus);
    await expect(shelf.change(() => { throw new RangeError('too many'); })).rejects.toThrow(RangeError);
    expect((await shelf.change(() => ({ put: null, value: 'looked' })))).toEqual({ value: 'looked', revision: 1 });
    expect((await shelf.read()).kept.get('rolls')).toBe(1);
  });
  it('writes all or nothing when there is no room', async () => {
    const shelf = new InventoryShelf(name()), real = IDBObjectStore.prototype.put;
    await shelf.change(plus);
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) { if (k === 'b') throw new DOMException('no room', 'QuotaExceededError'); return real.call(this, v, k); });
    await expect(shelf.change(() => ({ put: { rolls: 9, b: 1 }, value: 0 }))).rejects.toMatchObject({ why: 'full' });
    expect((await shelf.read()).kept.get('rolls')).toBe(1);
  });
  it('says when the browser keeps nothing, and works again when it does', async () => {
    const shelf = new InventoryShelf(name()), open = vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('no', 'SecurityError'); });
    await expect(shelf.change(plus)).rejects.toBeInstanceOf(NotStored);
    await expect(shelf.read()).rejects.toMatchObject({ why: 'off' });
    open.mockRestore();
    expect((await shelf.change(plus)).revision).toBe(1);
  });
  it('gives up in time while another one holds the store, and then is not written later either', async () => {
    const db = name(), one = new InventoryShelf(db), two = new InventoryShelf(db, 40);
    await one.change(plus);
    // Held open by asking again and again.
    const held = await new Promise<IDBDatabase>((r) => { const q = indexedDB.open(db); q.onsuccess = () => r(q.result); });
    let on = true;
    const store = held.transaction(['kept'], 'readwrite').objectStore('kept'), again = (): void => { if (on) store.get('x').onsuccess = again; };
    again();
    await expect(two.change(plus)).rejects.toMatchObject({ why: 'slow' });
    await expect(two.read()).rejects.toMatchObject({ why: 'slow' });
    on = false;
    await new Promise((r) => setTimeout(r, 30));
    expect((await one.read()).kept.get('rolls')).toBe(1);
    held.close();
  });
});
