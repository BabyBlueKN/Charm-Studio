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
  const list = q.layers.split(';').map(Number), plate = wrongFrom(p, tops, list, 0, S);
  // The list counts from the foot of the part, and a raft lifts that; a part on a support of ours begins higher too, but its list counts from the plate. So the better of the two counts.
  const foot = p.layers[tops[0]!]!.z - (list[1] ?? 0);
  const lifted = foot > S.offMm ? wrongFrom(p, tops, list, foot, S) : plate;
  if (!plate || !lifted) return null;
  const from = lifted.off < plate.off ? lifted : plate;
  const z = p.layers[from.worst]!.z;
  return { kind: 'layers', part, much: from.off, places: [{ layer: from.worst, at: [...middle, z], mm: 5 }] };
}
/** How much of a part has other layers than the list, which begins at `foot`, and where the most; null when too little to speak of. */
function wrongFrom(p: SlicedPlate, tops: readonly number[], list: readonly number[], foot: number, S: typeof lookLayersDefaults): { off: number; worst: number } | null {
  let off = 0, all = 0, worst = -1, most = 0;
  for (let i = 1; i < tops.length; i++) {
    const z = p.layers[tops[i]!]!.z, h = z - p.layers[tops[i - 1]!]!.z, asked = thickAt(list, z - foot - h / 2);
    // It has nothing in between, or another part has a layer there.
    if (!(h > 0) || h > S.gapLayers * Math.max(asked, p.set.layerMm)) continue;
    all += h;
    const by = Math.abs(h - asked);
    if (by <= Math.max(S.offMm, S.offShare * asked)) continue;
    off += h;
    if (by > most) [worst, most] = [tops[i]!, by];
  }
  return off < Math.max(S.leastMm, S.leastShare * all) ? null : { off, worst };
}
