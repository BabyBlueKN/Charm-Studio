/**
 * The room in a joint for a loose peg (peg layout 13; owner, 2026-12-27: a hole by hand stood 1.2 mm beside the middle, and was seen at once). The
 * joint is looked at along the way its parts come apart, as a grid of points where the two meet. Each piece of it that hangs together, as the
 * two shoulders of a pair of arms, gets its own middle, and for every point how far it is from the edge: the largest circle inside.
 */
import type { TriTree } from './tree';
import type { Vec3 } from './types';

export interface JointRoom {
  areaMm2: number;
  middle: Flat;
  /** The largest circle that fits inside, mm across. */
  circleMm: number;
  /** Where a hole of radius `r` may stand, with `wallMm` round it, the best first: the middle of the joint, the nearest to it with that much room, the middle of the largest circle. */
  spots: (r: number, wallMm: number) => Flat[];
  /** More places with that much room, further and further from the middle, for where the parts are too thin behind it. */
  beside: (r: number, wallMm: number) => Flat[];
  /** Two places on one line through the middle, as far apart as `mostMm`, where both have that room; null where there are none `leastMm` apart. */
  pair: (r: number, wallMm: number, leastMm: number, mostMm: number) => [Flat, Flat] | null;
  /** Two or three places with that much room, as far from each other as they can be, none nearer than `leastMm`; null where there are none. */
  spread: (r: number, wallMm: number, count: number, leastMm: number) => Flat[] | null;
  /** The face within `r` of a point: the middle of its height along the way, and how far it rises, with the room between the two parts; `openMm`: that room along the way; null off the joint. */
  face: (at: Flat, r: number) => { at: Vec3; riseMm: number; openMm: number } | null;
}
export type Flat = readonly [number, number];

/** Points lie this far apart at the closest, mm, and there are at most so many along a side. */
const STEP_MM = 0.1, MOST = 110;
/** Two points beside each other belong together when the face rises by no more than this many steps between them. */
const STEEP = 4;
/** Places beside the middle are tried this far from each other, mm, and no more of them than this. */
const BESIDE_MM = 1.2, MOST_BESIDE = 40;
/** Those that are to lie far apart are looked for among so many points along the edge of where they may stand. */
const MOST_SPREAD = 120;

const apart = (p: Flat, q: Flat): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * `tree`: the faces of the cut of the part that `way` leads out of. `box`: points of the joint. `meets`: whether the other part lies there, and how
 * far off, or below 0. `right`, `up`: square to the way and to each other, what the places are given in. `leastMm2`: smaller pieces of a joint get nothing of their own.
 */
export function jointRooms(tree: TriTree, box: Iterable<Vec3>, way: Vec3, { right, up }: { right: Vec3; up: Vec3 }, meets: (at: Vec3, normal: Vec3) => number, leastMm2: number): JointRoom[] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of box) [right, up, way].forEach((d, k) => { const v = dot(p, d); lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); });
  if (!(hi[0]! >= lo[0]!)) return [];
  // The points lie inside the joint, so its edge is a little further out.
  for (const k of [0, 1]) { const past = 0.5 + 0.04 * (hi[k]! - lo[k]!); lo[k]! -= past; hi[k]! += past; }
  const step = Math.max(STEP_MM, Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / MOST), nx = Math.ceil((hi[0]! - lo[0]!) / step) + 3, ny = Math.ceil((hi[1]! - lo[1]!) / step) + 3;
  const x0 = (lo[0]! + hi[0]!) / 2 - ((nx - 1) * step) / 2, y0 = (lo[1]! + hi[1]!) / 2 - ((ny - 1) * step) / 2, from = lo[2]! - 1;
  const point = (x: number, y: number, h: number): Vec3 => [0, 1, 2].map((k) => x * right[k]! + y * up[k]! + h * way[k]!) as Vec3;
  const { pos, idx } = tree, corner = (v: number): Vec3 => [pos[3 * v]!, pos[3 * v + 1]!, pos[3 * v + 2]!];
  const normalOf = (t: number): Vec3 => {
    const [a, b, c] = [0, 1, 2].map((k) => corner(idx[3 * t + k]!)) as [Vec3, Vec3, Vec3], u = b.map((q, k) => q - a[k]!) as Vec3, v = c.map((q, k) => q - a[k]!) as Vec3;
    const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  /** How high the face is, and how far the other part lies over it, square to the face and along the way. */
  const high = new Float64Array(nx * ny).fill(NaN), gap = new Float64Array(nx * ny), open = new Float64Array(nx * ny);
  // The outermost points stay empty, so that every point of the joint has four beside it.
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const x = x0 + i * step, y = y0 + j * step, hits: [number, number][] = [];
    tree.ray(point(x, y, from), way, (t, far) => { hits.push([far, t]); });
    for (const [far, t] of hits.sort((a, b) => a[0] - b[0])) {
      const n = normalOf(t);
      // Walls beside the joint and what looks the other way are no place for a hole.
      if (dot(n, way) < 0.2 || from + far > hi[2]! + 1) continue;
      const off = meets(point(x, y, from + far), n);
      if (off >= 0) { high[j * nx + i] = from + far + off / 2; gap[j * nx + i] = off; open[j * nx + i] = off / dot(n, way); break; }
    }
  }
  const room = new Int32Array(nx * ny).fill(-1), rooms: number[][] = [];
  for (let s = 0; s < high.length; s++) {
    if (Number.isNaN(high[s]!) || room[s]! >= 0) continue;
    const mine = [s];
    room[s] = rooms.length;
    for (let q = 0; q < mine.length; q++) for (const d of [1, -1, nx, -nx]) {
      const n = mine[q]! + d;
      if (room[n]! >= 0 || Number.isNaN(high[n]!) || Math.abs(high[n]! - high[mine[q]!]!) > STEEP * step) continue;
      room[n] = rooms.length;
      mine.push(n);
    }
    rooms.push(mine);
  }
  return rooms.map((cells, k): JointRoom => {
    const at = (c: number): Flat => [x0 + (c % nx) * step, y0 + Math.floor(c / nx) * step], mine = (c: number): boolean => room[c] === k;
    const edge = [...new Set(cells.flatMap((c) => [1, -1, nx, -nx].map((d) => c + d).filter((n) => !mine(n))))].map(at);
    // The edge lies half way between a point of the joint and the next that is none.
    const clear = new Map(cells.map((c): [number, number] => { const [x, y] = at(c); let near = Infinity; for (const [u, v] of edge) near = Math.min(near, (u - x) ** 2 + (v - y) ** 2); return [c, Math.sqrt(near) - step / 2]; }));
    const middle: Flat = [0, 1].map((i) => cells.reduce((s, c) => s + at(c)[i]!, 0) / cells.length) as [number, number], off = (p: Flat): number => Math.hypot(p[0] - middle[0], p[1] - middle[1]);
    const cellAt = ([x, y]: Flat): number => Math.round((y - y0) / step) * nx + Math.round((x - x0) / step), clearAt = (p: Flat): number => clear.get(cellAt(p)) ?? -1;
    const widest = cells.reduce((m, c) => (clear.get(c)! > clear.get(m)! + 1e-9 || (clear.get(c)! > clear.get(m)! - 1e-9 && off(at(c)) < off(at(m))) ? c : m), cells[0]!);
    // One step is as near as the grid tells.
    const roomy = (need: number): Flat[] => cells.filter((c) => clear.get(c)! >= need - step / 2).map(at);
    return {
      areaMm2: cells.length * step * step, middle, circleMm: 2 * clear.get(widest)!,
      spots: (r, wallMm) => {
        const near = (need: number): Flat[] => roomy(need).sort((a, b) => off(a) - off(b)).slice(0, 1), all = [...(clearAt(middle) >= r ? [middle] : []), ...near(r + wallMm), ...(clear.get(widest)! >= r ? [at(widest)] : [])];
        return all.filter((p, i) => all.findIndex((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.5 * step) === i);
      },
      beside: (r, wallMm) => {
        const out: Flat[] = [];
        for (const p of roomy(r + wallMm).sort((a, b) => off(a) - off(b))) if (off(p) > BESIDE_MM / 2 && out.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= BESIDE_MM) && out.push(p) >= MOST_BESIDE) break;
        return out;
      },
      pair: (r, wallMm, leastMm, mostMm) => {
        let best: [Flat, Flat] | null = null, far = leastMm;
        for (const p of roomy(r + wallMm)) {
          const q: Flat = [2 * middle[0] - p[0], 2 * middle[1] - p[1]], d = 2 * off(p);
          if (d > far + 1e-9 && d <= mostMm && clearAt(q) >= r + wallMm - step / 2) { best = [p, q]; far = d; }
        }
        return best;
      },
      spread: (r, wallMm, count, leastMm) => {
        const may = new Set(cells.filter((c) => clear.get(c)! >= r + wallMm - step / 2)), rim = [...may].filter((c) => [1, -1, nx, -nx].some((d) => !may.has(c + d))).map(at);
        const points = rim.filter((_, i) => Math.floor((i * MOST_SPREAD) / Math.max(MOST_SPREAD, rim.length)) !== Math.floor(((i - 1) * MOST_SPREAD) / Math.max(MOST_SPREAD, rim.length)));
        let best: Flat[] | null = null, far = leastMm;
        const more = (had: Flat[], from: number, near: number): void => {
          if (had.length === count) { best = had; far = near; return; }
          for (let i = from; i < points.length; i++) { const p = points[i]!, d = had.reduce((m, q) => Math.min(m, apart(p, q)), near); if (d > far + 1e-9) more([...had, p], i + 1, d); }
        };
        more([], 0, Infinity);
        return best;
      },
      face: (p, r) => {
        let low = Infinity, top = -Infinity, wide = 0, openMm = 0;
        for (const c of cells) { const q = at(c); if (Math.hypot(q[0] - p[0], q[1] - p[1]) > r + step / 2) continue; low = Math.min(low, high[c]!); top = Math.max(top, high[c]!); wide = Math.max(wide, gap[c]!); openMm = Math.max(openMm, open[c]!); }
        return low <= top ? { at: point(p[0], p[1], (low + top) / 2), riseMm: top - low + wide, openMm } : null;
      },
    };
  }).filter((r) => r.areaMm2 >= leastMm2).sort((a, b) => b.areaMm2 - a.areaMm2);
}
