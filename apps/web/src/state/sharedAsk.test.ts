/** No question to the folder on the computer waits for ever, and one that is only slow is not given up. */
import { modelingDefaults } from '@charm-studio/defaults';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
describe('sending a large design', () => {
  /** A connection that takes the next piece every so often, `pieces` times, and then answers or not. */
  const line = (pieces: number, everyMs: number, answer: { status: number; text: string; url?: string } | null): { aborted: boolean } => {
    const seen = { aborted: false };
    vi.stubGlobal('XMLHttpRequest', class {
      status = 0; responseText = ''; responseURL = ''; upload: { onprogress?: () => void } = {}; onload?: () => void;
      open(): void { /* nothing goes anywhere */ }
      setRequestHeader(): void { /* not looked at */ }
      abort(): void { seen.aborted = true; }
      send(): void {
        const next = (left: number): void => {
          if (left) return void setTimeout(() => { this.upload.onprogress?.(); next(left - 1); }, everyMs);
          if (answer) setTimeout(() => { Object.assign(this, { status: answer.status, responseText: answer.text, responseURL: answer.url ?? '' }); this.onload?.(); }, everyMs);
        };
        next(pieces);
      }
    });
    return seen;
  };
  const design = { design: 'x'.repeat(4_000_000) };
  it('goes on as long as more of it goes, however slowly', async () => {
    const seen = line(40, 0.8 * LONG, { status: 200, text: '{"ok":1}' }), end = ask('/save', design);
    end.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(40 * LONG);
    expect([await end, seen.aborted]).toEqual([{ ok: 1 }, false]);
  });
  it.each([['at once', 0], ['half way', 3]])('ends after 10 seconds when it stops %s, whatever its size', async (_, pieces) => {
    const seen = line(pieces, 100, null), end = ask('/save', design).then(() => 'answered', () => 'given up');
    await vi.advanceTimersByTimeAsync(pieces * 100 + LONG - 50);
    expect([await Promise.race([end, Promise.resolve('waits')]), seen.aborted]).toEqual(['waits', false]);
    await vi.advanceTimersByTimeAsync(100);
    expect([await Promise.race([end, Promise.resolve('waits')]), seen.aborted]).toEqual(['given up', true]);
  });
  it('waits longer for the answer once all of a large one is there: 1 s for each 5 MB', async () => {
    let sent: (() => void) | undefined, answer: (() => void) | undefined;
    vi.stubGlobal('XMLHttpRequest', class {
      status = 200; responseText = '{"ok":1}'; responseURL = ''; upload: { onprogress?: () => void; onload?: () => void } = {}; onload?: () => void;
      open(): void { /* nothing goes anywhere */ }
      setRequestHeader(): void { /* not looked at */ }
      abort(): void { /* seen by the answer */ }
      send(): void { sent = () => this.upload.onload?.(); answer = () => this.onload?.(); }
    });
    const end = ask('/save', { design: 'x'.repeat(20_000_000) }).then(() => 'answered', () => 'given up');
    sent!();
    await vi.advanceTimersByTimeAsync(LONG + 3500);
    answer!();
    expect(await end).toBe('answered');
  });
  it('says what the folder refused, and takes no answer from another address', async () => {
    line(0, 1, { status: 409, text: '{}' });
    let end = ask('/save', design).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10);
    expect(await end).toMatchObject({ code: 409 });
    line(0, 1, { status: 200, text: '{}', url: 'http://localhost/sign-in' });
    end = ask('/save', design).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10);
    expect(await end).toBeInstanceOf(Error);
  });
});
