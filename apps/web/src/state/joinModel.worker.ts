/** Joins shapes with an opened model, or cuts them out of it, away from the page. */
import * as Comlink from 'comlink';
import { loadEngine } from '@charm-studio/mesh';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { joinWork, type JoinDone } from './joinWork';

const api = { join: async (...[parts, way, first]: [Parameters<typeof joinWork>[1], Parameters<typeof joinWork>[2], string | null]): Promise<JoinDone | { why: string }> => joinWork(await loadEngine(wasmUrl), parts, way, first) };
export type JoinModelApi = typeof api;
Comlink.expose(api);
