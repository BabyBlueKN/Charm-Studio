/**
 * Proof that a cut is right, worked out from the triangles alone, without the cutting library.
 * Matching volumes are not enough: an inner face can poke through the skin and every volume still adds up.
 */
import { findBodies, roundingOf } from './bodies';
import { crossings } from './crossings';
import { edges, triangleArea, volume } from './topology';
import type { TriMesh } from './types';

export type Gate = 'closed' | 'volume' | 'skin' | 'cut-face' | 'side' | 'hollow' | 'thickness' | 'crossing';

export interface GateReport {
  passed: boolean;
  failed: Gate[];
  /** Edges that are open, shared by more than two triangles, or inconsistently oriented. */
  badEdges: number;
  /** |sum of the parts - model| / model. */
  volumeError: number;
  /** Farthest any old surface moved from the triangle it came from, in mm. */
  skinMovedMm: number;
  /** Area of old surface lost or doubled, over all triangles, relative to the shell where that is worst. */
  skinAreaError: number;
  /** Farthest a cut face lies from the plane, in mm. */
  cutFaceOffMm: number;
  /** Farthest a part reaches across the plane, in mm. Only measured when every place is cut. */
  wrongSideMm: number;
  /** Hollow spaces that ended up in a part that does not surround them. */
  strayHollows: number;
  /** Parts, or shells of a part, that are empty or without thickness. */
  flatShells: number;
  /** Cut faces passing through skin or through each other, deeper than number rounding. */
  crossings: number;
  deepestCrossingMm: number;
}

/** Volume and area have no fixed limit: they may be off by what rounding the changed triangles to 32 bits can explain. */
export const GATE_LIMITS = { skinMovedMm: 0.001, cutFaceOffMm: 0.001, wrongSideMm: 0.001 } as const;

type Part = TriMesh & { source: Int32Array };

/**
 * `source` of each part must number the triangles of `model`; -1 marks cut faces. `normal` must have length 1; `offsets` says where each part was cut.
 * `everywhere`: every place was cut, so each part must lie on one side of the plane.
 */
export function checkCut(model: TriMesh, parts: readonly Part[], plane: { normal: readonly number[]; offsets: readonly number[] }, everywhere: boolean): GateReport {
  const { positions: p, indices: x } = model;
  const area = new Float64Array(x.length / 3);
  let badEdges = 0, cutArea = 0, wrongSideMm = 0, strayHollows = 0, flatShells = 0, sum = 0, skinMovedMm = 0, cutFaceOffMm = 0, count = 0, deepest = 0;
  for (let t = 0; t < area.length; t++) area[t] = triangleArea(p, x, t);
  const before = area.slice(), rounding = roundingOf(p);
  const [nx, ny, nz] = plane.normal as [number, number, number];

  for (const [i, part] of parts.entries()) {
    const offset = plane.offsets[i]!, { positions: q, indices: y, source } = part;
    const e = edges(y);
    badEdges += e.open.length + e.nonManifold.length + e.flipped.length;
    sum += volume(part);
    const found = findBodies(part, e);
    strayHollows += found.insideOut.length;
    flatShells += found.flat.length + (found.bodies.length ? 0 : 1);
    if (everywhere) {
      let lo = 0, hi = 0;
      for (let v = 0; v < q.length; v += 3) {
        const d = nx * q[v]! + ny * q[v + 1]! + nz * q[v + 2]! - offset;
        lo = Math.max(lo, -d);
        hi = Math.max(hi, d);
      }
      wrongSideMm = Math.max(wrongSideMm, Math.min(lo, hi));
    }
    for (let t = 0; t < source.length; t++) {
      const s = source[t]!;
      if (s < 0) {
        cutArea += triangleArea(q, y, t);
        for (let k = 0; k < 3; k++) {
          const v = 3 * y[3 * t + k]!;
          cutFaceOffMm = Math.max(cutFaceOffMm, Math.abs(nx * q[v]! + ny * q[v + 1]! + nz * q[v + 2]! - offset));
        }
        continue;
      }
      area[s]! -= triangleArea(q, y, t);
      for (let k = 0; k < 3; k++) skinMovedMm = Math.max(skinMovedMm, distance(q, 3 * y[3 * t + k]!, p, x, s));
    }
    for (const c of crossings(q, y, (t) => source[t]! < 0)) {
      if (c.depthMm <= 4 * rounding) continue;
      count++;
      deepest = Math.max(deepest, c.depthMm);
    }
  }
  const whole = volume(model);
  const volumeError = Math.abs(sum - whole) / Math.abs(whole);
  // Per shell, so that a small body cannot vanish beside a large one.
  const { shell, shells } = edges(x);
  const lost = new Float64Array(shells), allowed = new Float64Array(shells), shellArea = new Float64Array(shells);
  let changed = cutArea;
  for (let t = 0; t < area.length; t++) {
    const s = shell[t]!;
    shellArea[s]! += before[t]!;
    if (!area[t]) continue;
    changed += before[t]!;
    lost[s]! += Math.abs(area[t]!);
    allowed[s]! += 2 * rounding * perimeter(p, x, t);
  }
  const skinAreaError = lost.reduce((a, l, s) => Math.max(a, l / shellArea[s]!), 0);
  const skinKept = lost.every((l, s) => l <= allowed[s]! + 1e-9 * shellArea[s]!);
  const failed: Gate[] = [];
  // Written as "not within" so that NaN fails.
  if (badEdges) failed.push('closed');
  if (!(Math.abs(sum - whole) <= rounding * changed + 1e-9 * Math.abs(whole))) failed.push('volume');
  if (!(skinMovedMm <= GATE_LIMITS.skinMovedMm && skinKept)) failed.push('skin');
  if (!(cutFaceOffMm <= GATE_LIMITS.cutFaceOffMm && cutArea > 0)) failed.push('cut-face');
  if (!(wrongSideMm <= GATE_LIMITS.wrongSideMm)) failed.push('side');
  if (strayHollows) failed.push('hollow');
  if (flatShells) failed.push('thickness');
  if (count) failed.push('crossing');
  return { passed: !failed.length, failed, badEdges, volumeError, skinMovedMm, skinAreaError, cutFaceOffMm, wrongSideMm, strayHollows, flatShells, crossings: count, deepestCrossingMm: deepest };
}

function perimeter(p: Float32Array, x: Uint32Array, t: number): number {
  let sum = 0;
  for (let k = 0; k < 3; k++) {
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
    sum += Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
  }
  return sum;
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
