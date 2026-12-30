type Point = readonly number[];

/** Finds the nearest of many points. Halved over and over along its longest side, so that most of them are never looked at. */
export class PointTree {
  private readonly order: Int32Array;
  constructor(private readonly points: readonly Point[]) {
    this.order = Int32Array.from(points, (_, i) => i);
    this.sort(0, points.length);
  }
  private widest(from: number, to: number): number {
    let axis = 0, most = -1;
    for (let k = 0; k < 3; k++) {
      let lo = Infinity, hi = -Infinity;
      for (let i = from; i < to; i++) { const v = this.points[this.order[i]!]![k]!; if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo > most) [axis, most] = [k, hi - lo];
    }
    return axis;
  }
  private readonly axes = new Map<number, number>();
  private sort(from: number, to: number): void {
    if (to - from <= LEAF) return;
    const k = this.widest(from, to), half = (from + to) >> 1;
    this.order.subarray(from, to).sort((a, b) => this.points[a]![k]! - this.points[b]![k]!);
    this.axes.set(half, k);
    this.sort(from, half);
    this.sort(half + 1, to);
  }
  /**
   * The place in the list of the point nearest to `at`: of points equally far the first of them. `known`: one looked at already and how far it is; it stays
   * unless another is nearer.
   */
  nearest(at: Point, known: readonly [number, number] = [-1, Infinity]): number {
    let [best, least] = known;
    const look = (i: number): void => {
      const p = this.points[i]!, d = Math.hypot(p[0]! - at[0]!, p[1]! - at[1]!, p[2]! - at[2]!);
      if (d < least || (d === least && best !== known[0] && i < best)) [best, least] = [i, d];
    };
    const go = (from: number, to: number): void => {
      if (to - from <= LEAF) { for (let i = from; i < to; i++) look(this.order[i]!); return; }
      const half = (from + to) >> 1, k = this.axes.get(half)!, mid = this.order[half]!, by = at[k]! - this.points[mid]![k]!;
      if (by < 0) go(from, half); else go(half + 1, to);
      // A hair more, for rounding: one that is equally far has to be seen as well.
      if (Math.abs(by) > least * (1 + 1e-9)) return;
      look(mid);
      if (by < 0) go(half + 1, to); else go(from, half);
    };
    go(0, this.order.length);
    return best;
  }
}
const LEAF = 8;
