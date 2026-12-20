/** Which way up a part needs least support (W-24a), off the page's thread. */
import * as Comlink from 'comlink';
import { bestWayUp } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';

const api = {
  best(positions: Float32Array, indices: Uint32Array) {
    return bestWayUp({ positions, indices }, splitterDefaults.wayUp);
  },
};

Comlink.expose(api);
export type WayUpApi = typeof api;
