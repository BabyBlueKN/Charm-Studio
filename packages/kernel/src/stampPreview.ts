import { mapRegions, stampBacking, type PolyFace, type Region, type Ring, type P3 } from '@charm-studio/contours';
import type { StampNode } from '@charm-studio/document';
import { polyMesh } from './occt/meshFaces';
import { stampParams } from './occt/stampNodes';

/** Display only. Separate straight-sided prisms preserve the artwork tops while the
 * evaluator computes draft, neighbouring wall clearances, seat and matching cutter. */
export function stampPreview({ settings, artwork }: Pick<StampNode, 'settings' | 'artwork'>) {
  const p = stampParams(settings, artwork);
  const faces: PolyFace[] = [];
  function prism(region: Region, bottom: number, top: number) {
    const lift = (ring: Ring, z: number): P3[] => ring.map(([x, y]) => [x, y, z]);
    const rings = [region.outer, ...region.holes];
    const high = rings.map(r => lift(r, top));
    const low = rings.map(r => lift(r, bottom));
    faces.push({ outer: high[0]!, holes: high.slice(1) });
    for (const [i, ring] of low.entries()) {
      const up = high[i]!;
      for (let j = 0; j < ring.length; j++) {
        const k = (j + 1) % ring.length;
        faces.push({ outer: [ring[j]!, ring[k]!, up[k]!, up[j]!], holes: [] });
      }
    }
    if (bottom === 0) faces.push({ outer: low[0]!.reverse(), holes: low.slice(1).map(r => r.reverse()) });
  }
  for (const region of stampBacking(artwork.detail, artwork.silhouette, p)) prism(region, 0, p.backingMm);
  const detail = p.mirror ? mapRegions(artwork.detail, ([x, y]) => [-x, y], true) : artwork.detail;
  detail.forEach((g, i) => prism(g, p.backingMm, p.backingMm + (p.detailHeights?.[i] ?? p.detailMm)));
  const mesh = polyMesh(faces);
  // Preview triangles have no exact face IDs.
  mesh.faceGroups = new Uint32Array();
  return mesh;
}
