/** Two windows whose storage lags behind the locks, as in a browser that gives each window a process of its own. */
import { describe, expect, it } from 'vitest';
import { makeTurns, type Around } from './turns';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** One store seen by several windows: what one writes the others see after `lag` ms, in the same order. */
function windows(count: number, lag: number): Around[] {
  const all = Array.from({ length: count }, () => ({ kept: new Map<string, string>(), ears: new Set<() => void>() }));
  return all.map((w) => ({
    locks: navigator.locks,
    storage: { getItem: (k) => w.kept.get(k) ?? null, setItem: (k, v) => { w.kept.set(k, v); for (const o of all) if (o !== w) setTimeout(() => { o.kept.set(k, v); for (const e of o.ears) e(); }, lag); } },
    heard: (then) => { w.ears.add(then); return () => void w.ears.delete(then); },
  }));
}
const plusOne = (a: Around) => () => a.storage.setItem('rolls', String(Number(a.storage.getItem('rolls')) + 1));

describe('windows that take turns', () => {
  it('lose nothing although the storage comes later than the lock', async () => {
    const [a, b] = windows(2, 6) as [Around, Around], name = 'turns-a', one = makeTurns(name, () => a), two = makeTurns(name, () => b);
    await Promise.all(Array.from({ length: 20 }, () => [one(plusOne(a)), two(plusOne(b))]).flat());
    await wait(20);
    expect([a.storage.getItem('rolls'), b.storage.getItem('rolls')]).toEqual(['40', '40']);
  });
  it('would lose some with the lock alone', async () => {
    const [a, b] = windows(2, 6) as [Around, Around], turn = (w: Around) => navigator.locks.request('turns-b', () => plusOne(w)());
    await Promise.all(Array.from({ length: 20 }, () => [turn(a), turn(b)]).flat());
    await wait(20);
    expect(Number(a.storage.getItem('rolls'))).toBeLessThan(40);
  });
  it('go on when the storage was emptied, or the browser does not list its locks', async () => {
    const [a] = windows(1, 0) as [Around], turn = makeTurns('turns-c', () => a);
    await turn(plusOne(a));
    a.storage.setItem('turns-c-turn', '0');
    await turn(plusOne(a));
    const none = makeTurns('turns-d', () => ({ ...a, locks: { request: navigator.locks.request.bind(navigator.locks), query: () => Promise.reject(new Error('no')) } as Around['locks'] }));
    await none(plusOne(a));
    expect(a.storage.getItem('rolls')).toBe('3');
  });
});
