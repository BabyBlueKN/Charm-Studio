import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { LinkLibrary } from '../src/index';

it('a window that was left open does not replace what another one wrote', async () => {
  const l = new LinkLibrary('links-1');
  const a = await l.put('p', { model: 'a' }, null);
  // The same again is no change.
  expect(await l.put('p', { model: 'a' }, a)).toBe(a);
  const b = await l.put('p', { model: 'b' }, a);
  expect(b).not.toBe(a);
  expect(await l.put('p', { model: 'old' }, a)).toBeNull();
  expect(await l.put('p', { model: 'new here' }, null)).toBeNull();
  expect(await l.all()).toMatchObject([{ project: 'p', rev: b, link: { model: 'b' } }]);
});
it('of two that write in the same moment one is let through', async () => {
  const one = new LinkLibrary('links-2'), two = new LinkLibrary('links-2');
  expect((await Promise.all([one.put('p', 1, null), two.put('p', 2, null)])).filter(Boolean)).toHaveLength(1);
});
it('keeps the last written ones', async () => {
  const l = new LinkLibrary('links-3', 3);
  const a = await l.put('a', 'a', null);
  for (const p of ['b', 'c']) await l.put(p, p, null);
  await l.put('a', 'again', a);
  await l.put('d', 'd', null);
  expect((await l.all()).map((x) => x.project)).toEqual(['d', 'a', 'c']);
});
it('a link thrown out for room and made anew is not the one an old window knows', async () => {
  const l = new LinkLibrary('links-4', 2), old = await l.put('a', 'first', null);
  for (const p of ['b', 'c']) await l.put(p, p, null);
  expect((await l.all()).some((x) => x.project === 'a')).toBe(false);
  await l.put('a', 'newer', null);
  expect(await l.put('a', 'stale', old)).toBeNull();
  expect((await l.all()).find((x) => x.project === 'a')!.link).toBe('newer');
});
