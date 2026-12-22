// The print check's worker always ends (W-62b review of #181): a worker that fails, runs too long or is no longer wanted ends the
// check with a plain message and is stopped, so the dialog never stays at "Checking…".
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Remote } from 'comlink';
import { plainMessage } from '../state/wording';
import { CHECK_FAILED, CHECK_MAX_TRIANGLES, CHECK_TIME_MS, CHECK_TOO_SLOW, checkInWorker, tooManyTriangles } from './checkWorker';

type Api = { check(n: number): number };

/** A stand-in worker. With `answer` it replies to Comlink's calls as a worker would; otherwise it never replies. */
class FakeWorker extends EventTarget {
  terminated = 0;
  constructor(private readonly answer?: (args: unknown[]) => unknown) { super(); }
  postMessage(msg: { id?: string; argumentList?: { value: unknown }[] }): void {
    const answer = this.answer;
    if (!answer || this.terminated) return;
    const value = answer((msg.argumentList ?? []).map((a) => a.value));
    setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: { id: msg.id, type: 'RAW', value } })), 0);
  }
  terminate(): void { this.terminated++; }
}

const call = (api: Remote<Api>) => api.check(21);

afterEach(() => vi.useRealTimers());

describe('checkInWorker', () => {
  it('returns the answer and stops the worker', async () => {
    const w = new FakeWorker((args) => (args[0] as number) * 2);
    await expect(checkInWorker(() => w, call, 10, new AbortController().signal)).resolves.toBe(42);
    expect(w.terminated).toBe(1);
  });

  it('ends with a plain message when the worker fails, and stops it', async () => {
    for (const kind of ['error', 'messageerror']) {
      const w = new FakeWorker();
      const job = checkInWorker(() => w, call, 10, new AbortController().signal);
      w.dispatchEvent(new Event(kind));
      await expect(job).rejects.toThrow(CHECK_FAILED);
      expect(w.terminated).toBe(1);
    }
    // The dialog shows it as it is: plain words, no "Details" to hide.
    expect(plainMessage(CHECK_FAILED).text).toBe(CHECK_FAILED);
  });

  it('stops a check that runs longer than its time, also with a time that is not the default', async () => {
    vi.useFakeTimers();
    for (const ms of [CHECK_TIME_MS, 500]) {
      const w = new FakeWorker();
      const job = checkInWorker(() => w, call, 10, new AbortController().signal, ms);
      const seen = expect(job).rejects.toThrow(CHECK_TOO_SLOW);
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(w.terminated).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      await seen;
      expect(w.terminated).toBe(1);
    }
    expect(plainMessage(CHECK_TOO_SLOW).text).toBe(CHECK_TOO_SLOW);
  });

  it('rejects when aborted, so its cleanup runs and the worker stops', async () => {
    const w = new FakeWorker(), c = new AbortController();
    const job = checkInWorker(() => w, call, 10, c.signal);
    c.abort();
    await expect(job).rejects.toMatchObject({ name: 'AbortError' });
    expect(w.terminated).toBe(1);
    // Aborted before it starts: no worker at all.
    const make = vi.fn(() => new FakeWorker());
    await expect(checkInWorker(make, call, 10, c.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(make).not.toHaveBeenCalled();
  });

  it('does not start a worker for a part with too many triangles', async () => {
    const make = vi.fn(() => new FakeWorker(() => 1));
    await expect(checkInWorker(make, call, CHECK_MAX_TRIANGLES + 1, new AbortController().signal)).rejects.toThrow(tooManyTriangles(CHECK_MAX_TRIANGLES + 1));
    expect(make).not.toHaveBeenCalled();
    await expect(checkInWorker(make, call, CHECK_MAX_TRIANGLES, new AbortController().signal)).resolves.toBe(1);
    expect(plainMessage(tooManyTriangles(3_000_000)).text).toContain('3,000,000');
  });
});
