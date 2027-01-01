/**
 * Smooth undersides (`smooth_under`): tips and curved edges that hang out over nothing, such as a chin, the lower edge of a fringe or a curl, without support that has to come off. A face that goes into another part is never touched.
 * Read layer by layer as it is printed, from the plate up. What reaches out more than half a line over the layer below (`reach`) comes out rough, beyond a whole line in loops: seen on
 * a printed figure. Such a spot
 * - first WAITS: it begins up to `waitMm` higher, and by then the part beside it has mostly come near enough to hold it;
 * - what still hangs then gets a small RAMP: its own outline, slid sideways by at most `reach` a layer on the way down until it lies in the part. It stays on. It only goes where the
 *   part itself lies over it (`under`), so it is seen from below only.
 * Left as it is: a bridge, held on two sides across a short way; a flat underside (more than `flatMm2` at once, farther than `deepMm` from what holds it), which needs support or a better way to lie; the first `fromMm`; and
 * what no ramp reaches within `longMm`, which begins where it began (`left`).
 * Two shapes come of it: what is taken away, and after it the ramps, as the slicer takes only from what comes before. Tried on made-up shapes and read from sliced layers. NOT PRINTED.
 */
import earcut from 'earcut';
import { boundsOf, gridOf, sectionAt } from './hold';
import type { Mesh } from './writer';

type Shape = Pick<Mesh, 'positions' | 'indices'>;
export interface UndersideRules {
  /** The squares it is drawn in, and how far a layer may reach out over the one below: both in widths of a line. At most `mostCells` squares to a side: a larger part is left as it is. */
  cell: number; reach: number; mostCells: number;
  fromMm: number; waitMm: number; longMm: number;
  /** A ramp may slide by these shares of `reach` in each layer; 0 is straight down, and no longer than `postMm`. */
  slides: readonly number[]; turns: number; postMm: number;
  /** So much of a ramp has to land on the part, and so much of it to lie below the part itself, which is looked for so far up. */
  land: number; under: number; aheadMm: number;
  /** Goes so far into the part, and is wider than what it holds by so much, mm. */
  intoMm: number; roundMm: number;
  /** What no single ramp holds, such as a ring, gets one for each piece of this size. */
  pieceMm: number;
  /** Smaller than this it gets no ramp: it waits until the part is near. */
  leastMm2: number; flatMm2: number; deepMm: number;
  /** A bridge: so much of it has the part on both sides within so many mm. */
  spanMm: number; bridge: number;
}
export interface Underside { /** Taken away from the part: where it begins higher. */ cut: Shape | null; ramps: Shape | null; /** Places that got a ramp, the longest of them from top to bottom, and places that no ramp reaches. */ places: number; longestMm: number; left: number; cutMm3: number; rampMm3: number }

/** Flat pieces, one for each layer, of the squares that are set; their corners are cut and short steps left out, so that the outline runs smoothly and the file stays small. */
class Slabs {
  readonly positions: number[] = []; readonly indices: number[] = []; mm3 = 0;
  add(on: ReadonlySet<number>, w: number, x0: number, y0: number, c: number, z0: number, z1: number): void {
    // The outline goes through the middles of the edges between a square that is set and one that is not, with what is set on its left. Places in half squares.
    const next = new Map<number, number>(), W = 2 * w + 4, WAY = [[0, 0], [1, 0], [1, 1], [0, 1]] as const, seen = new Set<number>();
    for (const cell of on) for (const [dx, dy] of WAY) {
      const q = cell - dx - dy * w;
      if (seen.has(q)) continue;
      seen.add(q);
      const i = (cell % w) - dx, j = Math.floor(cell / w) - dy, here = WAY.map(([a, b]) => on.has(q + a + b * w)), mid = (k: number): number => (2 * j + WAY[k]![1] + WAY[(k + 1) % 4]![1]) * W + 2 * i + WAY[k]![0] + WAY[(k + 1) % 4]![0];
      for (let k = 0; k < 4; k++) {
        // Out over this edge, and back in over the nearest one that leads to a square that is set again.
        if (!here[k] || here[(k + 1) % 4]) continue;
        // Two that only meet at a corner stay two pieces.
        if (here[(k + 2) % 4] && !here[(k + 3) % 4]) { next.set(mid(k), mid((k + 3) % 4)); continue; }
        let e = k + 1;
        while (!here[(e + 1) % 4]) e++;
        next.set(mid(k), mid(e % 4));
      }
    }
    const lines: [number, number][][] = [];
    for (const first of next.keys()) {
      if (!next.has(first)) continue;
      const ring: [number, number][] = [];
      for (let k: number | undefined = first; k !== undefined && next.has(k);) { ring.push([k % W, Math.floor(k / W)]); const to: number = next.get(k)!; next.delete(k); k = to; }
      lines.push(ring);
    }
    // Two lines made smooth can touch where they lie close, and corners of two lines can lie in one row; the filling then leaves a gap.
    for (const [n, [ease, aside]] of TRIES.entries()) {
      const made = this.filled(lines.map((l) => eased(l, ease)).filter((l) => l.length > 2), aside);
      if (!made.whole && n + 1 < TRIES.length) continue;
      const from = this.positions.length / 3;
      for (const [x, y] of made.at) { const X = x0 + (x / 2 + 0.5) * c, Y = y0 + (y / 2 + 0.5) * c; this.positions.push(X, Y, z0, X, Y, z1); }
      for (const i of made.indices) this.indices.push(from + i);
      this.mm3 += (made.area / 4) * c * c * (z1 - z0);
      break;
    }
  }
  /** The caps and the sides; each place of a ring is a lower corner and, next to it, an upper one. `whole`: every corner is used in the caps, so that they meet the sides. */
  private filled(lines: readonly [number, number][][], aside: number): { at: [number, number][]; indices: number[]; area: number; whole: boolean } {
    const at: [number, number][] = [], indices: number[] = [], rings = lines.map((ring) => ({ at: ring, area: ring.reduce((sum, [x, y], a) => { const [u, v] = ring[(a + 1) % ring.length]!; return sum + (x * v - u * y) / 2; }, 0) }));
    let whole = true, area = 0;
    for (const outer of rings) {
      if (outer.area <= 0) continue;
      const holes = rings.filter((o) => o.area < 0 && around(outer.at, o.at[0]!) && !rings.some((m) => m !== outer && m.area > 0 && m.area < outer.area && around(m.at, o.at[0]!))), all = [outer, ...holes], flat = all.flatMap((o) => o.at), starts: number[] = [];
      let n = outer.at.length, from = at.length;
      for (const o of holes) { starts.push(n); n += o.at.length; }
      const caps = earcut(flat.flatMap(([x, y]) => [x + aside * Math.sin(13 * x + 78 * y), y + aside * Math.sin(39 * x + 11 * y)]), starts, 2);
      whole &&= caps.length === 3 * (flat.length + 2 * holes.length - 2);
      // All of them turn the same way, also one without an area, whose own way cannot be told.
      let turn = 0;
      for (let t = 0; t < caps.length; t += 3) { const [a, b, d] = [flat[caps[t]!]!, flat[caps[t + 1]!]!, flat[caps[t + 2]!]!]; turn += (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]); }
      for (let t = 0; t < caps.length; t += 3) {
        const a = caps[t]!, [e, f] = turn > 0 ? [caps[t + 1]!, caps[t + 2]!] : [caps[t + 2]!, caps[t + 1]!];
        indices.push(2 * (from + a) + 1, 2 * (from + e) + 1, 2 * (from + f) + 1, 2 * (from + a), 2 * (from + f), 2 * (from + e));
      }
      at.push(...flat);
      for (const o of all) { const m = o.at.length; for (let a = 0; a < m; a++) { const i = 2 * (from + a), j = 2 * (from + ((a + 1) % m)); indices.push(i, j, j + 1, i, j + 1, i + 1); } from += m; area += o.area; }
    }
    return { at, indices, area, whole };
  }
  get shape(): Shape | null { return this.indices.length ? { positions: Float64Array.from(this.positions), indices: Uint32Array.from(this.indices) } : null; }
}
/** Is this place inside the ring. */
function around(ring: readonly (readonly [number, number])[], [x, y]: readonly [number, number]): boolean {
  let inside = false;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) { const [u, v] = ring[a]!, [p, q] = ring[b]!; if (v > y !== q > y && x < ((p - u) * (y - v)) / (q - v) + u) inside = !inside; }
  return inside;
}
/** How smooth the line becomes, and how far its corners are moved out of a row while it is filled, only then; both in half squares. The first that leaves no gap counts. */
const TRIES = [[0.55, 0], [0.55, 1e-3], [0, 1e-3]] as const;
/** A closed line without the corners that are less than `ease` half squares beside the line between its neighbors. */
function eased(ring: readonly [number, number][], ease: number): [number, number][] {
  const far = ring.reduce((m, p, i) => (Math.hypot(p[0] - ring[0]![0], p[1] - ring[0]![1]) > Math.hypot(ring[m]![0] - ring[0]![0], ring[m]![1] - ring[0]![1]) ? i : m), 0), keep = new Set([0, far]), todo: [number, number][] = [[0, far], [far, ring.length]];
  while (todo.length) {
    const [a, b] = todo.pop()!, p = ring[a]!, q = ring[b % ring.length]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    let most = ease, at = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((ring[i]![0] - p[0]) * (q[1] - p[1]) - (ring[i]![1] - p[1]) * (q[0] - p[0])) / l; if (d > most) { most = d; at = i; } }
    if (at >= 0) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  // Nor one that lies on the line between its neighbors: the caps would leave it out, and the sides not.
  const out = ring.filter((_, i) => keep.has(i));
  for (let i = 0; i < out.length && out.length > 2;) { const [a, b, d] = [out.at(i - 1)!, out[i]!, out[(i + 1) % out.length]!]; if ((b[0] - a[0]) * (d[1] - b[1]) === (b[1] - a[1]) * (d[0] - b[0])) { out.splice(i, 1); i = Math.max(0, i - 1); } else i++; }
  return out;
}

/** Of each layer, the squares in and beside the faces that go into another part: nothing may be added or taken away there, or it would jam. */
function closedTo(all: readonly Hidden[], count: number, layerOf: (z: number) => number, x0: number, y0: number, c: number, w: number): (Set<number> | undefined)[] {
  const out: (Set<number> | undefined)[] = Array.from({ length: count });
  for (const { positions: p, indices: t, hidden } of all) for (let q = 0; hidden && q < t.length; q += 3) {
    if (!hidden[q / 3]) continue;
    const [a, b, d] = [0, 1, 2].map((j) => [0, 1, 2].map((e) => p[3 * t[q + j]! + e]!)) as [number[], number[], number[]], far = (u: number[], v: number[]): number => Math.hypot(u[0]! - v[0]!, u[1]! - v[1]!, u[2]! - v[2]!), m = Math.max(1, Math.ceil(Math.max(far(a, b), far(a, d), far(b, d)) / c));
    for (let i = 0; i <= m; i++) for (let j = 0; i + j <= m; j++) {
      const at = (e: number): number => a[e]! + ((b[e]! - a[e]!) * i + (d[e]! - a[e]!) * j) / m, x = Math.floor((at(0) - x0) / c), y = Math.floor((at(1) - y0) / c), k = layerOf(at(2));
      for (let e = Math.max(0, k - 1); e <= Math.min(count - 1, k + 1); e++) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) (out[e] ??= new Set()).add((y + v) * w + x + u);
    }
  }
  return out;
}
type Hidden = Shape & { /** 1 for each triangle of a face that goes into another part. */ hidden?: ArrayLike<number> };
/** Four squares at once. */
const fours = (a: Uint8Array): Uint32Array => new Uint32Array(a.buffer, a.byteOffset, a.length >> 2);

/** What to take away and what to add, or null where nothing hangs or the part is too large for it. `all`: the part as it lies; its lowest point is on the plate. */
export function undersideOf(all: readonly Hidden[], { lineMm, layerMm, firstMm }: { lineMm: number; layerMm: number; firstMm: number }, r: UndersideRules): Underside | null {
  const { lo, hi } = boundsOf(all), c = r.cell * lineMm, g = gridOf(lo, hi, 4 * c, c), { w, h } = g, n = w * h, high = hi[2]! - lo[2]!, count = Math.max(0, Math.ceil((high - firstMm) / layerMm - 1e-6)) + 1;
  if (!(Math.max(w, h) <= r.mostCells) || count < 3) return null;
  const top = (k: number): number => firstMm + k * layerMm, mid = (k: number): number => (k ? top(k) - layerMm / 2 : firstMm / 2);
  const cuts = all.map(({ positions: p, indices: t }) => {
    const at: number[][] = Array.from({ length: count }, () => []);
    for (let q = 0; q < t.length; q += 3) {
      const a = p[3 * t[q]! + 2]! - lo[2]!, b = p[3 * t[q + 1]! + 2]! - lo[2]!, d = p[3 * t[q + 2]! + 2]! - lo[2]!, zh = Math.max(a, b, d);
      for (let k = Math.max(0, Math.floor((Math.min(a, b, d) - firstMm) / layerMm)); k < count && mid(k) <= zh + 1e-6; k++) at[k]!.push(t[q]!, t[q + 1]!, t[q + 2]!);
    }
    return at;
  });
  const drawn = (k: number): Uint8Array => sectionAt(all.map((m, i) => ({ positions: m.positions, indices: cuts[i]![k]! })), lo[2]! + mid(k), g);
  const mm2 = c * c, R = Math.max(1, Math.round(r.reach / r.cell)), WAIT = Math.round(r.waitMm / layerMm), LONG = Math.max(1, Math.round(r.longMm / layerMm)), AHEAD = Math.max(1, Math.round(r.aheadMm / layerMm)), INTO = Math.max(1, Math.ceil(r.intoMm / layerMm)), POST = Math.round(r.postMm / layerMm), KEEP = LONG + INTO + 1, ROUND = Math.max(1, Math.round(r.roundMm / c)), DEEP = Math.round(r.deepMm / c), PIECE = Math.max(1, Math.round(r.pieceMm / c)), FROM = Math.max(1, Math.ceil((r.fromMm - firstMm) / layerMm));
  const CROSS = [1, -1, w, -w], ROUNDABOUT = [...CROSS, w + 1, w - 1, 1 - w, -w - 1], LINES = [1, w, w + 1, w - 1], SPAN = LINES.map((_, i) => Math.round(r.spanMm / (c * (i > 1 ? Math.SQRT2 : 1))));
  // The part as it is drawn, for the layers from here to `AHEAD` above; and what is laid in the end, for those a ramp can still reach.
  const part: Uint8Array[] = [], laid: Uint8Array[] = [], cut = new Slabs(), add = new Slabs();
  const take = (k: number): void => { if (k >= count) return; part[k] = drawn(k); };
  const shut = closedTo(all, count, (z) => (z - lo[2]! <= firstMm ? 0 : Math.ceil((z - lo[2]! - firstMm) / layerMm - 1e-9)), g.x0, g.y0, c, w);
  for (let k = 0; k <= Math.min(AHEAD, count - 1); k++) take(k);
  /** The layers in which something is other than drawn. */
  const other = new Set<number>();
  /** A layer that no ramp reaches any more: what differs from the drawing goes into the two shapes. */
  const finish = (k: number): void => {
    if (!other.has(k)) { delete part[k]; delete laid[k]; return; }
    const s = part[k]!, l = laid[k]!, less = new Set<number>(), more = new Set<number>();
    for (let i = 0; i < n; i++) if (s[i] !== l[i]) (s[i] ? less : more).add(i);
    const z1 = lo[2]! + top(k), z0 = k ? z1 - layerMm : lo[2]!, grown = (set: ReadonlySet<number>, by: number, ok: (i: number) => boolean): Set<number> => { const out = new Set(set); let edge = [...set]; for (let b = 0; b < by; b++) { const next: number[] = []; for (const i of edge) for (const d of ROUNDABOUT) if (!out.has(i + d) && ok(i + d)) { out.add(i + d); next.push(i + d); } edge = next; } return out; };
    // Past the edge of the part, so that no thin rest of it stays; and the ramps a little into it, so that they are one with it.
    if (less.size) cut.add(grown(less, 2, (i) => !l[i]), w, g.x0, g.y0, c, z0, z1);
    if (more.size) add.add(grown(more, 1, (i) => !!l[i]), w, g.x0, g.y0, c, z0, z1);
    delete part[k]; delete laid[k];
  };
  /** Takes away from these squares what lies within so many squares of the rest of the part. */
  const nearer = (of: Set<number>, s: Uint8Array, by: number): void => {
    for (let b = 0; b < by && of.size; b++) { const got: number[] = []; for (const i of of) for (const d of b % 2 ? ROUNDABOUT : CROSS) if (s[i + d] && !of.has(i + d)) { got.push(i); break; } if (!got.length) return; for (const i of got) of.delete(i); }
  };
  interface Slide { at: number; x: number; y: number; box: readonly [number, number, number, number] }
  type Box = Slide['box'];
  const GAP = Math.ceil(0.3 / c), beside = (a: Box, b: Box): boolean => a[0] <= b[1] + GAP && a[1] >= b[0] - GAP && a[2] <= b[3] + GAP && a[3] >= b[2] - GAP;
  let leftAt: Pick<Slide, 'at' | 'box'>[] = [];
  let recent: Slide[] = [], places = 0, left = 0, longest = 0, old: number[] = [];
  const age = new Uint8Array(n);
  const ways: [number, number, number][] = r.slides.flatMap((s): [number, number, number][] => (s ? Array.from({ length: r.turns }, (_, i): [number, number, number] => { const a = (2 * Math.PI * i) / r.turns, by = (s * r.reach) / r.cell; return [by * Math.cos(a), by * Math.sin(a), LONG]; }) : [[0, 0, POST]]));
  laid[0] = part[0]!.slice();
  for (let k = 1; k < count; k++) {
    take(k + AHEAD);
    const s = part[k]!, now = s.slice(), below = laid[k - 1]!;
    laid[k] = now;
    /** What the part covers from this layer up; only worked out where a ramp is looked for. */
    let roof: Uint8Array | null = null;
    const covered = (): Uint8Array => {
      const o = s.slice(), fo = fours(o);
      for (let a = k + 1; a <= Math.min(k + AHEAD, count - 1); a++) { const q = part[a]!, fq = fours(q); for (let i = 0; i < fo.length; i++) fo[i]! |= fq[i]!; for (let i = 4 * fo.length; i < n; i++) o[i]! |= q[i]!; }
      return o;
    };
    if (k >= FROM) {
      // Held: on the layer below, or within reach of that in the part itself. A piece that only comes near another is as loose as one in the free air.
      const loose = new Set<number>();
      const fs = fours(s), fb = fours(below);
      for (let f = 0; f < fs.length; f++) if (fs[f]! & ~fb[f]!) for (let i = 4 * f; i < 4 * f + 4; i++) if (s[i] && !below[i]) loose.add(i);
      for (let i = 4 * fs.length; i < n; i++) if (s[i] && !below[i]) loose.add(i);
      nearer(loose, s, R);
      const next = new Uint8Array(n), nextOld: number[] = [], free = new Set(loose), fresh: Slide[] = [];
      for (const first of loose) {
        if (!free.has(first)) continue;
        const piece = [first]; free.delete(first);
        for (let a = 0; a < piece.length; a++) for (const d of ROUNDABOUT) if (free.has(piece[a]! + d)) { free.delete(piece[a]! + d); piece.push(piece[a]! + d); }
        const started = !piece.some((i) => age[i]);
        if (started && piece.some((i) => shut[k]?.has(i))) continue;
        // A narrow ring round a neck may be large and is no flat underside.
        if (started && piece.length * mm2 > r.flatMm2) { const deep = new Set(piece); nearer(deep, s, DEEP); if (deep.size * mm2 > r.flatMm2) continue; }
        // A bridge: along one of four ways nearly every square of it has the part on both sides, and not far.
        const hits = (i: number, d: number, far: number): boolean => { for (let q = 1, j = i + d; q <= far && s[j]; q++, j += d) if (!loose.has(j)) return true; return false; };
        if (started && LINES.some((d, e) => { let both = 0; for (const i of piece) if (hits(i, d, SPAN[e]!) && hits(i, -d, SPAN[e]!)) both++; return both >= r.bridge * piece.length; })) continue;
        other.add(k);
        const waited: number[] = [];
        for (const i of piece) { const a = Math.min(255, age[i]! + 1); next[i] = a; nextOld.push(i); now[i] = 0; if (a > WAIT) waited.push(i); }
        if (waited.length * mm2 < r.leastMm2) continue;
        roof ??= covered();
        /** What has waited long enough, a little wider, within the part, and the shortest ramp for it. */
        const sought = (from: readonly number[]) => {
          const held = new Set(from); let edge = from;
          for (let b = 0; b < ROUND; b++) { const more: number[] = []; for (const i of edge) for (const d of ROUNDABOUT) if (s[i + d] && !held.has(i + d)) { held.add(i + d); more.push(i + d); } edge = more; }
          const cells = [...held]; let X0 = w, X1 = 0, Y0 = h, Y1 = 0;
          for (const i of cells) { const x = i % w, y = (i - x) / w; X0 = Math.min(X0, x); X1 = Math.max(X1, x); Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); }
          const box = [X0, X1, Y0, Y1] as const, inside = (mx: number, my: number): boolean => X0 + mx >= 2 && X1 + mx < w - 2 && Y0 + my >= 2 && Y1 + my < h - 2, near = recent.filter((q) => beside(q.box, box));
          let best: { cost: number; x: number; y: number; j: number } | null = null;
          for (const [x, y, far] of ways) {
            // A ramp beside one that goes the same way is one with it.
            const share = near.some((q) => Math.abs(q.x - x) + Math.abs(q.y - y) < 0.4) ? 0.6 : 1;
            for (let j = 1; j <= Math.min(far, k - 1); j++) {
              if (best && j * share >= best.cost) break;
              const mx = Math.round(x * j), my = Math.round(y * j);
              if (!inside(mx, my)) break;
              const on = laid[k - j]!, no = shut[k - j], by = mx + my * w; let hit = 0, over = 0, free = true;
              for (const i of cells) { if (no?.has(i + by)) { free = false; break; } if (on[i + by]) { hit++; over++; } else if (roof![i + by]) over++; }
              if (!free || over < r.under * cells.length) break;
              if (hit >= r.land * cells.length) { best = { cost: j * share, x, y, j }; break; }
            }
          }
          return { cells, box, near, inside, best };
        };
        const lay = ({ cells, box, near, inside, best }: ReturnType<typeof sought>): void => {
          const { x, y, j: long } = best!;
          if (!near.length) places++;
          longest = Math.max(longest, long);
          fresh.push({ at: k, x, y, box });
          for (const i of cells) { now[i] = 1; next[i] = 0; }
          for (let j = 1; j <= Math.min(long + INTO, k - 1); j++) { const mx = Math.round(x * j), my = Math.round(y * j); if (!inside(mx, my)) break; const to = laid[k - j]!; other.add(k - j); for (const i of cells) if (j <= long || part[k - j]![i + mx + my * w]) to[i + mx + my * w] = 1; }
        };
        /** No ramp reaches: it begins where it began. */
        const leave = ({ cells, box }: ReturnType<typeof sought>, all: readonly number[]): void => {
          if (!leftAt.some((q) => beside(q.box, box))) left++;
          leftAt.push({ at: k, box });
          for (const i of all) { now[i] = 1; next[i] = 0; }
          let here = cells;
          for (let j = 1; j <= WAIT && laid[k - j] && here.length; j++) { const was = part[k - j]!, to = laid[k - j]!, out: number[] = []; for (const i of here) if (was[i]) { to[i] = 1; out.push(i); } here = out; }
        };
        const whole = sought(waited);
        if (whole.best) { lay(whole); continue; }
        // A ring round a neck has no one way to go: piece by piece then, each its own.
        const pieces = new Map<number, number[]>();
        for (const i of waited) { const x = i % w, at = Math.floor((i - x) / w / PIECE) * w + Math.floor(x / PIECE), had = pieces.get(at); if (had) had.push(i); else pieces.set(at, [i]); }
        if (pieces.size < 2) { leave(whole, piece); continue; }
        for (const own of pieces.values()) { const q = sought(own); if (q.best) lay(q); else leave(q, q.cells); }
      }
      for (const i of old) age[i] = 0;
      for (const i of nextOld) age[i] = next[i]!;
      old = nextOld;
      recent = [...fresh, ...recent.filter((q) => k - q.at < 8)];
      leftAt = leftAt.filter((q) => k - q.at < 8);
    }
    if (k >= KEEP) finish(k - KEEP);
  }
  for (let k = Math.max(0, count - KEEP); k < count; k++) if (laid[k]) finish(k);
  return cut.shape || add.shape || left ? { cut: cut.shape, ramps: add.shape, places, longestMm: longest * layerMm, left, cutMm3: cut.mm3, rampMm3: add.mm3 } : null;
}
