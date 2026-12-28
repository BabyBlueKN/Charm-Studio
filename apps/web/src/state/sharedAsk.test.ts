/** No question to the folder on the computer waits for ever, and one that is only slow is not given up. */
import { modelingDefaults } from '@charm-studio/defaults';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ask } from './sharedAsk';

const LONG = modelingDefaults.folderAnswerMs;
let signal: AbortSignal | undefined;
beforeEach(() => { vi.useFakeTimers(); signal = undefined; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const answers = (by: (path: string, init: RequestInit) => Promise<unknown>): void => void vi.stubGlobal('fetch', (path: string, init: RequestInit) => { signal = init.signal ?? undefined; return by(path, init); });
/** An answer that comes in pieces, each so long after the one before; null: it stops there. */
const pieces = (list: (string | null)[], everyMs: number): Response => new Response(new ReadableStream<Uint8Array>({
  async pull(to) {
    const next = list.shift();
    if (next === undefined) return to.close();
    await new Promise<void>((go) => { if (next !== null) setTimeout(go, everyMs); });
    to.enqueue(new TextEncoder().encode(next!));
  },
}, { highWaterMark: 0 }));

it.each([['nothing answers', () => new Promise(() => undefined)], ['the answer stops half way', async () => pieces(['{"a":', null], 10)]] as const)('%s: it ends with an error, and the request is given up', async (_, by) => {
  answers(by);
  const end = ask('/x').then(() => 'answered', () => 'given up');
  await vi.advanceTimersByTimeAsync(LONG + 100);
  expect(await Promise.race([end, Promise.resolve('waits')])).toBe('given up');
  expect(signal?.aborted).toBe(true);
});
it('a large design that comes slowly is waited for as long as more of it comes', async () => {
  answers(async () => pieces(['{"a":', '"\u00e9', 'x"', '}'], 0.8 * LONG));
  const end = ask('/x');
  await vi.advanceTimersByTimeAsync(4 * LONG);
  expect(await end).toEqual({ a: '\u00e9x' });
  expect(signal?.aborted).toBe(false);
});
it('a large design has the time to go there', async () => {
  answers(() => new Promise((go) => { setTimeout(() => go(new Response('{"ok":1}')), 3 * LONG); }));
  const end = ask('/save', { design: 'x'.repeat(4 * LONG * modelingDefaults.folderSlowestPerMs) });
  await vi.advanceTimersByTimeAsync(4 * LONG);
  expect(await end).toEqual({ ok: 1 });
});
