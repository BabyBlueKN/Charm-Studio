/**
 * The surface under the brushes. Its points move, and where a brush needs smaller triangles than there are, sides are halved: the shape stays as it
 * is then, to the last bit, and each piece keeps the `source` of its triangle. Every halving can be taken back, the last one first, and then all is as it
 * was, the order of the lists too: a stroke that is made again after others were undone has to come out the same.
 */
import type { Net } from './folds';
import type { TriMesh, Vec3 } from './types';

/** A side that was halved: the triangle and the corner where the side begins, and the same of the triangle across it, -1 when there is none. */
export type Halved = readonly [t: number, k: number, o: number, j: number];
interface Was { halved: Halved; /** Where the lists of the four points began and ended. */ lists: number[]; to: number; at: number }

const more = <A extends Float32Array | Uint32Array | Int32Array | Uint8Array>(a: A, need: number): A => {
  if (need <= a.length) return a;
  const b = new (a.constructor as new (n: number) => A)(Math.ceil(need * 1.15) + 4000);
  b.set(a);
  return b;
};
const NEXT = [1, 2, 0] as const;

export class BrushSkin {
  points: number;
  triangles: number;
  /** Where the points are, and where they would be if nothing had been brushed. */
  p: Float32Array;
  rest: Float32Array;
  x: Uint32Array;
  of: Int32Array;
  /** For each point: whether it is on a line, how long that is, and whether it is protected. */
  held: Uint8Array;
  long: Float32Array;
  kept: Uint8Array;
  /** The points beside each point, `to` from `first` to `last`, and the corners of the triangles there, `at` from `start` to `end`. */
  first: Uint32Array;
  last: Uint32Array;
  to: Uint32Array;
  start: Uint32Array;
  end: Uint32Array;
  at: Uint32Array;
  private toUsed: number;
  private atUsed: number;
  private readonly done: Was[] = [];
  /** Is told of each side that was halved, and of each that is whole again. */
  tell: ((halved: Halved, back: boolean) => void) | null = null;

  constructor(mesh: TriMesh & { source?: Int32Array }, net: Net, held: Uint8Array, long: Float32Array, kept: Uint8Array) {
    this.points = mesh.positions.length / 3;
    this.triangles = mesh.indices.length / 3;
    this.p = Float32Array.from(mesh.positions);
    this.rest = Float32Array.from(mesh.positions);
    this.x = Uint32Array.from(mesh.indices);
    this.of = mesh.source ? mesh.source.slice() : Int32Array.from({ length: this.triangles }, (_, t) => t);
    [this.held, this.long, this.kept] = [held.slice(), long.slice(), kept.slice()];
    [this.first, this.last, this.to] = [net.first.slice(0, this.points), net.first.slice(1, this.points + 1), net.to.slice()];
    [this.start, this.end, this.at] = [net.start.slice(0, this.points), net.start.slice(1, this.points + 1), net.at.slice()];
    this.toUsed = this.to.length;
    this.atUsed = this.at.length;
  }
  get halved(): number { return this.done.length; }
  halvedSince(from: number): Halved[] { return this.done.slice(from).map((d) => d.halved); }
  /** How long a side is, mm2: from this corner of the triangle to the next. */
  side2(t: number, k: number): number {
    const { p, x } = this, a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + NEXT[k]!]!;
    return (p[a]! - p[b]!) ** 2 + (p[a + 1]! - p[b + 1]!) ** 2 + (p[a + 2]! - p[b + 2]!) ** 2;
  }
  longest(t: number): number {
    const a = this.side2(t, 0), b = this.side2(t, 1), c = this.side2(t, 2);
    return a >= b && a >= c ? 0 : b >= c ? 1 : 2;
  }
  /** The corner across a side, -1 at an edge of the surface, -2 where more than two triangles meet. */
  private across(t: number, k: number): number {
    const { x, start, end, at } = this, a = x[3 * t + k]!, b = x[3 * t + NEXT[k]!]!;
    let found = -1, many = 0;
    for (let i = start[a]!; i < end[a]!; i++) { const u = (at[i]! / 3) | 0; if (x[3 * u] === b || x[3 * u + 1] === b || x[3 * u + 2] === b) many++; }
    for (let i = start[b]!; i < end[b]!; i++) { const c = at[i]!, u = (c / 3) | 0; if (u !== t && x[3 * u + NEXT[c % 3]!] === a) found = c; }
    return many > 2 || (many === 2 && found < 0) ? -2 : found;
  }
  /** Halves the longest side of a triangle; first those of the ones beside it that have a longer one still, so that none gets thinner and thinner. False when it cannot be. */
  halveLongest(t: number): boolean {
    for (let walk = 0; walk < 200; walk++) {
      const k = this.longest(t), c = this.across(t, k);
      if (c === -2) return false;
      if (c >= 0) {
        const o = (c / 3) | 0, j = this.longest(o);
        if (j !== c % 3 && this.side2(o, j) > this.side2(t, k) * (1 + 1e-9)) { t = o; continue; }
      }
      return this.halve([t, k, c < 0 ? -1 : (c / 3) | 0, c < 0 ? 0 : c % 3]);
    }
    return false;
  }
  halve(halved: Halved): boolean {
    const [t, k, o, j] = halved, two = o >= 0, n = two ? 2 : 1, m = this.points, one = this.triangles, other = one + 1;
    const a = this.x[3 * t + k]!, b = this.x[3 * t + NEXT[k]!]!, c = this.x[3 * t + NEXT[NEXT[k]!]!]!, d = two ? this.x[3 * o + NEXT[NEXT[j]!]!]! : -1;
    if (c === d) return false;
    this.p = more(this.p, 3 * m + 3); this.rest = more(this.rest, 3 * m + 3); this.x = more(this.x, 3 * (one + n)); this.of = more(this.of, one + n);
    this.held = more(this.held, m + 1); this.long = more(this.long, m + 1); this.kept = more(this.kept, m + 1);
    this.first = more(this.first, m + 1); this.last = more(this.last, m + 1); this.start = more(this.start, m + 1); this.end = more(this.end, m + 1);
    const { p, rest, x, first, last, start, end } = this;
    this.done.push({ halved, lists: [a, b, c, ...(two ? [d] : [])].flatMap((v) => [v, first[v]!, last[v]!, start[v]!, end[v]!]), to: this.toUsed, at: this.atUsed });
    for (let q = 0; q < 3; q++) { p[3 * m + q] = (p[3 * a + q]! + p[3 * b + q]!) / 2; rest[3 * m + q] = (rest[3 * a + q]! + rest[3 * b + q]!) / 2; }
    // Between two points of a line it is on that line, so that it has no gap.
    this.held[m] = this.held[a] && this.held[b] ? Math.max(this.held[a]!, this.held[b]!) : 0;
    this.long[m] = this.held[m] ? Math.max(this.long[a]!, this.long[b]!) : 0;
    this.kept[m] = this.kept[a]! & this.kept[b]!;
    const k1 = NEXT[k]!, k2 = NEXT[k1]!, j1 = NEXT[j]!, j2 = NEXT[j1]!;
    x[3 * t + k1] = m;
    x[3 * one + k] = m; x[3 * one + k1] = b; x[3 * one + k2] = c;
    this.of[one] = this.of[t]!;
    if (two) { x[3 * o + j1] = m; x[3 * other + j] = m; x[3 * other + j1] = a; x[3 * other + j2] = d; this.of[other] = this.of[o]!; }
    this.points++;
    this.triangles += n;
    this.beside(a, b, m); this.beside(b, a, m); this.beside(c, -1, m);
    this.corners(b, 3 * t + k1, 3 * one + k1); this.corners(c, -1, 3 * one + k2);
    if (two) { this.beside(d, -1, m); this.corners(a, 3 * o + j1, 3 * other + j1); this.corners(d, -1, 3 * other + j2); }
    this.to = more(this.to, this.toUsed + 4); this.at = more(this.at, this.atUsed + 4);
    this.first[m] = this.toUsed; for (const v of two ? [a, b, c, d] : [a, b, c]) this.to[this.toUsed++] = v; this.last[m] = this.toUsed;
    this.start[m] = this.atUsed; for (const v of two ? [3 * t + k1, 3 * one + k, 3 * o + j1, 3 * other + j] : [3 * t + k1, 3 * one + k]) this.at[this.atUsed++] = v; this.end[m] = this.atUsed;
    this.tell?.(halved, false);
    return true;
  }
  /** The list of the points beside a point, written anew with one of them changed, or, for -1, with one more. */
  private beside(v: number, was: number, now: number): void {
    const from = this.first[v]!, end = this.last[v]!;
    this.to = more(this.to, this.toUsed + end - from + 1);
    this.first[v] = this.toUsed;
    for (let i = from; i < end; i++) this.to[this.toUsed++] = this.to[i] === was ? now : this.to[i]!;
    if (was < 0) this.to[this.toUsed++] = now;
    this.last[v] = this.toUsed;
  }
  private corners(v: number, was: number, now: number): void {
    const from = this.start[v]!, end = this.end[v]!;
    this.at = more(this.at, this.atUsed + end - from + 1);
    this.start[v] = this.atUsed;
    for (let i = from; i < end; i++) this.at[this.atUsed++] = this.at[i] === was ? now : this.at[i]!;
    if (was < 0) this.at[this.atUsed++] = now;
    this.end[v] = this.atUsed;
  }
  /** Makes sides whole again until only so many are halved. Gives those that were, the first one first. */
  wholeAgain(left: number): Halved[] {
    const out: Halved[] = [];
    while (this.done.length > left) {
      const { halved, lists, to, at } = this.done.pop()!, [t, k, o, j] = halved, { x } = this;
      // The point where the other half ends goes back to where the first half ends.
      this.triangles -= o >= 0 ? 2 : 1;
      this.points--;
      x[3 * t + NEXT[k]!] = x[3 * this.triangles + NEXT[k]!]!;
      if (o >= 0) x[3 * o + NEXT[j]!] = x[3 * this.triangles + 3 + NEXT[j]!]!;
      for (let i = 0; i < lists.length; i += 5) { const v = lists[i]!; this.first[v] = lists[i + 1]!; this.last[v] = lists[i + 2]!; this.start[v] = lists[i + 3]!; this.end[v] = lists[i + 4]!; }
      this.toUsed = to;
      this.atUsed = at;
      this.tell?.(halved, true);
      out.push(halved);
    }
    return out.reverse();
  }
  at3(v: number): Vec3 { return [this.p[3 * v]!, this.p[3 * v + 1]!, this.p[3 * v + 2]!]; }
}
