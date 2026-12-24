import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SHAPE_NAME_MAX, SHAPES_MAX, ShapeShelf, type NewShape } from '../src/index';

let n = 0;
const names = () => `shapes-${n++}`;
const shape = (name: string, text = `drawing of ${name}`): NewShape => ({ name, text, kind: 'cookie', savedAt: new Date(1_700_000_000_000 + n++).toISOString(), picture: { box: '0 0 1 1', size: 1, outline: '', detail: '' } });
const list = async (s: ShapeShelf) => (await s.list()).map((c) => c.name).sort();
afterEach(() => { vi.restoreAllMocks(); });

describe('my shapes', () => {
  it('keeps, renames and deletes, and puts a deleted shape back as it was', async () => {
    const s = new ShapeShelf(names());
    const [goat] = await s.add([shape('Goat')]);
    await s.add([shape('Star')]);
    expect((await s.list())[0]!.name).toBe('Star'); // newest first
    expect(await s.text(goat!.id)).toBe('drawing of Goat');
    expect(await s.rename(goat!.id, 'Kid')).toMatchObject({ id: goat!.id, name: 'Kid' });
    const gone = (await s.remove(goat!.id))!;
    expect(await list(s)).toEqual(['Star']);
    expect(await s.text(goat!.id)).toBeNull();
    expect(await s.remove(goat!.id)).toBeNull();
    expect(await s.rename(goat!.id, 'x')).toBeNull();
    expect(await s.add([gone])).toEqual([{ ...goat, name: 'Kid', at: gone.at }]);
    expect(await s.text(goat!.id)).toBe('drawing of Goat');
  });

  it('keeps both when a name is taken, within the length of a name', async () => {
    const s = new ShapeShelf(names()), long = 'x'.repeat(SHAPE_NAME_MAX);
    expect((await s.add([shape('Goat'), shape('Goat'), shape(long), shape(long)])).map((c) => c.name)).toEqual(['Goat', 'Goat 2', long, `${long.slice(0, -2)} 2`]);
    const star = (await s.add([shape('Star')]))[0]!;
    expect((await s.rename(star.id, 'Goat'))!.name).toBe('Goat 3');
    expect((await s.rename(star.id, 'Goat 3'))!.name).toBe('Goat 3'); // its own name is free
  });

  it('two windows at once never wipe or overwrite each other', async () => {
    const db = names(), a = new ShapeShelf(db), b = new ShapeShelf(db);
    await Promise.all([a.list(), b.list()]); // both have seen the empty list
    await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? a : b).add([shape('Goat', `text ${i}`)])));
    const all = await a.all();
    expect(new Set(all.map((c) => c.name)).size).toBe(10);
    expect(all.map((c) => c.text).sort()).toEqual(Array.from({ length: 10 }, (_, i) => `text ${i}`));
    const [x, y] = await b.list();
    await Promise.all([a.remove(x!.id), b.rename(y!.id, 'Mine')]);
    expect(await list(b)).toHaveLength(9);
    expect(await list(a)).toContain('Mine');
  });

  it('adds a shape with a given id once, however many windows try', async () => {
    const db = names(), old = { ...shape('Old'), id: 'old-1' };
    await Promise.all([new ShapeShelf(db).add([old]), new ShapeShelf(db).add([old])]);
    expect(await list(new ShapeShelf(db))).toEqual(['Old']);
  });

  it('adds all or nothing when the disk is full, and says that it is full', async () => {
    const s = new ShapeShelf(names());
    await s.add([shape('Goat')]);
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, v: { text?: string }) {
      if (v.text === 'big') throw new DOMException('full', 'QuotaExceededError');
      return put.call(this, v);
    });
    await expect(s.add([shape('Star'), shape('Moon', 'big')])).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect(await list(s)).toEqual(['Goat']);
  });

  it('has a largest number of shapes, so all of them fit in one file', async () => {
    const s = new ShapeShelf(names());
    await s.add(Array.from({ length: SHAPES_MAX }, (_, i) => shape(`S${i}`)));
    await expect(s.add([shape('One more')])).rejects.toMatchObject({ name: 'ShapesFullError' });
    expect(await s.list()).toHaveLength(SHAPES_MAX);
  });

  it('says that the browser refuses storage, and tries again the next time', async () => {
    const s = new ShapeShelf(names());
    const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    await expect(s.list()).rejects.toMatchObject({ name: 'ShapesBlockedError' });
    open.mockRestore();
    expect(await s.list()).toEqual([]);
  });
});
