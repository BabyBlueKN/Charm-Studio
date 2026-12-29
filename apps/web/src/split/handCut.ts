import * as Comlink from 'comlink';
import { create } from 'zustand';
import type { ObjectStage } from '@charm-studio/mesh';
import type { CutAsked, CutTried } from './toolDesk';
import type { ModelWorkerApi } from './worker';

type Api = Comlink.Remote<ModelWorkerApi>;
export interface CutDesk { api: Api; lost: Promise<never>; end(why?: Error): void }
export interface HandRequest { since: number; check?: CutAsked }
export class RefusedCut extends Error {
  constructor(readonly why: Extract<CutTried, { ok: false }>) { super(why.message); }
}
export class HandStopped extends Error {}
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

/** Publish nothing under the model's part keys (including redo keys) until the entire answer is here. */
export async function runHand<T extends { parts: { key: string }[] | null }>(
  model: CutDesk, fresh: CutDesk, key: string, note: string,
  work: (api: Api, say: (text: string) => void) => Promise<T>, request?: HandRequest,
): Promise<T> {
  let stopped = false;
  const stop = (): void => { if (stopped) return; stopped = true; fresh.end(new HandStopped()); };
  const since = request?.since ?? performance.now();
  const say = (text: string): void => {
    if (useHandCut.getState().active?.stop === stop) useHandCut.setState({ active: { since, note: text, stop } });
  };
  useHandCut.setState({ active: { since, note, stop } });
  const wait = <R>(answer: Promise<R>): Promise<R> => Promise.race([answer, fresh.lost, model.lost]);
  try {
    const input = await wait(model.api.handInput(key));
    await wait(fresh.api.loadHand(forward(input)));
    if (request?.check) {
      say('Checking the cut');
      const tried = await wait<CutTried>(fresh.api.cutTry(key, request.check));
      if (!tried.ok) throw new RefusedCut(tried);
    }
    const result = await wait(work(fresh.api, say));
    if (result.parts?.length) {
      const made = await wait(fresh.api.handParts(result.parts.map((p) => p.key)));
      useHandCut.setState({ active: null });
      await Promise.race([model.api.keepHand(forward(made)), model.lost]);
    }
    return result;
  } finally {
    if (!stopped) fresh.end();
    if (useHandCut.getState().active?.stop === stop) useHandCut.setState({ active: null });
  }
}
