/**
 * How much of the seams between parts runs across plain skin: the same color on both sides, and no fold or edge there. Such a seam is seen on
 * the finished figure; one along the edge of a color or in a fold is not. Only to compare splits with each other: it changes nothing.
 */
import { neighboursOf } from './regions';
import type { TriMesh, Vec3 } from './types';

export interface PlainSizes { /** How far the two sides of a seam lie from each other at most. */ nearMm: number; /** Skin that turns by more than this at the seam has a fold or an edge there. */ bendDeg: number; /** The seams are looked at this close together. */ stepMm: number }
type Local = TriMesh & { source: ArrayLike<number> };
interface Rim { part: number; at: Vec3; mm: number; colour: number; normal: Vec3 }

/** The rim of a part, bit by bit: where its skin meets the face of a cut (`source` -1). */
function rims(mesh: Local, part: number, colour: (triangle: number) => number, stepMm: number): Rim[] {
  const { positions: p, indices: x, source } = mesh, beside = neighboursOf(x, p.length / 3), out: Rim[] = [], at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  for (let t = 0; t < source.length; t++) {
    if (source[t]! < 0) continue;
    for (let k = 0; k < 3; k++) {
      const o = beside[3 * t + k]!;
      if (o < 0 || source[o]! >= 0) continue;
      const c = [0, 1, 2].map((q) => at(x[3 * t + q]!)) as [Vec3, Vec3, Vec3], a = c[k]!, b = c[(k + 1) % 3]!, u = c[1].map((v, i) => v - c[0][i]!), w = c[2].map((v, i) => v - c[0][i]!);
      const n: Vec3 = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n), mm = Math.hypot(...a.map((v, i) => v - b[i]!)), of = Math.max(1, Math.ceil(mm / stepMm));
      if (!(l > 0) || !(mm > 0)) continue;
      for (let i = 0; i < of; i++) out.push({ part, at: a.map((v, q) => v + ((i + 0.5) / of) * (b[q]! - v)) as Vec3, mm: mm / of, colour: colour(t), normal: n.map((v) => v / l) as Vec3 });
    }
  }
  return out;
}

/** `colour`: of a triangle of a part; the same number is the same color. `plainMm`: how long the seams in plain skin are; `allMm`: all seams that are seen. */
export function plainSeams(parts: readonly Local[], colour: (part: number, triangle: number) => number, { nearMm, bendDeg, stepMm }: PlainSizes): { plainMm: number; allMm: number } {
  const all = parts.flatMap((mesh, i) => rims(mesh, i, (t) => colour(i, t), stepMm)), cells = new Map<string, Rim[]>(), cell = (q: readonly number[]): number[] => q.map((v) => Math.floor(v / nearMm));
  for (const r of all) { const k = cell(r.at).join(), l = cells.get(k); if (l) l.push(r); else cells.set(k, [r]); }
  const least = Math.cos((bendDeg * Math.PI) / 180);
  let plainMm = 0, allMm = 0;
  for (const r of all) {
    const [i, j, k] = cell(r.at) as Vec3;
    let best: Rim | null = null, far = nearMm;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const o of cells.get(`${i + a},${j + b},${k + c}`) ?? []) {
      if (o.part === r.part) continue;
      const d = Math.hypot(o.at[0] - r.at[0], o.at[1] - r.at[1], o.at[2] - r.at[2]);
      if (d <= far) { far = d; best = o; }
    }
    if (!best) continue;
    // Each side of a seam counts for half of it.
    allMm += r.mm / 2;
    if (best.colour === r.colour && best.normal[0] * r.normal[0] + best.normal[1] * r.normal[1] + best.normal[2] * r.normal[2] >= least) plainMm += r.mm / 2;
  }
  return { plainMm, allMm };
}
