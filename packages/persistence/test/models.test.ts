import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { ModelLibrary } from '../src/index';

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
