/** Starting the reader (W-71): one that fails, never answers or is stopped leaves no worker behind. That it really reads is in e2e/order-pictures.spec.ts. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pictureDefaults } from '@charm-studio/defaults';
import { openReader } from './ocr';

type Fake = { ended: boolean; onerror: (() => void) | null; heard: ((e: { data: unknown }) => void)[]; sent: { id: string }[] };
const made: Fake[] = [];
beforeEach(() => {
  made.length = 0;
  vi.stubGlobal('location', { href: 'http://localhost/' });
  vi.stubGlobal('Worker', class {
    ended = false; onerror = null; heard: Fake['heard'] = []; sent: Fake['sent'] = [];
    constructor() { made.push(this as unknown as Fake); }
    postMessage(m: { id: string }) { this.sent.push(m); }
    addEventListener(kind: string, f: Fake['heard'][0]) { if (kind === 'message') this.heard.push(f); }
    removeEventListener() { /* not needed */ }
    terminate() { this.ended = true; }
  });
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const answer = (w: Fake, more: object) => w.heard.forEach((f) => f({ data: { id: w.sent[0]!.id, ...more } }));

it('that never answers is ended when its time is over', async () => {
  const got = expect(openReader(new AbortController().signal)).rejects.toThrow('did not start');
  await vi.advanceTimersByTimeAsync(pictureDefaults.startSeconds * 1000 - 1);
  expect(made.map((w) => w.ended)).toEqual([false]);
  await vi.advanceTimersByTimeAsync(1);
  await got;
  expect(made.map((w) => w.ended)).toEqual([true]);
});
it('that fails to start, breaks or is stopped is ended at once', async () => {
  const stop = new AbortController();
  for (const end of [(w: Fake) => answer(w, { type: 'HANDLER', name: 'throw', value: { isError: true, value: { message: 'no letters', name: 'Error' } } }), (w: Fake) => w.onerror!(), () => stop.abort()]) {
    const got = expect(openReader(stop.signal)).rejects.toThrow();
    end(made.at(-1)!);
    await got;
    expect(made.at(-1)!.ended).toBe(true);
  }
  expect(vi.getTimerCount()).toBe(0);
  await expect(openReader(stop.signal)).rejects.toThrow();
  expect(made).toHaveLength(3);
});
it('that starts stays until it is ended', async () => {
  const got = openReader(new AbortController().signal);
  answer(made[0]!, { type: 'RAW', value: undefined });
  const reader = await got;
  await vi.advanceTimersByTimeAsync(pictureDefaults.startSeconds * 2000);
  expect(made[0]!.ended).toBe(false);
  reader.end();
  expect(made[0]!.ended).toBe(true);
});
