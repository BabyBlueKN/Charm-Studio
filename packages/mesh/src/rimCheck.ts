/**
 * What a cut left at its seam that an eye sees at once, on one part: a lip of skin of the other side that stands off the rim, and small holes
 * and scraps beside it. The mean of a long seam does not tell of them: a lip of 2 mm2 changes neither its evenness nor the wrong skin by much.
 */
import { triangleArea } from './topology';
import type { TriMesh } from './types';

export interface RimSizes {
  /** Skin of the other side from this size on, mm2, that reaches at least `lipMm` away from the part's own skin is a lip. Less is the seam lying a little beside its line. */
  lipMm2: number;
  lipMm: number;
  /** A piece of cut face with skin all round it, or a piece of skin with cut face all round it, is a hole or a scrap up to this size, mm2... */
  holeMm2: number;
  /** ...and no smaller than this: less is rounding of the cut. */
  leastMm2: number;
}
export interface Rim {
  /** How far the lips reach away from the part's own skin, mm, all of them added up, and their skin, mm2. */
  lipsMm: number;
  lipsMm2: number;
  lips: number;
  holes: number;
  scraps: number;
}
type Sourced = TriMesh & { source: Int32Array };
/** As in `seamRough`: a part says a corner once for each triangle. */
const PLACES = 2e4;

/** `on`: which triangles of `mesh` were chosen. `part`: one part of the cut; its triangles say which one of the file they were (`source`), a cut face says none. `seen`: which triangles of `mesh` show; what lies beside skin that does not is not counted. */
export function rimOf({ source: from }: Pick<Sourced, 'source'>, on: Uint8Array, { chosen, mesh: { positions: p, indices: x, source } }: { chosen: boolean; mesh: Sourced }, sizes: RimSizes, seen?: Uint8Array | null): Rim {
  const n = source.length, sides = new Map<number, number>(), names = new Map<string, number>(), own = chosen ? 1 : 2;
  const shown = new Set<number>(), shows = (t: number): boolean => !seen || source[t]! < 0 || shown.has(source[t]!);
  from.forEach((s, t) => { if (s < 0) return; sides.set(s, (sides.get(s) ?? 0) | (on[t] ? 1 : 2)); if (seen?.[t]) shown.add(s); });
  const corner = Int32Array.from(x, (v) => {
    const key = `${Math.round(p[3 * v]! * PLACES)},${Math.round(p[3 * v + 1]! * PLACES)},${Math.round(p[3 * v + 2]! * PLACES)}`;
    let name = names.get(key);
    if (name === undefined) names.set(key, (name = names.size));
    return name;
  });
  // Cut face, own skin, skin of the other side. A triangle that the line divides is of both, and counts as its own.
  const kind = Uint8Array.from(source, (s, t) => (s < 0 ? 0 : !shows(t) || (sides.get(s) ?? own) & own ? 1 : 2));
  // Pieces of one kind, and which kinds lie round each: skin of both sides is one piece where scraps are looked for.
  const pieces = (of: (t: number) => number) => {
    const root = Int32Array.from({ length: n }, (_, t) => t), find = (t: number): number => { while (root[t] !== t) t = root[t] = root[root[t]!]!; return t; }, met = new Map<number, number>(), round = new Map<number, number>(), area = new Map<number, number>(), pairs: [number, number][] = [];
    for (let e = 0; e < corner.length; e++) {
      const t = Math.floor(e / 3), a = corner[e]!, b = corner[3 * t + ((e + 1) % 3)]!, key = Math.min(a, b) * names.size + Math.max(a, b), o = met.get(key);
      if (o === undefined) met.set(key, t); else if (of(o) === of(t)) root[find(t)] = find(o); else if (shows(o) && shows(t)) pairs.push([o, t]);
    }
    for (const [a, b] of pairs) { round.set(find(a), (round.get(find(a)) ?? 0) | (1 << of(b))); round.set(find(b), (round.get(find(b)) ?? 0) | (1 << of(a))); }
    for (let t = 0; t < n; t++) area.set(find(t), (area.get(find(t)) ?? 0) + triangleArea(p, x, t));
    return { find, round, area };
  };
  const plain = pieces((t) => Math.min(1, kind[t]!)), kinds = pieces((t) => kind[t]!), rim: Rim = { lipsMm: 0, lipsMm2: 0, lips: 0, holes: 0, scraps: 0 };
  for (const [t, mm2] of plain.area) if (plain.round.has(t) && mm2 >= sizes.leastMm2 && mm2 <= sizes.holeMm2) { if (kind[t]) rim.scraps++; else rim.holes++; }
  const lips = new Map<number, number[]>();
  for (let t = 0; t < n; t++) { const i = kinds.find(t); if (kind[t] === 2 && kinds.area.get(i)! >= sizes.lipMm2 && kinds.round.get(i)! & 1) (lips.get(i) ?? lips.set(i, []).get(i)!).push(t); }
  if (!lips.size) return rim;
  // Its own skin in boxes of the least reach, so that only what lies near is looked at.
  const box = (v: number): [number, number, number] => [0, 1, 2].map((k) => Math.floor(p[3 * v + k]! / sizes.lipMm)) as [number, number, number], skin = new Map<string, number[]>();
  for (let t = 0; t < n; t++) if (kind[t] === 1) for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!, key = box(v).join(); (skin.get(key) ?? skin.set(key, []).get(key)!).push(v); }
  const FAR = 12, off = (v: number): number => {
    const [i, j, k] = box(v);
    let near = Infinity;
    for (let r = 0; r <= FAR && near > (r - 1) * sizes.lipMm; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) {
      if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
      for (const w of skin.get(`${i + a},${j + b},${k + c}`) ?? []) near = Math.min(near, Math.hypot(p[3 * v]! - p[3 * w]!, p[3 * v + 1]! - p[3 * w + 1]!, p[3 * v + 2]! - p[3 * w + 2]!));
    }
    return Math.min(near, FAR * sizes.lipMm);
  };
  for (const [i, list] of lips) {
    const reach = list.reduce((most, t) => Math.max(most, off(x[3 * t]!), off(x[3 * t + 1]!), off(x[3 * t + 2]!)), 0);
    if (reach < sizes.lipMm) continue;
    rim.lips++;
    rim.lipsMm += reach;
    rim.lipsMm2 += kinds.area.get(i)!;
  }
  return rim;
}
