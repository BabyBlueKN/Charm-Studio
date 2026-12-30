/** Which of several parts hang together. */
export class Groups {
  private readonly up = new Map<number, number>();
  constructor(readonly parts: readonly number[]) { for (const p of parts) this.up.set(p, p); }

  private top(p: number): number { let r = p; while (this.up.get(r)! !== r) r = this.up.get(r)!; this.up.set(p, r); return r; }
  join(a: number, b: number): void { this.up.set(this.top(b), this.top(a)); }
  same(a: number, b: number): boolean { return this.top(a) === this.top(b); }

  /** The parts whose skins are in one connected piece of a surface. `of`: the part a triangle comes from. */
  byPieces(indices: Uint32Array, of: (t: number) => number): void {
    let points = 0;
    for (const v of indices) points = Math.max(points, v + 1);
    const to = Int32Array.from({ length: points }, (_, v) => v), end = (v: number): number => { while (to[v] !== v) { to[v] = to[to[v]!]!; v = to[v]!; } return v; };
    for (let i = 0; i < indices.length; i += 3) { const a = end(indices[i]!); to[end(indices[i + 1]!)] = a; to[end(indices[i + 2]!)] = a; }
    const first = new Map<number, number>();
    for (let i = 0; i < indices.length; i += 3) {
      const piece = end(indices[i]!), part = of(i / 3), had = first.get(piece);
      if (!this.up.has(part)) continue;
      if (had === undefined) first.set(piece, part); else if (had !== part) this.join(had, part);
    }
  }

  /** Null when all hang together; otherwise the smallest group that does not, the last chosen one of several alike. */
  apart(): number[] | null {
    const all = new Map<number, number[]>();
    for (const p of this.parts) { const t = this.top(p), l = all.get(t); if (l) l.push(p); else all.set(t, [p]); }
    return all.size < 2 ? null : [...all.values()].reduce((a, b) => (b.length <= a.length ? b : a));
  }
}
