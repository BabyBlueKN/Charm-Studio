import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, it } from 'vitest';
import { RunLibrary } from '../src/index';

it('keeps a run with its files, the last written first, and forgets the oldest with all it had', async () => {
  const l = new RunLibrary(2, 'runs-1'), one = Uint8Array.of(1, 2);
  await l.write('a', 'front', one);
  await l.put('a', { step: 1 });
  await l.write('ab', 'front', one);
  await l.put('ab', { step: 1 });
  await l.put('a', { step: 2 });
  expect((await l.list()).map((r) => [r.id, r.run])).toEqual([['a', { step: 2 }], ['ab', { step: 1 }]]);
  await l.put('c', {});
  expect((await l.list()).map((r) => r.id)).toEqual(['c', 'a']);
  expect(await l.read('ab', 'front')).toBeNull();
  expect([...(await l.read('a', 'front'))!]).toEqual([1, 2]);
  // Taking out one leaves another whose name begins alike.
  await l.write('ab', 'front', one);
  await l.remove('a');
  expect(await l.read('a', 'front')).toBeNull();
  expect(await l.read('ab', 'front')).not.toBeNull();
  await l.drop('ab', 'front');
  expect(await l.read('ab', 'front')).toBeNull();
});

it('keeps a large model as a Blob, which the browser takes at any size, and reads one kept before', async () => {
  const l = new RunLibrary(2, 'runs-2'), whole = new Uint8Array(16_000_100).map((_, i) => i % 251), large = whole.subarray(50, 16_000_060), raw = async (what: string): Promise<unknown> => {
    const db = await openDB('runs-2', 1);
    try { return ((await db.get('files', ['a', what])) as { data: unknown }).data; } finally { db.close(); }
  };
  await l.write('a', 'model', large);
  await l.write('a', 'front', Uint8Array.of(1, 2));
  expect([(await raw('model')) instanceof Blob, ((await raw('model')) as Blob).size, (await raw('front')) instanceof Uint8Array]).toEqual([true, large.length, true]);
  const back = (await l.read('a', 'model'))!;
  expect(back).toBeInstanceOf(Uint8Array);
  expect(Buffer.compare(back, large)).toBe(0);
  // As every model was kept until 2026-12-29.
  const db = await openDB('runs-2', 1);
  await db.put('files', { run: 'a', what: 'model', data: large });
  db.close();
  expect(Buffer.compare((await l.read('a', 'model'))!, large)).toBe(0);
});
