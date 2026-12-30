/**
 * A spot that was counted to the wrong area of a figure: the end of an eyebrow that runs in under the hair and whose brown went with the
 * colours of the hair. It is small, its colour is far from that of its area, and nearly all of its edge lies on another area. It goes to the
 * one it has most of its edge with. The tip of a lock has the colour of the hair, and a shadow lies in the hair with half of its edge.
 */
import { labOf, neighboursOf } from './regions';
import { triangleArea } from './topology';
import type { TriMesh } from './types';

export interface StraySpotSizes {
  /** From how far a colour is another one than that of its area (distance in Lab). */
  contrast: number;
  /** At least this share of its edge lies on other areas. */
  rimShare: number;
  /** It has at most this share of the skin of its area. */
  mostShare: number;
}

/** `areas`: for each area its triangles, 0 or 1; none in two of them. `rgb`: red, green, blue for each triangle. Gives new lists, or the same where nothing is astray. */
export function straySpotsHome(mesh: TriMesh, areas: readonly Uint8Array[], rgb: Uint8Array, sizes: StraySpotSizes): readonly Uint8Array[] {
  const { positions: p, indices: x } = mesh, n = x.length / 3, near = neighboursOf(x, p.length / 3), lab = labOf(rgb);
  const of = new Int32Array(n).fill(-1), mm2 = Float64Array.from({ length: n }, (_, t) => triangleArea(p, x, t));
  areas.forEach((on, a) => on.forEach((yes, t) => { if (yes) of[t] = a; }));
  const edge = (t: number, k: number): number => {
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
    return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
  };
  const moves: { list: number[]; to: number }[] = [], done = new Uint8Array(n);
  areas.forEach((on, a) => {
    const all: number[] = [];
    on.forEach((yes, t) => { if (yes) all.push(t); });
    const skin = all.reduce((s, t) => s + mm2[t]!, 0);
    if (!skin) return;
    // The middle one by skin, not the mean: a few spots do not move it.
    const own = [0, 1, 2].map((k) => {
      // In order by eighths, those of one eighth as they come.
      const eighth = Int32Array.from(all, (t) => Math.round(lab[3 * t + k]! * 8)), least = eighth.reduce((a, b) => Math.min(a, b), Infinity), starts = new Uint32Array(eighth.reduce((a, b) => Math.max(a, b), -Infinity) - least + 2), sorted = new Uint32Array(all.length);
      for (const v of eighth) starts[v - least + 1]!++;
      for (let v = 1; v < starts.length; v++) starts[v]! += starts[v - 1]!;
      eighth.forEach((v, i) => { sorted[starts[v - least]!++] = i; });
      let sum = 0;
      for (const i of sorted) if ((sum += mm2[all[i]!]!) >= skin / 2) return lab[3 * all[i]! + k]!;
      return 0;
    });
    const far = (t: number): boolean => Math.hypot(lab[3 * t]! - own[0]!, lab[3 * t + 1]! - own[1]!, lab[3 * t + 2]! - own[2]!) >= sizes.contrast;
    for (const s of all) {
      if (done[s] || !far(s)) continue;
      done[s] = 1;
      const list = [s], rim = new Map<number, number>();
      let size = 0, inside = 0, outside = 0;
      for (let i = 0; i < list.length; i++) {
        const t = list[i]!;
        size += mm2[t]!;
        for (let k = 0; k < 3; k++) {
          const o = near[3 * t + k]!;
          if (o < 0) continue;
          if (of[o] !== a) {
            const l = edge(t, k);
            outside += l;
            if (of[o]! >= 0) rim.set(of[o]!, (rim.get(of[o]!) ?? 0) + l);
          } else if (far(o)) { if (!done[o]) { done[o] = 1; list.push(o); } } else inside += edge(t, k);
        }
      }
      if (!rim.size || size > sizes.mostShare * skin || outside < sizes.rimShare * (outside + inside)) continue;
      moves.push({ list, to: [...rim].sort((q, r) => r[1] - q[1] || q[0] - r[0])[0]![0] });
    }
  });
  if (!moves.length) return areas;
  const made = areas.map((on) => on.slice());
  for (const { list, to } of moves) for (const t of list) { made[of[t]!]![t] = 0; made[to]![t] = 1; }
  return made;
}
