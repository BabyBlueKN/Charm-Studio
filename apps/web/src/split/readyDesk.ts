/** The worker beside the model's own one that looks a model over and makes it ready (CX-62): started for one job, and gone after it. */
import * as Comlink from 'comlink';
import { isFatal } from '@charm-studio/mesh';
import type { Found, LookAsk, MakeAsk } from './readyJob';
import type { ReadyWorkerApi } from './ready.worker';

const STOPPED = 'The model could not be made ready, perhaps because that needs more memory than this browser gives. Nothing was changed.';
/** One job at a time of each kind: a new one takes the place of the one before it. */
class Desk {
  private end: (() => void) | null = null;
  /** Null when it was stopped. */
  async run<T>(job: (api: Comlink.Remote<ReadyWorkerApi>, on: () => boolean) => Promise<T>): Promise<T | null> {
    this.stop();
    const worker = new Worker(new URL('./ready.worker.ts', import.meta.url), { type: 'module', name: 'ready' });
    let mine!: () => void;
    const stopped = new Promise<null>((resolve, reject) => {
      mine = () => resolve(null);
      worker.onerror = () => reject(new Error(STOPPED));
    });
    this.end = mine;
    try {
      // A crash of the library in that worker is not one of the library of the model: the model stays open.
      const r = await Promise.race([job(Comlink.wrap<ReadyWorkerApi>(worker), () => this.end === mine), stopped]).catch((e: unknown) => { throw isFatal(e) ? new Error(STOPPED) : e; });
      return this.end === mine ? r : null;
    } finally {
      worker.terminate();
      if (this.end === mine) this.end = null;
    }
  }
  stop(): void {
    this.end?.();
    this.end = null;
  }
}
const looking = new Desk(), making = new Desk();
export const readyDesk = {
  look: (ask: LookAsk): Promise<Found | null> => looking.run((api) => api.look(ask) as Promise<Found>),
  make: (ask: MakeAsk, onStage?: NonNullable<Parameters<ReadyWorkerApi['make']>[1]>) => making.run((api, on) => api.make(ask, onStage && Comlink.proxy((...a: Parameters<typeof onStage>) => { if (on()) onStage(...a); }))),
  stop: (): void => making.stop(),
};
