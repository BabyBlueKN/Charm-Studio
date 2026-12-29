/** Advisory only. All measurements use the kept triangles in model space, before display colour substitution. */
import { skinNormal } from './flakes';
import { lostSkin } from './lostSkin';
import { middle } from './partsCheck';
import { rimEdge } from './seamCheck';
import { neighboursOf } from './regions';
import { triangleArea, volume, volumes } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

type Skin = TriMesh & { source: Int32Array };
export interface CutRequest {
  /** Intended part (or colour group) per input triangle, in the same numbering as group below. */
  colors?: ArrayLike<number>;
  line?: readonly Vec3[];
  open?: boolean;
  along?: Vec3;
  plane?: { normal: Vec3; point: Vec3 };
  smoothed?: boolean;
  fallbacks?: string[];
}
export interface CutPlace { look: Vec3; part: number; centre: Vec3; face: TriMesh }
interface Sample extends CutPlace { mm: number }
export interface CutCheck {
  max: Sample | null;
  p95: Sample | null;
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
function borders(m: Skin, near: Int32Array, colors?: ArrayLike<number>) {
  const old: number[] = [], wanted: number[] = [], x = m.indices;
  for (let e = 0; e < x.length; e++) {
    const t = (e / 3) | 0, o = near[e]!;
    if (o < 0 || m.source[t] === -1) continue;
    if (rimEdge(m.source, t, o)) old.push(x[e]!, x[next(e)]!, x[e]!);
    else if (colors && t < o && colors[t] !== colors[o]) wanted.push(x[e]!, x[next(e)]!, x[e]!);
  }
  return { old: segments(m.positions, old), wanted: segments(m.positions, wanted) };
}
function distanceTo({ line, open, along, plane }: CutRequest, wanted: TriTree | null, into: { offset?: (q: Vec3, side: Vec3) => number }) {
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
    wanted = segments(Float32Array.from(line.flatMap(project)), x);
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
  }
  return wanted && ((q: Vec3) => wanted!.nearest(...project(q)));
}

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

export function cutCheck(before: Skin, parts: readonly Part[], request: CutRequest,
  sizes: { stepMm: number; widthMm: number; looseMm3: number }): CutCheck {
  const { colors, plane } = request, result: CutCheck = { max: null, p95: null, patches: [], missingMm2: 0, missing: null, slivers: [],
    smoothed: !!request.smoothed, fallbacks: request.fallbacks ?? [] };
  const { old, wanted } = colors || before.source.includes(-1) ? borders(before, neighbors(before), colors) : { old: null, wanted: null };
  const into: { offset?: (q: Vec3, side: Vec3) => number } = {};
  const distance = distanceTo(request, wanted, into);
  const sizesMm3 = parts.length > 1 ? parts.map(({ mesh }) => volume(mesh)) : [];
  const dense = new Int32Array(2 * before.source.length).fill(-1), sparse = new Map<number, number>();
  for (let t = 0; t < before.source.length; t++) {
    const s = before.source[t]!;
    if (s >= dense.length || s < -1) sparse.set(s, t);
    else if (s >= 0) dense[s] = t;
  }
  const original = (s: number) => dense[s] ?? sparse.get(s) ?? -1;
  let biggest = 0;
  result.missingMm2 = lostSkin(before, parts, null, (s, area) => {
    if (area > biggest) { biggest = area; result.missing = place(before, 0, original(s)); }
  });
  const samples: [number, number][] = [], at: { part: number; t: number; q: Vec3 }[] = [];
  for (const [part, { mesh: m, group }] of parts.entries()) {
    const { near, shell, shells } = adjacent(m), x = m.indices, p = m.positions;
    const rim: number[] = [];
    const wrong = new Int32Array(m.source.length).fill(-2);
    if (shells > 1 || parts.some((b, j) => j !== part && b.group === group)) {
      const v = volumes(m, shell, shells);
      let main = 0;
      for (let i = 1; i < shells; i++) if (v[i]! > v[main]!) main = i;
      for (let i = 0; i < shells; i++) if (v[i]! > 0 && v[i]! <= sizes.looseMm3 &&
        (i !== main || parts.some((b, j) => j !== part && b.group === group && sizesMm3[j]! > sizesMm3[part]!))) {
        result.slivers.push({ ...place(m, part, shell.indexOf(i)), mm3: v[i]! });
      }
    }
    for (let t = 0; t < m.source.length; t++) {
      const s = m.source[t]!;
      if (s === -1) continue;
      if (colors) {
        const from = colors[original(s)];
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
        if (into.offset && !colors) rim.push(e);
        for (let j = 0; j <= steps; j++) {
          const q = a.map((v, k) => v + delta[k]! * j / steps) as Vec3, mm = Math.abs(distance(q));
          samples.push([mm, length / steps * (j && j < steps ? 1 : 0.5)]);
          at.push({ part, t, q });
          if (!result.max || mm > result.max.mm) result.max = { ...place(m, part, t, q), mm };
        }
      }
    }
    const other = parts.find((b) => b.group !== group);
    const portions = rim.length && into.offset && other ? acrossLine(m, near, rim, into.offset, wrong, other.group) : null;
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
      if (widthMm > sizes.widthMm) result.patches.push({ ...place(m, part, where), from, to: group, mm2, widthMm });
    }
  }
  if (samples.length) {
    const sorted = samples.slice(), mm = middle(sorted, 0.95), hit = at[samples.findIndex(([d]) => d === mm)]!;
    result.p95 = { ...place(parts[hit.part]!.mesh, hit.part, hit.t, hit.q), mm };
  }
  return result;
}
