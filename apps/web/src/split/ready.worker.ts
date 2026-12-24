/** Looks a model over and makes it ready beside the model's own worker, so that it can be stopped at any time and the model stays open as it was. */
import * as Comlink from 'comlink';
import { lookJob, makeJob } from './readyJob';

const api = {
  look: lookJob,
  async make(...a: Parameters<typeof makeJob>): ReturnType<typeof makeJob> {
    const r = await makeJob(...a);
    return r.mesh ? Comlink.transfer(r, [r.mesh.positions.buffer as ArrayBuffer, r.mesh.indices.buffer as ArrayBuffer, r.mesh.source.buffer as ArrayBuffer]) : r;
  },
};
export type ReadyWorkerApi = typeof api;
Comlink.expose(api);
