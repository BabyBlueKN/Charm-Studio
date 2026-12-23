/** What a chosen side of a part is, from the exact face the kernel found. */
import { mat4, vec3, type Aabb, type Vec3 } from '@charm-studio/core';
import { transformToMatrix, type FaceInfo, type Transform } from '@charm-studio/document';

export interface SideWords {
  title: string;
  flat: boolean;
  /** Width and height in mm of a flat side; a curved one has no such size. */
  size: [number, number] | null;
  /** The part's own top or bottom: the sides whose edges and opening can be named by rule. */
  end: 'top' | 'bottom' | null;
  /** It lies flat on the plate already. */
  onPlate: boolean;
}

const LEVEL = 0.999999;
const NEAR_MM = 1e-4;

export function sideWords(at: { point: Vec3; normal: Vec3; face: FaceInfo }, t: Transform, local: Aabb | undefined, world: Aabb | undefined): SideWords {
  const { point, normal: n, face } = at;
  if (!face.planar) return { title: 'Curved side', flat: false, size: null, end: null, onPlate: false };
  // Edge and opening rules follow the part's own axes, before it is turned or mirrored.
  const inv = mat4.invertRigid(transformToMatrix(t));
  const own = vec3.normalize(mat4.transformDirection(inv, n)), z = mat4.transformPoint(inv, point)[2];
  const end = !local ? null : own[2] > LEVEL && Math.abs(z - local.max[2]) < NEAR_MM ? 'top' : own[2] < -LEVEL && Math.abs(z - local.min[2]) < NEAR_MM ? 'bottom' : null;
  const names: [string, string][] = [['Right side', 'Left side'], ['Back', 'Front'], ['Top', 'Underside']];
  const axis = n.findIndex((v) => Math.abs(v) > LEVEL);
  const up = axis >= 0 && n[axis]! > 0;
  const outer = axis >= 0 && !!world && Math.abs(point[axis]! - (up ? world.max[axis]! : world.min[axis]!)) < NEAR_MM;
  return {
    title: outer ? names[axis]![up ? 0 : 1] : 'Flat side',
    flat: true,
    size: [2 * face.half[0], 2 * face.half[1]],
    end,
    onPlate: axis === 2 && !up && Math.abs(point[2]) < NEAR_MM,
  };
}
