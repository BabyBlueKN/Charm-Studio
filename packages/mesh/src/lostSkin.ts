/** Skin that a cut left on none of the parts. What is taken away between two parts lies inside; where their skin has a gap, it shows. */
import { triangleArea } from './topology';
import type { TriMesh } from './types';

type Sourced = TriMesh & { source: Int32Array };

/** How much skin of `mesh` is missing on `parts`, mm2: told by the triangles of the file they all come from (`source`). Only of those `seen` has, when it is given; of one that is there twice nothing is won. */
export function lostSkin(mesh: Sourced, parts: readonly { mesh: Sourced }[], seen?: Uint8Array | null): number {
  const had = new Map<number, number>(), hidden = new Set<number>();
  mesh.source.forEach((s, t) => { if (s < 0) return; had.set(s, (had.get(s) ?? 0) + triangleArea(mesh.positions, mesh.indices, t)); if (seen && !seen[t]) hidden.add(s); });
  for (const { mesh: { positions, indices, source } } of parts) source.forEach((s, t) => { const was = s < 0 ? undefined : had.get(s); if (was !== undefined) had.set(s, was - triangleArea(positions, indices, t)); });
  let mm2 = 0;
  for (const [s, left] of had) if (left > 0 && !hidden.has(s)) mm2 += left;
  return mm2;
}
