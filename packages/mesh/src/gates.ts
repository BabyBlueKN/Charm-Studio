/**
 * Proof that a cut is right, worked out from the triangles alone, without the cutting library.
 * Matching volumes are not enough: an inner face can poke through the skin and every volume still adds up.
 */
import { crossings } from './crossings';
import { edges, triangleArea, volume } from './topology';
import type { TriMesh } from './types';

export type Gate = 'closed' | 'volume' | 'skin' | 'cut-face' | 'crossing';

export interface GateReport {
  passed: boolean;
  failed: Gate[];
  /** Edges that are open, shared by more than two triangles, or inconsistently oriented. */
  badEdges: number;
  /** |sum of the parts - model| / model. */
  volumeError: number;
  /** Farthest any old surface moved from the triangle it came from, in mm. */
  skinMovedMm: number;
  /** Area of old surface lost or doubled, over all triangles, relative to the model's. */
  skinAreaError: number;
  /** Farthest a cut face lies from the plane, in mm. */
  cutFaceOffMm: number;
  /** Cut faces passing through skin or through each other, deeper than number rounding. */
  crossings: number;
  deepestCrossingMm: number;
}

export const GATE_LIMITS = { volumeError: 1e-6, skinMovedMm: 0.001, skinAreaError: 1e-5, cutFaceOffMm: 0.001 } as const;

type Part = TriMesh & { source: Int32Array };

/** `source` of each part must number the triangles of `model`; -1 marks cut faces. `normal` must have length 1. */
export function checkCut(model: TriMesh, parts: readonly Part[], plane: { normal: readonly number[]; offset: number }): GateReport {
  const { positions: p, indices: x } = model;
  const area = new Float64Array(x.length / 3);
  let total = 0, badEdges = 0, sum = 0, skinMovedMm = 0, cutFaceOffMm = 0, count = 0, deepest = 0, largest = 0;
  for (let t = 0; t < area.length; t++) total += area[t] = triangleArea(p, x, t);
  for (const v of p) largest = Math.max(largest, Math.abs(v));
  const rounding = largest * 2 ** -22; // stored numbers are 32-bit
  const [nx, ny, nz] = plane.normal as [number, number, number];

  for (const part of parts) {
    const { positions: q, indices: y, source } = part;
    const e = edges(y);
    badEdges += e.open.length + e.nonManifold.length + e.flipped.length;
    sum += volume(part);
    for (let t = 0; t < source.length; t++) {
      const s = source[t]!;
      if (s < 0) {
        for (let k = 0; k < 3; k++) {
          const v = 3 * y[3 * t + k]!;
          cutFaceOffMm = Math.max(cutFaceOffMm, Math.abs(nx * q[v]! + ny * q[v + 1]! + nz * q[v + 2]! - plane.offset));
        }
        continue;
      }
      area[s]! -= triangleArea(q, y, t);
      for (let k = 0; k < 3; k++) skinMovedMm = Math.max(skinMovedMm, distance(q, 3 * y[3 * t + k]!, p, x, s));
    }
    for (const c of crossings(q, y, (t) => source[t]! < 0)) {
      if (c.depthMm <= rounding) continue;
      count++;
      deepest = Math.max(deepest, c.depthMm);
    }
  }
  const whole = volume(model);
  const volumeError = Math.abs(sum - whole) / Math.abs(whole);
  const skinAreaError = area.reduce((a, b) => a + Math.abs(b), 0) / total;
  const failed: Gate[] = [];
  // Written as "not within" so that NaN fails.
  if (badEdges) failed.push('closed');
  if (!(volumeError <= GATE_LIMITS.volumeError)) failed.push('volume');
  if (!(skinMovedMm <= GATE_LIMITS.skinMovedMm && skinAreaError <= GATE_LIMITS.skinAreaError)) failed.push('skin');
  if (!(cutFaceOffMm <= GATE_LIMITS.cutFaceOffMm)) failed.push('cut-face');
  if (count) failed.push('crossing');
  return { passed: !failed.length, failed, badEdges, volumeError, skinMovedMm, skinAreaError, cutFaceOffMm, crossings: count, deepestCrossingMm: deepest };
}

/** Distance from vertex offset `v` of `q` to triangle `t`. */
function distance(q: Float32Array, v: number, p: Float32Array, x: Uint32Array, t: number): number {
  const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
  const px = q[v]!, py = q[v + 1]!, pz = q[v + 2]!;
  const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
  const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  const wx = px - p[a]!, wy = py - p[a + 1]!, wz = pz - p[a + 2]!;
  if (!wx && !wy && !wz) return 0;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, n2 = nx * nx + ny * ny + nz * nz;
  if (n2 > 0) {
    const g = ((wy * vz - wz * vy) * nx + (wz * vx - wx * vz) * ny + (wx * vy - wy * vx) * nz) / n2;
    const h = ((uy * wz - uz * wy) * nx + (uz * wx - ux * wz) * ny + (ux * wy - uy * wx) * nz) / n2;
    if (g >= 0 && h >= 0 && g + h <= 1) return Math.abs(wx * nx + wy * ny + wz * nz) / Math.sqrt(n2);
  }
  const toEdge = (i: number, j: number): number => {
    const dx = p[j]! - p[i]!, dy = p[j + 1]! - p[i + 1]!, dz = p[j + 2]! - p[i + 2]!;
    const ex = px - p[i]!, ey = py - p[i + 1]!, ez = pz - p[i + 2]!;
    const l = dx * dx + dy * dy + dz * dz;
    const s = l ? Math.max(0, Math.min(1, (ex * dx + ey * dy + ez * dz) / l)) : 0;
    return Math.hypot(ex - s * dx, ey - s * dy, ez - s * dz);
  };
  return Math.min(toEdge(a, b), toEdge(b, c), toEdge(c, a));
}
