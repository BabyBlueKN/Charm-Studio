/**
 * A number for each pair of whole numbers, such as an edge from one point to another. A `Map` with one large number for both (`a * n + b`)
 * gives the same answers, but was the slowest of our own steps in a cut of a large figure; this took about half as long (2026-12-29).
 */
export class Pairs {
  private size: number;
  private used = 0;
  private a: Int32Array;
  private b: Int32Array;
  private v: Int32Array;
  /** `many`: about so many pairs are expected. */
  constructor(many = 16) {
    for (this.size = 32; this.size < 2 * many;) this.size *= 2;
    [this.a, this.b, this.v] = [new Int32Array(this.size).fill(-1), new Int32Array(this.size), new Int32Array(this.size)];
  }
  /** Where a pair is, or the free place it would take. */
  private at(a: number, b: number): number {
    const last = this.size - 1;
    let h = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x45d9f3b);
    for (h = (h ^ (h >>> 13)) & last; this.a[h] !== -1 && (this.a[h] !== a || this.b[h] !== b);) h = (h + 1) & last;
    return h;
  }
  /** Both are 0 or more. -1 when there is no number for them. */
  get(a: number, b: number): number {
    const h = this.at(a, b);
    return this.a[h] === -1 ? -1 : this.v[h]!;
  }
  /** `v`: 0 or more; -1 takes the number away again. */
  set(a: number, b: number, v: number): void {
    let h = this.at(a, b);
    if (this.a[h] === -1) {
      if (2 * ++this.used > this.size) {
        const { a: as, b: bs, v: vs } = this;
        [this.a, this.b, this.v] = [new Int32Array(this.size *= 2).fill(-1), new Int32Array(this.size), new Int32Array(this.size)];
        for (let i = 0; i < as.length; i++) if (as[i] !== -1) { const to = this.at(as[i]!, bs[i]!); [this.a[to], this.b[to], this.v[to]] = [as[i]!, bs[i]!, vs[i]!]; }
        h = this.at(a, b);
      }
      [this.a[h], this.b[h]] = [a, b];
    }
    this.v[h] = v;
  }
}
