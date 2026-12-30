import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, it } from 'vitest';
import { ModelLibrary, sumOf } from '../src/index';

let n = 0;
const library = () => new ModelLibrary(`models-${n++}`);
const bytes = (...v: number[]): ArrayBuffer => Uint8Array.from(v).buffer;

it('keeps the file as it came, with its steps and its card', async () => {
  const l = library(), id = await l.add('a figure.glb', bytes(1, 2, 3), 'a figure', { cuts: [] });
  expect(await l.keep(id, { cuts: [1] }, { about: '2 parts', picture: 'data:x' })).toBe(true);
  expect(await l.keep(id, { cuts: [1, 2] }, { about: '3 parts' })).toBe(true);
  const back = (await l.open(id))!;
  expect([...new Uint8Array(back.data)]).toEqual([1, 2, 3]);
  expect(back).toMatchObject({ fileName: 'a figure.glb', recipe: { cuts: [1, 2] }, card: { name: 'a figure', about: '3 parts', picture: 'data:x', bytes: 3 } });
});

it('lists the last used first, and forgets a deleted one for good', async () => {
  const l = library(), a = await l.add('a.stl', bytes(1), 'a', null), b = await l.add('b.stl', bytes(2), 'b', null);
  await new Promise((r) => setTimeout(r, 5));
  await l.keep(a, null, {});
  expect((await l.list()).map((c) => c.id)).toEqual([a, b]);
  await l.remove(a);
  expect(await l.open(a)).toBeNull();
  // Saving a deleted model does not bring back half of it.
  expect(await l.keep(a, { cuts: [] }, { about: 'x' })).toBe(false);
  expect((await l.list()).map((c) => c.id)).toEqual([b]);
});

it('keeps the steps of two windows apart: the one that comes second gets a copy', async () => {
  const l = library(), id = await l.add('a.glb', bytes(1, 2), 'Toy', { cuts: [] }), one = { rev: 0 }, two = { rev: (await l.open(id))!.rev };
  expect(await l.keep(id, { cuts: [1] }, { about: '2 parts' }, one)).toBe(true);
  // The same steps with their picture: nothing another window has to know of.
  expect(await l.keep(id, { cuts: [1] }, { picture: 'data:x' }, one)).toBe(true);
  expect(one).toEqual({ rev: 1 });
  expect(await l.keep(id, { cuts: [2] }, { about: 'other' }, two)).toBe('changed');
  expect(await l.open(id)).toMatchObject({ recipe: { cuts: [1] }, rev: 1, card: { about: '2 parts' } });
  const copy = (await l.copy(id, { cuts: [2] }, { about: 'other' }))!;
  expect(copy.name).toBe('Toy (2)');
  expect(await l.open(copy.id)).toMatchObject({ fileName: 'a.glb', recipe: { cuts: [2] }, rev: 0, source: id, card: { about: 'other', bytes: 2 } });
  expect((await l.copy(copy.id, null, {}))!.name).toBe('Toy (3)');
  // Both windows made the same: no copy is needed.
  expect(await l.keep(id, { cuts: [1] }, {}, two)).toBe(true);
  expect(two).toEqual({ rev: 1 });
  expect(await l.copy('gone', null, {})).toBeNull();
});

it('two windows that write in the same moment: only one is let through', async () => {
  const l = library(), id = await l.add('a.glb', bytes(1), 'Toy', { cuts: [] });
  expect((await Promise.all([l.keep(id, { cuts: [1] }, {}, { rev: 0 }), l.keep(id, { cuts: [2] }, {}, { rev: 0 })])).sort()).toEqual(['changed', true]);
});

it('a large file is never one value of the database, and comes back, is copied and deleted like any other', async () => {
  const name = `models-${n++}`, gone: string[] = [], l = new ModelLibrary(name, { forget: async (f: string) => void gone.push(f), clear: async () => undefined } as never);
  const data = new Uint8Array(20_000_000).map((_, i) => i % 251).buffer, id = await l.add('large.stl', data, 'large', { cuts: [] });
  const copy = (await l.copy(id, { cuts: [1] }, {}))!, db = await openDB(name);
  for (const f of await db.getAll('files') as { data: unknown }[]) expect(f.data).toBeInstanceOf(Blob);
  db.close();
  for (const k of [id, copy.id]) { const back = (await l.open(k))!; expect([back.data instanceof ArrayBuffer, sumOf(back.data) === sumOf(data), back.card.bytes]).toEqual([true, true, 20_000_000]); }
  await l.remove(id);
  expect(gone).toEqual([sumOf(data)]);
  expect((await l.open(copy.id))!.data.byteLength).toBe(20_000_000);
});
