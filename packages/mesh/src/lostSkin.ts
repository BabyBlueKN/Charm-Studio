/** Skin that a cut left on none of the parts. What is taken away between two parts lies inside; where their skin has a gap, it shows. */
import { triangleArea } from './topology';
import type { TriMesh } from './types';

type Sourced = TriMesh & { source: Int32Array };

/**
 * How much skin of `mesh` is missing on `parts`, mm2: told by the triangles of the file they all come from (`source`). Only of what `seen` has,
 * when it is given: of a triangle that an earlier line divided, what is missing is taken to be what shows. One that is there twice makes up for no other.
 */
export function lostSkin(mesh: Sourced, parts: readonly { mesh: Sourced }[], seen?: Uint8Array | null, missing?: (source: number, mm2: number) => void): number {
  // Original face IDs are normally dense. Keep the sparse path for a small piece of a large model.
  if (!seen && missing && mesh.source.every((s) => s < 2 * mesh.source.length)) {
    const left = new Float64Array(2 * mesh.source.length);
    for (let t = 0; t < mesh.source.length; t++) {
      const s = mesh.source[t]!;
      if (s >= 0) left[s]! += triangleArea(mesh.positions, mesh.indices, t);
    }
    for (const { mesh: m } of parts) for (let t = 0; t < m.source.length; t++) {
      const s = m.source[t]!;
      if (s >= 0 && s < left.length) left[s]! -= triangleArea(m.positions, m.indices, t);
    }
    let total = 0;
    for (let s = 0; s < left.length; s++) if (left[s]! > 0) { total += left[s]!; missing(s, left[s]!); }
    return total;
  }
  const had = new Map<number, number>(), shows = new Map<number, number>();
  mesh.source.forEach((s, t) => { if (s < 0) return; const mm2 = triangleArea(mesh.positions, mesh.indices, t); had.set(s, (had.get(s) ?? 0) + mm2); if (!seen || seen[t]) shows.set(s, (shows.get(s) ?? 0) + mm2); });
  for (const { mesh: { positions, indices, source } } of parts) source.forEach((s, t) => { const was = s < 0 ? undefined : had.get(s); if (was !== undefined) had.set(s, was - triangleArea(positions, indices, t)); });
  let mm2 = 0;
  for (const [s, left] of had) if (left > 0) {
    const area = Math.min(left, shows.get(s) ?? 0);
    mm2 += area;
    if (area) missing?.(s, area);
  }
  return mm2;
}
