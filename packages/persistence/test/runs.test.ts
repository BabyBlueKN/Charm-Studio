import 'fake-indexeddb/auto';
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
