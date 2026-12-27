/**
 * Which points and triangles of the picture of a model belong to which of the model, while it is brushed and its triangles are divided under the
 * brush. The picture has more points than the model: one for each colour that meets there. Used by `sculptDesk.ts`, in the worker.
 */
import type { BrushSkin, Halved, PartPicture } from '@charm-studio/mesh';

const NEXT = [1, 2, 0] as const;
/** A picture with room for as many halved sides as there can be, so that the page never has to copy it while it is brushed. */
export function withRoom(shape: PartPicture, halvings: number): PartPicture & { used: { points: number; triangles: number } } {
  // A side between two colours has a point of the picture for each, and two triangles beside it.
  const points = shape.positions.length / 3, n = points + 2 * halvings, larger = <A extends Float32Array | Uint8Array | Uint32Array>(a: A, length: number): A => { const b = new (a.constructor as new (n: number) => A)(length); b.set(a); return b; };
  const positions = larger(shape.positions, 3 * n);
  // Those not in use lie on the first one, so that the part does not look larger than it is.
  if (points) for (let i = 3 * points; i < positions.length; i++) positions[i] = positions[i % 3]!;
  return { ...shape, positions, normals: larger(shape.normals, 3 * n), indices: larger(shape.indices, shape.indices.length + 6 * halvings), ...(shape.colours && { colours: larger(shape.colours, 3 * n) }), ...(shape.uv && { uv: larger(shape.uv, 2 * n) }), used: { points, triangles: shape.indices.length / 3 } };
}
export class LivePicture {
  /** For each corner of the triangles of the model the point of the picture, and for each triangle the one of the picture, -1 for a face of a cut. */
  private corner: Int32Array;
  private drawn: Int32Array;
  private points: number;
  private triangles = 0;
  /** A colour, or a place in the picture of the surface, for each point. */
  private readonly by: { name: 'colours' | 'uv'; w: number; values: Float32Array } | null;
  /** How many points there were before each side was halved. */
  private readonly had: number[] = [];
  private readonly touched = new Set<number>();

  constructor(private readonly skin: BrushSkin, shape: PartPicture) {
    this.corner = new Int32Array(3 * skin.triangles).fill(-1);
    this.drawn = new Int32Array(skin.triangles).fill(-1);
    // Corner after corner the picture has the triangles of the model, but without faces of a cut.
    for (let t = 0; t < skin.triangles; t++) if (skin.of[t] !== -1) { for (let k = 0; k < 3; k++) this.corner[3 * t + k] = shape.indices[3 * this.triangles + k]!; this.drawn[t] = this.triangles++; }
    this.points = shape.positions.length / 3;
    this.by = shape.uv ? { name: 'uv', w: 2, values: shape.uv.slice() } : shape.colours ? { name: 'colours', w: 3, values: Float32Array.from(shape.colours) } : null;
  }
  get used(): { points: number; triangles: number } { return { points: this.points, triangles: this.triangles }; }

  halved([t, k, o, j]: Halved, back: boolean): void {
    const n = o >= 0 ? 2 : 1, one = this.skin.triangles - (back ? 0 : n);
    this.touched.add(t);
    if (o >= 0) this.touched.add(o);
    if (back) {
      this.points = this.had.pop()!;
      this.corner[3 * t + NEXT[k]!] = this.corner[3 * one + NEXT[k]!]!;
      if (o >= 0) this.corner[3 * o + NEXT[j]!] = this.corner[3 * one + 3 + NEXT[j]!]!;
      for (let i = 0; i < n; i++) { if (this.drawn[one + i]! >= 0) this.triangles--; this.touched.delete(one + i); }
      return;
    }
    if (3 * (one + n) > this.corner.length) {
      const more = Math.ceil(1.15 * (one + n)) + 4000, corner = new Int32Array(3 * more), drawn = new Int32Array(more);
      corner.set(this.corner);
      drawn.set(this.drawn);
      [this.corner, this.drawn] = [corner, drawn];
    }
    this.had.push(this.points);
    const { corner } = this, a = corner[3 * t + k]!, b = corner[3 * t + NEXT[k]!]!, m = this.between(a, b);
    if (o >= 0) { const c = corner[3 * o + j]!, d = corner[3 * o + NEXT[j]!]!; this.divided(o, j, one + 1, c === b && d === a ? m : this.between(c, d)); }
    this.divided(t, k, one, m);
    // In the order of the triangles, so that the last ones are the last to go.
    for (let i = 0; i < n; i++) { this.drawn[one + i] = this.drawn[i ? o : t]! < 0 ? -1 : this.triangles++; this.touched.add(one + i); }
  }
  private divided(t: number, k: number, other: number, m: number): void {
    const { corner } = this, k1 = NEXT[k]!, k2 = NEXT[k1]!;
    corner[3 * other + k] = m;
    corner[3 * other + k1] = corner[3 * t + k1]!;
    corner[3 * other + k2] = corner[3 * t + k2]!;
    corner[3 * t + k1] = m;
  }
  private between(a: number, b: number): number {
    if (a < 0 || b < 0) return -1;
    const { by } = this, m = this.points++;
    if (by) {
      if (by.w * (m + 1) > by.values.length) { const more = new Float32Array(Math.ceil(1.15 * by.w * (m + 1)) + 12000); more.set(by.values); by.values = more; }
      for (let k = 0; k < by.w; k++) by.values[by.w * m + k] = (by.values[by.w * a + k]! + by.values[by.w * b + k]!) / 2;
    }
    return m;
  }
  /** The points of the picture at a point of the model. */
  of(v: number): Set<number> {
    const { start, end, at } = this.skin, out = new Set<number>();
    for (let j = start[v]!; j < end[v]!; j++) { const q = this.corner[at[j]!]!; if (q >= 0) out.add(q); }
    return out;
  }
  /** The triangles that were changed since this was last asked: of the model, and of the picture with their corners, in order. */
  changed(): { tris: number[]; drawn: Uint32Array; corners: Uint32Array } {
    const tris = [...this.touched].filter((t) => t < this.skin.triangles), seen = tris.filter((t) => this.drawn[t]! >= 0).sort((a, b) => this.drawn[a]! - this.drawn[b]!);
    this.touched.clear();
    return { tris, drawn: Uint32Array.from(seen, (t) => this.drawn[t]!), corners: Uint32Array.from(seen.flatMap((t) => [this.corner[3 * t]!, this.corner[3 * t + 1]!, this.corner[3 * t + 2]!])) };
  }
  pointsAt(tris: readonly number[]): Set<number> {
    const { x } = this.skin, out = new Set<number>();
    for (const t of tris) for (let k = 0; k < 3; k++) out.add(x[3 * t + k]!);
    return out;
  }
  /** The colours of these points, or their places in the picture of the surface. */
  look(at: Uint32Array): { colours?: Uint8Array; uv?: Float32Array } {
    const { by } = this;
    if (!by) return {};
    const out = by.name === 'uv' ? new Float32Array(2 * at.length) : new Uint8Array(3 * at.length);
    at.forEach((v, i) => { for (let k = 0; k < by.w; k++) out[by.w * i + k] = by.name === 'uv' ? by.values[by.w * v + k]! : Math.round(by.values[by.w * v + k]!); });
    return { [by.name]: out };
  }
  /** A 1 for each point of the picture whose point of the model has one; null when none has. */
  kept(points: Uint8Array): Uint8Array | null {
    const out = new Uint8Array(this.points), { x, triangles } = this.skin;
    let some = false;
    for (let c = 0; c < 3 * triangles; c++) if (points[x[c]!] && this.corner[c]! >= 0) { out[this.corner[c]!] = 1; some = true; }
    return some ? out : null;
  }
}
