/**
 * A part that lies on a flat cut face rests on that face. The seam round such a face is not quite level: one corner of it may be 0.15 to 0.35 mm lower. Laid down, the part then stood on that corner alone, and
 * the first layer or two below the whole face stayed empty: of a real part 0.5 mm2 were printed in the first layer, and then 162 mm2 over nothing (sliced in Bambu Studio, 2027-01-01).
 * So what is lower than the face is pressed up to it. Only where nearly all that looks down there is one level face that is hidden in the finished figure: a rounded bottom, and skin that shows, stay as they are.
 */
import { boundsOf } from './hold';
import type { Mesh } from './writer';

export interface RestFlatRules {
  /** At most so much is pressed away, mm. */
  mostMm: number;
  /** Faces nearer to level than this count, degrees. */
  levelDeg: number;
  /** The face lies within so much height, and is at least so wide, mm and mm2. */
  withinMm: number;
  leastMm2: number;
  /** Its share of all that looks down so low, and how much of it is hidden. */
  share: number;
  hiddenShare: number;
  /** The first layer is drawn where the part is this high above the plate: the middle of a layer of 0.2 mm, a little less to be sure. */
  drawnMm: number;
  /** What is pressed keeps so much of its height, so that no triangle is lost. */
  keeps: number;
}

/** How much lower than its flat hidden face the part reaches, mm, as far as it has to go; 0 where it rests on that face already or has none. */
export function belowFlat({ positions: p, indices: t }: Pick<Mesh, 'positions' | 'indices'>, hidden: ArrayLike<number>, r: RestFlatRules): number {
  const low = boundsOf([{ positions: p }]).lo[2]!, level = -Math.cos((r.levelDeg * Math.PI) / 180), faces: { at: number; mm2: number; hid: boolean }[] = [];
  let all = 0;
  for (let q = 0; q < t.length; q += 3) {
    const a = 3 * t[q]!, b = 3 * t[q + 1]!, c = 3 * t[q + 2]!, at = (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3 - low;
    if (at > r.mostMm + 2 * r.withinMm) continue;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, wx = p[c]! - p[a]!, wy = p[c + 1]! - p[a + 1]!, wz = p[c + 2]! - p[a + 2]!, nz = ux * wy - uy * wx, l = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, nz);
    if (!l || nz / l > level) continue;
    faces.push({ at, mm2: l / 2, hid: !!hidden[q / 3] });
    all += l / 2;
  }
  if (all < r.leastMm2) return 0;
  faces.sort((a, b) => a.at - b.at);
  // The height within which most of it lies.
  let best = { from: 0, mm2: 0, hid: 0 }, mm2 = 0, hid = 0, end = 0;
  for (let i = 0; i < faces.length; i++) {
    while (end < faces.length && faces[end]!.at <= faces[i]!.at + r.withinMm) { mm2 += faces[end]!.mm2; if (faces[end]!.hid) hid += faces[end]!.mm2; end++; }
    if (mm2 > best.mm2) best = { from: faces[i]!.at, mm2, hid };
    mm2 -= faces[i]!.mm2;
    if (faces[i]!.hid) hid -= faces[i]!.mm2;
  }
  const by = best.from + r.withinMm - r.drawnMm;
  return best.mm2 >= r.leastMm2 && best.mm2 >= r.share * all && best.hid >= r.hiddenShare * best.mm2 && best.from > r.drawnMm / 2 && by <= r.mostMm ? by : 0;
}

/** The corners with what reaches below the flat face pressed up to it, its lowest point where it was; the same corners where nothing is to be done. */
export function restFlat<P extends ArrayLike<number>>(mesh: { positions: P; indices: ArrayLike<number> }, hidden: ArrayLike<number> | null | undefined, r: RestFlatRules): P | Float32Array {
  const by = hidden ? belowFlat(mesh as Pick<Mesh, 'positions' | 'indices'>, hidden, r) : 0;
  if (!by) return mesh.positions;
  const out = Float32Array.from(mesh.positions), low = boundsOf([mesh]).lo[2]!;
  for (let i = 2; i < out.length; i += 3) { const z = out[i]! - low; out[i] = low + (z < by ? z * r.keeps : z - by * (1 - r.keeps)); }
  return out;
}
