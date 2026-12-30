/** Triangles that pass through each other. An edge must go strictly through the other triangle; touching does not count,
 * and neither does passing exactly through an edge or a corner, which real coordinates practically never do. */
import { TriTree } from './tree';
import type { Vec3 } from './types';

export interface Crossing {
  a: number;
  b: number;
  /** How far one of the two must move to be free of the other, in mm: the edge back out, or sideways past the border. */
  depthMm: number;
}

/** Six times the signed volume of the tetrahedron a, b, c, d, from vertex offsets into `p`. */
function orient(p: Float32Array, a: number, b: number, c: number, d: number): number {
  const dx = p[d]!, dy = p[d + 1]!, dz = p[d + 2]!;
  const ax = p[a]! - dx, ay = p[a + 1]! - dy, az = p[a + 2]! - dz;
  const bx = p[b]! - dx, by = p[b + 1]! - dy, bz = p[b + 2]! - dz;
  const cx = p[c]! - dx, cy = p[c + 1]! - dy, cz = p[c + 2]! - dz;
  return ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
}

function edgeThrough(pos: Float32Array, p: number, q: number, a: number, b: number, c: number): number {
  if (p === a || p === b || p === c || q === a || q === b || q === c) return 0;
  const s = orient(pos, a, b, c, p), t = orient(pos, a, b, c, q);
  if (!((s > 0 && t < 0) || (s < 0 && t > 0))) return 0;
  const x = orient(pos, p, q, a, b), y = orient(pos, p, q, b, c), z = orient(pos, p, q, c, a);
  if (!((x > 0 && y > 0 && z > 0) || (x < 0 && y < 0 && z < 0))) return 0;
  const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!;
  const vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
  const area2 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  if (!area2) return 0;
  const side = (i: number, j: number, part: number): number => (part / (x + y + z)) * (area2 / Math.hypot(pos[j]! - pos[i]!, pos[j + 1]! - pos[i + 1]!, pos[j + 2]! - pos[i + 2]!));
  return Math.min(Math.abs(s) / area2, Math.abs(t) / area2, side(a, b, x), side(b, c, y), side(c, a, z));
}

/** How far two triangles pass through each other, mm; 0 when they do not. */
export function crossingDepth(pos: Float32Array, idx: Uint32Array, t: number, u: number): number {
  const a = 3 * idx[3 * t]!, b = 3 * idx[3 * t + 1]!, c = 3 * idx[3 * t + 2]!, d = 3 * idx[3 * u]!, e = 3 * idx[3 * u + 1]!, f = 3 * idx[3 * u + 2]!;
  // A side with a point of the other triangle never counts. So with two points in common none does, and with one only the side across from it: nearly
  // all the pairs of a closed surface are such.
  const ofA = a === d || a === e || a === f, ofB = b === d || b === e || b === f, ofC = c === d || c === e || c === f;
  if (ofA ? ofB || ofC : ofB && ofC) return 0;
  if (ofA || ofB || ofC) {
    const ofD = d === a || d === b || d === c, ofE = !ofD && (e === a || e === b || e === c);
    return Math.max(
      ofA ? sideThrough(pos, b, c, d, e, f) : ofB ? sideThrough(pos, c, a, d, e, f) : sideThrough(pos, a, b, d, e, f),
      ofD ? sideThrough(pos, e, f, a, b, c) : ofE ? sideThrough(pos, f, d, a, b, c) : sideThrough(pos, d, e, a, b, c),
    );
  }
  return Math.max(sidesThrough(pos, a, b, c, d, e, f), sidesThrough(pos, d, e, f, a, b, c));
}
/** `edgeThrough` for a side that mostly lies all on one side of the other triangle. */
function sideThrough(pos: Float32Array, p: number, q: number, a: number, b: number, c: number): number {
  const s = orient(pos, a, b, c, p), t = orient(pos, a, b, c, q);
  return (s > 0 && t < 0) || (s < 0 && t > 0) ? edgeThrough(pos, p, q, a, b, c) : 0;
}
/** How deep the sides of a b c go through d e f. On which side of it each corner lies is worked out once: mostly all lie on one, and then no side goes through. */
function sidesThrough(pos: Float32Array, a: number, b: number, c: number, d: number, e: number, f: number): number {
  const u = orient(pos, d, e, f, a), v = orient(pos, d, e, f, b), w = orient(pos, d, e, f, c);
  if (!((u > 0 || v > 0 || w > 0) && (u < 0 || v < 0 || w < 0))) return 0;
  return Math.max(edgeThrough(pos, a, b, d, e, f), edgeThrough(pos, b, c, d, e, f), edgeThrough(pos, c, a, d, e, f));
}

/**
 * Crossing pairs, each once. `only` limits the search to pairs with at least one marked triangle.
 * Stops after `limit` pairs.
 */
export function crossings(pos: Float32Array, idx: Uint32Array, only?: (triangle: number) => boolean, limit = Infinity, known?: TriTree): Crossing[] {
  const tree = known ?? new TriTree(pos, idx);
  // A tree that comes along may be of where the points were before.
  if (!only && !known) {
    const all = allCrossings(pos, idx, limit, tree);
    if (all) return all;
  }
  const out: Crossing[] = [];
  const n = idx.length / 3;
  for (let t = 0; t < n && out.length < limit; t++) {
    const marked = only?.(t) ?? true;
    if (!marked) continue;
    const a = 3 * idx[3 * t]!, b = 3 * idx[3 * t + 1]!, c = 3 * idx[3 * t + 2]!;
    const x0 = Math.min(pos[a]!, pos[b]!, pos[c]!), x1 = Math.max(pos[a]!, pos[b]!, pos[c]!);
    const y0 = Math.min(pos[a + 1]!, pos[b + 1]!, pos[c + 1]!), y1 = Math.max(pos[a + 1]!, pos[b + 1]!, pos[c + 1]!);
    const z0 = Math.min(pos[a + 2]!, pos[b + 2]!, pos[c + 2]!), z1 = Math.max(pos[a + 2]!, pos[b + 2]!, pos[c + 2]!);
    tree.query(x0, y0, z0, x1, y1, z1, (u) => {
      if (u === t || (u < t && (only?.(u) ?? true))) return; // the pair was seen from the other side
      const d = 3 * idx[3 * u]!, e = 3 * idx[3 * u + 1]!, f = 3 * idx[3 * u + 2]!;
      if (Math.min(pos[d]!, pos[e]!, pos[f]!) > x1 || Math.max(pos[d]!, pos[e]!, pos[f]!) < x0) return;
      if (Math.min(pos[d + 1]!, pos[e + 1]!, pos[f + 1]!) > y1 || Math.max(pos[d + 1]!, pos[e + 1]!, pos[f + 1]!) < y0) return;
      if (Math.min(pos[d + 2]!, pos[e + 2]!, pos[f + 2]!) > z1 || Math.max(pos[d + 2]!, pos[e + 2]!, pos[f + 2]!) < z0) return;
      const depthMm = crossingDepth(pos, idx, t, u);
      if (depthMm > 0) out.push({ a: t, b: u, depthMm });
    });
  }
  return out;
}

/** More than this many times the limit is not collected first: then one triangle after the other is quicker, as that stops at the limit. */
const MOST_TIMES = 4;
/**
 * The same pairs in the same order as one triangle after the other gives, for a whole surface: the triangles of a leaf of the tree lie side by
 * side, so what is near them is looked up once for all of them. Null when there are far more than the limit.
 */
function allCrossings(pos: Float32Array, idx: Uint32Array, limit: number, tree: TriTree): Crossing[] | null {
  const n = idx.length / 3, box = new Float32Array(6 * n), found: Crossing[] = [];
  for (let t = 0; t < n; t++) {
    const a = 3 * idx[3 * t]!, b = 3 * idx[3 * t + 1]!, c = 3 * idx[3 * t + 2]!;
    for (let k = 0; k < 3; k++) {
      const p = pos[a + k]!, q = pos[b + k]!, r = pos[c + k]!;
      box[6 * t + k] = Math.min(p, q, r);
      box[6 * t + 3 + k] = Math.max(p, q, r);
    }
  }
  const near: number[] = [];
  for (const leaf of tree.leaves()) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, first = Infinity;
    for (const t of leaf) {
      const o = 6 * t;
      if (t < first) first = t;
      x0 = Math.min(x0, box[o]!); y0 = Math.min(y0, box[o + 1]!); z0 = Math.min(z0, box[o + 2]!);
      x1 = Math.max(x1, box[o + 3]!); y1 = Math.max(y1, box[o + 4]!); z1 = Math.max(z1, box[o + 5]!);
    }
    near.length = 0;
    tree.query(x0, y0, z0, x1, y1, z1, (u) => {
      const o = 6 * u;
      if (u > first && !(box[o]! > x1 || box[o + 3]! < x0 || box[o + 1]! > y1 || box[o + 4]! < y0 || box[o + 2]! > z1 || box[o + 5]! < z0)) near.push(u);
    });
    for (const t of leaf) {
      const o = 6 * t, a0 = box[o]!, b0 = box[o + 1]!, c0 = box[o + 2]!, a1 = box[o + 3]!, b1 = box[o + 4]!, c1 = box[o + 5]!;
      for (let i = 0; i < near.length; i++) {
        const u = near[i]!, q = 6 * u;
        if (u <= t || box[q]! > a1 || box[q + 3]! < a0 || box[q + 1]! > b1 || box[q + 4]! < b0 || box[q + 2]! > c1 || box[q + 5]! < c0) continue;
        const depthMm = crossingDepth(pos, idx, t, u);
        if (depthMm > 0) found.push({ a: t, b: u, depthMm });
      }
    }
    if (found.length > MOST_TIMES * limit) return null;
  }
  // By their first triangle; those of one triangle stay in the order they were found.
  found.sort((c, d) => c.a - d.a);
  // The search one after the other ends with the triangle that reaches the limit.
  let end = found.length;
  if (end > limit) for (end = limit; end < found.length && found[end]!.a === found[limit - 1]!.a; end++);
  return end < found.length ? found.slice(0, end) : found;
}

/** Where the triangles of a crossing pass through each other: the points where a side of one goes through the other, mostly two. */
export function crossingAt(pos: Float32Array, idx: Uint32Array, { a, b }: Crossing): Vec3[] {
  const out: Vec3[] = [], corners = (t: number): [number, number, number] => [3 * idx[3 * t]!, 3 * idx[3 * t + 1]!, 3 * idx[3 * t + 2]!];
  for (const [t, u] of [[a, b], [b, a]] as const) {
    const s = corners(t), [d, e, f] = corners(u);
    for (let i = 0; i < 3; i++) {
      const p = s[i]!, q = s[(i + 1) % 3]!;
      if (!edgeThrough(pos, p, q, d, e, f)) continue;
      const v = orient(pos, d, e, f, p), w = v / (v - orient(pos, d, e, f, q));
      out.push([0, 1, 2].map((k) => pos[p + k]! + w * (pos[q + k]! - pos[p + k]!)) as Vec3);
    }
  }
  return out;
}
