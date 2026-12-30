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
  line?: readonly Vec3[];
  open?: boolean;
  along?: Vec3;
  plane?: { normal: Vec3; point: Vec3 };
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
/**
 * What of the skin that is gone is a hole and no thin line along the seam: the areas of it that reach further than `widthMm` from all skin that
 * is left, or take `patchMm2` out of one large triangle. `gone`: by face of the file, mm2. Gives all of them together, and the largest triangle.
 */
function holesOf(before: Skin, parts: readonly Part[], gone: Map<number, number>, sizes: { patchMm2: number; widthMm: number }): { mm2: number; t: number } {
  const near = neighbors(before), done = new Uint8Array(before.source.length), counted = new Set<number>(), kept: number[] = [];
  for (const { mesh: m } of parts) for (let e = 0; e < m.indices.length; e++) if (m.source[(e / 3) | 0] !== -1) kept.push(...point(m, e));
  const left = kept.length ? new TriTree(Float32Array.from(kept), Uint32Array.from({ length: kept.length / 3 }, (_, i) => i)) : null, all = { mm2: 0, t: -1 };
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
/** Of a line without a selection: how the places beside it lie to it. */
interface Across { offset?: (q: Vec3, side: Vec3) => number; foot?: (q: Vec3) => { from: Vec3; to: Vec3 } }
function distanceTo({ line, open, along, plane, areas }: CutRequest, into: Across) {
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
    // Across the skin, for a line without a selection. A divide is looked at along its cutting direction.
    if (wanted) {
      const foot = into.foot = (q) => {
        const from = project(q), t = wanted.nearestTriangle(...from), i = 3 * wanted.idx[3 * t]!, j = 3 * wanted.idx[3 * t + 1]!;
        const a: Vec3 = [wanted.pos[i]!, wanted.pos[i + 1]!, wanted.pos[i + 2]!], b = a.map((v, k) => wanted.pos[j + k]! - v), f = Math.max(0, Math.min(1, b.reduce((s, v, k) => s + v * (from[k]! - a[k]!), 0) / (Math.hypot(...b) ** 2 || 1)));
        return { from, to: a.map((v, k) => v + f * b[k]!) as Vec3 };
      };
      into.offset = (q, side) => { const { from, to } = foot(q), axis = project(side); return to.reduce((s, v, k) => s + (v - from[k]!) * axis[k]!, 0); };
    }
    return wanted && ((q: Vec3) => wanted.nearest(...project(q)));
  }
  const edges = (areas ?? []).flatMap((a) => edgeOf(a, project) ?? []);
  return edges.length ? (q: Vec3) => { const at = project(q); return edges.reduce((least, e) => Math.min(least, e.nearest(...at)), Infinity); } : null;
}

/** Pieces of a triangle this large, mm2, are looked at one by one, and no more than this many along a side. */
const PIECE_MM2 = 0.02, MOST_PIECES = 60;
/**
 * The skin of a part between its rim and the line that was asked for, where the rim lies beyond the line: from the rim inward over the skin, also through
 * a groove, up to the line. How much of each triangle that is, and how far from the line it reaches. `beyond`: how far beyond the line a place of the rim
 * lies, by the way the skin goes on there; under 0 where the part ends short of it. `foot`: the nearest place of the line, and the place itself as the line is looked at.
 */
function acrossLine(m: Skin, near: Int32Array, rim: number[], beyond: (q: Vec3, side: Vec3) => number, foot: (q: Vec3) => { from: Vec3; to: Vec3 }, wrong: Int32Array, other: number, seamMm: number) {
  const portions = new Map<number, { share: number; width: number }>(), over = rim.filter((e) => {
    const a = point(m, e), b = point(m, next(e)), c = point(m, next(next(e))), u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
    const f = w.reduce((s, v, k) => s + v * u[k]!, 0) / (Math.hypot(...u) ** 2 || 1), n = w.map((v, k) => v - f * u[k]!), len = Math.hypot(...n) || 1;
    return beyond(a.map((v, k) => (v + b[k]!) / 2) as Vec3, n.map((v) => v / len) as Vec3) > 1e-4;
  });
  if (!over.length) return portions;
  // The whole rim, also where it lies right: beside a place of the line that has it near, no rim further along counts.
  const ends = rim.map((e) => [foot(point(m, e)).from, foot(point(m, next(e))).from] as const), edges = new TriTree(Float32Array.from(ends.flatMap(([a, b]) => [...a, ...b])), Uint32Array.from(ends.flatMap((_, i) => [2 * i, 2 * i + 1, 2 * i])));
  // Whether a place lies between the line and the rim beyond it: on the side of the line where that rim is, and no further from it. A rim within what a seam may be off leaves nothing.
  const between = (q: Vec3): number => {
    const { from, to } = foot(q), r = edges.nearestTriangle(...to), [a, b] = ends[r]!, d = b.map((v, k) => v - a[k]!), f = Math.max(0, Math.min(1, d.reduce((s, v, k) => s + v * (to[k]! - a[k]!), 0) / (Math.hypot(...d) ** 2 || 1)));
    const way = a.map((v, k) => v + f * d[k]! - to[k]!), far = Math.hypot(...way), off = from.map((v, k) => v - to[k]!), mm = Math.hypot(...off);
    return off.reduce((s, v, k) => s + v * way[k]!, 0) > 0 && far > seamMm && mm <= STRIP * far ? mm : 0;
  };
  const queue = over.map((e) => Math.floor(e / 3));
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i]!;
    if (portions.has(t) || m.source[t] === -1) continue;
    const [a, b, c] = [0, 1, 2].map((k) => point(m, 3 * t + k)) as [Vec3, Vec3, Vec3], n = Math.min(MOST_PIECES, Math.max(1, Math.ceil(Math.sqrt(triangleArea(m.positions, m.indices, t) / PIECE_MM2))));
    let share = 0, width = 0;
    for (let u = 0; u < n; u++) for (let v = 0; v < n - u; v++) for (const o of [1 / 3, 2 / 3]) {
      if (o > 0.5 && u + v > n - 2) continue;
      const mm = between(a.map((p, k) => p + ((u + o) / n) * (b[k]! - p) + ((v + o) / n) * (c[k]! - p)) as Vec3);
      if (mm) { share += 1 / n ** 2; width = Math.max(width, mm); }
    }
    if (share) width = Math.max(width, between(a), between(b), between(c));
    portions.set(t, { share, width });
    if (!share) continue;
    wrong[t] = other;
    for (let k = 0; k < 3; k++) if (near[3 * t + k]! >= 0) queue.push(near[3 * t + k]!);
  }
  return portions;
}
/** Skin in a groove between the line and the rim lies further from the line than straight across, but by no more than this. */
const STRIP = 1.25;

export function cutCheck(before: Skin, parts: readonly Part[], request: CutRequest,
  sizes: { seamMm: number; patchMm2: number; stepMm: number; widthMm: number; looseMm3: number; leastLooseMm3: number }): CutCheck {
  const { areas, plane } = request, result: CutCheck = { max: null, p95: null, off: null, patches: [], missingMm2: 0, missing: null, slivers: [],
    smoothed: !!request.smoothed, fallbacks: request.fallbacks ?? [] };
  const old = before.source.includes(-1) ? earlierRims(before) : null, meant = areas && groupsOf(areas);
  const into: Across = {};
  const distance = distanceTo(request, into);
  const sizesMm3 = parts.length > 1 ? parts.map(({ mesh }) => volume(mesh)) : [];
  const original = perFace(before.source.length);
  before.source.forEach((s, t) => { if (s !== -1) original.set(s, t); });
  let seen: Uint8Array | undefined;
  const gone = new Map<number, number>();
  const lost = (shows: Uint8Array | null): number => {
    let biggest = 0;
    result.missing = null;
    gone.clear();
    return lostSkin(before, parts, shows, (s, area) => {
      if (area > 1e-3) gone.set(s, area);
      if (area > biggest) { biggest = area; result.missing = place(before, 0, original.get(s)); }
    });
  };
  result.missingMm2 = lost(null);
  if (result.missingMm2 >= sizes.patchMm2) {
    if (request.seen) result.missingMm2 = lost(seen = request.seen());
    const { mm2, t } = holesOf(before, parts, gone, sizes);
    result.missingMm2 = mm2;
    result.missing = t < 0 ? null : place(before, 0, t);
  }
  const samples: [number, number][] = [], at: { part: number; t: number; q: Vec3 }[] = [];
  for (const [part, { mesh: m, group }] of parts.entries()) {
    const { near, shell, shells } = adjacent(m), x = m.indices, p = m.positions;
    const rim: number[] = [], off: Parameters<typeof longest>[0] = [];
    const wrong = new Int32Array(m.source.length).fill(-2);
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
        const d = distance(a) + distance(b) + distance(c);
        if (d * group < 0) wrong[t] = -group;
      }
      if (!distance) continue;
      for (let e = 3 * t; e < 3 * t + 3; e++) {
        if (!rimEdge(m.source, t, near[e]!)) continue;
        const a = point(m, e), b = point(m, next(e)), delta = b.map((v, k) => v - a[k]!);
        const length = Math.hypot(...delta), steps = Math.ceil(length / sizes.stepMm);
        if (!steps || (old && old.nearest(...a) < 1e-4 && old.nearest(...b) < 1e-4 && old.nearest(...a.map((v, k) => v + delta[k]! / 2) as Vec3) < 1e-4)) continue;
        if (into.offset && !areas) rim.push(e);
        let offMm = 0, far = null as Sample | null;
        const ends = [-1, -1];
        for (let j = 0; j <= steps; j++) {
          const q = a.map((v, k) => v + delta[k]! * j / steps) as Vec3, mm = Math.abs(distance(q)), its = length / steps * (j && j < steps ? 1 : 0.5);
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
    const portions = rim.length && into.offset && other ? acrossLine(m, near, rim, into.offset, into.foot!, wrong, other.group, sizes.seamMm) : null;
    // Count the full connected patch if it reaches past the tolerance, including its first triangle row.
    for (let start = 0; start < wrong.length; start++) {
      const from = wrong[start]!;
      if (from === -2) continue;
      const queue = [start];
      wrong[start] = -2;
      let mm2 = 0, widthMm = 0, where = start;
      for (let i = 0; i < queue.length; i++) {
        const t = queue[i]!;
        const portion = portions?.get(t);
        mm2 += triangleArea(p, x, t) * (portion?.share ?? 1);
        for (let e = 3 * t; e < 3 * t + 3; e++) {
          const o = near[e]!;
          if (wrong[o] === from) { queue.push(o); wrong[o] = -2; }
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
