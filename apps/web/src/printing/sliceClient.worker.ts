/** Reads one sliced plate off the page's own thread (AGENTS rule 3, W-65). A worker serves one plate and is then stopped. */
import * as Comlink from 'comlink';
import { LayersError, type PlateArea } from '@charm-studio/bambu3mf/layers';
import type { Labels } from '@charm-studio/bambu3mf/labels';
import { lookFor, type LookPart } from './lookFor';
import { readPlate } from './readPlate';
import { buffersOf, showPlate, type ShownPlate } from './shownLayers';

const api = {
  /** `pieces`: where purge pieces stand on it; `parts`: the others, as the page has them. A mistake that has a word is told by it: only its text would come through on its own. */
  async read(url: string, headers: Record<string, string>, pieces: readonly PlateArea[], parts: readonly LookPart[], mostLines?: number, labels?: Labels): Promise<ShownPlate | { wrong: LayersError['code'] }> {
    try {
      const sliced = await readPlate(url, headers, fetch, undefined, pieces, mostLines), p = { ...showPlate(sliced), ...lookFor(sliced, parts, labels) };
      return Comlink.transfer(p, buffersOf(p));
    } catch (e) {
      if (e instanceof LayersError) return { wrong: e.code };
      throw e;
    }
  },
};

Comlink.expose(api);
export type ReadPlateApi = typeof api;
