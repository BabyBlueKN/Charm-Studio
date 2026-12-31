/** How rough the seam of a cut part is: the line where its skin meets its cut faces, held against the same line made smooth. */
import type { TriMesh } from './types';

export interface SeamRoughSizes {
  /** The line is looked at every so far, mm. */
  stepMm: number;
  /** Smooth is the line averaged over so far to each side, mm: what is shorter than that is a tooth, what is longer a bend. */
  spanMm: number;
  /** A piece of the line shorter than this is not looked at, mm. */
  leastMm: number;
}
export interface SeamRough {
  /** The length of the seam and of the same seam made smooth, mm: the more the first is longer, the less even it is. Without the ends of a line that is no ring. */
  longMm: number;
  smoothMm: number;
  /** How far the seam stands off its smooth line at the worst place, mm. */
  toothMm: number;
}
/** Points count as one when they lie closer than a twentieth of a thousandth of a mm in every direction: parts say a corner once for each triangle. */
const PLACES = 2e4;

/** The seam of `mesh` measured. Skin is every triangle that says which one of the file it was (`source`), a cut face says none. */
export function seamRough({ positions: p, indices: x, source }: TriMesh & { source: Int32Array }, sizes: SeamRoughSizes): SeamRough {
  const names = new Map<string, number>(), at: number[] = [], name = (v: number): number => {
    const key = `${Math.round(p[3 * v]! * PLACES)},${Math.round(p[3 * v + 1]! * PLACES)},${Math.round(p[3 * v + 2]! * PLACES)}`;
    let n = names.get(key);
    if (n === undefined) { names.set(key, (n = names.size)); at.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); }
    return n;
  };
  const corner = Int32Array.from(x, name), many = names.size, kinds = new Map<number, number>();
  for (let t = 0; t < corner.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = corner[t + k]!, b = corner[t + ((k + 1) % 3)]!;
    if (a !== b) { const key = Math.min(a, b) * many + Math.max(a, b); kinds.set(key, (kinds.get(key) ?? 0) | (source[t / 3]! < 0 ? 2 : 1)); }
  }
  // The edges that have skin on one side and a cut face on the other, joined into lines: one ends where more or fewer than two meet.
  const beside = new Map<number, number[]>(), used = new Set<number>(), edge = (a: number, b: number): number => Math.min(a, b) * many + Math.max(a, b);
  for (const [key, kind] of kinds) if (kind === 3) { const a = Math.floor(key / many), b = key % many; (beside.get(a) ?? beside.set(a, []).get(a)!).push(b); (beside.get(b) ?? beside.set(b, []).get(b)!).push(a); }
  const lines: number[][] = [], walk = (a: number, b: number): void => {
    const line = [a, b];
    used.add(edge(a, b));
    for (;;) {
      const here = line.at(-1)!, next = beside.get(here)!;
      if (next.length !== 2) break;
      const on = next[0] === line.at(-2) ? next[1]! : next[0]!;
      if (used.has(edge(here, on))) break;
      used.add(edge(here, on));
      line.push(on);
    }
    lines.push(line);
  };
  for (const [a, next] of beside) if (next.length !== 2) for (const b of next) if (!used.has(edge(a, b))) walk(a, b);
  for (const [a, next] of beside) for (const b of next) if (!used.has(edge(a, b))) walk(a, b);
  const { stepMm, spanMm, leastMm } = sizes, half = Math.round(spanMm / stepMm), far = (q: Float64Array, i: number, r: Float64Array, j: number): number => Math.hypot(q[3 * i]! - r[3 * j]!, q[3 * i + 1]! - r[3 * j + 1]!, q[3 * i + 2]! - r[3 * j + 2]!);
  let longMm = 0, smoothMm = 0, toothMm = 0;
  for (const line of lines) {
    // Points along it, a step apart.
    const places: number[] = [];
    let long = 0, next = 0;
    for (let i = 0; i + 1 < line.length; i++) {
      const a = 3 * line[i]!, b = 3 * line[i + 1]!, l = Math.hypot(at[b]! - at[a]!, at[b + 1]! - at[a + 1]!, at[b + 2]! - at[a + 2]!);
      for (; l > 0 && next <= long + l; next += stepMm) { const f = (next - long) / l; places.push(at[a]! + f * (at[b]! - at[a]!), at[a + 1]! + f * (at[b + 1]! - at[a + 1]!), at[a + 2]! + f * (at[b + 2]! - at[a + 2]!)); }
      long += l;
    }
    const m = places.length / 3;
    if (long < leastMm || m < 20) continue;
    const q = Float64Array.from(places), smooth = new Float64Array(3 * m), ring = line[0] === line.at(-1), inLine = (j: number): number => (ring ? ((j % m) + m) % m : j < 0 || j >= m ? -1 : j);
    for (let i = 0; i < m; i++) {
      let weight = 0;
      for (let d = -half; d <= half; d++) {
        const j = inLine(i + d);
        if (j < 0) continue;
        const g = 0.5 + 0.5 * Math.cos((Math.PI * d) / (half + 1));
        for (let k = 0; k < 3; k++) smooth[3 * i + k]! += g * q[3 * j + k]!;
        weight += g;
      }
      for (let k = 0; k < 3; k++) smooth[3 * i + k]! /= weight;
    }
    // The ends of an open line have no smooth line of their own: neither length nor teeth are taken there.
    const first = ring ? 0 : half, last = ring ? m : m - half;
    for (let i = first; i + 1 < last + Number(ring); i++) { const o = (i + 1) % m; longMm += far(q, i, q, o); smoothMm += far(smooth, i, smooth, o); }
    for (let i = first; i < last; i++) {
      let best = Infinity;
      for (let d = -half; d <= half; d++) { const j = inLine(i + d); if (j >= 0) best = Math.min(best, far(q, i, smooth, j)); }
      toothMm = Math.max(toothMm, best);
    }
  }
  return { longMm, smoothMm, toothMm };
}
