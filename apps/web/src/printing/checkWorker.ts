/**
 * One print check (W-62b) in a worker of its own, with limits: it ends, one way or another, and the worker is always stopped. The
 * check is rejected with a plain message when the worker fails (an `error` event, which is also how a worker that runs out of memory
 * usually ends, or a `messageerror`), when it takes longer than `CHECK_TIME_MS`, or before it starts when the part has more than
 * `CHECK_MAX_TRIANGLES`; and with an `AbortError` when the caller no longer wants it. No kernel, document or React here, so it can be
 * tested with a stand-in worker.
 */
import * as Comlink from 'comlink';

/** The longest a print check may take before it is stopped. A ball of 40,218 triangles takes 0.14 s in the worker in CI, so 2,000,000 would take about 7 s at that rate. */
export const CHECK_TIME_MS = 20_000;
/** The most triangles a part may have to be checked: 50 times the 40,218-triangle ball that is checked in CI in 0.14 s. */
export const CHECK_MAX_TRIANGLES = 2_000_000;

export const CHECK_FAILED = 'The print check stopped with a problem, so it could not finish. Your part has not changed. Try again, or check a simpler part.';
export const CHECK_TOO_SLOW = `The print check took longer than ${CHECK_TIME_MS / 1000} seconds, so it was stopped. Your part has not changed.`;
export const tooManyTriangles = (n: number): string =>
  `This part has too many triangles for the print check (${n.toLocaleString('en')}; at most ${CHECK_MAX_TRIANGLES.toLocaleString('en')}). Your part has not changed.`;

/** What the check needs of a worker: `Worker` in the app, a stand-in in tests. */
export type CheckWorker = Comlink.Endpoint & Pick<Worker, 'terminate'>;

const aborted = (): Error => new DOMException('The print check is no longer wanted.', 'AbortError');

/**
 * Runs `run` on a new worker from `make`, wrapped by Comlink, and stops the worker however it ends. `triangles` is the size
 * of the part, checked against `CHECK_MAX_TRIANGLES` before any worker starts.
 */
export async function checkInWorker<Api, R>(
  make: () => CheckWorker, run: (api: Comlink.Remote<Api>) => Promise<R>, triangles: number, signal: AbortSignal, timeMs = CHECK_TIME_MS,
): Promise<Awaited<R>> {
  if (signal.aborted) throw aborted();
  if (triangles > CHECK_MAX_TRIANGLES) throw new Error(tooManyTriangles(triangles));
  const worker = make();
  let reject: (e: Error) => void = () => {};
  const stopped = new Promise<never>((_, r) => { reject = r; });
  const failed = (): void => reject(new Error(CHECK_FAILED)), onAbort = (): void => reject(aborted());
  const timer = setTimeout(() => reject(new Error(CHECK_TOO_SLOW)), timeMs);
  worker.addEventListener('error', failed);
  worker.addEventListener('messageerror', failed);
  signal.addEventListener('abort', onAbort);
  try {
    return await Promise.race([run(Comlink.wrap<Api>(worker)), stopped]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);
    worker.removeEventListener('error', failed);
    worker.removeEventListener('messageerror', failed);
    worker.terminate();
  }
}
