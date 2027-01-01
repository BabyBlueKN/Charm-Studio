/**
 * What the rest of a figure gains where an object sat, once its place is made whole: all that is new in it and inside the model as it was, and that
 * it did not have before. Asked of three surfaces that are the same all over the figure but at that place, so it is worked out from a patch of
 * each (`patch.ts`); on the whole surfaces it takes longer than the cut itself.
 */
import type { Manifold } from 'manifold-3d';
import type { Own } from './cut';
import type { Engine } from './engine';
import { patchOf, type Patched, type PatchSizes } from './patch';
import type { TriMesh } from './types';

/** How a patch is taken: `marginMm` as in `PatchSizes`, one after another until one does. */
export interface GainSizes { marginMm: readonly number[]; mostShare: number }

/** A surface, and the number by which its faces are known again in the library (`Tag`). */
export interface Known { mesh: TriMesh; id: number }

/** A patch as a solid whose faces are known again as those of the surface it is of. Those of the lid have numbers past all of these. */
export function patchSolid(engine: Engine, own: Own, { positions, indices, from }: Patched, { mesh, id }: Known): Manifold {
  const past = mesh.indices.length / 3;
  return own(new engine.Manifold(new engine.Mesh64({
    numProp: 3, vertProperties: Float64Array.from(positions), triVerts: indices, runIndex: new Uint32Array([0, indices.length]), runOriginalID: new Uint32Array([id]),
    faceID: Uint32Array.from(from, (t, i) => (t < 0 ? past + i : t)),
  })));
}

/**
 * The lumps thicker than `filmMm` on average, each a solid of its own. `whole`: the rest made whole, `model`: as the model was, `rest`: as it was cut.
 * `without`: what none of it may lie in. Null where it cannot be told from patches: then it has to be worked out from the whole surfaces.
 */
export function lumpsGained(engine: Engine, own: Own, of: { whole: Known; model: Known; rest: Known }, filmMm: number, { marginMm, mostShare }: GainSizes, without: (made: Manifold) => Manifold = (made) => made): Manifold[] | null {
  for (const margin of marginMm) {
    const lumps = gainedIn(engine, own, of, filmMm, { marginMm: margin, mostShare }, without);
    if (lumps) return lumps;
  }
  return null;
}
function gainedIn(engine: Engine, own: Own, { whole, model, rest }: { whole: Known; model: Known; rest: Known }, filmMm: number, sizes: PatchSizes, without: (made: Manifold) => Manifold): Manifold[] | null {
  const all = [whole, model, rest], found = patchOf(all.map((k) => k.mesh), sizes);
  if (!found) return null;
  const { patches, block: { min, max } } = found, [a, m, b] = patches.map((p, i) => patchSolid(engine, own, p, all[i]!)) as [Manifold, Manifold, Manifold], lumps: Manifold[] = [];
  const past = new Map(all.map((k) => [k.id, k.mesh.indices.length / 3]));
  for (const l of without(own(own(a.intersect(m)).subtract(b))).decompose().map(own)) {
    if (!(2 * l.volume() > filmMm * l.surfaceArea())) continue;
    const q = l.getMesh64(), step = q.numProp;
    let within = 0, beyond = 0, lid = false;
    for (let v = 0; v < q.vertProperties.length; v += step) if ([0, 1, 2].every((k) => q.vertProperties[v + k]! > min[k]! && q.vertProperties[v + k]! < max[k]!)) within++; else beyond++;
    for (let r = 0; r < q.runOriginalID.length; r++) for (let t = q.runIndex[r]! / 3, n = past.get(q.runOriginalID[r]!) ?? 0; t < q.runIndex[r + 1]! / 3; t++) lid ||= q.faceID[t]! >= n;
    // Out there the three are the same, so nothing is gained: it is where the lid runs through the skin.
    if (!within) continue;
    if (beyond || lid) return null;
    lumps.push(l);
  }
  return lumps;
}
