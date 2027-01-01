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
 * Stops after `limit` pairs. `fresh`: the tree that comes along was made of these very points, and not of where they were before.
 */
export function crossings(pos: Float32Array, idx: Uint32Array, only?: (triangle: number) => boolean, limit = Infinity, known?: TriTree, fresh = !known): Crossing[] {
  const out: Crossing[] = [], n = idx.length / 3, tree = known ?? new TriTree(pos, idx);
  // Looked at once for each of a dozen neighbours: the box round each triangle.
  const box = new Float32Array(6 * n);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const a = pos[3 * idx[3 * t]! + k]!, b = pos[3 * idx[3 * t + 1]! + k]!, c = pos[3 * idx[3 * t + 2]! + k]!;
    box[6 * t + k] = Math.min(a, b, c);
    box[6 * t + 3 + k] = Math.max(a, b, c);
  }
  const marks = only && Uint8Array.from({ length: n }, (_, t) => (only(t) ? 1 : 0)), many = marks ? marks.reduce((a, b) => a + b, 0) : n;
  if (fresh && many > n / 20) {
    const all = together(pos, idx, marks, limit, tree, box);
    if (all) return all;
  }
  for (let t = 0; t < n && out.length < limit; t++) {
    if (marks && !marks[t]) continue;
    const x0 = box[6 * t]!, y0 = box[6 * t + 1]!, z0 = box[6 * t + 2]!, x1 = box[6 * t + 3]!, y1 = box[6 * t + 4]!, z1 = box[6 * t + 5]!;
    tree.query(x0, y0, z0, x1, y1, z1, (u) => {
      const q = 6 * u;
      if (u === t || box[q]! > x1 || box[q + 3]! < x0 || box[q + 1]! > y1 || box[q + 4]! < y0 || box[q + 2]! > z1 || box[q + 5]! < z0) return;
      if (u < t && (!marks || marks[u])) return; // the pair was seen from the other side
      const depthMm = crossingDepth(pos, idx, t, u);
      if (depthMm > 0) out.push({ a: t, b: u, depthMm });
    });
  }
  return out;
}

/** Triangles that lie beside each other ask the tree together: so many at a time, in a box of so many times their usual size. */
const TOGETHER = 8, REACH = 5;
/** All crossing pairs in the order in which each triangle by itself finds them, in a fraction of the time; null when there are `limit` or more. */
function together(pos: Float32Array, idx: Uint32Array, marks: Uint8Array | undefined, limit: number, tree: TriTree, box: Float32Array): Crossing[] | null {
  const n = idx.length / 3, line = new Uint32Array(n), place = new Uint32Array(n), out: Crossing[] = [];
  // As the tree goes through them: near ones follow each other, and whatever is asked of it, it answers in this order.
  let end = 0;
  tree.query(-Infinity, -Infinity, -Infinity, Infinity, Infinity, Infinity, (t) => { place[t] = end; line[end++] = t; });
  const near: number[] = [], add = (u: number): void => { near.push(u); };
  let size = 0;
  for (let q = 0; q < box.length; q += 6) size += Math.max(box[q + 3]! - box[q]!, box[q + 4]! - box[q + 1]!, box[q + 5]! - box[q + 2]!) / n;
  for (let from = 0, to = 0; from < n; from = to) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (; to < n && to < from + TOGETHER; to++) {
      const t = line[to]!, q = 6 * t;
      if (marks && !marks[t]) continue;
      const a = Math.min(x0, box[q]!), b = Math.min(y0, box[q + 1]!), c = Math.min(z0, box[q + 2]!), d = Math.max(x1, box[q + 3]!), e = Math.max(y1, box[q + 4]!), f = Math.max(z1, box[q + 5]!);
      // The next one lies elsewhere: it is asked for with those after it.
      if (x0 <= x1 && Math.max(d - a, e - b, f - c) > REACH * size) break;
      [x0, y0, z0, x1, y1, z1] = [a, b, c, d, e, f];
    }
    if (x0 > x1) continue;
    near.length = 0;
    tree.query(x0, y0, z0, x1, y1, z1, add);
    for (let i = from; i < to; i++) {
      const t = line[i]!, a = 6 * t;
      if (marks && !marks[t]) continue;
      for (const u of near) {
        const q = 6 * u;
        if (box[q]! > box[a + 3]! || box[q + 3]! < box[a]! || box[q + 1]! > box[a + 4]! || box[q + 4]! < box[a + 1]! || box[q + 2]! > box[a + 5]! || box[q + 5]! < box[a + 2]!) continue;
        if (u === t || (u < t && (!marks || marks[u]))) continue;
        const depthMm = crossingDepth(pos, idx, t, u);
        if (depthMm > 0 && out.push({ a: t, b: u, depthMm }) >= limit) return null;
      }
    }
  }
  return out.sort((c, d) => c.a - d.a || place[c.b]! - place[d.b]!);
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
