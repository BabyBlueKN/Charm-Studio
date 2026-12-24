/**
 * Proof that a cut is right, worked out from the triangles alone, without the cutting library.
 * Matching volumes are not enough: an inner face can poke through the skin and every volume still adds up.
 */
import { findBodies, roundingOf } from './bodies';
import { crossings } from './crossings';
import { distance, edges, triangleArea, volume } from './topology';
import { MeshError, type TriMesh } from './types';

export type Gate = 'closed' | 'volume' | 'skin' | 'cut-face' | 'side' | 'hollow' | 'thickness' | 'crossing' | 'choice';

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
  /** Flat faces of the model left lying in the cut: each would carry a film without thickness, or leave a wafer behind. */
  levelFaces: number;
  /** Cut faces passing through skin or through each other, deeper than number rounding. */
  crossings: number;
  deepestCrossingMm: number;
}

/** Volume and area have no fixed limit: they may be off by what rounding the changed triangles to 32 bits can explain. */
export const GATE_LIMITS = { skinMovedMm: 0.001, cutFaceOffMm: 0.001, wrongSideMm: 0.001 } as const;

type Part = TriMesh & { source: Int32Array };

/**
 * `source` of each part must number the triangles of `model`; -1 marks cut faces. `normal` must have length 1; `offsets` says where each part was cut.
 * Without a `plane` the cut may have any shape.
 * `everywhere`: every place was cut, so each part must lie on one side of the plane.
 */
export function checkCut(model: TriMesh, parts: readonly Part[], plane: { normal: readonly number[]; offsets: readonly number[] } | null, everywhere: boolean): GateReport {
  const { positions: p, indices: x } = model;
  const area = new Float64Array(x.length / 3);
  let badEdges = 0, cutArea = 0, wrongSideMm = 0, strayHollows = 0, flatShells = 0, levelFaces = 0, sum = 0, skinMovedMm = 0, cutFaceOffMm = 0, count = 0, deepest = 0;
  for (let t = 0; t < area.length; t++) area[t] = triangleArea(p, x, t);
  const before = area.slice(), rounding = roundingOf(p);
  const [nx, ny, nz] = (plane?.normal ?? [0, 0, 0]) as [number, number, number];

  for (const [i, part] of parts.entries()) {
    const offset = plane?.offsets[i] ?? 0, { positions: q, indices: y, source } = part;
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
    const cut = !!plane && source.includes(-1);
    for (let t = 0; t < source.length; t++) {
      const s = source[t]!;
      if (cut && s >= 0 && [0, 1, 2].every((k) => Math.abs(nx * p[3 * x[3 * s + k]!]! + ny * p[3 * x[3 * s + k]! + 1]! + nz * p[3 * x[3 * s + k]! + 2]! - offset) <= 4 * rounding)) levelFaces++;
      if (s < 0) {
        cutArea += triangleArea(q, y, t);
        for (let k = 0; plane && k < 3; k++) {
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
  if (!(cutFaceOffMm <= GATE_LIMITS.cutFaceOffMm && (cutArea > 0 || !plane))) failed.push('cut-face');
  if (!(wrongSideMm <= GATE_LIMITS.wrongSideMm)) failed.push('side');
  if (strayHollows) failed.push('hollow');
  if (flatShells || levelFaces) failed.push('thickness');
  if (count) failed.push('crossing');
  return { passed: !failed.length, failed, badEdges, volumeError, skinMovedMm, skinAreaError, cutFaceOffMm, wrongSideMm, strayHollows, flatShells, levelFaces, crossings: count, deepestCrossingMm: deepest };
}

/**
 * What to say of a cut that did not pass: that the surface of the model passes through itself there, when it does (then moving the cut a
 * little seldom helps, and repairing does), or else which checks failed and what to try. Looked at only where the cut went: at
 * the triangles that are not whole on one part.
 */
export function refusal(model: TriMesh, parts: readonly Part[], report: GateReport, advice: string): MeshError {
  const { positions: p, indices: x } = model, left = new Float64Array(x.length / 3), times = new Uint8Array(left.length), small = roundingOf(p);
  for (const { positions: q, indices: y, source } of parts) for (let t = 0; t < source.length; t++) if (source[t]! >= 0) { left[source[t]!]! += triangleArea(q, y, t); times[source[t]!] = Math.min(2, times[source[t]!]! + 1); }
  const touched = (t: number): boolean => times[t] !== 1 || Math.abs(left[t]! - triangleArea(p, x, t)) > 2 * small * perimeter(p, x, t);
  if (throughItself(model, touched)) return refusedThrough();
  return new MeshError('cut-failed', `The cut did not pass its checks (${report.failed.join(', ')}). ${advice}`.trim());
}
export const THROUGH_ITSELF = 'The surface passes through itself where this cut goes, so it cannot be cut there.';
/** Whether the surface passes through itself at one of these triangles, deeper than number rounding. */
export const throughItself = ({ positions, indices }: TriMesh, at: (triangle: number) => boolean): boolean => { const least = 4 * roundingOf(positions); return crossings(positions, indices, at).some((c) => c.depthMm > least); };
export const refusedThrough = (): MeshError => new MeshError('cut-failed', `${THROUGH_ITSELF} Repair the model first, or cut somewhere else.`);

function perimeter(p: Float32Array, x: Uint32Array, t: number): number {
  let sum = 0;
  for (let k = 0; k < 3; k++) {
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
    sum += Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
  }
  return sum;
}
