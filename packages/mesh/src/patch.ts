/**
 * Closed surfaces that are the same all over but at one place, each cut down to what lies round that place. What is asked of them there, such as
 * what the one has and the other has not, comes out the same, and is worked out from a few thousand triangles instead of a whole figure.
 *
 * What stays is every triangle that is not in all of them, and every other one whose box reaches into the block round those. Not a point of them
 * moves. In place of the rest, which is the same in all of them bit for bit, each gets the same lid: from the border of what stays straight
 * away from the middle of the block, and closed far out. The lid never comes into the block, and inside and outside are told there as before:
 * where the lid alone would tell them otherwise, a large box round everything puts it right. Where any of this cannot be shown, there is no
 * patch, and whoever asked works with the whole surfaces.
 */
import { placesOf } from './topology';
import type { TriMesh, Vec3 } from './types';

export interface Patched {
  positions: Float32Array;
  indices: Uint32Array;
  /** The triangle of the surface it is, -1 on the lid. */
  from: Int32Array;
}
export interface PatchBlock { min: Vec3; max: Vec3 }
export interface PatchSizes {
  /** So far round what differs everything stays, mm. */
  marginMm: number;
  /** With more than this share of the triangles staying it is no gain. */
  mostShare: number;
}

/** `marginMm` as in `PatchSizes`, one after another until one does. */
export interface PatchTries { marginMm: readonly number[]; mostShare: number }

/** The lid is closed this many times as far out as the block reaches from its middle. */
const FAR = 3;
/** Inside the box of the whole the lid goes this share of the way to its sides. */
const INNER = 0.98;
/** From the points far out to where it closes the lid is drawn in so many steps: the first that keeps out of the block. */
const STEPS = [1, 2, 4, 8];
/** The size of the specks that stand in the corners of the box, as a share of it. */
const SPECK = 1e-3;
/** How far from a whole number the turns round a point may come out: they are counted from sums of angles. */
const TURN_SLACK = 1e-4;

/** Null where there is no patch: the surfaces differ all over, or not at all, or the lid cannot be shown to keep out of the block. */
export function patchOf(meshes: readonly TriMesh[], { marginMm, mostShare }: PatchSizes, more?: PatchBlock): { patches: Patched[]; block: PatchBlock } | null {
  const counts = meshes.map((m) => m.indices.length / 3), points = meshes.map((m) => m.positions.length / 3);
  const all = new Float32Array(3 * points.reduce((a, b) => a + b, 0)), starts: number[] = [];
  let at = 0;
  for (const m of meshes) { starts.push(at); all.set(m.positions, 3 * at); at += m.positions.length / 3; }
  // Points at one place have one number in all of them.
  const { of, first } = placesOf(all), corner = (j: number, i: number): number => of[starts[j]! + meshes[j]!.indices[i]!]!;
  const shared = sharedBy(counts, corner, first.length);
  if (!shared) return null;

  /* ---- what differs, and the block round it ---- */
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity], reach = (v: number): void => {
    for (let k = 0; k < 3; k++) { const q = all[3 * first[v]! + k]!; if (q < min[k]!) min[k] = q; if (q > max[k]!) max[k] = q; }
  };
  shared.forEach((yes, j) => yes.forEach((s, t) => { if (!s) for (let k = 0; k < 3; k++) reach(corner(j, 3 * t + k)); }));
  if (more) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, more.min[k]!); max[k] = Math.max(max[k]!, more.max[k]!); }
  if (!(min[0] <= max[0])) return null;
  for (let k = 0; k < 3; k++) { min[k]! -= marginMm; max[k]! += marginMm; }
  const beyond = (a: number, b: number, c: number): boolean => {
    for (let k = 0; k < 3; k++) {
      const u = all[3 * first[a]! + k]!, v = all[3 * first[b]! + k]!, w = all[3 * first[c]! + k]!;
      if ((u < min[k]! && v < min[k]! && w < min[k]!) || (u > max[k]! && v > max[k]! && w > max[k]!)) return true;
    }
    return false;
  };
  const goes = shared.map((yes, j) => yes.map((s, t) => Number(s && beyond(corner(j, 3 * t), corner(j, 3 * t + 1), corner(j, 3 * t + 2)))));
  const stays = goes.map((g) => g.reduce((n, yes) => n + 1 - yes, 0));
  if (stays.some((n, j) => n > mostShare * counts[j]!)) return null;

  /* ---- the lid ---- */
  const border = borderOf(goes[0]!, (i) => corner(0, i), first.length);
  if (!border) return null;
  const c = min.map((v, k) => (v + max[k]!) / 2) as Vec3, ball = Math.hypot(...max.map((v, k) => (v - min[k]!) / 2));
  // The box of the whole: the library puts points in order by it, so with the same one it goes the same way.
  const low: Vec3 = [Infinity, Infinity, Infinity], high: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 3 * points[0]!; i++) { const v = all[i]!, k = i % 3; if (v < low[k]!) low[k] = v; if (v > high[k]!) high[k] = v; }
  let far = FAR * ball;
  for (const loop of border) for (const v of loop) far = Math.max(far, 1.01 * Math.hypot(...c.map((q, k) => all[3 * first[v]! + k]! - q)));
  const lid: number[] = [], tris: number[] = [], loops = border.map((loop) => loop.map((v) => first[v]!));
  // The points of the lid are numbered from -1 down, those of the border by where they stand in `all`.
  const put = (p: readonly number[]): number => (lid.push(Math.fround(p[0]!), Math.fround(p[1]!), Math.fround(p[2]!)), -lid.length / 3);
  const where = (v: number): [ArrayLike<number>, number] => (v < 0 ? [lid, -3 * v - 3] : [all, 3 * v]), one = new Float32Array(9);
  const corners = (list: readonly number[], t: number): Float32Array => { for (let k = 0; k < 3; k++) { const [q, i] = where(list[t + k]!); for (let n = 0; n < 3; n++) one[3 * k + n] = q[i + n]!; } return one; };
  for (const loop of loops) {
    const ways = loop.map((v) => { const d = c.map((q, k) => all[3 * v + k]! - q), l = Math.hypot(...d); return d.map((q) => q / l) as Vec3; });
    // As few points far out as will do: a border runs in a zigzag, and a lid that follows it lies in folds that cross each other.
    let made: number[] | null = null;
    for (const inBox of [true, false]) for (let many = 1; !made && many <= 4 * loop.length; many *= 2) for (const steps of many > 1 ? STEPS : [0]) if ((made = closing(loop, ways, Math.min(many, loop.length), steps, inBox))) break;
    if (!made) return null;
    for (const v of made) tris.push(v);
  }
  /** A lid over one loop: each stretch of it runs to a point far out, `many` in all, and those are drawn together. Null where a triangle of it comes into the block. */
  function closing(loop: readonly number[], ways: readonly Vec3[], many: number, steps: number, inBox: boolean): number[] | null {
    const before = lid.length, out: number[] = [], n = loop.length, from = (g: number): number => Math.floor((g * n) / many), mean = (list: readonly Vec3[]): Vec3 | null => { const m = [0, 1, 2].map((k) => list.reduce((q, w) => q + w[k]!, 0)), l = Math.hypot(...m); return l > 1e-3 * list.length ? (m.map((v) => v / l) as Vec3) : null; };
    const ends = Array.from({ length: many }, (_, g) => mean(ways.slice(from(g), from(g + 1))) ?? ways[from(g)]!), at = (w: Vec3, by: number): number => {
      const most = inBox ? w.reduce((q, v, k) => (v ? Math.min(q, ((v > 0 ? high : low)[k]! - c[k]!) / v) : q), by) : by;
      return put(w.map((v, k) => { const q = c[k]! + (inBox ? Math.min(by, INNER * most) : by) * v; return q; }));
    };
    let ring = ends.map((w) => at(w, many > 1 ? far : 2 * far));
    for (let g = 0; g < many; g++) {
      for (let i = from(g); i < from(g + 1); i++) out.push(loop[i]!, loop[(i + 1) % n]!, ring[g]!);
      if (many > 1) out.push(ring[g]!, loop[from(g + 1) % n]!, ring[(g + 1) % many]!);
    }
    const pole = many > 2 ? poleOf(ends) : null;
    if (many > 2) {
      if (!pole) return (lid.length = before, null);
      for (let s = 1; s < steps; s++) {
        const next = ends.map((w) => at(toward(w, pole, s / steps), far));
        ring.forEach((a, i) => { const j = (i + 1) % many; out.push(a, ring[j]!, next[j]!, a, next[j]!, next[i]!); });
        ring = next;
      }
      const top = at(pole, far);
      ring.forEach((a, i) => out.push(a, ring[(i + 1) % many]!, top));
    }
    for (let t = 0; t < out.length; t += 3) if (meetsBox(corners(out, t), min, max)) return (lid.length = before, null);
    return out;
  }

  /* ---- inside and outside in the block, as before ---- */
  let turns = 0;
  goes[0]!.forEach((yes, t) => { if (yes) turns += angleAt(all, 3 * first[corner(0, 3 * t)]!, 3 * first[corner(0, 3 * t + 1)]!, 3 * first[corner(0, 3 * t + 2)]!, c); });
  for (let t = 0; t < tris.length; t += 3) turns -= angleAt(corners(tris, t), 0, 3, 6, c);
  turns /= 4 * Math.PI;
  const boxes = Math.round(turns);
  if (!(Math.abs(turns - boxes) < TURN_SLACK) || Math.abs(boxes) > 1) return null;
  if (boxes) {
    // It is the box of the whole itself, but where the block reaches out of that.
    const v = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => put(c.map((_, k) => (i & (1 << k) ? (max[k]! < high[k]! ? high[k]! : max[k]! + ball) : min[k]! > low[k]! ? low[k]! : min[k]! - ball))));
    for (const [a, b, d, e] of BOX) for (const [i, j, k] of [[a, b, d], [a, d, e]] as const) tris.push(v[i!]!, v[boxes > 0 ? j! : k!]!, v[boxes > 0 ? k! : j!]!);
  }

  // A speck in two corners of that box keeps it as large as it was.
  const speck = SPECK * Math.max(...high.map((v, k) => v - low[k]!));
  if (!boxes) for (const [at, by] of [[low, speck], [high, -speck]] as const) {
    const v = [put(at), ...[0, 1, 2].map((k) => put(at.map((q, i) => q + (i === k ? by : 0))))] as [number, number, number, number], up = by > 0;
    for (const [i, j, k] of [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]] as const) tris.push(v[i], v[up ? j : k], v[up ? k : j]);
  }

  /* ---- each with it ---- */
  const patches = meshes.map((m, j): Patched => {
    const mine = goes[j]!, own = m.positions.length / 3, now = new Int32Array(own).fill(-1), used: number[] = [], byPlace = new Map<number, number>(), indices = new Uint32Array(3 * stays[j]! + tris.length), from = new Int32Array(indices.length / 3).fill(-1);
    let n = 0;
    for (let t = 0; t < mine.length; t++) if (!mine[t]) for (let k = 0; k < 3; k++) now[m.indices[3 * t + k]!] = 0;
    // Points and triangles keep their order.
    now.forEach((yes, v) => { if (!yes) { now[v] = used.length; used.push(v); } });
    for (let t = 0; t < mine.length; t++) if (!mine[t]) {
      for (let k = 0; k < 3; k++) indices[3 * n + k] = now[m.indices[3 * t + k]!]!;
      from[n++] = t;
    }
    const positions = new Float32Array(3 * used.length + lid.length);
    used.forEach((v, i) => { byPlace.set(of[starts[j]! + v]!, i); for (let k = 0; k < 3; k++) positions[3 * i + k] = m.positions[3 * v + k]!; });
    positions.set(lid, 3 * used.length);
    tris.forEach((v, i) => { indices[3 * n + i] = v < 0 ? used.length - v - 1 : byPlace.get(of[v]!)!; });
    return { positions, indices, from };
  });
  // Closed as they were: the lid has the border the other way round, and that border is the same in all of them.
  return patches.every((q) => shut(q.indices)) ? { patches, block: { min, max } } : null;
}

const BOX = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]] as const;

/** Of each surface a 1 for each triangle that all of them have, with the same corners in the same turn. One that some surface has twice is not shared. */
function sharedBy(counts: readonly number[], corner: (j: number, i: number) => number, points: number): Uint8Array[] | null {
  if (counts.length < 2) return counts.map((n) => new Uint8Array(n).fill(1));
  // The triangles of the first by their lowest corner.
  const n = counts[0]!, start = new Int32Array(points).fill(-1), next = new Int32Array(n), key = new Uint32Array(3 * n);
  const turned = (j: number, t: number, out: Uint32Array | number[], at: number): void => {
    const a = corner(j, 3 * t), b = corner(j, 3 * t + 1), c = corner(j, 3 * t + 2);
    if (a < b && a < c) { out[at] = a; out[at + 1] = b; out[at + 2] = c; } else if (b < c) { out[at] = b; out[at + 1] = c; out[at + 2] = a; } else { out[at] = c; out[at + 1] = a; out[at + 2] = b; }
  };
  for (let t = 0; t < n; t++) { turned(0, t, key, 3 * t); next[t] = start[key[3 * t]!]!; start[key[3 * t]!] = t; }
  const seen = new Uint8Array(n).fill(1), twin = counts.map((m, j) => (j ? new Int32Array(m).fill(-1) : new Int32Array(0))), q = [0, 0, 0];
  for (let t = 0; t < n; t++) for (let u = next[t]!; u >= 0; u = next[u]!) if (key[3 * u + 1] === key[3 * t + 1] && key[3 * u + 2] === key[3 * t + 2]) seen[t] = seen[u] = 0;
  for (let j = 1; j < counts.length; j++) {
    const had = new Uint8Array(n);
    for (let t = 0; t < counts[j]!; t++) {
      turned(j, t, q, 0);
      let u = start[q[0]!]!;
      while (u >= 0 && (key[3 * u + 1] !== q[1] || key[3 * u + 2] !== q[2])) u = next[u]!;
      if (u < 0) continue;
      twin[j]![t] = u;
      if (had[u]! < 2) had[u]!++;
    }
    for (let u = 0; u < n; u++) if (had[u] !== 1) seen[u] = 0;
  }
  return counts.map((m, j) => (j ? twin[j]!.map((u) => (u >= 0 ? seen[u]! : 0)) : seen) as unknown as Uint8Array).map((l) => Uint8Array.from(l));
}

/**
 * The border of the marked triangles of a closed surface as closed loops, in the turn of those triangles: found from the others, which are few.
 * Null when they do not close.
 */
function borderOf(mark: Uint8Array, corner: (i: number) => number, points: number): number[][] | null {
  const open = new Map<number, number>();
  mark.forEach((yes, t) => {
    if (!yes) for (let k = 0; k < 3; k++) {
      const a = corner(3 * t + k), b = corner(3 * t + ((k + 1) % 3)), here = a * points + b, had = open.get(here);
      if (had) { if (had > 1) open.set(here, had - 1); else open.delete(here); } else open.set(b * points + a, (open.get(b * points + a) ?? 0) + 1);
    }
  });
  const sides = new Map<number, number[]>(), loops: number[][] = [];
  // What a side of these waits for is the side of a marked one.
  for (const [side, n] of open) { const a = Math.floor(side / points), list = sides.get(a) ?? []; for (let i = 0; i < n; i++) list.push(side - a * points); sides.set(a, list); }
  for (const [from, list] of sides) while (list.length) {
    const loop = [from];
    let v = list.pop()!;
    while (v !== from) {
      loop.push(v);
      const on = sides.get(v)?.pop();
      if (on === undefined) return null;
      v = on;
    }
    if (loop.length < 3) return null;
    loops.push(loop);
  }
  return loops;
}
/** Whether a triangle, nine numbers, comes into a box: told by the ways in which the two can lie apart. */
export function meetsBox(q: ArrayLike<number>, min: Vec3, max: Vec3): boolean {
  const c = min.map((v, k) => (v + max[k]!) / 2), h = min.map((v, k) => (max[k]! - v) / 2), p = [0, 1, 2].map((i) => [0, 1, 2].map((k) => q[3 * i + k]! - c[k]!)), e = p.map((a, i) => a.map((v, k) => p[(i + 1) % 3]![k]! - v));
  const apart = (a: readonly number[]): boolean => { const d = p.map((v) => v[0]! * a[0]! + v[1]! * a[1]! + v[2]! * a[2]!), r = h[0]! * Math.abs(a[0]!) + h[1]! * Math.abs(a[1]!) + h[2]! * Math.abs(a[2]!); return Math.min(...d) > r || Math.max(...d) < -r; };
  const cross = (a: readonly number[], b: readonly number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  return ![...axes, cross(e[0]!, e[1]!), ...axes.flatMap((a) => e.map((b) => cross(a, b)))].some(apart);
}

/** Where a loop is drawn together, seen from the middle: a way that no point of it lies opposite to. */
function poleOf(ways: readonly Vec3[]): Vec3 | null {
  let best: Vec3 | null = null, most = -0.95;
  const mid = [0, 1, 2].map((k) => ways.reduce((s, w) => s + w[k]!, 0)), l = Math.hypot(...mid), tries: Vec3[] = l > 1e-6 * ways.length ? [mid.map((v) => v / l) as Vec3] : [];
  for (let i = 0; i < 27; i++) { const d = [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1], n = Math.hypot(...d); if (n) tries.push(d.map((v) => v / n) as Vec3); }
  for (const p of tries) {
    const least = ways.reduce((m, w) => Math.min(m, w[0] * p[0] + w[1] * p[1] + w[2] * p[2]), 1);
    if (least > most) [best, most] = [p, least];
  }
  return best;
}
/** From one way to another along the ball, this share of the way. */
function toward(a: Vec3, b: Vec3, share: number): Vec3 {
  const angle = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  if (angle < 1e-9) return a;
  const s = Math.sin(angle), u = Math.sin((1 - share) * angle) / s, v = Math.sin(share * angle) / s;
  return [u * a[0] + v * b[0], u * a[1] + v * b[1], u * a[2] + v * b[2]];
}
/** How much of all around a point a triangle takes up, by its turn: all of them round it make 4 pi. */
function angleAt(p: ArrayLike<number>, i: number, j: number, k: number, c: Vec3): number {
  const ax = p[i]! - c[0], ay = p[i + 1]! - c[1], az = p[i + 2]! - c[2], bx = p[j]! - c[0], by = p[j + 1]! - c[1], bz = p[j + 2]! - c[2], dx = p[k]! - c[0], dy = p[k + 1]! - c[1], dz = p[k + 2]! - c[2];
  const a = Math.sqrt(ax * ax + ay * ay + az * az), b = Math.sqrt(bx * bx + by * by + bz * bz), d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return 2 * Math.atan2(ax * (by * dz - bz * dy) + ay * (bz * dx - bx * dz) + az * (bx * dy - by * dx), a * b * d + (ax * bx + ay * by + az * bz) * d + (bx * dx + by * dy + bz * dz) * a + (dx * ax + dy * ay + dz * az) * b);
}
/** Whether every side of a triangle is met by one other triangle, the other way round. */
function shut(x: Uint32Array): boolean {
  const open = new Set<number>();
  let points = 0;
  for (const v of x) points = Math.max(points, v + 1);
  for (let i = 0; i < x.length; i++) {
    const a = x[i]!, b = x[i % 3 === 2 ? i - 2 : i + 1]!;
    if (a === b) return false;
    if (!open.delete(b * points + a)) { if (open.has(a * points + b)) return false; open.add(a * points + b); }
  }
  return !open.size;
}
