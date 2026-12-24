/** Reads one sliced plate off the page's own thread (AGENTS rule 3, W-65). A worker serves one plate and is then stopped. */
import * as Comlink from 'comlink';
import { LayersError, type PlateArea } from '@charm-studio/bambu3mf/layers';
import { readPlate } from './readPlate';
import { buffersOf, showPlate, type ShownPlate } from './shownLayers';

const api = {
  /** `pieces`: where purge pieces stand on it. A mistake that has a word is told by it: only its text would come through on its own. */
  async read(url: string, headers: Record<string, string>, pieces: readonly PlateArea[]): Promise<ShownPlate | { wrong: LayersError['code'] }> {
    try {
      const p = showPlate(await readPlate(url, headers, fetch, undefined, pieces));
      return Comlink.transfer(p, buffersOf(p));
    } catch (e) {
      if (e instanceof LayersError) return { wrong: e.code };
      throw e;
    }
  },
};

Comlink.expose(api);
export type ReadPlateApi = typeof api;
