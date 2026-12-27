import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { LinkLibrary } from '../src/index';

it('a window that was left open does not replace what another one wrote', async () => {
  const l = new LinkLibrary('links-1');
  expect(await l.put('p', { model: 'a' }, 0)).toBe(1);
  // The same again is no change.
  expect(await l.put('p', { model: 'a' }, 1)).toBe(1);
  expect(await l.put('p', { model: 'b' }, 1)).toBe(2);
  expect(await l.put('p', { model: 'old' }, 1)).toBeNull();
  expect(await l.put('p', { model: 'new here' }, 0)).toBeNull();
  expect(await l.all()).toMatchObject([{ project: 'p', rev: 2, link: { model: 'b' } }]);
});
it('of two that write in the same moment one is let through', async () => {
  const one = new LinkLibrary('links-2'), two = new LinkLibrary('links-2');
  expect((await Promise.all([one.put('p', 1, 0), two.put('p', 2, 0)])).sort()).toEqual([1, null]);
});
it('keeps the last written ones', async () => {
  const l = new LinkLibrary('links-3', 3);
  for (const p of ['a', 'b', 'c']) await l.put(p, p, 0);
  await l.put('a', 'again', 1);
  await l.put('d', 'd', 0);
  expect((await l.all()).map((x) => x.project)).toEqual(['d', 'a', 'c']);
});
