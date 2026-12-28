/**
 * Colours where a thing came free: the skin that comes to light there takes its colour from the old edge between the two, where their colours
 * ran into each other. What is mixed there takes the colour of the nearest clean skin of its own side instead; what fits already stays.
 */
import { labOf, neighboursOf, type TriMesh } from '@charm-studio/mesh';

export interface CleanSizes {
  /** So far from the new skin the old one may hold some of the other colour, mm. */
  bleedMm: number;
  /** Colours nearer than that are the same (CIE76). */
  sameColour: number;
  /** Old skin is mixed when it lies at least this far on the way to the other side's colour, 0 to 1. */
  leastMix: number;
  /** Clean skin counts when at least this share of that within `sharedMm` has nearly its colour. */
  leastShared: number;
  sharedMm: number;
  /** Or when it goes on as a patch at least this large beyond the reach of the other colour, such as a lace: that is meant, mm2. */
  ownMm2: number;
  /** Colours whose tints lie within `sameColour` and whose lightness within this are one paint in light and shadow. */
  shade: number;
  /** Of a cube of `sharedMm` with more clean triangles than that, only about so many are looked at. */
  cellMost: number;
}
type Lab = [number, number, number];
const far = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number): number => Math.hypot(a[i]! - b[j]!, a[i + 1]! - b[j + 1]!, a[i + 2]! - b[j + 2]!);

/**
 * For each triangle the one whose colour it is to have, -1 where its own is right. `made`: new skin. `side`: 1 on the thing that came free.
 * `colours`: three bytes for each triangle, of what it was made from.
 */
export function cleanColours(mesh: TriMesh, made: Uint8Array, side: Uint8Array, colours: Uint8Array, sizes: CleanSizes): Int32Array {
  const { positions: p, indices: x } = mesh, n = x.length / 3, near = neighboursOf(x, p.length / 3), lab = labOf(colours), mid = new Float32Array(3 * n), out = new Int32Array(n).fill(-1);
  for (let i = 0; i < 9 * n; i++) mid[3 * Math.floor(i / 9) + (i % 3)]! += p[3 * x[Math.floor(i / 3)]! + (i % 3)]! / 3;
  /** From the seeds over the skin of their own side: the nearest seed of each triangle, as far as `goes` lets it. */
  const spread = (seeds: number[], goes: (t: number, mm: number) => boolean): Int32Array => {
    const from = new Int32Array(n).fill(-1);
    let row = seeds;
    for (const t of row) from[t] = t;
    while (row.length) {
      const next: number[] = [];
      for (const t of row) for (let k = 0; k < 3; k++) {
        const u = near[3 * t + k]!, s = from[t]!;
        if (u < 0 || side[u] !== side[t] || from[u] === s) continue;
        const mm = far(mid, 3 * u, mid, 3 * s);
        if (!goes(u, mm) || (from[u]! >= 0 && far(mid, 3 * u, mid, 3 * from[u]!) <= mm)) continue;
        from[u] = s;
        next.push(u);
      }
      row = next;
    }
    return from;
  };
  const fresh: number[] = [];
  made.forEach((m, t) => { if (m) fresh.push(t); });
  if (!fresh.length) return out;
  const reached = spread(fresh, (t, mm) => !made[t] && mm <= sizes.bleedMm), clean: number[] = [], usual: Lab[] = [[0, 0, 0], [0, 0, 0]];
  for (let t = 0; t < n; t++) if (reached[t]! < 0) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && reached[u]! >= 0 && side[u] === side[t]) { clean.push(t); break; } }
  // The colour of a side is that of the middle one of its clean triangles, in each of the three measures.
  for (const s of [0, 1]) for (const k of [0, 1, 2]) { const all = clean.filter((t) => side[t] === s).map((t) => lab[3 * t + k]!).sort((a, b) => a - b); usual[s]![k] = all[all.length >> 1] ?? NaN; }
  /** How far an old triangle is on the way from the colour of its donor to that of the other side. */
  const mix = (t: number, d: number): number => {
    const way = usual[1 - side[t]!]!.map((v, k) => v - lab[3 * d + k]!);
    return way.reduce((s, v, k) => s + v * (lab[3 * t + k]! - lab[3 * d + k]!), 0) / way.reduce((s, v) => s + v * v, 0);
  };
  // What is clean is said by the skin round it: a colour that few share there is a speck, or the other side's running further than usual.
  const cells = new Map<string, number[]>(), cell = (t: number, k: number): number => Math.floor(mid[3 * t + k]! / sizes.sharedMm);
  for (const t of clean) { const key = `${side[t]},${cell(t, 0)},${cell(t, 1)},${cell(t, 2)}`, had = cells.get(key); if (had) had.push(t); else cells.set(key, [t]); }
  /** The clean skin round a place, looked up each time: kept for every one, the pairs of a finely divided edge fill the memory. Of a crowded cell every so many count. */
  const round = (t: number, see: (u: number) => boolean | void): boolean => {
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) {
      const list = cells.get(`${side[t]},${cell(t, 0) + a},${cell(t, 1) + b},${cell(t, 2) + c}`) ?? [], step = Math.ceil(list.length / sizes.cellMost);
      for (let i = 0; i < list.length; i += step) if (far(mid, 3 * t, mid, 3 * list[i]!) <= sizes.sharedMm && see(list[i]!)) return true;
    }
    return false;
  };
  const shared = (t: number, apart: number): number => { let all = 0, like = 0; round(t, (u) => { all++; if (far(lab, 3 * t, lab, 3 * u) <= apart) like++; }); return like / all; };
  const areaOf = (t: number): number => { const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], e = (o: number, k: number): number => p[o + k]! - p[a + k]!; return Math.hypot(e(b, 1) * e(c, 2) - e(b, 2) * e(c, 1), e(b, 2) * e(c, 0) - e(b, 0) * e(c, 2), e(b, 0) * e(c, 1) - e(b, 1) * e(c, 0)) / 2; };
  /** Whether the colour goes on out there as a patch of its own. */
  const patch = (start: number): boolean => {
    const seen = new Set([start]), row = [start];
    let mm2 = 0;
    for (let t = row.pop(); t !== undefined; t = row.pop()) {
      if ((mm2 += areaOf(t)) >= sizes.ownMm2) return true;
      for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && !seen.has(u) && side[u] === side[start] && reached[u]! < 0 && far(lab, 3 * u, lab, 3 * start) <= 2 * sizes.sameColour) { seen.add(u); row.push(u); } }
    }
    return false;
  };
  const good = new Set(clean.filter((t) => shared(t, 2 * sizes.sameColour) >= sizes.leastShared || patch(t)));
  const donor = spread([...good], (t) => reached[t]! >= 0);
  /** The paint of `like` in its usual light round there: a shadow painted into a fold beside it is not for skin that was covered. */
  const usually = (like: number, d: number): number => {
    const all: number[] = [];
    round(d, (u) => { if (good.has(u) && Math.abs(lab[3 * u]! - lab[3 * like]!) <= sizes.shade && Math.hypot(lab[3 * u + 1]! - lab[3 * like + 1]!, lab[3 * u + 2]! - lab[3 * like + 2]!) <= sizes.sameColour) all.push(u); });
    return all.sort((a, b) => lab[3 * a]! - lab[3 * b]! || a - b)[all.length >> 1] ?? -1;
  };
  const own = new Map<number, number>();
  for (let t = 0; t < n; t++) {
    const d = donor[t]!;
    if (made[t] && d >= 0) {
      let to = usually(t, d);
      if (to < 0) { to = own.get(d) ?? usually(d, d); own.set(d, to); }
      if (far(lab, 3 * t, lab, 3 * to) > sizes.sameColour) out[t] = to;
      continue;
    }
    if (reached[t]! < 0 || d < 0 || far(lab, 3 * t, lab, 3 * d) <= sizes.sameColour) continue;
    if (round(d, (u) => good.has(u) && far(lab, 3 * t, lab, 3 * u) <= sizes.sameColour)) continue;
    if (mix(t, d) >= sizes.leastMix) out[t] = d;
  }
  return out;
}
