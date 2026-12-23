/**
 * Another way up for a part that would fall over (CX-51). `wayUp.ts` turns a part so that it needs least support; it can then stand on a
 * point. Here the flat sides a part can lie on are tried, since only those give it a foot, and the best that stands is taken, as long as it
 * costs little more support and marks no more of the finished surface. Rated by `wayUp.ts` itself, so the numbers are those the app shows.
 */
import { standing, type Standing, type StandSizes, type StandVerdict } from './stand';
import type { TriMesh, Vec3 } from './types';
import { triangleArea } from './topology';
import { bestWayUp, type WaySizes, type WayUp } from './wayUp';

export interface StandWaySizes {
  /** Sides tried at most, those with the most surface on the plate first. */
  tries: number;
  /** A side lies on the plate when it faces it to within this, degrees, and is this near to it, mm; it needs at least so much of it, mm2. */
  flatDeg: number;
  nearMm: number;
  leastMm2: number;
  /** What another way up may cost more than the way it lies now, in mm3 of support as `wayUp.ts` counts it, and in finished surface that rests on support, mm2. */
  moreMm3: number;
  moreSkinMm2: number;
}
export interface StandWay {
  /** What points down to the plate, in the part as it was given. */
  down: Vec3;
  stands: Standing;
  /** The support it needs, by `wayUp.ts`. */
  way: WayUp;
}

/** A side that was looked at; `way` when it was rated. */
export type Tried = Omit<StandWay, 'way'> & { way?: WayUp };
const COARSE = 2;
export const RANK: Readonly<Record<StandVerdict, number>> = { stands: 0, wobbly: 1, falls: 2 };
const DOWN: Vec3 = [0, 0, -1];

/** What a part needs as it lies on the plate, by `wayUp.ts`. */
export const rateWay = (mesh: TriMesh, hidden: Uint8Array | null, way: WaySizes): WayUp => bestWayUp(mesh, way, 0, hidden).now;
/** Whether a way up costs little more than the one it has. */
export const fairWay = (w: WayUp, now: WayUp, s: StandWaySizes): boolean => w.costMm3 <= now.costMm3 + s.moreMm3 && w.skinTouchedMm2 <= now.skinTouchedMm2 + s.moreSkinMm2 && w.shutInMm3 <= now.shutInMm3 + 1;

/** The rows that turn a part so that `down` points to the plate. */
export function turnTo(down: Vec3): [Vec3, Vec3, Vec3] {
  const up = down.map((v) => -v) as Vec3;
  if (up[2] > 0.999999) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const k = Math.abs(up[0]) < 0.6 ? 0 : 1, e: Vec3 = k ? [0, 1, 0] : [1, 0, 0], l = Math.hypot(...e.map((v, i) => v - up[k]! * up[i]!)), a = e.map((v, i) => (v - up[k]! * up[i]!) / l) as Vec3;
  return [a, [up[1] * a[2] - up[2] * a[1], up[2] * a[0] - up[0] * a[2], up[0] * a[1] - up[1] * a[0]], up];
}
/** The part turned so that `down` points to the plate, its lowest point on it. */
export function turnedTo(mesh: TriMesh, down: Vec3): TriMesh {
  const p = mesh.positions, positions = new Float32Array(p.length), rows = turnTo(down);
  for (let i = 0; i < p.length; i += 3) for (const [j, w] of rows.entries()) positions[i + j] = p[i]! * w[0] + p[i + 1]! * w[1] + p[i + 2]! * w[2];
  let low = Infinity;
  for (let i = 2; i < positions.length; i += 3) if (positions[i]! < low) low = positions[i]!;
  for (let i = 2; i < positions.length; i += 3) positions[i] = positions[i]! - low;
  return { ...mesh, positions };
}

/** The sides a part can lie flat on, the largest first. */
function flatSides(mesh: TriMesh, { flatDeg, nearMm, leastMm2, tries }: StandWaySizes): Vec3[] {
  const { positions: p, indices: x } = mesh, n = x.length / 3, face = new Float32Array(3 * n), area = new Float32Array(n), bins = new Map<number, { area: number; sum: Vec3 }>();
  let all = 0;
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const m: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...m);
    if (!(l > 1e-12)) continue;
    area[t] = triangleArea(p, x, t);
    all += area[t]!;
    for (let k = 0; k < 3; k++) face[3 * t + k] = m[k]! / l;
    const name = m.reduce((s, q) => 100 * s + Math.round((12 * q) / l) + 12, 0), bin = bins.get(name) ?? { area: 0, sum: [0, 0, 0] as Vec3 };
    bin.area += area[t]!;
    for (let k = 0; k < 3; k++) bin.sum[k]! += (m[k]! / l) * area[t]!;
    bins.set(name, bin);
  }
  const cos = Math.cos((flatDeg * Math.PI) / 180), found: { down: Vec3; area: number }[] = [];
  for (const { area: size, sum } of [...bins.values()].sort((a, b) => b.area - a.area).slice(0, 60)) {
    if (size < Math.min(leastMm2, 0.002 * all)) break;
    // Straightened by what faces nearly the same way, twice, and then it has to be the outermost there is that way.
    let d = sum, on = 0;
    for (let turn = 0; turn < 3; turn++) {
      const l = Math.hypot(...d), w = d.map((q) => q / l) as Vec3;
      let far = -Infinity;
      for (let i = 0; i < p.length; i += 3) far = Math.max(far, p[i]! * w[0] + p[i + 1]! * w[1] + p[i + 2]! * w[2]);
      const next: Vec3 = [0, 0, 0];
      on = 0;
      for (let t = 0; t < n; t++) {
        if (face[3 * t]! * w[0] + face[3 * t + 1]! * w[1] + face[3 * t + 2]! * w[2] < (turn < 2 ? Math.min(cos, 0.99) : cos)) continue;
        const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, at = ((p[a]! + p[b]! + p[c]!) * w[0] + (p[a + 1]! + p[b + 1]! + p[c + 1]!) * w[1] + (p[a + 2]! + p[b + 2]! + p[c + 2]!) * w[2]) / 3;
        if (far - at > (turn < 2 ? 4 : 1) * nearMm) continue;
        on += area[t]!;
        for (let k = 0; k < 3; k++) next[k]! += area[t]! * face[3 * t + k]!;
      }
      d = w;
      if (!on) break;
      if (turn < 2) d = next;
    }
    if (on >= leastMm2 && !found.some((f) => f.down[0] * d[0] + f.down[1] * d[1] + f.down[2] * d[2] > 0.9998)) found.push({ down: d, area: on });
  }
  return found.sort((a, b) => b.area - a.area).slice(0, tries).map((f) => f.down);
}

/**
 * How the part stands now, and the best other way up, when it does not stand by itself: null when none is better. `hidden`: 1 for each triangle
 * that will not be seen, such as a cut face. A way that stands goes before one that is wobbly; of those that are as good, the one
 * that costs least. All ways that were looked at are in `tried`, seen in columns twice as wide (`COARSE`), and rated only where that was needed.
 */
export function standingWay(mesh: TriMesh, hidden: Uint8Array | null, stand: StandSizes, way: WaySizes, sizes: StandWaySizes): { now: StandWay; better: StandWay | null; tried: Tried[] } {
  const now: StandWay = { down: DOWN, stands: standing(mesh, stand), way: rateWay(mesh, hidden, way) };
  if (now.stands.verdict === 'stands') return { now, better: null, tried: [] };
  const rough: StandSizes = { ...stand, cellMm: COARSE * stand.cellMm, cells: stand.cells / COARSE }, better = (w: { stands: Standing }): boolean => RANK[w.stands.verdict] < RANK[now.stands.verdict];
  const tried = flatSides(mesh, sizes).filter((d) => d[2] > -0.9998).map((down): Tried => ({ down, stands: standing(turnedTo(mesh, down), rough) }));
  const fair: StandWay[] = [];
  for (const w of tried.filter(better)) {
    const m = turnedTo(mesh, w.down);
    w.way = { ...rateWay(m, hidden, way), down: w.down };
    if (!fairWay(w.way, now.way, sizes)) continue;
    w.stands = standing(m, stand); // closely, now that it matters
    if (better(w)) fair.push({ ...w, way: w.way });
  }
  fair.sort((a, b) => RANK[a.stands.verdict] - RANK[b.stands.verdict] || a.way.costMm3 - b.way.costMm3);
  return { now, better: fair[0] ?? null, tried };
}
