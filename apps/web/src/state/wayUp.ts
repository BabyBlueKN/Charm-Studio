/**
 * Best way up for printing (W-24a, docs/design/PRINT_READY_PARTS.md section 2): turn one part so it needs the
 * least support, by the same estimate as the 3D Splitter, and set it on the plate in one undo step.
 */
import * as Comlink from 'comlink';
import { mat4, type Vec3 } from '@charm-studio/core';
import { matrixToTransform, transformToMatrix, type Transform } from '@charm-studio/document';
import type { WayUpApi } from './wayUp.worker';

let api: Comlink.Remote<WayUpApi> | undefined;
export const wayUpWorker = () => (api ??= Comlink.wrap<WayUpApi>(new Worker(new URL('./wayUp.worker.ts', import.meta.url), { type: 'module', name: 'way-up' })));

/** The rotation (column-major 4×4) that turns the unit vector `a` onto the unit vector `b`. */
export function rotationOnto(a: Vec3, b: Vec3): number[] {
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let k: Vec3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let s = Math.hypot(...k);
  if (s < 1e-9) {
    if (c > 0) return mat4.identity();
    // Opposite: half a turn about any axis across `a`.
    k = Math.abs(a[0]) < 0.9 ? [0, -a[2], a[1]] : [-a[2], 0, a[0]];
    s = 0;
  }
  const len = Math.hypot(...k);
  const [x, y, z] = k.map((v) => v / len) as Vec3;
  const sin = s, cos = c, t = 1 - cos;
  return [
    t * x * x + cos, t * x * y + sin * z, t * x * z - sin * y, 0,
    t * x * y - sin * z, t * y * y + cos, t * y * z + sin * x, 0,
    t * x * z + sin * y, t * y * z - sin * x, t * z * z + cos, 0,
    0, 0, 0, 1,
  ];
}

/** The part turned so that `down` (world) points down, about its own origin, with its lowest point on the plate. */
export function turnedDown(t: Transform, down: Vec3, worldPositions: Float32Array): Transform {
  const r = rotationOnto(down, [0, 0, -1]);
  const o = t.position;
  const about = mat4.multiply(mat4.multiply(mat4.compose(o, [0, 0, 0, 1]), r), mat4.compose([-o[0], -o[1], -o[2]], [0, 0, 0, 1]));
  const next = matrixToTransform(mat4.multiply(about, transformToMatrix(t)));
  let low = Infinity;
  for (let i = 0; i < worldPositions.length; i += 3) {
    const z = mat4.transformPoint(about, [worldPositions[i]!, worldPositions[i + 1]!, worldPositions[i + 2]!])[2];
    if (z < low) low = z;
  }
  return { ...next, position: [next.position[0], next.position[1], next.position[2] - low] };
}
