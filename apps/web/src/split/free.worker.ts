/** Frees what touches beside the model's own worker, so that Cancel ends it at once, whatever it is at, and the model stays open as it was. */
import * as Comlink from 'comlink';
import { freeJob } from './freeJob';

const api = {
  async free(...a: Parameters<typeof freeJob>): ReturnType<typeof freeJob> {
    const r = await freeJob(...a);
    return r.mesh ? Comlink.transfer(r, [r.mesh.positions, r.mesh.indices, r.mesh.source].map((v) => v.buffer as ArrayBuffer)) : r;
  },
};
export type FreeWorkerApi = typeof api;
Comlink.expose(api);
