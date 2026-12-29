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

/**
 * How much skin of `mesh` a cut put on the wrong side, mm2: of what was chosen (`on`), what is not on a chosen part, and of the rest, what is
 * not on a part of the rest. So skin that lies on the other part counts, and skin that is on none. Told by the triangles of the file, as above.
 * Only of what `seen` has, when it is given: skin that nobody sees is on the wrong side for nobody, and a cut may be asked to take all of it along.
 */
export function wrongSkin(mesh: Sourced, on: Uint8Array, parts: readonly { chosen: boolean; mesh: Sourced }[], seen?: Uint8Array | null): number {
  const mine = new Map<number, number>(), other = new Map<number, number>();
  mesh.source.forEach((s, t) => { if (s < 0 || (seen && !seen[t])) return; const had = on[t] ? mine : other; had.set(s, (had.get(s) ?? 0) + triangleArea(mesh.positions, mesh.indices, t)); });
  for (const { chosen, mesh: { positions, indices, source } } of parts) {
    const had = chosen ? mine : other;
    source.forEach((s, t) => { const was = s < 0 ? undefined : had.get(s); if (was !== undefined) had.set(s, was - triangleArea(positions, indices, t)); });
  }
  let mm2 = 0;
  for (const had of [mine, other]) for (const left of had.values()) if (left > 0) mm2 += left;
  return mm2;
}

/**
 * How much skin may be lost on a model of this size, when `mm2` may be lost on one whose longest side is `usualMm`: skin grows with the square
 * of the size, so on a model twice as tall four times as much is as little of it.
 */
export function lostSkinMost(positions: ArrayLike<number>, mm2: number, usualMm: number): number {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) { const k = i % 3, v = positions[i]!; if (v < lo[k]!) lo[k] = v; if (v > hi[k]!) hi[k] = v; }
  return mm2 * (Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / usualMm) ** 2;
}
