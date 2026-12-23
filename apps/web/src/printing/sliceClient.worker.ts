/** Reads one sliced plate off the page's own thread (AGENTS rule 3, W-65). A worker serves one plate and is then stopped. */
import * as Comlink from 'comlink';
import { readPlate } from './readPlate';

const api = {
  async read(url: string, headers: Record<string, string>) {
    const p = await readPlate(url, headers);
    return Comlink.transfer(p, [p.xy, p.kind, p.filament, p.part, p.width, p.height].map((a) => a.buffer as ArrayBuffer));
  },
};

Comlink.expose(api);
export type ReadPlateApi = typeof api;
