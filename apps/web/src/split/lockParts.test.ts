import { expect, it } from 'vitest';
import { colourAsk } from './colourAsk';
import { lookAgain, lookOf, readLocks } from './lockParts';
import { PartPaint } from './partPaint';

const plain = Int32Array.from([4, 5, 6, -1, 7, 8, -1, 9]);
it('keeps what a part shows in few numbers, and gives it back', () => {
  for (const shown of [plain, Int32Array.from([4, 2, 2, -1, 2, 8, -1, 9]), Int32Array.from([2, 2, 2, -1, 2, 2, -1, 2]), plain.slice()]) expect([...lookAgain(plain, lookOf(plain, shown))!]).toEqual([...shown]);
  expect(lookOf(plain, Int32Array.from([4, 2, 2, -1, 7, 8, -1, 9]))).toEqual({ triangles: 8, runs: [1, 2, 2] });
  expect(lookOf(plain, Int32Array.from([2, 2, 2, -1, 2, 2, -1, 2]))).toEqual({ triangles: 8, one: 2 });
  // Another part than then: it shows what it has.
  expect(lookAgain(plain.slice(1), { triangles: 8, one: 2 })).toBeNull();
});
it('shows a locked part as it was, whatever is chosen for the colors since', async () => {
  const mesh = { positions: new Float32Array(9), indices: new Uint32Array(24), source: plain }, other = { ...mesh, source: Int32Array.from(plain) };
  const paint = new PartPaint((k) => (k === 'a' ? mesh : other), async () => ({ rgb: new Uint8Array(60), mixed: null })), look = { triangles: 8, runs: [1, 2, 2] }, keys = ['a', 'b'];
  const ask = colourAsk({ on: false, one: ['b'] }, keys, [], { a: { joints: [], look } })!;
  expect(ask).toMatchObject({ one: ['b'], locked: { a: look } });
  // Nothing else is chosen: only the lock is asked for.
  const off = colourAsk({ on: false, one: [] }, keys, [], { a: { joints: [], look } })!, shown = await paint.over(off);
  expect([...shown('a', mesh).source]).toEqual([4, 2, 2, -1, 7, 8, -1, 9]);
  expect(shown('b', other)).toBe(other);
  expect(await paint.lookNow(off, 'a')).toEqual(look);
  // Locked as it was cut, and chosen to be of one color or cleaned later on: it stays.
  const bare = { a: { joints: [], look: { triangles: 8 } } };
  expect(colourAsk({ on: false, one: ['a'] }, keys, [], bare)).toBeNull();
  expect(colourAsk({ on: true, one: ['a'] }, keys, [], bare)).toMatchObject({ on: true, one: [] });
  expect(colourAsk({ on: false, one: [] }, keys)).toBeNull();
});
it('reads only locks that are whole', () => {
  expect(readLocks({ '0.1': { joints: [], look: { triangles: 3 } }, '0.2': { joints: [{ parts: [0, 5] }] }, x: { joints: [] }, '0.3': { joints: [], look: { triangles: 1, runs: [0, 1] } }, '0.4': 7 })).toEqual({ '0.1': { joints: [], look: { triangles: 3 } } });
  for (const none of [undefined, null, [], 'x', {}]) expect(readLocks(none)).toBeUndefined();
});
