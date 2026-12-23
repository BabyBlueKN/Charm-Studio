/**
 * The smallest cut: places joined to each other, some tied to the inside and some to the outside, are parted into two sides so that the
 * joins and ties cut through cost the least together. That is how an edge finds the crease it belongs in (`snapEdge`), a limb the end of
 * its colour (`limbAtColour`) and two points the border between them (`pickPart`).
 *
 * Worked out as a flow from inside to outside. Both sides grow like trees until they meet; what flows there fills a join or a tie, and
 * the branch behind it looks for another hold (Boykov and Kolmogorov, 2004). Nearly every place here has a tie of its own, so most ways
 * are a few steps long, and nothing is gone through again in rounds as with ways ordered by length.
 */

/** What is left of a join below this counts as nothing. */
const LEAST = 1e-7;
const FREE = -1, ROOT = -2, LOST = -3;

export class SmallestCut {
  /** Joins in pairs, there and back: join a's other direction is a ^ 1. */
  private readonly to: Int32Array;
  private readonly room: Float64Array;
  private readonly next: Int32Array;
  private readonly first: Int32Array;
  /** What still ties a place to the inside, or below 0 to the outside. */
  private readonly hold: Float64Array;
  private used = 0;

  /** For so many places and at most so many joins. */
  constructor(private readonly count: number, joins: number) {
    this.to = new Int32Array(2 * joins);
    this.room = new Float64Array(2 * joins);
    this.next = new Int32Array(2 * joins);
    this.first = new Int32Array(count).fill(-1);
    this.hold = new Float64Array(count);
  }

  /** What it costs when a place ends up outside, and when it ends up inside. Adds to what it had. */
  tie(i: number, outside: number, inside: number): void {
    this.hold[i]! += outside - inside;
  }

  /** What it costs when `a` is inside and `b` outside, and the other way round. */
  join(a: number, b: number, cost: number, back: number): void {
    for (const [i, o, c] of [[a, b, cost], [b, a, back]] as const) {
      this.to[this.used] = o;
      this.room[this.used] = c;
      this.next[this.used] = this.first[i]!;
      this.first[i] = this.used++;
    }
  }

  /** 1 for each place on the inside. Of several cuts that cost the same, the one with the least inside. Once only: it uses up the joins. */
  run(): Uint8Array {
    const { count, to, room, next, first, hold } = this, up = new Int32Array(count).fill(FREE), outer = new Uint8Array(count), age = new Int32Array(count), deep = new Int32Array(count);
    // Places at the rim of their tree, each once: they still have to look around.
    const line = new Int32Array(count + 1), waits = new Uint8Array(count);
    let head = 0, tail = 0, time = 0, now = -1;
    const look = (i: number): void => { if (waits[i]) return; waits[i] = 1; line[tail] = i; tail = tail === count ? 0 : tail + 1; };
    for (let i = 0; i < count; i++) if (Math.abs(hold[i]!) > LEAST) { up[i] = ROOT; outer[i] = hold[i]! < 0 ? 1 : 0; deep[i] = 1; look(i); }
    const lost: number[] = [];
    for (;;) {
      if (now < 0 || up[now] === FREE) {
        now = -1;
        while (head !== tail && now < 0) { const i = line[head]!; head = head === count ? 0 : head + 1; waits[i] = 0; if (up[i] !== FREE) now = i; }
        if (now < 0) break;
      }
      // It takes in the free places around it, until it meets the other side.
      const i = now, out = outer[i]!;
      let meet = -1;
      for (let a = first[i]!; a >= 0; a = next[a]!) {
        if (room[out ? a ^ 1 : a]! <= LEAST) continue;
        const o = to[a]!;
        if (up[o] !== FREE) {
          if (outer[o] !== out) { meet = out ? a ^ 1 : a; break; }
          if (age[o]! > age[i]! || deep[o]! <= deep[i]!) continue;
          // A shorter way to a root.
        } else { outer[o] = out; look(o); }
        up[o] = a ^ 1;
        age[o] = age[i]!;
        deep[o] = deep[i]! + 1;
      }
      time++;
      if (meet < 0) { now = -1; continue; }
      // From the root on the inside over the join where they met to the root on the outside: as much as goes through.
      let most = room[meet]!, r = to[meet ^ 1]!, s = to[meet]!;
      for (; up[r]! >= 0; r = to[up[r]!]!) most = Math.min(most, room[up[r]! ^ 1]!);
      for (; up[s]! >= 0; s = to[up[s]!]!) most = Math.min(most, room[up[s]!]!);
      most = Math.min(most, hold[r]!, -hold[s]!);
      room[meet]! -= most;
      room[meet ^ 1]! += most;
      for (let q = to[meet ^ 1]!; q !== r; ) { const a = up[q]!; room[a]! += most; room[a ^ 1]! -= most; if (room[a ^ 1]! <= LEAST) { up[q] = LOST; lost.push(q); } q = to[a]!; }
      for (let q = to[meet]!; q !== s; ) { const a = up[q]!; room[a ^ 1]! += most; room[a]! -= most; if (room[a]! <= LEAST) { up[q] = LOST; lost.push(q); } q = to[a]!; }
      hold[r]! -= most;
      hold[s]! += most;
      if (hold[r]! <= LEAST) { up[r] = LOST; lost.push(r); }
      if (hold[s]! >= -LEAST) { up[s] = LOST; lost.push(s); }
      // What lost its hold looks for another in its own tree, the nearest to a root; without one it is free, and what hung on it is lost too.
      while (lost.length) {
        const q = lost.pop()!, side = outer[q]!;
        let best = -1, least = Infinity;
        for (let a = first[q]!; a >= 0; a = next[a]!) {
          let o = to[a]!;
          if (room[side ? a : a ^ 1]! <= LEAST || up[o] === FREE || outer[o] !== side) continue;
          let d = 0;
          for (;;) {
            if (age[o] === time) { d += deep[o]!; break; }
            const u = up[o]!;
            d++;
            if (u === ROOT) { age[o] = time; deep[o] = 1; break; }
            if (u === LOST) { d = Infinity; break; }
            o = to[u]!;
          }
          if (d === Infinity) continue;
          if (d < least) { least = d; best = a; }
          for (o = to[a]!; age[o] !== time; o = to[up[o]!]!) { age[o] = time; deep[o] = d--; }
        }
        if (best >= 0) { up[q] = best; age[q] = time; deep[q] = least + 1; continue; }
        up[q] = FREE;
        for (let a = first[q]!; a >= 0; a = next[a]!) {
          const o = to[a]!;
          if (up[o] === FREE || outer[o] !== side) continue;
          if (room[side ? a : a ^ 1]! > LEAST) look(o);
          if (up[o]! >= 0 && to[up[o]!] === q) { up[o] = LOST; lost.push(o); }
        }
      }
    }
    // The inside is what can still be reached from its ties.
    const mine = new Uint8Array(count), todo = new Int32Array(count);
    let end = 0;
    for (let i = 0; i < count; i++) if (hold[i]! > LEAST) { mine[i] = 1; todo[end++] = i; }
    for (let i = 0; i < end; i++) for (let a = first[todo[i]!]!; a >= 0; a = next[a]!) if (room[a]! > LEAST && !mine[to[a]!]) { mine[to[a]!] = 1; todo[end++] = to[a]!; }
    return mine;
  }
}
