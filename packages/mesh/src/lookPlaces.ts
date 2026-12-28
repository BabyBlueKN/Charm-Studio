/**
 * Where the skin of a model was before it was brushed. Its colours, and its places in the picture of its surface, are those of the model as it was
 * opened: looked up from where the skin lies now, they would slide over it. Each triangle knows by its `source` which one of the model it was, so a
 * part that was cut or divided since is looked up the same way.
 */
import type { TriMesh, Vec3 } from './types';

export class LookPlaces {
  /** The triangles that were a piece of one that was moved, by that one. */
  private readonly by = new Map<number, number[]>();
  private readonly now: Float32Array;
  private readonly was: Float32Array;

  /** `was`: where the points of the mesh were. `before`: the same of the model it was brushed on. */
  constructor({ positions: p, indices: x, source }: TriMesh & { source: Int32Array }, was: ArrayLike<number>, private readonly before?: LookPlaces) {
    const moved = new Set<number>();
    for (let t = 0; t < source.length; t++) if (source[t]! >= 0 && !moved.has(source[t]!)) for (let k = 0; k < 9; k++) { const i = 3 * x[3 * t + ((k / 3) | 0)]! + (k % 3); if (p[i] !== was[i]) { moved.add(source[t]!); break; } }
    const list: number[] = [];
    for (let t = 0; t < source.length; t++) if (moved.has(source[t]!)) { const l = this.by.get(source[t]!); if (l) l.push(list.length); else this.by.set(source[t]!, [list.length]); list.push(t); }
    this.now = new Float32Array(9 * list.length);
    this.was = new Float32Array(9 * list.length);
    list.forEach((t, i) => { for (let k = 0; k < 9; k++) { const c = 3 * x[3 * t + ((k / 3) | 0)]! + (k % 3); this.now[9 * i + k] = p[c]!; this.was[9 * i + k] = was[c]!; } });
  }
  has(source: number): boolean { return this.by.has(source) || !!this.before?.has(source); }
  /** Where a place on a piece of this triangle was. A little beside it, it is as far beside it there. */
  at(source: number, q: Vec3): Vec3 {
    const list = this.by.get(source);
    let to = q;
    if (list) {
      let least = Infinity;
      for (const i of list) {
        const s = nearestIn(this.now, 9 * i, q), d = s.off[0] ** 2 + s.off[1] ** 2 + s.off[2] ** 2;
        if (d >= least) continue;
        least = d;
        to = [0, 1, 2].map((k) => s.share[0] * this.was[9 * i + k]! + s.share[1] * this.was[9 * i + 3 + k]! + s.share[2] * this.was[9 * i + 6 + k]! + s.off[k]!) as Vec3;
        if (d === 0) break;
      }
    }
    return this.before ? this.before.at(source, to) : to;
  }
}

/** The place in a triangle that lies nearest: as shares of its corners, just 1 on a corner, and how far off `q` is. */
function nearestIn(p: Float32Array, o: number, q: Vec3): { share: Vec3; off: Vec3 } {
  const at = (c: number): Vec3 => [p[o + 3 * c]!, p[o + 3 * c + 1]!, p[o + 3 * c + 2]!], [a, b, c] = [at(0), at(1), at(2)], less = (u: Vec3, v: Vec3): Vec3 => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], dot = (u: Vec3, v: Vec3): number => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const made = (u: number, v: number, w: number): { share: Vec3; off: Vec3 } => ({ share: [u, v, w], off: [0, 1, 2].map((k) => q[k]! - (u * a[k]! + v * b[k]! + w * c[k]!)) as Vec3 });
  const ab = less(b, a), ac = less(c, a), aq = less(q, a), d1 = dot(ab, aq), d2 = dot(ac, aq);
  if (d1 <= 0 && d2 <= 0) return made(1, 0, 0);
  const bq = less(q, b), d3 = dot(ab, bq), d4 = dot(ac, bq);
  if (d3 >= 0 && d4 <= d3) return made(0, 1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3 || 1); return made(1 - v, v, 0); }
  const cq = less(q, c), d5 = dot(ab, cq), d6 = dot(ac, cq);
  if (d6 >= 0 && d5 <= d6) return made(0, 0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6 || 1); return made(1 - w, 0, w); }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6 || 1); return made(0, 1 - w, w); }
  const all = va + vb + vc || 1, v = vb / all, w = vc / all;
  return made(1 - v - w, v, w);
}
