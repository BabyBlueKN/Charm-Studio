/** Makes the model lighter beside the model's own worker, so that it can be stopped at any time and the model stays open as it was. */
import * as Comlink from 'comlink';
import { lightenJob } from './lightenJob';

const api = {
  async make(...a: Parameters<typeof lightenJob>): ReturnType<typeof lightenJob> {
    const r = await lightenJob(...a);
    return r.mesh ? Comlink.transfer(r, [r.mesh.positions.buffer as ArrayBuffer, r.mesh.indices.buffer as ArrayBuffer, r.mesh.source.buffer as ArrayBuffer]) : r;
  },
};
export type LightenWorkerApi = typeof api;
Comlink.expose(api);
