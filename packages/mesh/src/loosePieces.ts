/** Pieces of their own in a mesh that is posed: eyes, buttons, a braid, a thing in a hand, or a second figure beside the first (docs/design/POSE_TOOL.md). */
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface LooseSizes {
  /** Closer than about this, in halves of the width of the limb, a piece lies on the skin. */
  touch: number;
  /** One that hangs in the air belongs to the limb when it is closer than this. */
  hangs: number;
  /** One that stays although it is closer to the limb than this is named. */
  tells: number;
  /** It stands by itself when it comes within this share of the whole height of the lowest place. */
  stands: number;
  /** One that goes with the limb for less than this share, by what it lies on, stays without a word when it is larger than the limb. */
  share: number;
  /** The skins are compared in cubes, never smaller than this share of the whole height. */
  fine: number;
}

/** The pieces of a mesh that hang together, each as its triangles. */
export function piecesOf(near: Int32Array): number[][] {
  const seen = new Uint8Array(near.length / 3), out: number[][] = [];
  for (let t = 0; t < seen.length; t++) {
    if (seen[t]) continue;
    const piece = [t];
    seen[t] = 1;
    for (let i = 0; i < piece.length; i++) for (let k = 0; k < 3; k++) { const u = near[3 * piece[i]! + k]!; if (u >= 0 && !seen[u]) { seen[u] = 1; piece.push(u); } }
    out.push(piece);
  }
  return out;
}

/** How many of the small cubes that hold the skin of each loose piece (from 2 on) lie beside another piece, or beside the figure itself (0 and 1). `box`: all loose pieces. */
function contacts(mesh: TriMesh, of: Int32Array, pieces: number, cell: number, box: readonly number[]): Map<number, number>[] {
  const { positions: p, indices: x } = mesh;
  let size = 1 << 16, used = 0, keys = new Float64Array(size).fill(-1), heads = new Int32Array(size);
  const at: number[] = [], who: number[] = [], next: number[] = [], low = [Infinity, Infinity, Infinity], N = 1 << 17;
  for (let i = 0; i < p.length; i++) low[i % 3] = Math.min(low[i % 3]!, p[i]!);
  const slot = (key: number): number => { let h = Math.imul((key >>> 0) ^ Math.imul(Math.floor(key / 4294967296), 0x9e3779b1), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h = (h ^ (h >>> 16)) & (size - 1); while (keys[h] !== -1 && keys[h] !== key) h = (h + 1) & (size - 1); return h; };
  const keyOf = (a: number, b: number, c: number): number => ((Math.floor((a - low[0]!) / cell) + 1) * N + Math.floor((b - low[1]!) / cell) + 1) * N + Math.floor((c - low[2]!) / cell) + 1;
  let lastKey = -1, lastPiece = -1;
  const put = (key: number, piece: number): void => {
    if (key === lastKey && piece === lastPiece) return;
    lastKey = key; lastPiece = piece;
    let h = slot(key);
    if (keys[h] === -1) {
      if (++used > size / 2) { const old = keys, had = heads; size *= 2; keys = new Float64Array(size).fill(-1); heads = new Int32Array(size); old.forEach((k, n) => { if (k !== -1) { const g = slot(k); keys[g] = k; heads[g] = had[n]!; } }); h = slot(key); }
      keys[h] = key; heads[h] = -1;
    }
    for (let e = heads[h]!; e >= 0; e = next[e]!) if (who[e] === piece) return;
    at.push(key); who.push(piece); next.push(heads[h]!); heads[h] = at.length - 1;
  };
  for (let t = 0; t < x.length; t += 3) {
    const piece = of[t / 3]!, a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!;
    if (piece < 2) { let off = false; for (let d = 0; d < 3; d++) off ||= Math.min(p[a + d]!, p[b + d]!, p[c + d]!) > box[d + 3]! + 2 * cell || Math.max(p[a + d]!, p[b + d]!, p[c + d]!) < box[d]! - 2 * cell; if (off) continue; }
    const ka = keyOf(p[a]!, p[a + 1]!, p[a + 2]!), kb = keyOf(p[b]!, p[b + 1]!, p[b + 2]!), kc = keyOf(p[c]!, p[c + 1]!, p[c + 2]!);
    if (ka === kb && kb === kc) { put(ka, piece); continue; }
    const long = Math.max(Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!), Math.hypot(p[b]! - p[c]!, p[b + 1]! - p[c + 1]!, p[b + 2]! - p[c + 2]!), Math.hypot(p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!)), n = Math.max(1, Math.ceil(long / cell));
    // A large triangle may come near with its middle only.
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = (n - i - j) / n, v = i / n, w = j / n; put(keyOf(p[a]! * u + p[b]! * v + p[c]! * w, p[a + 1]! * u + p[b + 1]! * v + p[c + 1]! * w, p[a + 2]! * u + p[b + 2]! * v + p[c + 2]! * w), piece); }
  }
  const out = Array.from({ length: pieces }, () => new Map<number, number>()), seen = new Int32Array(pieces).fill(-1), round: number[] = [];
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) round.push((i * N + j) * N + k);
  for (let e = 0; e < at.length; e++) {
    const mine = who[e]!;
    if (mine < 2) continue;
    for (const d of round) { const h = slot(at[e]! + d); if (keys[h] !== -1) for (let g = heads[h]!; g >= 0; g = next[g]!) { const o = who[g]!; if (o !== mine && seen[o] !== e) { seen[o] = e; out[mine]!.set(o, (out[mine]!.get(o) ?? 0) + 1); } } }
  }
  return out;
}

/**
 * Marks in `moves` the pieces that go along with the limb. What counts is what a piece lies on: hair that lies on the head goes with the head, and a sleeve
 * that touches the hair a little but lies on the arm stays with the arm. All are weighed at the same time, so that their order does not matter. One that
 * touches nothing but hangs in the air beside the limb, such as a thing in a hand, goes as well. What stands on the plate by itself and is larger than the
 * limb stays, such as a skirt or a second figure. Gives those that stay but may belong to the limb.
 */
export function looseAlong(mesh: TriMesh, near: Int32Array, moves: Uint8Array, reached: (v: number) => boolean, halfMm: number, sizes: LooseSizes, up: Vec3): number[][] {
  const { positions: p, indices: x } = mesh, loose = piecesOf(near).filter((q) => !reached(x[3 * q[0]!]!));
  if (!loose.length) return [];
  const boxOf = (list: Iterable<number>): number[] => { const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const t of list) for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) { const c = p[3 * x[3 * t + k]! + d]!; if (c < box[d]!) box[d] = c; if (c > box[d + 3]!) box[d + 3] = c; } return box; };
  const size = (b: readonly number[]): number => Math.hypot(b[3]! - b[0]!, b[4]! - b[1]!, b[5]! - b[2]!);
  // 0: what stays of the figure itself, 1: the limb, then the pieces.
  const STAY = 0, LIMB = 1, of = Int32Array.from(moves, (m) => (m ? LIMB : STAY));
  loose.forEach((list, i) => { for (const t of list) of[t] = i + 2; });
  const sides: [number[], number[]] = [[], []];
  for (let t = 0; t < of.length; t++) if (of[t]! < 2) sides[of[t] as 0 | 1].push(t);
  const limb = size(boxOf(sides[LIMB])), n = loose.length + 2;
  let floor = Infinity, top = -Infinity;
  const high = (v: number): number => up[0] * p[3 * v]! + up[1] * p[3 * v + 1]! + up[2] * p[3 * v + 2]!;
  for (const v of x) { const h = high(v); if (h < floor) floor = h; if (h > top) top = h; }
  // Half of what counts as lying on it: cubes that touch are between none and twice their size apart.
  const boxes = loose.map(boxOf), all = contacts(mesh, of, n, Math.max((sizes.touch * halfMm) / 2, sizes.fine * (top - floor)), boxes.reduce((a, b) => a.map((c, d) => (d < 3 ? Math.min(c, b[d]!) : Math.max(c, b[d]!)))));
  const wide = [Infinity, Infinity, ...boxes.map(size)], big = wide.map((w, i) => i > 1 && w > limb), stands = loose.map((list) => list.some((t) => [0, 1, 2].some((k) => high(x[3 * t + k]!) < floor + sizes.stands * (top - floor))));
  const fixed = Uint8Array.from(all, (_, i) => (i < 2 || (big[i] && stands[i - 2]) ? 1 : 0));
  // Two loose pieces were counted from both sides, the figure itself only from the piece.
  const beside = all.map((m) => [...m].map(([o, c]) => [o, c] as [number, number]));
  all.forEach((m, i) => { for (const [o, c] of m) if (o < 2) { beside[o]!.push([i, c]); } });
  beside.forEach((l, i) => { if (i > 1) for (const e of l) e[1] = e[0] < 2 ? 2 * e[1] : e[1] + (all[e[0]]!.get(i) ?? 0); });
  // A small thing does not carry a large one, and does not hold it back either: the apple in a hand goes with it, the head whose chin it touches does not.
  const on = beside.map((l, i) => (big[i] ? l.filter(([o]) => wide[o]! >= wide[i]!) : l));
  /** How much each goes with the limb, 0 to 1; -1 when nothing joins it to the figure. */
  const goes = new Float64Array(n).fill(-1), known = [STAY, LIMB];
  goes[LIMB] = 1; goes[STAY] = 0;
  for (const i of known) for (const [o] of beside[i]!) if (goes[o]! < 0) { goes[o] = fixed[o] ? 0 : goes[i]!; known.push(o); }
  // Each piece goes as much as what it lies on, weighed by how much of it lies there.
  for (let round = 0, most = 1; round < 2000 && most > 1e-4; round++) {
    most = 0;
    for (const i of known) { if (fixed[i]) continue; let sum = 0, by = 0; for (const [o, c] of on[i]!) { sum += c * goes[o]!; by += c; } const now = by ? sum / by : 0; most = Math.max(most, Math.abs(now - goes[i]!)); goes[i] = now; }
  }
  /** Each one goes or stays as a whole, as most of what it lies on does, so that what hangs on it is not in doubt as well. `strict`: nothing is carried by what is smaller. */
  const settle = (is: Uint8Array, held: Uint8Array, strict = false): Uint8Array => {
    for (let round = 0, more = true; round < 50 && more; round++) {
      more = false;
      for (const i of known) { if (i < 2) continue; let sum = 0, by = 0; for (const [o, c] of (strict ? beside : on)[i]!) { if (!strict || wide[o]! >= wide[i]!) sum += c * is[o]!; by += c; } goes[i] = by ? sum / by : 0; const now = held[i] || (by && sum * 2 === by) ? is[i]! : Number(sum * 2 > by); if (now !== is[i]) { is[i] = now; more = true; } }
    }
    return is;
  };
  const does = settle(Uint8Array.from(goes, (g) => (g > 0.5 ? 1 : 0)), fixed), may = does.slice(), held = fixed.slice(), left: number[][] = [];
  for (const i of known) if (i > 1 && !does[i] && (goes[i]! >= sizes.share || (all[i]!.has(LIMB) && !big[i]))) may[i] = held[i] = 1;
  // What lies on one that is named, such as a flower in the hair, is named with it.
  settle(may, held, true);
  for (const i of known) if (i > 1 && may[i] && !does[i]) left.push(loose[i - 2]!);
  // The rest touches the figure nowhere, group by group.
  const treeOf = (list: readonly number[], box: readonly number[]): TriTree | null => {
    const few: number[] = [];
    for (const t of list) { const b = boxOf([t]); if ([0, 1, 2].every((d) => b[d]! <= box[d + 3]! && b[d + 3]! >= box[d]!)) for (let k = 0; k < 3; k++) few.push(x[3 * t + k]!); }
    return few.length ? new TriTree(p, Uint32Array.from(few)) : null;
  };
  const most = sizes.tells * halfMm;
  for (let i = 2; i < n; i++) {
    if (goes[i]! >= 0) continue;
    const group = [i];
    goes[i] = 0;
    for (const j of group) for (const [k] of beside[j]!) if (goes[k]! < 0) { goes[k] = 0; group.push(k); }
    const lists = group.map((j) => loose[j - 2]!), box = boxOf(lists.flat()).map((c, d) => (d < 3 ? c - most : c + most));
    const gap = (tree: TriTree | null): number => { let least = most; if (tree) for (const list of lists) for (const t of list) for (let k = 0; k < 4; k++) { const v = [0, 1, 2].map((d) => (k < 3 ? p[3 * x[3 * t + k]! + d]! : (p[3 * x[3 * t]! + d]! + p[3 * x[3 * t + 1]! + d]! + p[3 * x[3 * t + 2]! + d]!) / 3)) as Vec3; least = Math.min(least, tree.nearest(v[0], v[1], v[2], least)); } return least < most ? least : Infinity; };
    const a = gap(treeOf(sides[LIMB], box)), b = a < most ? gap(treeOf(sides[STAY], box)) : 0;
    if (!(a < b)) continue;
    if (a < sizes.hangs * halfMm && !group.some((j) => stands[j - 2])) for (const j of group) does[j] = 1;
    else left.push(...lists);
  }
  loose.forEach((list, i) => { if (does[i + 2]) for (const t of list) moves[t] = 1; });
  return left;
}

/**
 * How often each place lies inside of closed skin that is not of its own piece: the lesser of what lies above it and what lies below it, so that a cape or
 * another open sheet over it does not count.
 */
export class Inside {
  private readonly of: Int32Array;
  private readonly places: Uint32Array;
  /** Of each piece the first of its places; so many belong to it. */
  private readonly each = 4;
  private readonly was: Int32Array;
  constructor(was: Float32Array, private readonly x: Uint32Array, near: Int32Array) {
    const pieces = piecesOf(near);
    this.of = new Int32Array(was.length / 3).fill(-1);
    pieces.forEach((list, i) => { for (const t of list) for (let k = 0; k < 3; k++) this.of[x[3 * t + k]!] = i; });
    this.places = Uint32Array.from(pieces.length < 2 ? [] : pieces.flatMap((list) => Array.from({ length: this.each }, (_, i) => x[3 * list[Math.floor((i * list.length) / this.each)]!]!)));
    this.was = this.depths(was);
  }
  /** Whether a whole piece lies in another one now and did not before: then the two skins do not cross any more. */
  swallows(now: Float32Array): boolean {
    if (!this.places.length) return false;
    const is = this.depths(now);
    for (let i = 0; i < is.length; i += this.each) { let all = true; for (let k = 0; k < this.each; k++) all &&= is[i + k]! > this.was[i + k]!; if (all) return true; }
    return false;
  }
  private depths(p: Float32Array): Int32Array {
    const { places, of, x } = this, n = places.length, above = new Int32Array(n), below = new Int32Array(n);
    if (!n) return above;
    // A hair beside the corners and edges, where a line would meet two triangles or none.
    const qx = Float64Array.from(places, (v) => p[3 * v]! + 1.37e-5), qy = Float64Array.from(places, (v) => p[3 * v + 1]! + 2.11e-5);
    const x0 = qx.reduce((a, b) => Math.min(a, b)), y0 = qy.reduce((a, b) => Math.min(a, b)), cells = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(n)))), cell = Math.max(1e-6, qx.reduce((a, b) => Math.max(a, b)) - x0, qy.reduce((a, b) => Math.max(a, b)) - y0) / cells * (1 + 1e-9);
    const first = new Int32Array(cells * cells).fill(-1), next = new Int32Array(n), cellOf = (c: number, from: number): number => Math.max(0, Math.min(cells - 1, Math.floor((c - from) / cell)));
    for (let i = 0; i < n; i++) { const c = cellOf(qx[i]!, x0) * cells + cellOf(qy[i]!, y0); next[i] = first[c]!; first[c] = i; }
    const x1 = x0 + cells * cell, y1 = y0 + cells * cell;
    for (let t = 0; t < x.length; t += 3) {
      const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!, ax = p[a]!, ay = p[a + 1]!, bx = p[b]!, by = p[b + 1]!, cx = p[c]!, cy = p[c + 1]!, lx = Math.min(ax, bx, cx), hx = Math.max(ax, bx, cx), ly = Math.min(ay, by, cy), hy = Math.max(ay, by, cy);
      if (hx < x0 || lx > x1 || hy < y0 || ly > y1) continue;
      const mine = of[x[t]!];
      for (let i = cellOf(lx, x0), ie = cellOf(hx, x0); i <= ie; i++) for (let j = cellOf(ly, y0), je = cellOf(hy, y0); j <= je; j++) for (let q = first[i * cells + j]!; q >= 0; q = next[q]!) {
        const px = qx[q]!, py = qy[q]!;
        if (px < lx || px > hx || py < ly || py > hy || of[places[q]!] === mine) continue;
        const u = (bx - px) * (cy - py) - (by - py) * (cx - px), v = (cx - px) * (ay - py) - (cy - py) * (ax - px), w = (ax - px) * (by - py) - (ay - py) * (bx - px), all = u + v + w;
        if (!all || !((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0))) continue;
        // Going up, out through a skin that looks up and into one that looks down; going down the other way round.
        if ((u * p[a + 2]! + v * p[b + 2]! + w * p[c + 2]!) / all > p[3 * places[q]! + 2]!) above[q]! += Math.sign(all); else below[q]! -= Math.sign(all);
      }
    }
    return above.map((c, i) => Math.min(c, below[i]!));
  }
}
