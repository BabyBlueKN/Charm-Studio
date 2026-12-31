import * as THREE from 'three';

/** How much the view shows, the same with and without perspective, so switching keeps the size of what is looked at. */
const tanHalf = (fovDeg: number) => Math.tan((fovDeg * Math.PI) / 360);

/** Half the height, in mm, that a camera with perspective shows at a distance. */
export const halfHeightAt = (distance: number, fovDeg: number): number => distance * tanHalf(fovDeg);
/** The distance from which a camera with perspective shows that half height. */
export const distanceFor = (halfHeight: number, fovDeg: number): number => halfHeight / tanHalf(fovDeg);

/** How far the corners of a box are from the middle of the view, to the sides: 1 is its edge. */
export function sideReach(camera: THREE.Camera, { min, max }: { min: readonly [number, number, number]; max: readonly [number, number, number] }): number {
  camera.updateMatrixWorld();
  const corner = new THREE.Vector3();
  return Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => Math.abs(corner.set(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]).project(camera).x)));
}
/**
 * A box framed by its height is cut off at the sides where the view is narrower than it is high: then a little further away. `back` shows that many
 * times more. Going back, near corners shrink faster than far ones: a few rounds settle it.
 */
export function stepBack(camera: THREE.Camera, box: Parameters<typeof sideReach>[1], back: (by: number) => void): void {
  for (let round = 0; round < 3; round++) {
    const out = sideReach(camera, box) / 0.94;
    if (out <= 1) return;
    back(out);
  }
}
