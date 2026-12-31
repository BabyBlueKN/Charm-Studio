/**
 * Whether a part was printed with the layers it was given. Bambu Studio takes a list of layer heights only when it fits the object and the first layer exactly, and else prints even layers without
 * a word (measured with 02.09.02, `tools/bambu/layer-lists.ts`): then thin layers that were promised are not there. For `lookFor.ts`; sizes: `lookLayersDefaults`.
 */
import type { SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { thickAt } from '@charm-studio/bambu3mf/shape-layers';
import { lookLayersDefaults } from '@charm-studio/defaults';
import type { Fault, LookPart } from './lookFor';

/** `tops`: the layers a part has lines in, by their numbers from 0, lowest first; `middle`: of the part on the plate. */
export function otherLayers(p: SlicedPlate, tops: readonly number[], q: Pick<LookPart, 'layers'>, part: Fault['part'], middle: readonly [number, number], S = lookLayersDefaults): Fault | null {
  if (!q.layers || tops.length < 3) return null;
  const list = q.layers.split(';').map(Number);
  let off = 0, all = 0, worst = -1, most = 0;
  for (let i = 1; i < tops.length; i++) {
    const z = p.layers[tops[i]!]!.z, h = z - p.layers[tops[i - 1]!]!.z, asked = thickAt(list, z - h / 2);
    // It has nothing in between, or another part has a layer there.
    if (!(h > 0) || h > S.gapLayers * Math.max(asked, p.set.layerMm)) continue;
    all += h;
    const by = Math.abs(h - asked);
    if (by <= Math.max(S.offMm, S.offShare * asked)) continue;
    off += h;
    if (by > most) [worst, most] = [tops[i]!, by];
  }
  if (off < Math.max(S.leastMm, S.leastShare * all)) return null;
  const z = p.layers[worst]!.z;
  return { kind: 'layers', part, much: off, places: [{ layer: worst, at: [...middle, z], mm: 5 }] };
}
