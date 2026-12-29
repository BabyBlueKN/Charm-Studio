/**
 * The parts of a figure by its shape together with its colours (owner, 2026-12-27). The areas of colour (`colourParts`) are taken apart where the
 * shape folds in and something stands out behind the fold, an arm from a bodice, and all pieces are then joined again step by step, the pair that
 * a person would tell apart least first. That order is kept: any number of parts is read off it at once.
 *
 * Published methods, written anew from their descriptions:
 * - a figure is told apart into parts along its concave folds (Hoffman and Richards, "Parts of recognition", 1984), and a part stands out more
 *   the deeper the fold and the more skin it has for the length of its line (Hoffman and Singh, "Salience of visual parts", 1997);
 * - how thick the body is under each place, by rays into it (Shapira, Shamir and Cohen-Or, "Consistent mesh partitioning and skeletonisation
 *   using the shape diameter function", 2008);
 * - a light copy of patches, joined from the bottom up in a kept order (Attene, Falcidieno and Spagnuolo, "Hierarchical mesh segmentation based
 *   on fitting primitives", 2006; Garland, Willmott and Heckbert, "Hierarchical face clustering on polygonal surfaces", 2001).
 *
 * The light copy is not a thinned mesh: it is some thousand patches of whole triangles of the model that do not reach over a fold or a border of
 * colour. So every line between two parts lies on the full model already.
 */
import { SmallestCut } from './minCut';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

/** Lengths are for a figure 150 mm tall and grow with it. */
export interface ShapeSizes {
  /** About so many patches make the light copy. */
  patches: number;
  /** Crossing a fold costs a patch this many times its way. */
  foldCost: number;
  /** Rays into the body from each patch, and how far they lean from straight in, degrees. */
  rays: number;
  raysDeg: number;
  /** Two patches that turn toward each other by this many degrees meet in a full fold; from the first on it counts. */
  bend: readonly [number, number];
  /** How much a change of thickness counts beside a fold: one side so many times as thick as the other is as good as a full fold. */
  thickTimes: number;
  /** A piece stands out fully with so many times the skin of a flat patch that has as long a line round it. */
  standsOut: number;
  /**
   * How far a piece closes round itself: 0 for a flat patch, near 1 for an arm, whose skin looks every way. Below the first a piece is a strip of the
   * skin of the other, a pleat or a strand of hair; from the second on it is a thing.
   */
  closes: readonly [number, number];
  /** Below this skin, mm2, a piece counts less and less. */
  fullMm2: number;
  /** No piece is smaller than this, mm2. */
  leastMm2: number;
  /** Cuts are looked for down to this, 0 to 1, and no more than so many. */
  least: number;
  most: number;
  /** The same thing on the other side of the figure is within this of its mirror image, mm, and not more than so many times as large. It comes off too when it is at least this share as sure. */
  twinMm: number;
  twinTimes: number;
  twinShare: number;
  /** Two pieces are one thing when they are less than this share as far apart from each other as each of them is from a third. */
  oneShare: number;
  /** A line may move so far into the fold beside it, mm, where it costs this much less. */
  seamMm: number;
  seamFold: number;
}

/** Joined patches and what lies between them. */
interface Side { long: number; fold: number }
/** The light copy: patches of whole triangles, and the tree they were joined by (`up`: the patch each one went into, -1 for the last of a part). */
interface Light { patch: Int32Array; part: Int32Array; mm2: Float64Array; /** The patch's triangles added up as vectors, twice the area. */ look: Float64Array; at: Float64Array; thick: Float32Array; sides: Map<number, Side>[]; up: Int32Array }

class Heap {
  private readonly key: number[] = [];
  private readonly item: number[] = [];
  get size(): number { return this.key.length; }
  add(k: number, v: number): void {
    let i = this.key.length;
    this.key.push(k); this.item.push(v);
    while (i) { const up = (i - 1) >> 1; if (this.key[up]! <= k) break; this.key[i] = this.key[up]!; this.item[i] = this.item[up]!; i = up; }
    this.key[i] = k; this.item[i] = v;
  }
  take(): [number, number] {
    const out: [number, number] = [this.key[0]!, this.item[0]!], k = this.key.pop()!, v = this.item.pop()!, n = this.key.length;
    let i = 0;
    if (n) {
      for (;;) { let d = 2 * i + 1; if (d >= n) break; if (d + 1 < n && this.key[d + 1]! < this.key[d]!) d++; if (this.key[d]! >= k) break; this.key[i] = this.key[d]!; this.item[i] = this.item[d]!; i = d; }
      this.key[i] = k; this.item[i] = v;
    }
    return out;
  }
}

/** The patches of a figure, joined within each part of colour. `groove`: from `grooveDepths`. */
function lightCopy(mesh: TriMesh, near: Int32Array, groove: Float32Array, of: Int32Array, sizes: ShapeSizes): Light {
  const { positions: p, indices: x } = mesh, n = x.length / 3, area = new Float32Array(n), mid = new Float32Array(3 * n), normal = new Float32Array(3 * n);
  let all = 0, lo = Infinity, hi = -Infinity;
  for (let i = 2; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); }
  for (let t = 0; t < n; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    // Twice the area, as long as it is: patches add them up.
    normal[3 * t] = uy * vz - uz * vy; normal[3 * t + 1] = uz * vx - ux * vz; normal[3 * t + 2] = ux * vy - uy * vx;
    area[t] = Math.hypot(normal[3 * t]!, normal[3 * t + 1]!, normal[3 * t + 2]!) / 2;
    all += area[t]!;
    for (let k = 0; k < 3; k++) mid[3 * t + k] = (p[a + k]! + p[b + k]! + p[c + k]!) / 3;
  }
  const mm = Math.max(1e-6, (hi - lo) / 150);

  // One patch begins in each cell of a grid, for each part and each way the skin looks there.
  const cell = 1.5 * Math.sqrt(all / sizes.patches), seeds = new Map<string, number>(), patch = new Int32Array(n).fill(-1);
  for (let t = 0; t < n; t++) {
    if (of[t]! < 0) continue;
    let way = 0;
    for (let k = 1; k < 3; k++) if (Math.abs(normal[3 * t + k]!) > Math.abs(normal[3 * t + way]!)) way = k;
    const at = `${of[t]} ${Math.floor(mid[3 * t]! / cell)} ${Math.floor(mid[3 * t + 1]! / cell)} ${Math.floor(mid[3 * t + 2]! / cell)} ${way}${normal[3 * t + way]! > 0}`, had = seeds.get(at);
    if (had === undefined || area[t]! > area[had]!) seeds.set(at, t);
  }
  const heap = new Heap(), far = new Float64Array(n).fill(Infinity), part: number[] = [];
  const begin = (t: number): void => { patch[t] = part.length; part.push(of[t]!); far[t] = 0; heap.add(0, t); };
  const grow = (): void => {
    while (heap.size) {
      const [d, t] = heap.take();
      if (d > far[t]!) continue;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || of[o] !== of[t]) continue;
        const to = d + Math.hypot(mid[3 * o]! - mid[3 * t]!, mid[3 * o + 1]! - mid[3 * t + 1]!, mid[3 * o + 2]! - mid[3 * t + 2]!) * (1 + sizes.foldCost * groove[3 * t + k]!);
        if (to < far[o]! - 1e-6) { far[o] = to; patch[o] = patch[t]!; heap.add(to, o); }
      }
    }
  };
  for (const t of seeds.values()) begin(t);
  grow();
  for (let t = 0; t < n; t++) if (of[t]! >= 0 && patch[t]! < 0) { begin(t); grow(); }

  const m = part.length, mm2 = new Float64Array(m), look = new Float64Array(3 * m), heart = new Int32Array(m).fill(-1), sides: Map<number, Side>[] = Array.from({ length: m }, () => new Map());
  for (let t = 0; t < n; t++) {
    const q = patch[t]!;
    if (q < 0) continue;
    mm2[q]! += area[t]!;
    for (let k = 0; k < 3; k++) look[3 * q + k]! += normal[3 * t + k]!;
    if (heart[q]! < 0 || far[t]! < far[heart[q]!]!) heart[q] = t;
  }
  const unit = new Float64Array(3 * m), at = new Float64Array(3 * m);
  for (let q = 0; q < m; q++) { const l = Math.hypot(look[3 * q]!, look[3 * q + 1]!, look[3 * q + 2]!) || 1; for (let k = 0; k < 3; k++) { unit[3 * q + k] = look[3 * q + k]! / l; at[3 * q + k] = mid[3 * heart[q]! + k]!; } }
  const [bendFrom, bendFull] = sizes.bend.map((v) => (v * Math.PI) / 180) as [number, number];
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!, a = patch[t]!, b = o > t ? patch[o]! : -1;
    if (a < 0 || b < 0 || a === b) continue;
    const u = 3 * x[3 * t + k]!, v = 3 * x[3 * t + ((k + 1) % 3)]!, long = Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!), s = sides[a]!.get(b) ?? { long: 0, fold: 0 };
    s.long += long;
    // The fold lies on the line or right beside it.
    s.fold += long * Math.max(groove[3 * t + k]!, ...[t, o].flatMap((q) => [0, 1, 2].map((j) => 0.8 * groove[3 * q + j]!)));
    sides[a]!.set(b, s);
    sides[b]!.set(a, s);
  }

  // How thick the body is under each patch: the middle of what rays into it find.
  const tree = new TriTree(p, x), thick = new Float32Array(m), lean = Math.tan((sizes.raysDeg * Math.PI) / 180);
  for (let q = 0; q < m; q++) {
    const w = [-unit[3 * q]!, -unit[3 * q + 1]!, -unit[3 * q + 2]!], side = Math.abs(w[0]!) < 0.8 ? [1, 0, 0] : [0, 1, 0], e = [w[1]! * side[2]! - w[2]! * side[1]!, w[2]! * side[0]! - w[0]! * side[2]!, w[0]! * side[1]! - w[1]! * side[0]!], el = Math.hypot(e[0]!, e[1]!, e[2]!) || 1, f = [0, 0, 0], found: number[] = [];
    for (let k = 0; k < 3; k++) e[k]! /= el;
    f[0] = w[1]! * e[2]! - w[2]! * e[1]!; f[1] = w[2]! * e[0]! - w[0]! * e[2]!; f[2] = w[0]! * e[1]! - w[1]! * e[0]!;
    const from = [0, 1, 2].map((k) => at[3 * q + k]! + 0.02 * mm * w[k]!);
    for (let r = 0; r < sizes.rays; r++) {
      const turn = 2.399963 * r, out = lean * Math.sqrt((r + 0.5) / sizes.rays), d = [0, 1, 2].map((k) => w[k]! + out * (Math.cos(turn) * e[k]! + Math.sin(turn) * f[k]!)), l = Math.hypot(d[0]!, d[1]!, d[2]!);
      let best = Infinity;
      tree.ray(from, d.map((v) => v / l), (_, s) => { if (s > 0.05 * mm && s < best) best = s; }, 200 * mm);
      if (best < Infinity) found.push(best);
    }
    found.sort((a, b) => a - b);
    thick[q] = found.length ? found[found.length >> 1]! : cell;
  }
  // Folds of the light copy: two patches that look toward each other, however gently the skin turns between them.
  for (let a = 0; a < m; a++) for (const [b, s] of sides[a]!) {
    if (b < a) continue;
    const d = [0, 1, 2].map((k) => at[3 * b + k]! - at[3 * a + k]!), l = Math.hypot(...d) || 1, into = [0, 1, 2].reduce((v, k) => v + d[k]! * (unit[3 * a + k]! - unit[3 * b + k]!), 0) / l;
    if (into > 0) s.fold = Math.max(s.fold, s.long * Math.min(1, Math.max(0, (into - bendFrom) / (bendFull - bendFrom))));
  }

  // Joined two by two, the pair least apart first. The sides of a patch change on the way: a copy of them.
  const alive = new Uint8Array(m).fill(1), up = new Int32Array(m).fill(-1), beside = sides.map((q) => new Map(q)), had = Array.from({ length: m }, (_, q): Heft => ({ mm2: mm2[q]!, deep: thick[q]! * mm2[q]!, x: look[3 * q]!, y: look[3 * q + 1]!, z: look[3 * q + 2]! })), turn = new Int32Array(m), pairs: [number, number, number][] = [], queue = new Heap();
  // Of pairs with no fold between them the smallest go first, so that pieces grow evenly.
  const ask = (a: number, b: number, s: Side): void => { pairs.push([a, b, turn[a]! + turn[b]!]); queue.add(apartBy(had[a]!, had[b]!, s, sizes, mm) + 1e-3 * Math.min(1, (100 * Math.min(had[a]!.mm2, had[b]!.mm2)) / all), pairs.length - 1); };
  for (let a = 0; a < m; a++) for (const [b, s] of beside[a]!) if (b > a && part[a] === part[b]) ask(a, b, s);
  while (queue.size) {
    const [a, b, when] = pairs[queue.take()[1]]!;
    if (!alive[a] || !alive[b] || when !== turn[a]! + turn[b]!) continue;
    const [to, from] = had[a]!.mm2 >= had[b]!.mm2 ? [a, b] : [b, a];
    up[from] = to;
    alive[from] = 0;
    had[to] = sum(had[to]!, had[from]!);
    beside[to]!.delete(from);
    for (const [o, q] of beside[from]!) {
      if (o === to) continue;
      const w = beside[to]!.get(o), both = w ? { long: w.long + q.long, fold: w.fold + q.fold } : q;
      beside[to]!.set(o, both);
      beside[o]!.delete(from);
      beside[o]!.set(to, both);
    }
    beside[from]!.clear();
    turn[to]!++;
    for (const [o, q] of beside[to]!) if (part[o] === part[to]) ask(to, o, q);
  }
  return { patch, part: Int32Array.from(part), mm2, look, at, thick, sides, up };
}

/** What is known of some skin: its area, that times its thickness, and its triangles added up as vectors, twice the area. */
interface Heft { mm2: number; deep: number; x: number; y: number; z: number }
const sum = (a: Heft, b: Heft, f = 1): Heft => ({ mm2: a.mm2 + f * b.mm2, deep: a.deep + f * b.deep, x: a.x + f * b.x, y: a.y + f * b.y, z: a.z + f * b.z });
/** How far some skin closes round itself, 0 to 1 as `sizes.closes` counts it. */
const closedOf = (q: Heft, [from, full]: ShapeSizes['closes']): number => Math.min(1, Math.max(0, (1 - Math.hypot(q.x, q.y, q.z) / 2 / q.mm2 - from) / (full - from)));
/** How surely two pieces that meet along `s` are two things, 0 to 1. */
function apartBy(a: Heft, b: Heft, s: Side, sizes: ShapeSizes, mm: number): number {
  const small = Math.min(a.mm2, b.mm2), out = Math.min(1, (4 * Math.PI * small) / (s.long * s.long) / sizes.standsOut), deep = s.fold / s.long, step = Math.abs(Math.log((a.deep * b.mm2) / (b.deep * a.mm2))) / Math.log(sizes.thickTimes);
  // A change of thickness only adds to a fold that is there.
  const fold = Math.min(1, deep + 0.5 * Math.min(1, step) * Math.min(1, 2 * deep));
  return fold * out * (0.05 + 0.95 * Math.min(closedOf(a, sizes.closes), closedOf(b, sizes.closes))) * Math.min(1, Math.sqrt(small / (sizes.fullMm2 * mm * mm)));
}

/** One cut by shape: what it takes off, out of the piece it was in, and how surely the two are two things. */
export interface ShapeCut { /** Its number as a piece; the pieces before the first cut are the parts of colour. */ piece: number; from: number; apart: number }
export interface ShapeSplit { /** The piece of each triangle, -1 for none. */ of: Int32Array; /** The surest first: without the last ones there are fewer pieces. */ cuts: ShapeCut[] }

/**
 * The parts of colour (`of`: which one each triangle is in) taken apart by shape, the surest cut first, down to `sizes.least`. `weigh`: how
 * much a cut counts in each of them, 0 for one that stays whole, as an eye. `mirror`: what the figure's left and right are told by, so that of
 * two arms not one stays on.
 */
export function shapeSplit(mesh: TriMesh, near: Int32Array, groove: Float32Array, parts: Int32Array, weigh: readonly number[], sizes: ShapeSizes, mirror?: { left: Vec3; centre: Vec3 }): ShapeSplit {
  const light = lightCopy(mesh, near, groove, parts, sizes), { up, sides, part, mm2, look, thick, at } = light, m = part.length;
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < mesh.positions.length; i += 3) { lo = Math.min(lo, mesh.positions[i]!); hi = Math.max(hi, mesh.positions[i]!); }
  const mm = Math.max(1e-6, (hi - lo) / 150), depth = new Int32Array(m).fill(-1), piece = part.slice(), cuts: ShapeCut[] = [];
  const deepOf = (q: number): number => { const way: number[] = []; while (depth[q]! < 0 && up[q]! >= 0) { way.push(q); q = up[q]!; } if (depth[q]! < 0) depth[q] = 0; let d = depth[q]!; for (const o of way.reverse()) depth[o] = ++d; return d; };
  for (let q = 0; q < m; q++) deepOf(q);
  // From the ends of the tree inward.
  const order = Array.from({ length: m }, (_, q) => q).sort((a, b) => depth[b]! - depth[a]!);
  interface Found { patch: number; apart: number; mm2: number; mid: Vec3 }
  /** What each cut of the tree inside a piece would take off now, measured against all that is left of the piece. */
  const measure = (id: number): Found[] => {
    const has = new Map<number, { heft: Heft; side: Side; mid: Vec3 }>();
    let whole: Heft = { mm2: 0, deep: 0, x: 0, y: 0, z: 0 };
    for (let q = 0; q < m; q++) if (piece[q] === id) {
      const heft = { mm2: mm2[q]!, deep: thick[q]! * mm2[q]!, x: look[3 * q]!, y: look[3 * q + 1]!, z: look[3 * q + 2]! };
      has.set(q, { heft, side: { long: 0, fold: 0 }, mid: [0, 1, 2].map((k) => at[3 * q + k]! * mm2[q]!) as Vec3 });
      whole = sum(whole, heft);
    }
    if (has.size < 2) return [];
    // A side counts for all pieces of the tree that hold only one of its two ends: it is taken off again where the two ways up meet.
    for (const q of has.keys()) for (const [o, s] of sides[q]!) {
      if (o < q || piece[o] !== id) continue;
      for (const e of [q, o]) { const w = has.get(e)!.side; w.long += s.long; w.fold += s.fold; }
      let a = q, b = o;
      while (a !== b) if (depth[a]! >= depth[b]!) a = up[a]!; else b = up[b]!;
      const w = has.get(a);
      if (w) { w.side.long -= 2 * s.long; w.side.fold -= 2 * s.fold; }
    }
    const out: Found[] = [];
    for (const q of order) {
      const w = has.get(q), over = up[q]!;
      if (!w || over < 0 || piece[over] !== id) continue;
      const to = has.get(over)!, rest = sum(whole, w.heft, -1);
      to.heft = sum(to.heft, w.heft);
      to.side.long += w.side.long;
      to.side.fold += w.side.fold;
      for (let k = 0; k < 3; k++) to.mid[k]! += w.mid[k]!;
      if (Math.min(w.heft.mm2, rest.mm2) < sizes.leastMm2 * mm * mm || !(w.side.long > 1e-6)) continue;
      out.push({ patch: q, apart: weigh[part[q]!]! * apartBy(w.heft, rest, w.side, sizes, mm), mm2: w.heft.mm2, mid: w.mid.map((v) => v / w.heft.mm2) as Vec3 });
    }
    return out;
  };
  const known = new Map<number, Found[]>(), count = weigh.length, taken: Found[] = [];
  weigh.forEach((w, i) => { if (w > 0) known.set(i, measure(i)); });
  const across = (q: Vec3): number => (mirror ? [0, 1, 2].reduce((s, k) => s + (q[k]! - mirror.centre[k]!) * mirror.left[k]!, 0) : 0);
  /** The same thing on the other side of the figure. */
  const twin = (a: Found, b: Found): boolean => {
    const xa = across(a.mid), xb = across(b.mid);
    return !!mirror && xa * xb < 0 && Math.max(a.mm2, b.mm2) < sizes.twinTimes * Math.min(a.mm2, b.mm2) && Math.hypot(...[0, 1, 2].map((k) => a.mid[k]! - b.mid[k]! - (xa - xb) * mirror.left[k]!), xa + xb) < sizes.twinMm * mm;
  };
  while (cuts.length < sizes.most) {
    let best: [number, Found, number] | null = null;
    for (const [id, list] of known) for (const f of list) {
      const pair = taken.reduce((v, t) => (f.apart >= sizes.twinShare * t.apart && twin(f, t) ? Math.max(v, 0.98 * t.apart) : v), f.apart);
      if (!best || pair > best[2]) best = [id, f, pair];
    }
    if (!best || best[2] < sizes.least) break;
    const [id, f, apart] = best, to = count + cuts.length;
    piece[f.patch] = to;
    for (const q of [...order].reverse()) if (piece[q] === id && up[q]! >= 0 && piece[up[q]!] === to) piece[q] = to;
    cuts.push({ piece: to, from: id, apart: Math.min(apart, cuts.at(-1)?.apart ?? 1) });
    taken.push({ ...f, apart });
    // What is left can hang together only through what came off, two arms by the shoulders: then each is a piece.
    for (const q of [id, to]) {
      const seen = new Set<number>(), bits: number[][] = [];
      for (let s = 0; s < m; s++) if (piece[s] === q && !seen.has(s)) { const list = [s]; seen.add(s); for (const a of list) for (const b of sides[a]!.keys()) if (piece[b] === q && !seen.has(b)) { seen.add(b); list.push(b); } bits.push(list); }
      const size = bits.map((l) => l.reduce((v, o) => v + mm2[o]!, 0)), main = size.reduce((b, v, i) => (v > size[b]! ? i : b), 0);
      bits.forEach((l, i) => {
        if (i === main || size[i]! < sizes.leastMm2 * mm * mm || cuts.length >= sizes.most) return;
        const fresh = count + cuts.length;
        for (const o of l) piece[o] = fresh;
        cuts.push({ piece: fresh, from: q, apart: cuts.at(-1)!.apart });
        known.set(fresh, measure(fresh));
      });
    }
    known.set(id, measure(id));
    known.set(to, measure(to));
  }
  // Two pieces that are much less apart from each other than each of them is from a third one are one thing that came apart, a ribbon round both
  // shoulders: joined again, under the older number, and as far from the third as the nearer of them was.
  for (;;) {
    const hefts = new Map<number, Heft>(), lines = new Map<number, Map<number, Side>>(), add = (a: number, b: number, s: Side): void => { const l = lines.get(a) ?? new Map<number, Side>(), w = l.get(b) ?? { long: 0, fold: 0 }; w.long += s.long; w.fold += s.fold; l.set(b, w); lines.set(a, l); };
    for (let q = 0; q < m; q++) {
      const a = piece[q]!, heft = { mm2: mm2[q]!, deep: thick[q]! * mm2[q]!, x: look[3 * q]!, y: look[3 * q + 1]!, z: look[3 * q + 2]! }, w = hefts.get(a);
      hefts.set(a, w ? sum(w, heft) : heft);
      for (const [o, s] of sides[q]!) if (part[o] === part[q] && piece[o] !== a) add(a, piece[o]!, s);
    }
    const apart = (a: number, b: number): number => apartBy(hefts.get(a)!, hefts.get(b)!, lines.get(a)!.get(b)!, sizes, mm);
    let best: [number, number, number, number] | null = null;
    for (const [a, l] of lines) for (const b of l.keys()) if (b > a) for (const c of l.keys()) {
      if (c === b || !lines.get(b)!.has(c)) continue;
      const share = apart(a, b) / Math.min(apart(a, c), apart(b, c));
      if (share < (best?.[3] ?? sizes.oneShare)) best = [a, b, c, share];
    }
    if (!best) break;
    const [a, b, c] = best, cut = cuts[Math.max(a, c) - count], w = weigh[part[piece.indexOf(a)]!]! * Math.min(apart(a, c), apart(b, c));
    for (let q = 0; q < m; q++) if (piece[q] === b) piece[q] = a;
    for (const q of cuts) if (q.from === b) q.from = a;
    if (cut?.from === Math.min(a, c)) cut.apart = Math.max(cut.apart, w);
  }
  const of = Int32Array.from(light.patch, (q) => (q < 0 ? -1 : piece[q]!));
  settleSeams(mesh, near, groove, parts, of, sizes, mm);
  return { of, cuts };
}

/** Lays the lines between pieces of one part of colour (`parts`, -1: left alone) into the fold beside them, in place: the smallest cut within `seamMm` of where they are. */
export function settleSeams({ positions: p, indices: x }: TriMesh, near: Int32Array, groove: Float32Array, parts: Int32Array, of: Int32Array, sizes: Pick<ShapeSizes, 'seamMm' | 'seamFold'>, mm: number): void {
  const n = of.length, band = sizes.seamMm * mm, pairs = new Map<string, [number, number]>(), mid = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  const between = (t: number, a: number, b: number): boolean => [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && parts[o] === parts[t] && ((of[t] === a && of[o] === b) || (of[t] === b && of[o] === a)); });
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[t]! >= 0 && of[o]! > of[t]! && parts[t]! >= 0 && parts[o] === parts[t]) pairs.set(`${of[t]} ${of[o]}`, [of[t]!, of[o]!]); }
  for (const [a, b] of pairs.values()) {
    const place = new Map<number, number>(), list: number[] = [], far: number[] = [];
    for (let t = 0; t < n; t++) if ((of[t] === a || of[t] === b) && between(t, a, b)) { place.set(t, list.length); list.push(t); far.push(0); }
    for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) {
      const t = list[i]!, o = near[3 * t + k]!;
      if (o < 0 || place.has(o) || of[o] !== of[t]) continue;
      const d = far[i]! + Math.hypot(mid(o, 0) - mid(t, 0), mid(o, 1) - mid(t, 1), mid(o, 2) - mid(t, 2));
      if (d <= band) { place.set(o, list.length); list.push(o); far.push(d); }
    }
    const cut = new SmallestCut(list.length, Math.ceil(1.5 * list.length));
    list.forEach((t, i) => {
      let held = false;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!, j = o < 0 ? undefined : place.get(o);
        if (o >= 0 && j === undefined && of[o] === of[t]) held = true;
        if (j === undefined || o < t) continue;
        const u = 3 * x[3 * t + k]!, v = 3 * x[3 * t + ((k + 1) % 3)]!, cost = Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!) * (1 - sizes.seamFold * groove[3 * t + k]!);
        cut.join(i, j, cost, cost);
      }
      if (held) cut.tie(i, of[t] === a ? 1e6 : 0, of[t] === a ? 0 : 1e6);
    });
    const inside = cut.run();
    list.forEach((t, i) => { of[t] = inside[i] ? a : b; });
  }
}

/** What of a part goes on over another one without a fold between them. Lengths are for a figure 150 mm tall. */
export interface GoesOnSizes {
  /** How far from the line between the two it is looked for, mm. */
  reachMm: number;
  /** The new line costs at most this much of the present one, a line in a fold next to nothing: for something in the colours of the other part, and for something in a colour it does not have. */
  line: readonly [number, number];
  /** A strip in a colour of its own lies along the other part at least so many times as far as along what it hangs on. */
  along: number;
  /** And what it hangs on has at most this share of the skin of the figure. */
  thing: number;
  /** The other part has a colour from this share of its skin on, and what goes to it has so much of its skin in those. */
  colour: readonly [number, number];
  /** It has at least this skin, mm2, and at most so much of the part it leaves. */
  leastMm2: number;
  mostShare: number;
  /** A line that costs less than this many mm outside a fold is right as it is. */
  leastLineMm: number;
  /** Of a part that lies wholly within reach, what is further away than this share of the furthest stays in any case. */
  heart: number;
}
/**
 * The line between two parts of colour goes to the fold beside it, in place, where colour alone laid it over smooth skin: the back stripes of a
 * sleeve that were read as the bodice they have the colour of, the lining of a ribbon that was read as the flower of its colour. For each pair the
 * smallest cut finds what of one part costs less to part from the rest of it than from the other part. `still`: parts that are left as they are.
 * In a colour that the other part does not have only a small thing gives something away: a strip along that part, that hangs on the thing by its end.
 */
export function goesOn({ positions: p, indices: x }: TriMesh, near: Int32Array, groove: Float32Array, of: Int32Array, paint: Uint8Array, still: ReadonlySet<number>, sizes: GoesOnSizes, seamFold: number, mm: number): void {
  const n = of.length, mid = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  const side = (t: number, k: number): number => { const u = 3 * x[3 * t + k]!, v = 3 * x[3 * t + ((k + 1) % 3)]!; return Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!); }, cost = (t: number, k: number): number => side(t, k) * (1 - seamFold * groove[3 * t + k]!);
  const pairs = new Map<string, { from: number; to: number; rim: Set<number>; cost: number }>(), skin = new Map<number, number>(), tones = new Map<number, Map<number, number>>(), area = (t: number): number => triangleArea(p, x, t);
  for (let t = 0; t < n; t++) {
    const from = of[t]!;
    if (from < 0 || still.has(from)) continue;
    const a = area(t), by = tones.get(from) ?? new Map<number, number>();
    skin.set(from, (skin.get(from) ?? 0) + a);
    by.set(paint[t]!, (by.get(paint[t]!) ?? 0) + a);
    tones.set(from, by);
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, to = o < 0 ? -1 : of[o]!;
      if (to < 0 || to === from || still.has(to)) continue;
      const both = `${from} ${to}`, q = pairs.get(both) ?? { from, to, rim: new Set<number>(), cost: 0 };
      q.rim.add(t);
      q.cost += cost(t, k);
      pairs.set(both, q);
    }
  }
  let whole = 0;
  for (let t = 0; t < n; t++) whole += area(t);
  const has = (part: number, c: number): boolean => c !== 255 && (tones.get(part)?.get(c) ?? 0) >= sizes.colour[0] * skin.get(part)!, moves: { list: number[]; to: number }[] = [];
  // Where each triangle is in the list of the pair at hand, and how far from the line; put back after each pair.
  const at = new Int32Array(n).fill(-1), dist = new Float64Array(n).fill(Infinity);
  // The dearest line first: it lies furthest from a fold. What moved once stays.
  for (const { from, to, rim, cost: line } of [...pairs.values()].sort((a, b) => b.cost - a.cost)) {
    // Nothing can go over: hardly any of the line in a colour of the other part, and no small thing; or a line that lies in a fold already.
    let like = 0;
    for (const t of rim) if (has(to, paint[t]!)) like++;
    if (line < sizes.leastLineMm * mm || (like < 0.1 * rim.size && skin.get(from)! > Math.min(sizes.thing * whole, skin.get(to)!))) continue;
    const far: number[] = [], heap = new Heap(), list: number[] = [];
    for (const t of rim) { dist[t] = 0; heap.add(0, t); }
    while (heap.size) {
      const [d, t] = heap.take();
      if (at[t]! >= 0 || d > dist[t]!) continue;
      at[t] = list.length; list.push(t); far.push(d);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || of[o] !== from || at[o]! >= 0) continue;
        const w = d + Math.hypot(mid(o, 0) - mid(t, 0), mid(o, 1) - mid(t, 1), mid(o, 2) - mid(t, 2));
        if (w <= sizes.reachMm * mm && w < dist[o]!) { dist[o] = w; heap.add(w, o); }
      }
    }
    // Of a small part all lies within reach: what is furthest is its heart, and stays.
    const heart = far.at(-1)! * sizes.heart, all = !list.some((t) => [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && of[o] === from && at[o]! < 0; }));
    const cut = new SmallestCut(list.length, Math.ceil(1.5 * list.length) + 3);
    list.forEach((t, i) => {
      if (all && far[i]! >= heart) cut.tie(i, 0, 1e6);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!, j = o < 0 ? -1 : at[o]!;
        if (o < 0) continue;
        if (of[o] === to) cut.tie(i, sizes.line[0] * cost(t, k), 0);
        else if (of[o] === from && j < 0) cut.tie(i, 0, 1e6);
        else if (j >= 0 && o > t) { const c = cost(t, k); cut.join(i, j, c, c); }
      }
    });
    const inside = cut.run(), seen = new Uint8Array(list.length);
    for (let s = 0; s < list.length; s++) {
      if (!inside[s] || seen[s]) continue;
      const bit = [s];
      let mm2 = 0, its = 0, now = 0, then = 0, long = 0, joint = 0;
      seen[s] = 1;
      for (const i of bit) {
        const t = list[i]!, a = area(t);
        mm2 += a;
        if (has(to, paint[t]!)) its += a;
        for (let k = 0; k < 3; k++) {
          const o = near[3 * t + k]!, j = o < 0 ? -1 : at[o]!;
          if (o < 0) continue;
          if (of[o] === to) { long += side(t, k); now += cost(t, k); }
          else if (j >= 0 && inside[j]) { if (!seen[j]) { seen[j] = 1; bit.push(j); } }
          else if (of[o] === from) { joint += side(t, k); then += cost(t, k); }
        }
      }
      if (mm2 >= sizes.leastMm2 * mm * mm && mm2 <= sizes.mostShare * skin.get(from)! && then <= sizes.line[0] * now && (its >= sizes.colour[1] * mm2 || (skin.get(from)! <= Math.min(sizes.thing * whole, skin.get(to)!) && then <= sizes.line[1] * now && long >= sizes.along * joint))) moves.push({ list: bit.map((i) => list[i]!), to });
    }
    for (const t of list) at[t] = -1;
    // Also what was only looked at.
    dist.fill(Infinity);
  }
  const moved = new Uint8Array(n);
  for (const { list, to } of moves) { if (list.some((t) => moved[t])) continue; for (const t of list) { of[t] = to; moved[t] = 1; } }
}

/**
 * Thin bits of a part that reach over another one go to that one, in place: an eyebrow that touches hair of its colour, a spot of skin in an
 * earring. `whole`: parts whose thin bits are theirs, the lashes of an eye. `halfMm`: how thin, `border`: how much of their edge lies on the other.
 */
export function strayBits({ positions: p, indices: x }: TriMesh, near: Int32Array, of: Int32Array, { halfMm, mostMm2, border, whole, mm }: { halfMm: number; mostMm2: number; border: number; whole: readonly number[]; mm: number }): void {
  const n = of.length, mid = new Float32Array(3 * n), most = halfMm * mm;
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) mid[3 * t + k] = (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  const reach = (start: number[], far: number): Float64Array => {
    const d = new Float64Array(n).fill(Infinity), heap = new Heap();
    for (const t of start) { d[t] = 0; heap.add(0, t); }
    while (heap.size) {
      const [v, t] = heap.take();
      if (v > d[t]!) continue;
      for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || of[o] !== of[t]) continue; const w = v + Math.hypot(mid[3 * o]! - mid[3 * t]!, mid[3 * o + 1]! - mid[3 * t + 1]!, mid[3 * o + 2]! - mid[3 * t + 2]!); if (w <= far && w < d[o]!) { d[o] = w; heap.add(w, o); } }
    }
    return d;
  };
  const edge: number[] = [], core: number[] = [];
  for (let t = 0; t < n; t++) if (of[t]! >= 0 && [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && of[o] !== of[t]; })) edge.push(t);
  const fromEdge = reach(edge, most);
  for (let t = 0; t < n; t++) if (of[t]! >= 0 && fromEdge[t] === Infinity) core.push(t);
  const fromCore = reach(core, 1.6 * most), seen = new Uint8Array(n), moves: [number[], number][] = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || of[s]! < 0 || fromCore[s]! < Infinity || whole.includes(of[s]!)) continue;
    const list = [s], beside = new Map<number, number>();
    let mm2 = 0, round = 0;
    seen[s] = 1;
    for (const t of list) {
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
      mm2 += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0) continue;
        if (of[o] === of[t] && fromCore[o] === Infinity) { if (!seen[o]) { seen[o] = 1; list.push(o); } continue; }
        const u = 3 * x[3 * t + k]!, v = 3 * x[3 * t + ((k + 1) % 3)]!, l = Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!);
        round += l;
        beside.set(of[o]!, (beside.get(of[o]!) ?? 0) + l);
      }
    }
    const [to, l] = [...beside].sort((a, b) => b[1] - a[1])[0] ?? [-1, 0];
    // One with none of its own part beside it is a small thing by itself.
    if (to >= 0 && to !== of[s] && mm2 <= mostMm2 * mm * mm && l >= border * round && beside.has(of[s]!)) moves.push([list, to]);
  }
  for (const [list, to] of moves) for (const t of list) of[t] = to;
}

/**
 * A part of colour that is two tones of it, where the two meet in a groove: a skirt and a darker one under it. `tone`: the tone of each triangle, -1
 * for none. Gives the second tone a number of its own (`fresh`), in place, or leaves all as it was. Bits too small stay with what is round them.
 */
export function twoTones(mesh: TriMesh, near: Int32Array, groove: Float32Array, of: Int32Array, part: number, tone: Int32Array, fresh: number, { share, leastMm2, fold }: { /** Each tone has this much of the part at least. */ share: number; leastMm2: number; /** And this much of the line between them lies in a groove. */ fold: number }, seams: Pick<ShapeSizes, 'seamMm' | 'seamFold'>, mm: number): boolean {
  const { positions: p, indices: x } = mesh, n = of.length, by = new Map<number, number>(), ts: number[] = [], area = new Map<number, number>();
  let all = 0;
  for (let t = 0; t < n; t++) if (of[t] === part) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!, w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    ts.push(t); area.set(t, w); all += w; by.set(tone[t]!, (by.get(tone[t]!) ?? 0) + w);
  }
  const [a, b] = [...by].filter(([k]) => k >= 0).sort((u, v) => v[1] - u[1]);
  if (!a || !b || b[1] < Math.max(leastMm2, share * all)) return false;
  // Each triangle on one of the two sides, and each bit of a side that is no large piece with the other side.
  const on = new Int8Array(n).fill(-1);
  for (const t of ts) on[t] = tone[t] === b[0] ? 1 : 0;
  for (let pass = 0; pass < 3; pass++) {
    const seen = new Set<number>();
    for (const s of ts) {
      if (seen.has(s)) continue;
      const list = [s];
      let mm2 = 0;
      seen.add(s);
      for (const t of list) { mm2 += area.get(t)!; for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[o] === part && on[o] === on[s] && !seen.has(o)) { seen.add(o); list.push(o); } } }
      if (mm2 < 0.25 * share * all) { const to = 1 - on[s]!; for (const t of list) on[t] = to; }
    }
  }
  const now = of.slice();
  let second = 0;
  for (const t of ts) if (on[t]) { now[t] = fresh; second += area.get(t)!; }
  if (Math.min(second, all - second) < Math.max(leastMm2, share * all)) return false;
  settleSeams(mesh, near, groove, Int32Array.from(of, (v) => (v === part ? 0 : -1)), now, seams, mm);
  let long = 0, deep = 0;
  for (const t of ts) if (now[t] === fresh) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || now[o] !== part) continue;
    const u = 3 * x[3 * t + k]!, v = 3 * x[3 * t + ((k + 1) % 3)]!, l = Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!);
    long += l;
    deep += l * Math.max(groove[3 * t + k]!, ...[t, o].flatMap((q) => [0, 1, 2].map((j) => 0.8 * groove[3 * q + j]!)));
  }
  if (!(deep >= fold * long) || !long) return false;
  of.set(now);
  return true;
}
