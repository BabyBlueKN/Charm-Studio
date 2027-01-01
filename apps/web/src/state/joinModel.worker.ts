/** Joins shapes with an opened model, cuts them out of it, or makes room in it for one of them, away from the page. */
import * as Comlink from 'comlink';
import { loadEngine } from '@charm-studio/mesh';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { joinWork, roomWork, type JoinDone, type JoinPart, type RoomDone } from './joinWork';

const api = {
  join: async (...[parts, way, first]: [Parameters<typeof joinWork>[1], Parameters<typeof joinWork>[2], string | null]): Promise<JoinDone | { why: string }> => joinWork(await loadEngine(wasmUrl), parts, way, first),
  room: async (two: [JoinPart, JoinPart], first: string | null): Promise<RoomDone | { why: string; refused: true }> => roomWork(await loadEngine(wasmUrl), two, first),
};
export type JoinModelApi = typeof api;
Comlink.expose(api);
