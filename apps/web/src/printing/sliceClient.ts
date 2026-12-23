/**
 * Asks the server on the owner's computer to slice a project and brings back what each plate prints (W-65, tools/slicer.ts,
 * docs/design/PRINT_WORKSPACE.md). No page uses it yet. The G-code is read in a worker, never on the page's own thread and never as text.
 * Nothing here sends anything to a printer.
 */
import type { SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { checkInWorker, type CheckWorker } from './checkWorker';
import type { ReadPlateApi } from './sliceClient.worker';

export const SLICER_AT = '/__charm_slicer';
/** Each a word for the page to explain. `busy`: another one is sliced and one waits. */
export type SliceProblem = 'busy' | 'too-big' | 'too-long' | 'not-a-project' | 'starts-programs' | 'not-sliced' | 'failed';
export type SliceState =
  | { state: 'not-there' }
  | { state: 'waiting' }
  /** `ready` of `of` plates are sliced; `of` is 0 until the project has been opened. */
  | { state: 'slicing'; ready: number; of: number }
  | { state: 'done'; plates: { plate: number; sliced: SlicedPlate }[] }
  | { state: 'stopped' }
  | { state: 'failed'; why: SliceProblem };

const PROBLEMS: ReadonlySet<unknown> = new Set<SliceProblem>(['busy', 'too-big', 'too-long', 'not-a-project', 'starts-programs', 'not-sliced', 'failed']);
const problem = (w: unknown): SliceProblem => (PROBLEMS.has(w) ? w as SliceProblem : 'failed');
/** How often it is asked how far it is, and how long one plate may take to be fetched and read (ms). */
const PAUSE_MS = 700, READ_MS = 300_000;
/** The largest project the server takes. Asked here first, as a connection that is cut off says nothing. */
export const MOST_PROJECT = 64 * 2 ** 20;
const HEADERS = { 'X-Charm-Slicer': '1' };
type Fetch = typeof fetch;

export interface SliceTools {
  fetch?: Fetch;
  /** Fetches a plate and reads it away from the page's own thread. */
  read?: (url: string, signal: AbortSignal) => Promise<SlicedPlate>;
  pauseMs?: number;
}
const inWorker = (url: string, signal: AbortSignal): Promise<SlicedPlate> =>
  checkInWorker<ReadPlateApi, SlicedPlate>(() => new Worker(new URL('./sliceClient.worker.ts', import.meta.url), { type: 'module' }) as CheckWorker, (api) => api.read(url, HEADERS), 0, signal, READ_MS);

/** Whether this is the owner, at the app's own address, with Bambu Studio on that computer. */
export async function slicerThere(get: Fetch = fetch): Promise<boolean> {
  try {
    const r = await get('/__charm_status', { redirect: 'error', cache: 'no-store' });
    return r.ok && ((await r.json()) as { slicer?: unknown } | null)?.slicer === true;
  } catch {
    return false;
  }
}

/** Slices `project`, a file as it is saved for Bambu Studio. `tell` hears each new state; the last one is also the answer. Stop it with `signal`. Never rejects. */
export async function sliceProject(project: Uint8Array<ArrayBuffer>, tell: (s: SliceState) => void, signal: AbortSignal, tools: SliceTools = {}): Promise<SliceState> {
  const get = tools.fetch ?? fetch, read = tools.read ?? inWorker, end = (s: SliceState): SliceState => { tell(s); return s; };
  const ask = async (path: string, init: RequestInit = {}): Promise<{ ok: boolean; said: Record<string, unknown> }> => {
    const r = await get(`${SLICER_AT}${path}`, { redirect: 'error', cache: 'no-store', ...init, headers: { ...HEADERS, ...(init.headers as Record<string, string> | undefined) } });
    const said: unknown = await r.json().catch(() => null);
    return { ok: r.ok, said: typeof said === 'object' && said !== null ? said as Record<string, unknown> : {} };
  };
  let job = '';
  try {
    if (signal.aborted) return end({ state: 'stopped' });
    if (project.length > MOST_PROJECT) return end({ state: 'failed', why: 'too-big' });
    if (!(await slicerThere(get))) return end(signal.aborted ? { state: 'stopped' } : { state: 'not-there' });
    tell({ state: 'waiting' });
    // Not stopped halfway: its number is needed to stop it there too.
    const sent = await ask('', { method: 'POST', headers: { 'Content-Type': 'model/3mf' }, body: project });
    if (!sent.ok) return end(sent.said.error === 'no-slicer' ? { state: 'not-there' } : { state: 'failed', why: problem(sent.said.error) });
    if (typeof sent.said.job !== 'string' || !/^[0-9a-f]{32}$/.test(sent.said.job)) return end({ state: 'failed', why: 'failed' });
    job = sent.said.job;
    for (let missed = 0, before = ''; ;) {
      signal.throwIfAborted();
      const now = await ask(`/${job}`, { signal }).catch(() => null);
      signal.throwIfAborted();
      // The connection of a phone comes and goes.
      if (!now?.ok) { if (++missed >= 5) return end({ state: 'failed', why: 'failed' }); await pause(tools.pauseMs ?? PAUSE_MS, signal); continue; }
      missed = 0;
      const { state, why, of } = now.said, plates = (Array.isArray(now.said.plates) ? now.said.plates as { plate?: unknown }[] : []).map((p) => p?.plate).filter((p): p is number => Number.isInteger(p));
      if (state === 'done') {
        const done: { plate: number; sliced: SlicedPlate }[] = [];
        // One at a time: each may take a hundred megabytes while it is read.
        for (const plate of plates) done.push({ plate, sliced: await read(new URL(`${SLICER_AT}/${job}/${plate}`, globalThis.location?.href ?? 'http://localhost').href, signal) });
        return end({ state: 'done', plates: done });
      }
      if (state === 'failed') return end({ state: 'failed', why: problem(why) });
      if (state === 'stopped') return end({ state: 'stopped' });
      const next: SliceState = state === 'slicing' ? { state, ready: plates.length, of: Number.isInteger(of) ? of as number : 0 } : { state: 'waiting' };
      if (JSON.stringify(next) !== before) tell(next);
      before = JSON.stringify(next);
      await pause(tools.pauseMs ?? PAUSE_MS, signal);
    }
  } catch {
    return end(signal.aborted ? { state: 'stopped' } : { state: 'failed', why: 'failed' });
  } finally {
    // Stops it there, or throws away what has been fetched.
    if (job) void ask(`/${job}/stop`, { method: 'POST' }).catch(() => undefined);
  }
}

const pause = (ms: number, signal: AbortSignal): Promise<void> => new Promise((done, fail) => {
  const stop = () => { clearTimeout(timer); fail(signal.reason as Error); }, timer = setTimeout(() => { signal.removeEventListener('abort', stop); done(); }, ms);
  signal.addEventListener('abort', stop, { once: true });
});
