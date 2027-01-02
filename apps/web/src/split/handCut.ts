import * as Comlink from 'comlink';
import { create } from 'zustand';
import type { ObjectStage } from '@charm-studio/mesh';
import type { CutAsked, CutTried } from './toolDesk';
import type { ModelWorkerApi } from './worker';

type Api = Comlink.Remote<ModelWorkerApi>;
export interface CutDesk { api: Api; lost: Promise<never>; end(why?: Error): void }
/** `also`: one Undo takes it back together with the cut before; `last`: nothing more comes with it. */
export interface HandRequest { since: number; check?: CutAsked; also?: true; last?: true }
export class RefusedCut extends Error {
  constructor(readonly why: Extract<CutTried, { ok: false }>) { super(why.message); }
}
export class HandStopped extends Error {}
/** The worker of the cut broke, or ran out of memory. The open model has its own and is as it was. */
export class HandBroke extends Error {
  constructor() { super('The cut could not be finished, perhaps for want of memory. Your model is as it was. Close other tabs, or cut something smaller off first.'); }
}
export function handStage(stage: ObjectStage, attempt: number): string {
  if (stage === 'shaping' && attempt > 1) return 'Trying another way to cut';
  return { shaping: 'Working out where to cut', cutting: 'Cutting along the edge', checking: 'Checking the parts' }[stage];
}
interface Progress { since: number; note: string; stop(): void }
export const useHandCut = create<{ active: Progress | null }>(() => ({ active: null }));
export function stopHandCut(): boolean {
  const job = useHandCut.getState().active;
  job?.stop();
  return !!job;
}

// Forward a worker's structured clone without copying its buffers on the UI thread.
function forward<T extends object>(data: T): T {
  const buffers = new Set<ArrayBuffer>();
  function visit(value: unknown): void {
    if (ArrayBuffer.isView(value)) buffers.add(value.buffer as ArrayBuffer);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  }
  visit(data);
  return Comlink.transfer(data, [...buffers]);
}

/**
 * Makes a cut in a worker of its own. Nothing is published under the model's part keys (Redo has some too) until the entire answer is here. A cut
 * that was made before is taken from what is kept, and what this one makes is kept as well. `start`: a new worker.
 */
export async function runHand<T extends { parts: { key: string }[] | null }>(
  model: CutDesk, start: () => CutDesk, key: string, note: string,
  work: (api: Api, say: (text: string) => void) => Promise<T>, request?: HandRequest,
): Promise<T> {
  let fresh: CutDesk | null = null, ends!: (why: Error) => void;
  const ended = new Promise<never>((_, reject) => { ends = reject; });
  ended.catch(() => undefined);
  const stop = (): void => { ends(new HandStopped()); fresh?.end(new HandStopped()); };
  const since = request?.since ?? performance.now();
  const say = (text: string): void => {
    if (useHandCut.getState().active?.stop === stop) useHandCut.setState({ active: { since, note: text, stop } });
  };
  useHandCut.setState({ active: { since, note, stop } });
  // Stop comes first: it ends the worker too, which is no fault then.
  const wait = <R>(answer: Promise<R>): Promise<R> => Promise.race([ended, answer, model.lost, ...(fresh ? [fresh.lost.catch(() => { throw new HandBroke(); })] : [])]);
  const cut = async (what: string, args: unknown[]): Promise<unknown> => {
    const asked = args.map((a) => (typeof a === 'function' ? undefined : a)), known = await wait(model.api.handKnown(what, asked));
    if (known) {
      // From here on it is made: Stop comes too late, as its parts take the names of those behind Redo.
      useHandCut.setState({ active: null });
      const back = await Promise.race([model.api.handBack(), model.lost]);
      if (back) return back;
      useHandCut.setState({ active: { since, note, stop } });
    }
    const input = await wait(model.api.handInput(key));
    fresh = start();
    const { api } = fresh;
    await wait(api.loadHand(forward(input)));
    if (request?.check) {
      say('Checking the cut');
      const tried = await wait<CutTried>(api.cutTry(key, request.check));
      if (!tried.ok) throw new RefusedCut(tried);
    }
    const result = (await wait((api as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[what]!(...args))) as T;
    if (!result.parts?.length) return result;
    const made = await wait(api.handParts(result.parts.map((p) => p.key)));
    // From here on it is made: Stop comes too late.
    useHandCut.setState({ active: null });
    const { parts, ...rest } = result, bare = { ...rest, parts: parts.map((p) => ({ ...p, picture: undefined })) };
    await Promise.race([model.api.keepHand(forward(made), what, asked, bare), model.lost]);
    return result;
  };
  try {
    return await work(new Proxy({}, { get: (_, what) => (...args: unknown[]) => cut(String(what), args) }) as Api, say);
  } finally {
    (fresh as CutDesk | null)?.end();
    if (useHandCut.getState().active?.stop === stop) useHandCut.setState({ active: null });
  }
}
