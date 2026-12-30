/** What is said about a part comes from the file it is printed from. */
import { expect, it } from 'vitest';
import { laidNow, sharedOrderWords } from './laidNow';

const hold = (lever: number) => ({ lever }) as never, look = (levers: number[], more: object = {}) => ({ ok: true, holds: levers.map(hold), risks: levers.map((l) => (l > 3 ? { why: 'tall' } : null)), stands: levers.map((l) => ({ lever: l })), cradles: levers.map((l) => ({ can: l > 3 })), tiny: levers.map(() => []), posts: [], ...more });
const one = { keys: ['a', 'b', 'c'], held: ['a', 'b', 'c'], holds: [1, 1, 1].map(hold), risks: [null, null, null], stands: [], cradles: [], tiny: [], posts: ['a'], over: [] };
// The first printer has b and the loose pegs, the second c and a.
const now = [{ only: [1, 3], look: look([5, 9], { usualOrder: [1] }) }, { only: [0, 2], look: look([2, 6], { posts: [{ part: 1 }], over: [{ part: 0, highMm: 8, out: true }] }) }] as never;
const said = (l: ReturnType<typeof laidNow>) => l.parts.map((p) => [p.key, (p.hold as { lever: number }).lever, !!p.risk, !!p.cradle?.can, p.printer]);

it('takes how a part holds, its risk and its ways out from its own printer, once the parts are shared', () => {
  const shared = laidNow(one, { on: true, ready: true, now, pair: ['X', 'Y'] }, 'X');
  expect(said(shared)).toEqual([['a', 2, false, false, 'Y'], ['b', 5, true, true, 'X'], ['c', 6, true, true, 'Y']]);
  expect(shared.parts.map((p) => p.stand?.lever)).toEqual([2, 5, 6]);
  expect([shared.posts, shared.over, shared.sure]).toEqual([['c'], [{ key: 'a', highMm: 8, out: true }], true]);
  expect(sharedOrderWords(shared, (k) => ['X2D', 'A1'][k]!)).toBe('Your own print order counts in both files, but not on X2D, plate 2: there the printer would hit a part, so the lowest goes first.');
});
it('goes by the one file for all without that, and is not sure while the shares are made', () => {
  const alone = laidNow(one, { on: false, ready: false, now: null, pair: ['X', 'Y'] }, 'X');
  expect([said(alone).map((p) => p[1]), alone.posts, alone.sure]).toEqual([[1, 1, 1], ['a'], true]);
  expect(laidNow(one, { on: true, ready: false, now: null, pair: ['X', 'Y'] }, 'X').sure).toBe(false);
  expect(sharedOrderWords(alone, String)).toBe('Your own print order counts in both files.');
});
