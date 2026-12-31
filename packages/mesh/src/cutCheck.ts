/** Advisory only. All measurements use the kept triangles in model space, before display colour substitution. */
import { skinNormal } from './flakes';
import { insideOutline } from './inlayWay';
import { lostSkin } from './lostSkin';
import { middle } from './partsCheck';
import { rimEdge } from './seamCheck';
import { neighboursOf } from './regions';
import { triangleArea, volume, volumes } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

type Skin = TriMesh & { source: Int32Array };
/** What was asked for: the surface as it was divided on purpose (`evenSeam`), and which triangles of it go to `group`. Its `source` counts like that of the part before the cut. */
export interface AskedArea {
  mesh: Skin;
  on: ArrayLike<number>;
  group: number;
  /** It came out along `way` under something that hangs over it: only what lies inside this outline, seen that way, was to come off. */
  under?: { outline: readonly Vec3[]; way: Vec3 };
  /** It was cut along all that is seen of it from in front: skin inside this outline, between two lashes or under one, may go along. */
  within?: { outline: readonly Vec3[]; way: Vec3 };
}
export interface CutRequest {
  /** One after the other, as they were cut off; what none of them has belongs to group 0. The seam is held against their edges, which are the lines that were cut and not the ragged edge of a colour. */
  areas?: readonly AskedArea[];
  /** Which triangles of the part before the cut show: skin nobody can see is not counted where it lies on the wrong part or is gone. Only asked for when there is any. */
  seen?: () => Uint8Array;
  /** Walls of a chosen part were made thicker, or a hollow in it was filled: skin of its own (`areas`) that this covers is not gone. */
  covered?: boolean;
  line?: readonly Vec3[];
  open?: boolean;
  along?: Vec3;
  plane?: { normal: Vec3; point: Vec3 };
  /** The part has a flat back: what is hollow under its petals was filled on purpose. Skin and seam that the part itself stands in front of, seen along this way out, are not held against the cut. What something else hides is. */
  filled?: Vec3;
  /** The room that was left between the two sides of the joint: that far apart they still belong together. */
  gapMm?: number;
  smoothed?: boolean;
  fallbacks?: string[];
}
export interface CutPlace { look: Vec3; part: number; centre: Vec3; face: TriMesh }
interface Sample extends CutPlace { mm: number }
/** The longest stretch of seam that lies off the line by more than `seamMm`, at its farthest place. */
export interface SeamOff extends Sample { lengthMm: number }
export interface CutCheck {
  max: Sample | null;
  p95: Sample | null;
  off: SeamOff | null;
  patches: (CutPlace & { from: number; to: number; mm2: number; widthMm: number })[];
  missingMm2: number;
  missing: CutPlace | null;
  slivers: (CutPlace & { mm3: number })[];
  /** Small holes where a peg or a pocket broke through the skin. A larger one is told as seam that lies off. */
  holes: (CutPlace & { aroundMm: number })[];
  scraps: (CutPlace & { aroundMm: number })[];
  smoothed: boolean;
  fallbacks: string[];
}
type Part = { mesh: Skin; group: number };
function point(m: TriMesh, e: number): Vec3 {
  const i = 3 * m.indices[e]!;
  return [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!];
}
const next = (e: number) => e % 3 === 2 ? e - 2 : e + 1;
function place(m: TriMesh, part: number, t: number, centre?: Vec3): CutPlace {
  const a = point(m, 3 * t), b = point(m, 3 * t + 1), c = point(m, 3 * t + 2);
  return { part, look: skinNormal([a, b, c]) ?? [0, -1, 0], centre: centre ?? a.map((v, k) => (v + b[k]! + c[k]!) / 3) as Vec3,
    face: { positions: Float32Array.of(...a, ...b, ...c), indices: Uint32Array.of(0, 1, 2) } };
}
const neighbors = (m: Skin) => neighboursOf(m.indices, m.positions.length / 3);
function adjacent(m: Skin) {
  const near = neighbors(m), shell = new Int32Array(m.source.length).fill(-1), queue = new Int32Array(shell.length);
  let shells = 0;
  for (let t = 0; t < shell.length; t++) if (shell[t] === -1) {
    shell[t] = shells;
    queue[0] = t;
    for (let i = 0, n = 1; i < n; i++) {
      const a = 3 * queue[i]!;
      for (let e = a; e < a + 3; e++) {
        const o = near[e]!;
        if (shell[o] === -1) { shell[o] = shells; queue[n++] = o; }
      }
    }
    shells++;
  }
  return { near, shell, shells };
}
/** Same degenerate triangles as the cut yardstick. Each segment gets an exact nearest-point query. */
function segments(p: Float32Array, x: number[]) {
  return x.length ? new TriTree(p, Uint32Array.from(x)) : null;
}
/** The rims of earlier cuts, which this one did not make. */
function earlierRims(m: Skin) {
  const near = neighbors(m), old: number[] = [], x = m.indices;
  for (let e = 0; e < x.length; e++) if (near[e]! >= 0 && rimEdge(m.source, (e / 3) | 0, near[e]!)) old.push(x[e]!, x[next(e)]!, x[e]!);
  return segments(m.positions, old);
}
/** The edge of an area that was asked for, on the skin. */
function edgeOf({ mesh: m, on }: AskedArea, project: (q: Vec3) => Vec3) {
  const near = neighbors(m), x = m.indices, points: number[] = [];
  for (let e = 0; e < x.length; e++) {
    const t = (e / 3) | 0, o = near[e]!;
    if (t < o && !on[t] !== !on[o] && m.source[t] !== -1 && m.source[o] !== -1) points.push(...project(point(m, e)), ...project(point(m, next(e))));
  }
  return segments(Float32Array.from(points), Array.from({ length: points.length / 2 }, (_, i) => 2 * Math.floor(i / 3) + (i % 3) % 2));
}
/** One number for each face of the file. Their IDs are normally dense; a small piece of a large model keeps them in a map. */
function perFace(count: number) {
  const dense = new Int32Array(2 * count).fill(-1), sparse = new Map<number, number>();
  return {
    get: (s: number) => (s >= 0 && s < dense.length ? dense[s]! : sparse.get(s) ?? -1),
    set: (s: number, v: number) => { if (s >= 0 && s < dense.length) dense[s] = v; else sparse.set(s, v); },
  };
}
/** The group that a triangle of a part was meant for. A face that the line itself divides is on both sides of it: there its middle tells. */
function groupsOf(areas: readonly AskedArea[]) {
  const all = areas.map(({ mesh, on, group, under, within }) => {
    const seenIn = under ?? within, inside = seenIn && insideOutline(seenIn.outline, seenIn.way), sides = perFace(mesh.source.length);
    let tree: TriTree | null = null;
    mesh.source.forEach((s, t) => { if (s !== -1) sides.set(s, Math.max(0, sides.get(s)) | (on[t] ? 2 : 1)); });
    return { group, has: (m: Skin, t: number) => {
      const side = sides.get(m.source[t]!);
      if (side < 1 || (side < 3 && !inside)) return side;
      const { centre } = place(m, 0, t), its = side === 3 ? (on[(tree ??= new TriTree(mesh.positions, mesh.indices)).nearestTriangle(...centre)] ? 2 : 1) : side;
      if (its === 2) return under && !inside!(centre) ? 1 : 2;
      return within && inside!(centre) ? -1 : 1;
    } };
  });
  return (m: Skin, t: number): number | undefined => {
    let known = false;
    for (const { group, has } of all) {
      const side = has(m, t);
      if (side === 2) return group;
      known ||= side === 1;
    }
    return known ? 0 : undefined;
  };
}
/** Whether a place lies inside a closed solid: the way out goes through one more side out than in. */
function within(solid: TriTree, at: Vec3): boolean {
  let out = 0;
  solid.ray(at, [0.2718, 0.3141, 0.9097], (_, __, side) => { out += side; });
  return Math.abs(out) === 1;
}
/**
 * `covered`: which part a triangle was meant for. What lies inside that part now is no hole: a wall of its own was put before it on purpose.
 * What of the skin that is gone is a hole and no thin line along the seam: the areas of it that reach further than `widthMm` from all skin that
 * is left, or take `patchMm2` out of one large triangle. `gone`: by face of the file, mm2. Gives all of them together, and the largest triangle.
 */
function holesOf(before: Skin, parts: readonly Part[], gone: Map<number, number>, sizes: { patchMm2: number; widthMm: number }, covered: ((m: Skin, t: number) => number | undefined) | null): { mm2: number; t: number } {
  const near = neighbors(before), done = new Uint8Array(before.source.length), counted = new Set<number>(), kept: number[] = [];
  for (const { mesh: m } of parts) for (let e = 0; e < m.indices.length; e++) if (m.source[(e / 3) | 0] !== -1) kept.push(...point(m, e));
  const left = kept.length ? new TriTree(Float32Array.from(kept), Uint32Array.from({ length: kept.length / 3 }, (_, i) => i)) : null, all = { mm2: 0, t: -1 };
  if (covered) {
    // The skin of a chosen part only: a wall of it that covers skin of the rest is a fault.
    const solids = parts.filter((q) => q.group > 0).map(({ mesh, group }) => ({ group, tree: new TriTree(mesh.positions, mesh.indices) }));
    before.source.forEach((s, t) => {
      const of = gone.has(s) && covered(before, t);
      if (of && solids.some((q) => q.group === of && within(q.tree, place(before, 0, t).centre))) done[t] = 1;
    });
  }
  let most = 0;
  for (let start = 0; start < done.length; start++) {
    if (done[start] || !gone.has(before.source[start]!)) continue;
    const queue = [start], own = { mm2: 0, t: start, most: 0 };
    let hole = false;
    done[start] = 1;
    for (const t of queue) {
      const s = before.source[t]!, mm2 = gone.get(s)!;
      if (!counted.has(s)) { counted.add(s); own.mm2 += mm2; }
      if (mm2 > own.most) { own.most = mm2; own.t = t; }
      hole ||= mm2 >= sizes.patchMm2 || (mm2 > triangleArea(before.positions, before.indices, t) / 2 && (!left || left.nearest(...place(before, 0, t).centre, sizes.widthMm) === Infinity));
      for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !done[o] && gone.has(before.source[o]!)) { done[o] = 1; queue.push(o); } }
    }
    if (!hole) continue;
    all.mm2 += own.mm2;
    if (own.most > most) { most = own.most; all.t = own.t; }
  }
  return all;
}
/** Stretches of seam that lie off, put together where they meet: `a` and `b` are the ends of an edge, -1 where it is back on the line. */
function longest(list: { a: number; b: number; mm: number; far: Sample }[]): SeamOff | null {
  const root = new Map<number, number>();
  const find = (v: number): number => { let r = v; while ((root.get(r) ?? r) !== r) r = root.get(r)!; root.set(v, r); return r; };
  for (const { a, b } of list) if (a >= 0 && b >= 0) root.set(find(a), find(b));
  const runs = new Map<number | object, SeamOff>();
  let best: SeamOff | null = null;
  for (const edge of list) {
    const end = Math.max(edge.a, edge.b), key = end < 0 ? edge : find(edge.a >= 0 ? edge.a : edge.b), run = runs.get(key);
    const now = { ...(run && run.mm >= edge.far.mm ? run : edge.far), lengthMm: (run?.lengthMm ?? 0) + edge.mm };
    runs.set(key, now);
    if (!best || now.lengthMm >= best.lengthMm) best = now;
  }
  return best;
}
function distanceTo({ line, open, along, plane, areas }: CutRequest, into: { offset?: (q: Vec3, side: Vec3) => number }) {
  if (plane) {
    const { normal: n, point: p } = plane, len = Math.hypot(...n);
    return (q: Vec3) => ((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1] + (q[2] - p[2]) * n[2]) / len;
  }
  const n = along && along.map((v) => v / Math.hypot(...along));
  const project = (q: Vec3): Vec3 => {
    if (!n) return q;
    const d = q[0] * n[0]! + q[1] * n[1]! + q[2] * n[2]!;
    return q.map((v, k) => v - d * n[k]!) as Vec3;
  };
  if (line?.length) {
    const x: number[] = [];
    for (let i = 0; i < line.length - Number(!!open); i++) x.push(i, (i + 1) % line.length, i);
    const wanted = segments(Float32Array.from(line.flatMap(project)), x);
    // Signed distance across the skin for a drawn line without a selection. A divide is viewed along its cutting direction.
    const tree = wanted;
    if (tree) into.offset = (q, side) => {
      const at = project(q), t = tree.nearestTriangle(...at);
      if (t < 0) return 0;
      const i = 3 * tree.idx[3 * t]!, j = 3 * tree.idx[3 * t + 1]!;
      const a = at.map((v, k) => tree.pos[i + k]! - v), b = at.map((_, k) => tree.pos[j + k]! - tree.pos[i + k]!);
      const dot = (u: number[], v: number[]) => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
      const f = Math.max(0, Math.min(1, -dot(a, b) / (dot(b, b) || 1)));
      const axis = project(side);
      return (dot(a, axis) + f * dot(b, axis)) / (dot(axis, axis) || 1);
    };
    return wanted && ((q: Vec3) => wanted.nearest(...project(q)));
  }
  const edges = (areas ?? []).flatMap((a) => edgeOf(a, project) ?? []);
  return edges.length ? (q: Vec3) => { const at = project(q); return edges.reduce((least, e) => Math.min(least, e.nearest(...at)), Infinity); } : null;
}

/** Whether something of what was asked for stands in front of a point, seen along a way out: further from it than `CLEAR_MM`, for a point on it has itself there. */
function behind(areas: readonly AskedArea[], out: Vec3): (q: Vec3) => boolean {
  const trees = areas.map(({ mesh: m, on }) => new TriTree(m.positions, m.indices.filter((_, e) => on[(e / 3) | 0]))), long = Math.hypot(...out) || 1, way = out.map((v) => v / long) as Vec3;
  let low = Infinity, high = -Infinity;
  for (const { mesh } of areas) for (const v of mesh.positions) { low = Math.min(low, v); high = Math.max(high, v); }
  const far = 2 * (high - low), on = (q: Vec3, by: number): Vec3 => q.map((v, k) => v + by * way[k]!) as Vec3;
  return (q) => trees.some((tree) => tree.blocks(on(q, CLEAR_MM), on(q, far)));
}
const CLEAR_MM = 0.05;

/** Fraction of a triangle on the positive side of a linear field, including a strip thinner than one triangle. */
function fraction(d: number[]) {
  const [a, b, c] = d.sort((u, v) => u - v) as Vec3;
  if (c <= 0) return 0;
  if (a >= 0) return 1;
  return b <= 0 ? c * c / ((c - a) * (c - b)) : 1 - a * a / ((b - a) * (c - a));
}

/** Follow each displaced rim inward on the actual skin until it meets the requested line.
 * Use the local tangent plane at the nearest rim edge. Stop at folds that turn back behind the rim. */
function acrossLine(m: Skin, near: Int32Array, rim: number[], offset: (q: Vec3, side: Vec3) => number, wrong: Int32Array, other: number) {
  const tree = new TriTree(m.positions, Uint32Array.from(rim.flatMap((e) => [m.indices[e]!, m.indices[next(e)]!, m.indices[e]!])));
  const sides = rim.map((e) => {
    const a = point(m, e), b = point(m, next(e)), c = point(m, next(next(e)));
    const u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
    const f = w.reduce((s, v, k) => s + v * u[k]!, 0) / (Math.hypot(...u) ** 2 || 1);
    const n = w.map((v, k) => v - f * u[k]!), len = Math.hypot(...n) || 1;
    return { a, side: n.map((v) => v / len) as Vec3 };
  });
  const queue = rim.map((e) => Math.floor(e / 3)), portions = new Map<number, { share: number; width: number }>();
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i]!;
    if (portions.has(t) || m.source[t] === -1) continue;
    const distances = [0, 1, 2].map((k) => {
      const q = point(m, 3 * t + k), { a, side } = sides[tree.nearestTriangle(...q)]!;
      const inward = side.reduce((s, v, j) => s + v * (q[j]! - a[j]!), 0);
      return inward < -1e-4 ? 0 : Math.min(offset(q, side), offset(a, side) - inward);
    });
    const share = fraction([...distances]);
    portions.set(t, { share, width: Math.max(...distances) });
    if (share <= 0) continue;
    wrong[t] = other;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && (distances[k]! > 0 || distances[(k + 1) % 3]! > 0)) queue.push(o);
    }
  }
  return portions;
}

/**
 * Rings of rim that are no seam of this cut: creases in the skin that were closed with a sliver of cut face. Such a ring closes by itself, lies off
 * the line all round, is shorter than what is told of a seam (`runMm`) and is on one part only. A seam has two sides: that of a small part, which
 * was cut beside its line, is on what it came off as well, and counts; `gapMm`: how far apart its two sides are. The same ring round a small hole is told by itself: the cut face
 * of a crease ends at the ring, that of a pocket or scrap goes on to the seam.
 */
function creasesOf(parts: readonly Part[], nears: readonly Int32Array[], distance: (q: Vec3) => number, { seamMm, runMm }: { seamMm: number; runMm: number }, gapMm: number): { creases: Set<number>[]; holes: { part: number; ring: number[]; aroundMm: number }[] } {
  const holes: { part: number; ring: number[]; aroundMm: number }[] = [];
  const rims = parts.map(({ mesh: m }, i) => {
    const rim: number[] = [];
    for (let e = 0; e < m.indices.length; e++) if (rimEdge(m.source, (e / 3) | 0, nears[i]![e]!)) rim.push(e);
    return rim;
  });
  const trees = new Map<number, TriTree | null>(), treeOf = (i: number): TriTree | null => {
    if (!trees.has(i)) { const m = parts[i]!.mesh; trees.set(i, segments(m.positions, rims[i]!.flatMap((e) => [m.indices[e]!, m.indices[next(e)]!, m.indices[e]!]))); }
    return trees.get(i)!;
  };
  const creases = parts.map(({ mesh: m }, part) => {
    const x = m.indices, root = new Map<number, number>(), turns = new Map<number, number>(), rings = new Map<number, number[]>(), creases = new Set<number>(), small: { ring: number[]; aroundMm: number }[] = [];
    const find = (v: number): number => { let r = v; while ((root.get(r) ?? r) !== r) r = root.get(r)!; root.set(v, r); return r; };
    for (const e of rims[part]!) {
      const a = x[e]!, b = x[next(e)]!;
      root.set(find(a), find(b));
      turns.set(a, (turns.get(a) ?? 0) + 1);
      turns.set(b, (turns.get(b) ?? 0) - 1);
    }
    for (const e of rims[part]!) { const r = find(x[e]!), ring = rings.get(r); if (ring) ring.push(e); else rings.set(r, [e]); }
    for (const ring of rings.values()) {
      const ends = ring.map((e) => [point(m, e), point(m, next(e))] as const);
      const aroundMm = ends.reduce((sum, [a, b]) => sum + Math.hypot(...a.map((v, k) => v - b[k]!)), 0);
      if (ring.some((e) => turns.get(x[e]!)) || aroundMm >= runMm) continue;
      const places = ends.flatMap(([a, b]) => [a, a.map((v, k) => (v + b[k]!) / 2) as Vec3]);
      if (places.some((q) => Math.abs(distance(q)) <= seamMm || parts.some((_, i) => i !== part && (treeOf(i)?.nearest(...q) ?? Infinity) <= seamMm + gapMm))) continue;
      for (const e of ring) creases.add(e);
      small.push({ ring, aroundMm });
    }
    for (const s of small) if (reachesSeam(m, nears[part]!, s.ring, creases)) holes.push({ part, ...s });
    return creases;
  });
  return { creases, holes };
}
/** Whether the cut face behind a ring goes on to another edge of the skin than such rings. */
function reachesSeam(m: Skin, near: Int32Array, ring: readonly number[], creases: ReadonlySet<number>): boolean {
  const queue = ring.map((e) => near[e]!), done = new Set(queue);
  for (const t of queue) for (let e = 3 * t; e < 3 * t + 3; e++) {
    const o = near[e]!;
    if (o < 0) continue;
    if (m.source[o] === -1) { if (!done.has(o)) { done.add(o); queue.push(o); } continue; }
    // The same edge as the skin has it.
    for (let k = 3 * o; k < 3 * o + 3; k++) if (near[k] === t && !creases.has(k)) return true;
  }
  return false;
}

/** Rim edges follow the skin's winding. Their signed area faces the same way as
 * the adjacent skin for an island and the opposite way for a hole. */
function skinInside(m: Skin, ring: number[], centre: Vec3): boolean {
  let area = 0;
  for (const e of ring) {
    const a = point(m, e), b = point(m, next(e)), n = skinNormal([a, b, point(m, next(next(e)))]);
    if (!n) continue;
    const [x, y, z] = centre, u = a[0] - x, v = a[1] - y, w = a[2] - z;
    area += n[0] * (v * (b[2] - z) - w * (b[1] - y))
      + n[1] * (w * (b[0] - x) - u * (b[2] - z))
      + n[2] * (u * (b[1] - y) - v * (b[0] - x));
  }
  return area > 0;
}

export function cutCheck(before: Skin, parts: readonly Part[], request: CutRequest,
  sizes: { seamMm: number; patchMm2: number; stepMm: number; widthMm: number; looseMm3: number; leastLooseMm3: number; runMm: number; leastHoleMm: number }): CutCheck {
  const { areas, plane } = request, result: CutCheck = { max: null, p95: null, off: null, patches: [], missingMm2: 0, missing: null, slivers: [], holes: [], scraps: [],
    smoothed: !!request.smoothed, fallbacks: request.fallbacks ?? [] };
  const old = before.source.includes(-1) ? earlierRims(before) : null, meant = areas && groupsOf(areas);
  const into: { offset?: (q: Vec3, side: Vec3) => number } = {};
  const distance = distanceTo(request, into);
  const sizesMm3 = parts.length > 1 ? parts.map(({ mesh }) => volume(mesh)) : [];
  const original = perFace(before.source.length);
  before.source.forEach((s, t) => { if (s !== -1) original.set(s, t); });
  const hides = request.filled && areas && behind(areas, request.filled);
  let seen: Uint8Array | undefined;
  const gone = new Map<number, number>();
  const lost = (shows: Uint8Array | null): number => {
    let biggest = 0;
    result.missing = null;
    gone.clear();
    let filled = 0;
    const all = lostSkin(before, parts, shows, (s, area) => {
      if (hides?.(place(before, 0, original.get(s)).centre)) { filled += area; return; }
      if (area > 1e-3) gone.set(s, area);
      if (area > biggest) { biggest = area; result.missing = place(before, 0, original.get(s)); }
    });
    return all - filled;
  };
  result.missingMm2 = lost(null);
  if (result.missingMm2 >= sizes.patchMm2) {
    if (request.seen) result.missingMm2 = lost(seen = request.seen());
    const { mm2, t } = holesOf(before, parts, gone, sizes, (request.covered && meant) || null);
    result.missingMm2 = mm2;
    result.missing = t < 0 ? null : place(before, 0, t);
  }
  const sides = parts.map(({ mesh }) => adjacent(mesh)), found = distance && creasesOf(parts, sides.map((q) => q.near), distance, sizes, request.gapMm ?? 0), creases = found?.creases;
  for (const { part, ring, aroundMm } of found?.holes ?? []) {
    const { mesh: m } = parts[part]!, corners = ring.map((e) => point(m, e)), centre = [0, 1, 2].map((k) => corners.reduce((sum, q) => sum + q[k]! / corners.length, 0)) as Vec3;
    // Not one that closes in the print, not one of an earlier cut, and not one nobody can see.
    if (aroundMm < sizes.leastHoleMm || (old && corners.every((q) => old.nearest(...q) < 1e-4)) || hides?.(centre)) continue;
    const shows = request.seen && (seen ??= request.seen());
    if (shows && !ring.some((e) => shows[original.get(m.source[(e / 3) | 0]!)])) continue;
    const findings = skinInside(m, ring, centre) ? result.scraps : result.holes;
    findings.push({ ...place(m, part, (ring[0]! / 3) | 0, centre), aroundMm });
  }
  const samples: [number, number][] = [], at: { part: number; t: number; q: Vec3 }[] = [];
  for (const [part, { mesh: m, group }] of parts.entries()) {
    const { near, shell, shells } = sides[part]!, x = m.indices, p = m.positions;
    const rim: number[] = [], off: Parameters<typeof longest>[0] = [];
    const wrong = new Int32Array(m.source.length).fill(-2);
    let portions: Map<number, { share: number; width: number }> | undefined;
    if (shells > 1 || parts.some((b, j) => j !== part && b.group === group)) {
      const v = volumes(m, shell, shells);
      let main = 0;
      for (let i = 1; i < shells; i++) if (v[i]! > v[main]!) main = i;
      for (let i = 0; i < shells; i++) if (v[i]! >= sizes.leastLooseMm3 && v[i]! <= sizes.looseMm3 &&
        (i !== main || parts.some((b, j) => j !== part && b.group === group && sizesMm3[j]! > sizesMm3[part]!))) {
        result.slivers.push({ ...place(m, part, shell.indexOf(i)), mm3: v[i]! });
      }
    }
    for (let t = 0; t < m.source.length; t++) {
      const s = m.source[t]!;
      if (s === -1) continue;
      if (meant) {
        const from = meant(m, t);
        if (from !== undefined && from !== group) wrong[t] = from;
      } else if (plane && distance && group) {
        const a = point(m, 3 * t), b = point(m, 3 * t + 1), c = point(m, 3 * t + 2);
        const sign = -Math.sign(group), d = [sign * distance(a), sign * distance(b), sign * distance(c)];
        const width = Math.max(...d);
        if (width > 0) {
          wrong[t] = -group;
          if (Math.min(...d) < 0) (portions ??= new Map()).set(t, { share: fraction(d), width });
        }
      }
      if (!distance) continue;
      for (let e = 3 * t; e < 3 * t + 3; e++) {
        if (!rimEdge(m.source, t, near[e]!) || creases![part]!.has(e)) continue;
        const a = point(m, e), b = point(m, next(e)), delta = b.map((v, k) => v - a[k]!);
        const length = Math.hypot(...delta), steps = Math.ceil(length / sizes.stepMm);
        if (!steps || (old && old.nearest(...a) < 1e-4 && old.nearest(...b) < 1e-4 && old.nearest(...a.map((v, k) => v + delta[k]! / 2) as Vec3) < 1e-4)) continue;
        if (into.offset && !areas) rim.push(e);
        let offMm = 0, far = null as Sample | null;
        const ends = [-1, -1];
        for (let j = 0; j <= steps; j++) {
          const q = a.map((v, k) => v + delta[k]! * j / steps) as Vec3;
          if (hides?.(q)) continue;
          const mm = Math.abs(distance(q)), its = length / steps * (j && j < steps ? 1 : 0.5);
          samples.push([mm, its]);
          at.push({ part, t, q });
          if (!result.max || mm > result.max.mm) result.max = { ...place(m, part, t, q), mm };
          if (mm <= sizes.seamMm) continue;
          offMm += its;
          if (!far || mm > far.mm) far = { ...place(m, part, t, q), mm };
          if (!j) ends[0] = x[e]!;
          if (j === steps) ends[1] = x[next(e)]!;
        }
        if (far) off.push({ a: ends[0]!, b: ends[1]!, mm: offMm, far });
      }
    }
    const run = longest(off);
    if (run && run.lengthMm > (result.off?.lengthMm ?? 0)) result.off = run;
    const other = parts.find((b) => b.group !== group);
    if (rim.length && into.offset && other) portions = acrossLine(m, near, rim, into.offset, wrong, other.group);
    // Count the full connected patch if it reaches past the tolerance, including its first triangle row. A plane cut's rim that is only a little
    // across starts no patch and does not join two of them: beside a deeper place it is counted, and there it ends.
    const shallow = (t: number): boolean => !!plane && (portions?.get(t)?.width ?? Infinity) <= sizes.widthMm;
    for (let start = 0; start < wrong.length; start++) {
      const from = wrong[start]!;
      if (from === -2 || shallow(start)) continue;
      const queue = [start];
      wrong[start] = -2;
      let mm2 = 0, widthMm = 0, where = start;
      for (let i = 0; i < queue.length; i++) {
        const t = queue[i]!;
        const portion = portions?.get(t);
        mm2 += triangleArea(p, x, t) * (portion?.share ?? 1);
        for (let e = 3 * t; e < 3 * t + 3; e++) {
          const o = near[e]!;
          if (wrong[o] === from && !shallow(t)) { queue.push(o); wrong[o] = -2; }
          const d = portion?.width ?? (distance ? Math.abs(distance(point(m, e))) : Infinity);
          if (d > widthMm) { widthMm = d; where = t; }
        }
      }
      if (widthMm <= sizes.widthMm) continue;
      if (request.seen && mm2 >= sizes.patchMm2) {
        // Skin behind a lip stays there on purpose. Say how much shows, at the largest place that does.
        const shows = seen ??= request.seen();
        let most = 0;
        mm2 = 0;
        for (const t of queue) if (shows[original.get(m.source[t]!)]) {
          const area = triangleArea(p, x, t) * (portions?.get(t)?.share ?? 1);
          mm2 += area;
          if (area > most) { most = area; where = t; }
        }
        if (!mm2) continue;
      }
      result.patches.push({ ...place(m, part, where), from, to: group, mm2, widthMm });
    }
  }
  if (samples.length) {
    const sorted = samples.slice(), mm = middle(sorted, 0.95), hit = at[samples.findIndex(([d]) => d === mm)]!;
    result.p95 = { ...place(parts[hit.part]!.mesh, hit.part, hit.t, hit.q), mm };
  }
  return result;
}
