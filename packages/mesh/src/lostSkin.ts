/** Skin that a cut left on none of the parts. What is taken away between two parts lies inside; where their skin has a gap, it shows. */
import { triangleArea } from './topology';
import type { TriMesh } from './types';

type Sourced = TriMesh & { source: Int32Array };

/**
 * How much skin of `mesh` is missing on `parts`, mm2: told by the triangles of the file they all come from (`source`). Only of what `seen` has,
 * when it is given: of a triangle that an earlier line divided, what is missing is taken to be what shows. One that is there twice makes up for no other.
 */
export function lostSkin(mesh: Sourced, parts: readonly { mesh: Sourced }[], seen?: Uint8Array | null): number {
  const had = new Map<number, number>(), shows = new Map<number, number>();
  mesh.source.forEach((s, t) => { if (s < 0) return; const mm2 = triangleArea(mesh.positions, mesh.indices, t); had.set(s, (had.get(s) ?? 0) + mm2); if (!seen || seen[t]) shows.set(s, (shows.get(s) ?? 0) + mm2); });
  for (const { mesh: { positions, indices, source } } of parts) source.forEach((s, t) => { const was = s < 0 ? undefined : had.get(s); if (was !== undefined) had.set(s, was - triangleArea(positions, indices, t)); });
  let mm2 = 0;
  for (const [s, left] of had) if (left > 0) mm2 += Math.min(left, shows.get(s) ?? 0);
  return mm2;
}
