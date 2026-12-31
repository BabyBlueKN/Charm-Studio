/**
 * The root of a limb (docs/design/POSE_TOOL.md): how far the skin round it is, and, for a limb that comes out of something such as a skirt, where it folds.
 * Such a limb turns like a ball in its socket: every point about one fixed place, by its own share of the whole turn. (A shoulder: `softSkin.ts`.)
 * So no point comes nearer to that place and nothing is pinched, as it is when two positions are blended. The shares go down smoothly along the skin, measured over the triangles and not through the air: hair or a skirt beside it stays.
 *
 * Distances along the skin: fast marching (Kimmel and Sethian, 1998). Where a turn begins to fold the skin: the first size of its flat map.
 */
import type { TriMesh, Vec3 } from './types';

/** How far each point near a ring is from it along the skin, mm, up to `mostMm`; `first`: the points of the ring and how far they are from it. */
export function alongSkin({ positions: p, indices: x }: TriMesh, near: Int32Array, triangles: readonly number[], first: ReadonlyMap<number, number>, mostMm: number): Map<number, number> {
  const out = new Map(first), done = new Set<number>(), inside = new Set<number>(triangles), of = new Map<number, number[]>();
  // The triangles round a point, found over their sides when they are needed.
  const add = (t: number): void => { for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!, l = of.get(v); if (l) l.push(t); else of.set(v, [t]); } };
  for (const t of triangles) add(t);
  const round = (v: number): number[] => {
    const l = of.get(v)!;
    for (let i = 0; i < l.length; i++) for (let k = 0; k < 3; k++) { const u = near[3 * l[i]! + k]!; if (u >= 0 && !inside.has(u) && (x[3 * u] === v || x[3 * u + 1] === v || x[3 * u + 2] === v)) { inside.add(u); add(u); } }
    return l;
  };
  const mm = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
  const heap: [number, number][] = [];
  const push = (d: number, v: number): void => { let i = heap.push([d, v]) - 1; while (i) { const up = (i - 1) >> 1; if (heap[up]![0] <= d) break; heap[i] = heap[up]!; i = up; } heap[i] = [d, v]; };
  const pop = (): [number, number] => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++; if (heap[c]![0] >= last[0]) break; heap[i] = heap[c]!; i = c; } heap[i] = last; }
    return top;
  };
  for (const [v, d] of first) push(d, v);
  while (heap.length) {
    const [d, v] = pop();
    if (done.has(v) || d > out.get(v)!) continue;
    done.add(v);
    if (d > mostMm) continue;
    for (const t of round(v)) for (let k = 0; k < 3; k++) {
      const c = x[3 * t + k]!;
      if (c === v || done.has(c)) continue;
      const o = x[3 * t]! + x[3 * t + 1]! + x[3 * t + 2]! - v - c, b = mm(v, c);
      let e = d + b;
      if (done.has(o)) {
        // The front goes over the flat triangle, straight on from the side whose two ends are known.
        const a = mm(o, c), s = mm(v, o), f = out.get(o)! - d, cx = (b * b + s * s - a * a) / (2 * s), cy = Math.sqrt(Math.max(0, b * b - cx * cx)), sin = f / s;
        if (Math.abs(sin) < 1) { const cos = Math.sqrt(1 - sin * sin), foot = cx - (cy * sin) / cos; if (foot >= 0 && foot <= s) e = Math.min(e, d + cx * sin + cy * cos); }
      }
      if (e < (out.get(c) ?? Infinity)) { out.set(c, e); push(e, c); }
    }
  }
  return out;
}

/** Turn vectors that say where the skin begins to fold: a turn `T` of a joint of 1 mm makes the skin at the i-th shorter by `-T . f[i]`. Only those that can be the first are kept. */
export function foldPlaces({ positions: p, indices: x }: TriMesh, triangles: Iterable<number>, u: (v: number) => number, pivot: Vec3): number[] {
  const found: number[] = [];
  for (const t of triangles) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!] as [number, number, number], ua = u(a / 3), ub = u(b / 3) - ua, uc = u(c / 3) - ua;
    if (!ub && !uc) continue;
    const e = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], f = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!], ee = e[0]! * e[0]! + e[1]! * e[1]! + e[2]! * e[2]!, ff = f[0]! * f[0]! + f[1]! * f[1]! + f[2]! * f[2]!, ef = e[0]! * f[0]! + e[1]! * f[1]! + e[2]! * f[2]!, det = ee * ff - ef * ef;
    if (det < 1e-9 * ee * ff || det < 1e-14) continue;
    const i = (ff * ub - ef * uc) / det, j = (ee * uc - ef * ub) / det, g = [i * e[0]! + j * f[0]!, i * e[1]! + j * f[1]!, i * e[2]! + j * f[2]!] as Vec3, r = [0, 1, 2].map((d) => (p[a + d]! + p[b + d]! + p[c + d]!) / 3 - pivot[d]!) as Vec3;
    // A distance grows by a millimeter for each at most; more is the rounding of a needle.
    const steep = Math.hypot(...g);
    if (steep > 1) for (let d = 0; d < 3; d++) g[d]! /= steep;
    // The skin gets longer by turn x r along the way the share grows.
    found.push(r[1] * g[2] - r[2] * g[1], r[2] * g[0] - r[0] * g[2], r[0] * g[1] - r[1] * g[0]);
  }
  const keep = new Set<number>(), ways = 400;
  for (let w = 0; w < ways; w++) {
    const z = 1 - (2 * w + 1) / ways, s = Math.sqrt(1 - z * z), a = w * Math.PI * (3 - Math.sqrt(5)), dx = s * Math.cos(a), dy = s * Math.sin(a);
    let least = 0, at = -1;
    for (let i = 0; i < found.length; i += 3) { const q = found[i]! * dx + found[i + 1]! * dy + found[i + 2]! * z; if (q < least) { least = q; at = i; } }
    if (at >= 0) keep.add(at);
  }
  return [...keep].flatMap((i) => [found[i]!, found[i + 1]!, found[i + 2]!]);
}
