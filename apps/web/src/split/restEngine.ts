/**
 * The memory of the cutting library only ever grows: after a large plan or split it stays with the tab, 1 GB of it on a figure of 400,000
 * triangles, though nothing is in it (W-12). So once nothing runs, a library that holds much is let go, and the next step loads a new one.
 * No solid lives from one step to the next, so nothing is lost. `rest` is called each time the last running call has ended.
 */
export function resting<T extends object>(api: T, rest: () => void): T {
  let running = 0;
  const ended = (): void => { if (!--running) rest(); };
  return Object.fromEntries(Object.entries(api).map(([name, call]) => [name, typeof call !== 'function' ? call : (...a: unknown[]) => {
    running++;
    let r: unknown;
    try {
      r = (call as (...a: unknown[]) => unknown)(...a);
    } catch (e) {
      ended();
      throw e;
    }
    if (r instanceof Promise) return r.finally(ended);
    ended();
    return r;
  }])) as T;
}
