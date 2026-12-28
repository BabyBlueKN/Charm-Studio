/** How large a part is, as it stands in the figure at the size the figure is printed in: the same words in every list, on the assembly sheet and in the 3D view. */
import { ownersOf, type TriMesh } from '@charm-studio/mesh';
import type { Vec3 } from '@charm-studio/core';
import type { Lengths } from '../state/units';
import { maskOf } from './planShape';
import { fitsHow, type PlateSize } from './plates';

export interface Box { min: Vec3; max: Vec3 }
/** Width, depth and height. */
export const sizeOf = ({ min, max }: Box): Vec3 => [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
/** "12.0 × 8.4 × 30.2 mm". `about`: of a part that is not cut yet, whose size is that of the skin that shows. */
export const sizeText = (L: Pick<Lengths, 'fixed' | 'unit'>, size: Readonly<Vec3>, about = false): string => `${about ? 'about ' : ''}${size.map((v) => L.fixed(v, 1)).join(' × ')} ${L.unit}`;
/** Too large for the printer, whichever side it lies on. */
export const tooLarge = ([x, y, z]: Vec3, plate: PlateSize): boolean => [[x, y, z], [x, z, y], [y, z, x]].every((v) => fitsHow(v as Vec3, plate) === null);

/** The box round the skin of each part of a plan. One that is taken out of the plan is measured by itself; without a painted area it is not known. */
export function skinBoxes(mesh: TriMesh & { source: Int32Array }, parts: readonly { object: string; on: boolean }[]): (Box | null)[] {
  const masks = parts.map((p) => (p.object ? maskOf(mesh, p.object) : null)), owner = ownersOf(masks.map((m, i) => (parts[i]!.on ? m : null)), mesh.source.length);
  return masks.map((mask, i) => {
    if (!mask) return null;
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let t = 0; t < mask.length; t++) {
      if (parts[i]!.on ? owner[t] !== i : !mask[t]) continue;
      for (let k = 0; k < 9; k++) { const c = k % 3, v = mesh.positions[3 * mesh.indices[3 * t + (k - c) / 3]! + c]!; if (v < min[c]!) min[c] = v; if (v > max[c]!) max[c] = v; }
    }
    return min[0] <= max[0] ? { min, max } : null;
  });
}
