/**
 * Looks for the straight cut that helps a part most: so that it fits the printer, or needs less support once its pieces are laid the best way.
 * Only a suggestion, judged on a copy with far fewer triangles; the cut itself is made and checked like any other.
 */
import type { Manifold } from 'manifold-3d';
import { prepare, read } from './cut';
import { withSolids, type Engine } from './engine';
import { labOf, neighboursOf } from './regions';
import { likeOf, type TriMesh, type Vec3 } from './types';
import { bestWayUp, layDown, type WaySizes } from './wayUp';

export interface SplitSizes extends WaySizes {
  /** What a millimetre of visible seam is worth, in mm3 of support, and how much more where a fine detail is cut through. */
  seamMm3: number;
  detailTimes: number;
  /** How much more a seam counts that is seen from the front (-y), where a figure has its face. */
  frontTimes: number;
  /** What each further part costs, as it has to be glued, in mm3 of support. */
  partMm3: number;
  /** A cut has to save at least this, mm3 and as a share of what the part costs now. */
  leastSavedMm3: number;
  leastSavedShare: number;
}
export interface PlateBox { widthMm: number; depthMm: number; heightMm: number }
export interface SplitIdea {
  plane: { normal: Vec3; point: Vec3 };
  why: 'size' | 'support';
  /** Support of the part laid the best way, and of its pieces, mm3: estimates. */
  beforeMm3: number;
  afterMm3: number;
}

/** The copy keeps the shape to about this share of its size. */
const COARSE = 1 / 500;
const STEPS = 13;
const FINALISTS = 4;
/** How closely the best ways up are looked for (`bestWayUp`). */
const CLOSE = 0.5;
/** Colours this far apart (CIE76) side by side are the edge of a detail. */
const DETAIL = 22;

const WAYS: Vec3[] = [[0, 0, 1], [0, 1, 0], [1, 0, 0]];

/** Whether it fits a plate lying flat, as it is or turned by 90 degrees. */
export const fitsPlate = ([x, y, z]: Vec3, p: PlateBox): boolean => z <= p.heightMm && ((x <= p.widthMm && y <= p.depthMm) || (y <= p.widthMm && x <= p.depthMm));

/** How much a part sticks out of the plate at best, as a share; 1 or less fits. */
function tooBig([x, y, z]: Vec3, p: PlateBox): number {
  return Math.max(z / p.heightMm, Math.min(Math.max(x / p.widthMm, y / p.depthMm), Math.max(y / p.widthMm, x / p.depthMm)));
}

/** Whether a part fits the plate as it stands, with a hair to spare. */
export const fitsStanding = (positions: Float32Array, plate: PlateBox): boolean => tooBig(layDown(positions, [0, 0, -1]).size, plate) <= 0.999;

/** Null when no cut helps enough. `fits`: whether the part fits the plate as it is. */
export function suggestCut(engine: Engine, part: TriMesh & { source: Int32Array }, plate: PlateBox, sizes: SplitSizes, colours?: Uint8Array | null): { idea: SplitIdea | null; fits: boolean } {
  const seam = seamsOf(part, colours ?? null, sizes);
  let lo: Vec3 = [0, 0, 0], hi: Vec3 = [0, 0, 0], originalId = 0;
  // The whole model is let go at once: what follows needs only the small copy.
  const coarse = withSolids((own) => {
    const all = prepare(engine, part, own), whole = own(engine.Manifold.union(all.bodies.map((b) => b.solid()))), box = whole.boundingBox();
    [lo, hi, originalId] = [[...box.min], [...box.max], all.originalId];
    // As a solid of its own: triangles that remember the model's would each be kept.
    return own(whole.asOriginal()).simplify(Math.hypot(...hi.map((v, k) => v - lo[k]!)) * COARSE);
  });
  try {
    const judge = (solid: Manifold, care: number): { cost: number; support: number; big: number } => {
      const mesh = read(solid, originalId), { best } = bestWayUp(mesh, { ...sizes, leastMm3: 0, leastShare: 0 }, care), sizeOf = (d: Vec3): number => tooBig(layDown(mesh.positions, d).size, plate);
      // Saved as it stands when that fits and the best way does not.
      return { cost: best.costMm3, support: best.supportMm3, big: Math.min(sizeOf(best.down), sizeOf([0, 0, -1])) };
    };
    const now = judge(coarse, CLOSE), fits = now.big <= 1, volume = coarse.volume(), least = fits ? Math.max(sizes.leastSavedMm3, sizes.leastSavedShare * now.cost) : -Infinity;
    /** What a cut brings, or null when it is no use. Too big: what leads to the fewest pieces that fit; of those alike, the one that costs least. */
    const worth = (normal: Vec3, at: number, line: number, care: number): { gain: number; support: number } | null => withSolids((own) => {
      const sides = coarse.splitByPlane(normal, at).map(own);
      if (sides.some((s) => s.isEmpty())) return null;
      const pieces = sides.flatMap((s) => s.decompose().map(own)).filter((s) => s.volume() > 1e-4 * volume), seen = pieces.map((s) => judge(s, care)), big = Math.max(...seen.map((j) => j.big));
      if (pieces.length < 2 || (!fits && big >= now.big - 0.01)) return null;
      const saved = now.cost - seen.reduce((n, j) => n + j.cost, line + sizes.partMm3 * (pieces.length - 1));
      return { gain: fits ? saved : saved - 1e9 * seen.reduce((n, j) => n + Math.ceil(j.big - 1e-6), 0), support: seen.reduce((n, j) => n + j.support, 0) };
    });
    const tries: { normal: Vec3; at: number; line: number; gain: number }[] = [];
    for (const normal of WAYS) {
      const k = normal.indexOf(1);
      for (let i = 1; i <= STEPS; i++) {
        const at = lo[k]! + ((hi[k]! - lo[k]!) * (i + 0.5)) / (STEPS + 2), line = seam(k, at) * sizes.seamMm3;
        // Even without any support afterwards it would not be worth it.
        if (fits && now.cost - line - sizes.partMm3 <= least) continue;
        const w = worth(normal, at, line, 0);
        if (w) tries.push({ normal, at, line, gain: w.gain });
      }
    }
    // A quick look at all of them, a close one at the best few.
    let idea: SplitIdea | null = null, most = least;
    for (const { normal, at, line } of tries.sort((a, b) => b.gain - a.gain).slice(0, FINALISTS)) {
      const w = worth(normal, at, line, CLOSE);
      if (!w || w.gain <= most) continue;
      most = w.gain;
      idea = { plane: { normal, point: normal.map((v) => v * at) as Vec3 }, why: fits ? 'support' : 'size', beforeMm3: now.support, afterMm3: w.support };
    }
    return { idea, fits };
  } finally {
    coarse.delete();
  }
}

/** Length of the line that a plane across an axis leaves on the surface; details, where colours meet, and the front count more. Cut faces do not count: they are not seen. */
export function seamsOf({ positions: p, indices: x, source }: TriMesh & { source: Int32Array }, colours: Uint8Array | null, { detailTimes, frontTimes }: SplitSizes): (axis: number, at: number) => number {
  const tris = x.length / 3, weight = new Float32Array(tris).fill(1);
  if (colours) {
    const near = neighboursOf(x, p.length / 3), lab = labOf(colours), own = Int32Array.from(source, (s) => (s >= 0 ? s : likeOf(s)));
    for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, a = own[t]!, b = o < 0 ? -1 : own[o]!;
      if (a >= 0 && b >= 0 && Math.hypot(lab[3 * a]! - lab[3 * b]!, lab[3 * a + 1]! - lab[3 * b + 1]!, lab[3 * a + 2]! - lab[3 * b + 2]!) > DETAIL) weight[t] = detailTimes;
    }
  }
  for (let t = 0; t < tris; t++) {
    if (source[t] === -1) {
      weight[t] = 0;
      continue;
    }
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const ny = uz * vx - ux * vz, l = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
    if (l && ny < 0) weight[t] = weight[t]! * (1 + ((frontTimes - 1) * -ny) / l);
  }
  return (axis, at) => {
    let sum = 0;
    const q = [0, 0, 0];
    for (let t = 0; t < tris; t++) {
      const a = p[3 * x[3 * t]! + axis]! - at, b = p[3 * x[3 * t + 1]! + axis]! - at, c = p[3 * x[3 * t + 2]! + axis]! - at;
      if ((a > 0 && b > 0 && c > 0) || (a <= 0 && b <= 0 && c <= 0)) continue;
      // The two sides that cross the plane.
      const far = [a, b, c];
      let sign = 1;
      q.fill(0);
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3, d = far[i]!, e = far[j]!;
        if (d > 0 === e > 0) continue;
        const f = d / (d - e);
        for (let k = 0; k < 3; k++) q[k] = q[k]! + sign * (p[3 * x[3 * t + i]! + k]! * (1 - f) + p[3 * x[3 * t + j]! + k]! * f);
        sign = -sign;
      }
      sum += weight[t]! * Math.hypot(q[0]!, q[1]!, q[2]!);
    }
    return sum;
  };
}
