/**
 * The print check (W-62b) off the UI thread (AGENTS rule 3): `printCheck` on a part's exported mesh as it stands, built up from the
 * plate (down is -z in the world), with the sizes of `printCheckDefaults`. Read only. A worker serves one check and is then stopped.
 */
import * as Comlink from 'comlink';
import { printCheck } from '@charm-studio/mesh';
import { printCheckDefaults } from '@charm-studio/defaults';
import { shownCheck } from './printCheck';

const api = {
  check(positions: Float32Array, indices: Uint32Array) {
    const start = performance.now();
    const result = shownCheck(printCheck({ positions, indices }, [0, 0, -1], printCheckDefaults), positions, indices);
    result.ms = performance.now() - start;
    return Comlink.transfer(result, [result.paint, ...result.issues.map((i) => i.triangles)].map((a) => a.buffer as ArrayBuffer));
  },
};

Comlink.expose(api);
export type PrintCheckApi = typeof api;
