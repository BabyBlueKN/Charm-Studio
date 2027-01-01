/**
 * The areas of a model between its grooves (CX-67; owner, 2026-12-24, of a striped sleeve: "make each stripe more clear"): the stripes of a
 * puffed sleeve, the folds of a skirt, the plates of a shell. Only the shape counts, never the colours, as those are what is wrong.
 *
 *  1. A groove is where a point lies deeper than the skin round it once that is smoothed, by more than so many hundredths of a mm.
 *  2. Every point is some way from the nearest groove. An area is a place where that is much, and two such places are two areas when one has to
 *     go through a narrow neck from one to the other: so a groove that fades out does not join what lies on both sides of it.
 *  3. From their middles all areas grow at once, slowly through grooves, until they meet. Where a groove has faded out they meet halfway, which
 *     is along the line it was following.
 *
 * The regions of `regionTree` were tried first: on a sleeve of 12 stripes whose grooves fade out they joined neighbours through the ends.
 */
import { SmallestCut } from './minCut';
import { neighboursOf } from './regions';
import type { TriMesh } from './types';

export interface PlateSizes {
  /** Grooves are looked for as wide as this, mm, against the skin this much wider. */
  grooveMm: number;
  aroundMm: number;
  /** A neck this narrow, as a share of the narrower area, divides two areas. */
  neck: number;
  /** The middle of an area: further from the grooves than this share of its half width. */
  middle: number;
  /** Growing through a groove costs so many times its width more. */
  through: number;
  /** The edge moves up to so far to the bottom of its groove, mm. */
  edgeMm: number;
  /** An edge in a groove as deep as this costs about a third, mm. */
  lowMm: number;
  /** An island up to this share of the area goes with it. */
  islandShare: number;
}
export interface Plates {
  /** The area each point of the surface is in. */
  of: Int32Array;
  /** How deep each point lies in a groove, mm. */
  deep: Float32Array;
}

/** The points beside each point: those of point v are `to` from `first[v]` on. A pair is there once for each triangle it is a side of. */
interface Skin { first: Int32Array; to: Int32Array; long: Float32Array; /** The mean of the squares of those. */ square: Float32Array; normal: Float32Array; points: number }
function skinOf({ positions: p, indices: x }: TriMesh): Skin {
  const points = p.length / 3, first = new Int32Array(points + 1), normal = new Float32Array(3 * points);
  for (const v of x) first[v + 1]! += 2;
  for (let v = 0; v < points; v++) first[v + 1]! += first[v]!;
  const at = first.slice(), to = new Int32Array(2 * x.length), long = new Float32Array(to.length), square = new Float32Array(points);
  for (let i = 0; i < x.length; i += 3) {
    const a = x[i]!, b = x[i + 1]!, c = x[i + 2]!;
    to[at[a]!++] = b; to[at[a]!++] = c; to[at[b]!++] = a; to[at[b]!++] = c; to[at[c]!++] = a; to[at[c]!++] = b;
    const ux = p[3 * b]! - p[3 * a]!, uy = p[3 * b + 1]! - p[3 * a + 1]!, uz = p[3 * b + 2]! - p[3 * a + 2]!, vx = p[3 * c]! - p[3 * a]!, vy = p[3 * c + 1]! - p[3 * a + 1]!, vz = p[3 * c + 2]! - p[3 * a + 2]!;
    for (const v of [a, b, c]) { normal[3 * v]! += uy * vz - uz * vy; normal[3 * v + 1]! += uz * vx - ux * vz; normal[3 * v + 2]! += ux * vy - uy * vx; }
  }
  for (let v = 0; v < points; v++) {
    let sum = 0;
    for (let i = first[v]!; i < first[v + 1]!; i++) { const o = to[i]!, d = Math.hypot(p[3 * v]! - p[3 * o]!, p[3 * v + 1]! - p[3 * o + 1]!, p[3 * v + 2]! - p[3 * o + 2]!); long[i] = d; sum += d * d; }
    square[v] = sum / Math.max(1, first[v + 1]! - first[v]!);
    const l = Math.hypot(normal[3 * v]!, normal[3 * v + 1]!, normal[3 * v + 2]!) || 1;
    for (let k = 0; k < 3; k++) normal[3 * v + k]! /= l;
  }
  return { first, to, long, square, normal, points };
}

/** Values of the points smoothed over so many mm of skin, as heat spreads; `dim` values for each point. */
function smoothed({ square, points }: Skin, way: Way, values: Float32Array<ArrayBufferLike>, dim: number, mm: number): Float32Array<ArrayBufferLike> {
  const usual = Float32Array.from(square).sort()[points >> 1]! || 1, time = (mm * mm) / 2, rounds = Math.max(4, Math.min(60, Math.ceil(time / (0.2 * usual)))), step = (4 * time) / rounds;
  // In the order the surface goes: a file has its points in any order, and then most of the time went into fetching neighbors from all over the memory.
  const { order, first: start, to: beside } = way, part = new Float64Array(points), count = values.length;
  let now: Float32Array<ArrayBufferLike> = new Float32Array(count), next: Float32Array<ArrayBufferLike> = new Float32Array(count);
  for (let i = 0; i < points; i++) {
    const v = order[i]!;
    part[i] = Math.min(0.8, step / Math.max(1e-9, square[v]!));
    for (let d = 0; d < dim; d++) now[dim * i + d] = values[dim * v + d]!;
  }
  for (let round = 0; round < rounds; round++) {
    if (dim === 3) for (let i = 0; i < points; i++) {
      const from = start[i]!, end = start[i + 1]!, o = 3 * i, x = now[o]!, y = now[o + 1]!, z = now[o + 2]!;
      if (end <= from) { next[o] = x; next[o + 1] = y; next[o + 2] = z; continue; }
      let sx = 0, sy = 0, sz = 0;
      for (let j = from; j < end; j++) { const q = 3 * beside[j]!; sx += now[q]!; sy += now[q + 1]!; sz += now[q + 2]!; }
      const w = part[i]!, many = end - from;
      next[o] = x + w * (sx / many - x);
      next[o + 1] = y + w * (sy / many - y);
      next[o + 2] = z + w * (sz / many - z);
    }
    else for (let i = 0; i < points; i++) {
      const from = start[i]!, end = start[i + 1]!, w = part[i]!;
      for (let d = 0; d < dim; d++) {
        let sum = 0;
        for (let j = from; j < end; j++) sum += now[dim * beside[j]! + d]!;
        const was = now[dim * i + d]!;
        next[dim * i + d] = end > from ? was + w * (sum / (end - from) - was) : was;
      }
    }
    [now, next] = [next, now];
  }
  for (let i = 0; i < points; i++) for (let d = 0; d < dim; d++) next[dim * order[i]! + d] = now[dim * i + d]!;
  return next;
}
/** The points in the order in which one goes over the surface, from each to those beside it, and their neighbors by that order, each in the place it had. */
interface Way { order: Int32Array; first: Int32Array; to: Int32Array }
function wayOver({ first, to, points }: Skin): Way {
  const order = new Int32Array(points), at = new Int32Array(points).fill(-1), start = new Int32Array(points + 1), beside = new Int32Array(to.length);
  let end = 0;
  for (let v = 0, i = 0; v < points; v++) {
    if (at[v]! >= 0) continue;
    at[v] = end;
    order[end++] = v;
    for (; i < end; i++) { const u = order[i]!; for (let j = first[u]!; j < first[u + 1]!; j++) { const o = to[j]!; if (at[o]! < 0) { at[o] = end; order[end++] = o; } } }
  }
  for (let i = 0, j = 0; i < points; i++) { const v = order[i]!; for (let k = first[v]!; k < first[v + 1]!; k++) beside[j++] = at[to[k]!]!; start[i + 1] = j; }
  return { order, first: start, to: beside };
}

/** How deep each point of a surface lies in a groove, mm; below 0 on a ridge. Some seconds on a million triangles, so once for each shape. */
export interface Grooves { skin: Skin; deep: Float32Array }
export function groovesOf(mesh: TriMesh, { grooveMm, aroundMm }: Pick<PlateSizes, 'grooveMm' | 'aroundMm'>): Grooves {
  const skin = skinOf(mesh), way = wayOver(skin), p = mesh.positions, even = smoothed(skin, way, p, 3, grooveMm), h = new Float32Array(skin.points);
  for (let v = 0; v < skin.points; v++) for (let k = 0; k < 3; k++) h[v]! += (even[3 * v + k]! - p[3 * v + k]!) * skin.normal[3 * v + k]!;
  // A round body bends away everywhere: a groove is what is deeper than its surroundings.
  const round = smoothed(skin, way, h, 1, aroundMm);
  return { skin, deep: h.map((v, i) => v - round[i]!) };
}

/** The areas between grooves at least `leastMm` deep. */
export function platesOf({ skin: { first, to, long, points }, deep }: Grooves, leastMm: number, { neck, middle, through }: Pick<PlateSizes, 'neck' | 'middle' | 'through'>): Plates {
  const off = new Float64Array(points).fill(Infinity), queue = new Queue();
  for (let v = 0; v < points; v++) if (deep[v]! > leastMm) { off[v] = 0; queue.add(0, v); }
  while (queue.size) {
    const { key, v } = queue.take();
    if (key > off[v]!) continue;
    for (let i = first[v]!; i < first[v + 1]!; i++) { const o = to[i]!, d = key + long[i]!; if (d < off[o]!) { off[o] = d; queue.add(d, o); } }
  }
  // A body without any groove is one area.
  for (let v = 0; v < points; v++) if (off[v] === Infinity) off[v] = 1000;
  // From the furthest point down: each top begins an area; two that meet are one when the way between them is wide.
  const order = Uint32Array.from({ length: points }, (_, i) => i).sort((a, b) => off[b]! - off[a]! || a - b), area = new Int32Array(points).fill(-1), up: number[] = [], top: number[] = [];
  const root = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]!]!; return a; };
  for (const v of order) {
    if (!off[v]) break;
    let best = -1;
    const near = new Set<number>();
    for (let i = first[v]!; i < first[v + 1]!; i++) { const a = area[to[i]!]!; if (a >= 0) near.add(root(a)); }
    for (const a of near) if (best < 0 || top[a]! > top[best]! || (top[a] === top[best] && a < best)) best = a;
    if (best < 0) { area[v] = up.length; up.push(up.length); top.push(off[v]!); continue; }
    area[v] = best;
    for (const a of near) if (a !== best && off[v]! >= neck * top[a]!) up[a] = best;
  }
  // All grow from their middles, a wide one from further within, so that each is at its own grooves at the same time.
  const of = new Int32Array(points).fill(-1), at = new Float64Array(points).fill(Infinity), widest = top.reduce((m, v) => Math.max(m, v), 0);
  for (let v = 0; v < points; v++) if (area[v]! >= 0) { const a = root(area[v]!); if (off[v]! > middle * top[a]!) { of[v] = a; at[v] = (1 - middle) * (widest - top[a]!); queue.add(at[v]!, v); } }
  while (queue.size) {
    const { key, v } = queue.take();
    if (key > at[v]!) continue;
    for (let i = first[v]!; i < first[v + 1]!; i++) {
      const o = to[i]!, d = key + long[i]! * (1 + through * Math.min(1, Math.max(0, (deep[v]! + deep[o]!) / 2 / leastMm)));
      if (d < at[o]!) { at[o] = d; of[o] = of[v]!; queue.add(d, o); }
    }
  }
  return { of, deep };
}

/** See `shapesOf`. */
const HALF = 0.5;
/**
 * The same for small shapes that stand out of what they lie on, such as crossed ribbons 1 to 2 mm wide (CX-83): how far it is to a groove says little
 * there, as the groove is as wide as they are, but each of them is an island above the grooves round it. So the skin is filled from its highest places down
 * to the grooves, and where two of them meet is the bottom of a groove, to the point. One that stands out by less than `leastMm` is a part of the other,
 * and so is one that the way to the other goes down less than `HALF` of its height from: the uneven back of one ribbon.
 */
export function shapesOf({ skin: { first, to, points }, deep }: Grooves, leastMm: number): Plates {
  const order = Uint32Array.from({ length: points }, (_, i) => i).sort((a, b) => deep[a]! - deep[b]! || a - b), of = new Int32Array(points).fill(-1), up: number[] = [], high: number[] = [];
  const root = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]!]!; return a; };
  for (const v of order) {
    // The one its deepest way up leads to; the others end here, or are the same when they hardly stand out.
    let best = -1, low = Infinity;
    const near = new Set<number>();
    for (let i = first[v]!; i < first[v + 1]!; i++) { const o = to[i]!; if (of[o]! < 0) continue; const a = root(of[o]!); near.add(a); if (deep[o]! < low || (deep[o] === low && a < best)) { low = deep[o]!; best = a; } }
    if (best < 0) { of[v] = up.length; up.push(up.length); high.push(deep[v]!); continue; }
    for (const a of near) if (a !== best) {
      const b = root(best), [keep, goes] = high[a]! < high[b]! || (high[a] === high[b] && a < b) ? [a, b] : [b, a];
      if (deep[v]! - high[goes]! < leastMm || deep[v]! < HALF * high[goes]!) { up[goes] = keep; best = keep; }
    }
    of[v] = root(best);
  }
  for (let v = 0; v < points; v++) of[v] = root(of[v]!);
  return { of, deep };
}

/**
 * The triangles of the area that a triangle is in, with its edge in the bottom of the groove: the cheapest line near where the areas met.
 * `mesh` can be the surface of `plates` with triangles divided since: its first points are those of that one, in their order.
 */
export function plateAt(mesh: TriMesh, { of, deep }: Plates, triangle: number, { edgeMm, lowMm, islandShare }: Pick<PlateSizes, 'edgeMm' | 'lowMm' | 'islandShare'>): { on: Uint8Array; near: Int32Array; /** How deep each point lies in a groove. */ low: Float32Array } {
  const { positions: p, indices: x } = mesh, n = x.length / 3, points = p.length / 3, near = beside(mesh), area = new Int32Array(points).fill(-1), low = new Float32Array(points);
  area.set(of);
  low.set(deep);
  // Points that came since: as those beside them.
  if (points > of.length) for (let left = 1, round = 0; left && round < 50; round++) {
    const next = new Map<number, number>();
    left = 0;
    for (let i = 0; i < x.length; i++) if (area[x[i]!]! < 0) { const t = i - (i % 3); left++; for (let k = 0; k < 3; k++) { const v = x[t + k]!; if (area[v]! >= 0 && !next.has(x[i]!)) next.set(x[i]!, v); } }
    for (const [v, from] of next) { area[v] = area[from]!; low[v] = low[from]!; }
  }
  const labelOf = (t: number): number => { const a = area[x[3 * t]!]!, b = area[x[3 * t + 1]!]!, c = area[x[3 * t + 2]!]!; return b === c ? b : a; }, want = labelOf(triangle), on = new Uint8Array(n);
  for (let t = 0; t < n; t++) if (labelOf(t) === want) on[t] = 1;
  on[triangle] = 1;
  // The skin near its edge, and how far each triangle there is from it.
  const middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3, across = (t: number, o: number): number => Math.hypot(middle(t, 0) - middle(o, 0), middle(t, 1) - middle(o, 1), middle(t, 2) - middle(o, 2));
  const far = new Map<number, number>(), queue = new Queue();
  for (let t = 0; t < n; t++) if (on[t]) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !on[o]) for (const q of [t, o]) if (!far.has(q)) { far.set(q, 0); queue.add(0, q); } }
  while (queue.size) {
    const { key, v: t } = queue.take();
    if (key > far.get(t)!) continue;
    for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || on[o] !== on[t]) continue; const d = key + across(t, o); if (d <= edgeMm && d < (far.get(o) ?? Infinity)) { far.set(o, d); queue.add(d, o); } }
  }
  const list = [...far.keys()].sort((a, b) => a - b), place = new Map(list.map((t, i) => [t, i])), cut = new SmallestCut(list.length, Math.ceil(1.5 * list.length));
  list.forEach((t, i) => {
    let held = false, mean = 0;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0) continue;
      const j = place.get(o), d = across(t, o);
      mean += d / 3;
      if (j === undefined) held = true;
      else if (o > t) {
        const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, cost = Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!) * (0.05 + Math.exp(-(low[a]! + low[b]!) / 2 / lowMm));
        cut.join(i, j, cost, cost);
      }
    }
    // It costs a little to move, more the further it goes.
    const tie = held ? 1e6 : 0.02 * mean * mean * (far.get(t)! / edgeMm) ** 2;
    if (on[t]) cut.tie(i, tie, 0); else cut.tie(i, 0, tie);
  });
  const inside = cut.run();
  list.forEach((t, i) => { on[t] = inside[i]!; });
  return { on: whole(on, near, triangle, mesh, islandShare), near, low };
}
/** The share of the edge of an area that lies in a groove at least so deep. */
export function heldShare({ positions: p, indices: x }: TriMesh, { on, near, low }: ReturnType<typeof plateAt>, leastMm: number): number {
  let all = 0, held = 0;
  for (let t = 0; t < on.length; t++) if (on[t]) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o >= 0 && on[o]) continue;
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, long = Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
    all += long;
    if ((low[a]! + low[b]!) / 2 >= leastMm) held += long;
  }
  return all ? held / all : 0;
}
/** The last surface asked for: what lights up under the pointer is mostly on the same one, and so is the click after it. */
let last: { of: Uint32Array; near: Int32Array } | null = null;
function beside({ positions, indices }: TriMesh): Int32Array {
  if (last?.of !== indices) last = { of: indices, near: neighboursOf(indices, positions.length / 3) };
  return last.near;
}
/** Only what hangs together with a triangle, and what lies as an island in it. */
function whole(on: Uint8Array, near: Int32Array, triangle: number, { positions: p, indices: x }: TriMesh, islandShare: number): Uint8Array {
  const n = on.length, out = new Uint8Array(n), list = [triangle], seen = new Uint8Array(n);
  on[triangle] = 1;
  out[triangle] = 1;
  let mine = 0;
  const areaOf = (t: number): number => { const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!); return Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; };
  for (const t of list) { mine += areaOf(t); for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && on[o] && !out[o]) { out[o] = 1; list.push(o); } } }
  for (const start of list) for (let k = 0; k < 3; k++) {
    const first = near[3 * start + k]!;
    if (first < 0 || out[first] || seen[first]) continue;
    const hole = [first];
    let sum = 0, open = false;
    seen[first] = 1;
    for (const t of hole) { sum += areaOf(t); if (sum > islandShare * mine) open = true; if (open) break; for (let j = 0; j < 3; j++) { const o = near[3 * t + j]!; if (o >= 0 && !out[o] && !seen[o]) { seen[o] = 1; hole.push(o); } } }
    if (!open) for (const t of hole) out[t] = 1;
  }
  return out;
}

/** The smallest key first; of the same keys the lower number, so that every run gives the same. */
class Queue {
  private keys: number[] = [];
  private items: number[] = [];
  get size(): number { return this.keys.length; }
  private before(key: number, v: number, i: number): boolean { return key < this.keys[i]! || (key === this.keys[i] && v < this.items[i]!); }
  add(key: number, v: number): void {
    let i = this.keys.length;
    this.keys.push(key);
    this.items.push(v);
    while (i) { const up = (i - 1) >> 1; if (!this.before(key, v, up)) break; this.keys[i] = this.keys[up]!; this.items[i] = this.items[up]!; i = up; }
    this.keys[i] = key;
    this.items[i] = v;
  }
  take(): { key: number; v: number } {
    const first = { key: this.keys[0]!, v: this.items[0]! }, key = this.keys.pop()!, v = this.items.pop()!, n = this.keys.length;
    if (!n) return first;
    let i = 0;
    for (;;) {
      let down = 2 * i + 1;
      if (down >= n) break;
      if (down + 1 < n && this.before(this.keys[down + 1]!, this.items[down + 1]!, down)) down++;
      if (this.before(key, v, down)) break;
      this.keys[i] = this.keys[down]!;
      this.items[i] = this.items[down]!;
      i = down;
    }
    this.keys[i] = key;
    this.items[i] = v;
    return first;
  }
}
