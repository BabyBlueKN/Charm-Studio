/**
 * No splinters where a hole was filled (2026-12-29). An opening 10 mm long and 0.001 mm high is no hole to be covered: a triangle across it
 * is 10,000 times as long as it is high, faces anywhere, and shows as a line. A point of one of its edges all but lies on the other edge.
 * - `closeSlits`: the triangle at that other edge is divided at the point. Then both edges are the same and the opening is gone.
 * - `openingsApart`: openings that touch each other in a point are told apart, so that each is filled by itself.
 * - `withoutSplinters`: a splinter that is left among the triangles of a filling goes into the triangle beside it in the same way.
 * - `flatFilled`: those that stay even so, to be told.
 * No point moves, and the surface no more than the splinter was high. Each piece keeps the colour of the triangle it was a part of.
 */
import { edges } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface ThinPatchSizes {
  /** A triangle lower than this, mm, … */
  underMm: number;
  /** … and more than so many times as long as it is high is a splinter. A small triangle of a good shape is none, however small it is. */
  times: number;
  /** One lower than this, mm, is told when it has to stay: how it faces comes from the rounding of its points more than from the model. */
  leastMm: number;
}
/** Triangles as they are worked on: points, corners, and which triangle of the model each one looks like. */
export interface Triangles { p: number[]; x: number[]; source: number[] }

/** Edges as the triangles and corners that use them, by their two points. */
export function usesOf(x: readonly number[], points: number): Map<number, number[]> {
  const uses = new Map<number, number[]>();
  for (let h = 0; h < x.length; h++) {
    const a = x[h]!, b = x[h - (h % 3) + ((h + 1) % 3)]!, key = a < b ? a * points + b : b * points + a, list = uses.get(key);
    if (list) list.push(h);
    else uses.set(key, [h]);
  }
  return uses;
}

/** Where a point lies along a side, 0 at its beginning and 1 at its end, and how far from that place, mm. */
export function besideSide(p: ArrayLike<number>, a: number, b: number, v: number): { along: number; mm: number } {
  const e = [0, 1, 2].map((k) => p[3 * b + k]! - p[3 * a + k]!), f = [0, 1, 2].map((k) => p[3 * v + k]! - p[3 * a + k]!), l = e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2;
  const along = l ? Math.min(1, Math.max(0, (e[0]! * f[0]! + e[1]! * f[1]! + e[2]! * f[2]!) / l)) : 0;
  return { along, mm: Math.hypot(...f.map((q, k) => q - along * e[k]!)) };
}
const endOf = (h: number): number => h - (h % 3) + ((h + 1) % 3);
/** What both of them ask of the triangles, and `uses` kept as the triangles are. */
function tools({ p, x }: Triangles, uses: Map<number, number[]>, { underMm, times }: ThinPatchSizes) {
  const points = p.length / 3;
  const side = (a: number, b: number): number => (a < b ? a * points + b : b * points + a), long = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
  /** Twice the area, along the way it faces. */
  const facing = (a: number, b: number, c: number): Vec3 => {
    const u = [0, 1, 2].map((k) => p[3 * b + k]! - p[3 * a + k]!) as Vec3, v = [0, 1, 2].map((k) => p[3 * c + k]! - p[3 * a + k]!) as Vec3;
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  };
  /** Below 1: a splinter. The higher, the better. */
  const good = (a: number, b: number, c: number): number => { const l = Math.max(long(a, b), long(b, c), long(c, a)), high = Math.hypot(...facing(a, b, c)) / l; return l ? Math.max(high / underMm, (high * times) / l) : 0; };
  /** Whether a new triangle is not turned over. How far it leans is no matter: what is divided has the point within a hair of its side. */
  const faces = (a: number, b: number, c: number, way: Vec3): boolean => { const m = facing(a, b, c); return m[0] * way[0] + m[1] * way[1] + m[2] * way[2] > 0; };
  const link = (t: number): void => { for (let h = 3 * t; h < 3 * t + 3; h++) { const key = side(x[h]!, x[endOf(h)]!), list = uses.get(key); if (list) list.push(h); else uses.set(key, [h]); } };
  const unlink = (t: number): void => { for (let h = 3 * t; h < 3 * t + 3; h++) { const key = side(x[h]!, x[endOf(h)]!), list = uses.get(key)!.filter((q) => q !== h); if (list.length) uses.set(key, list); else uses.delete(key); } };
  return { side, long, facing, good, faces, link, unlink };
}

/**
 * Points of open edges of one surface that lie at one place become one again: `turnAlike` gives each side of a crack points of its own where
 * they meet in single points only. Not where that would put more than two triangles at an edge. `uses` is made anew.
 */
function onePoint({ p, x }: Triangles, uses: Map<number, number[]>, open: readonly number[], of: (h: number) => number): boolean {
  const first = new Map<string, number>(), to = new Map<number, number>();
  for (const h of open) for (const v of [x[h]!, x[endOf(h)]!]) {
    const key = `${of(h)},${p[3 * v]! + 0},${p[3 * v + 1]! + 0},${p[3 * v + 2]! + 0}`, o = first.get(key);
    if (o === undefined) first.set(key, v);
    else if (o !== v) to.set(v, o);
  }
  if (!to.size) return false;
  const now = x.map((v) => to.get(v) ?? v), next = usesOf(now, p.length / 3);
  for (const list of next.values()) if (list.length > 2 || (list.length === 2 && now[list[0]!] === now[list[1]!])) return false;
  now.forEach((v, i) => { x[i] = v; });
  uses.clear();
  for (const [key, list] of next) uses.set(key, list);
  return true;
}

/** And back, where openings are left: a point where several of them meet becomes one for each fan of triangles there, so that each opening goes round by itself. */
function pointsApart({ p, x }: Triangles, uses: Map<number, number[]>): void {
  const points = p.length / 3, leave = new Map<number, number>(), fans = new Map<number, number[]>(), moved: [number, number][] = [];
  for (const list of uses.values()) if (list.length === 1) leave.set(x[list[0]!]!, (leave.get(x[list[0]!]!) ?? 0) + 1);
  for (const [v, n] of leave) if (n > 1) fans.set(v, []);
  if (!fans.size) return;
  x.forEach((v, h) => fans.get(v)?.push(h));
  for (const [v, corners] of fans) {
    const left = new Set(corners);
    for (let first = true; left.size; first = false) {
      const fan = [left.values().next().value!];
      left.delete(fan[0]!);
      // Across the two sides of each triangle that end at this point.
      for (const h of fan) for (const side of [h, endOf(endOf(h))]) {
        const a = x[side]!, b = x[endOf(side)]!, there = uses.get(a < b ? a * points + b : b * points + a)!;
        if (there.length === 2) for (const o of there) { const c = x[o] === v ? o : endOf(o); if (left.delete(c)) fan.push(c); }
      }
      if (first) continue;
      const own = p.length / 3;
      p.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!);
      for (const h of fan) moved.push([h, own]);
    }
  }
  for (const [h, v] of moved) x[h] = v;
  uses.clear();
  for (const [key, list] of usesOf(x, p.length / 3)) uses.set(key, list);
}

/**
 * Which open side comes after which round an opening, where several openings meet in one point. `turnAlike` and `pointsApart` give each fan of
 * triangles there a point of its own, and a walk along the edge of one fan goes from one opening into the next: two missing triangles with one
 * corner in common would be filled as one hole, with triangles without height between the copies of the corner. So at such a point the walk goes
 * on at the fan across the opening, the next one round the point, and the two copies are one again. Sides are triangle and corner; the walk goes
 * against the triangles, from the end of a side to its beginning. Fans of surfaces that are not connected go together only where they face alike,
 * as an island in a hole does that touches its rim, and never where `apart`.
 */
export function openingsApart({ p, x }: Triangles, uses: Map<number, number[]>, apart: boolean): Map<number, number> {
  const after = new Map<number, number>(), at = new Map<string, { ends: number[]; begins: number[] }>(), place = (v: number): { ends: number[]; begins: number[] } => { const key = `${p[3 * v]! + 0},${p[3 * v + 1]! + 0},${p[3 * v + 2]! + 0}`; let l = at.get(key); if (!l) at.set(key, (l = { ends: [], begins: [] })); return l; };
  for (const list of uses.values()) if (list.length === 1) { const h = list[0]!; place(x[h]!).begins.push(h); place(x[endOf(h)]!).ends.push(h); }
  const met = [...at.values()].filter((l) => l.ends.length > 1 && l.ends.length === l.begins.length);
  if (!met.length) return after;
  /** How the triangles at each of these points face, each counted by its angle there. */
  const faces = new Map<number, Vec3>(), shell = edges(Uint32Array.from(x)).shell, shellAt = (h: number): number => shell[Math.floor(h / 3)]!, dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const to = (a: number, b: number): Vec3 => { const d = [0, 1, 2].map((k) => p[3 * b + k]! - p[3 * a + k]!) as Vec3, l = Math.hypot(...d) || 1; return [d[0] / l, d[1] / l, d[2] / l]; };
  for (const l of met) for (const h of l.begins) faces.set(x[h]!, [0, 0, 0]);
  for (let h = 0; h < x.length; h++) {
    const sum = faces.get(x[h]!);
    if (!sum) continue;
    const u = to(x[h]!, x[endOf(h)]!), v = to(x[h]!, x[endOf(endOf(h))]!), n = cross(u, v), sin = Math.hypot(...n), angle = Math.atan2(sin, dot(u, v));
    if (sin) for (let k = 0; k < 3; k++) sum[k]! += (angle * n[k]!) / sin;
  }
  const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, one: [number, number][] = [];
  for (const { begins, ends } of met) {
    const pairs: { h: number; o: number; turn: number }[] = [];
    for (const h of begins) {
      const v = x[h]!, own = unit(faces.get(v)!), mates = ends.filter((o) => shellAt(o) === shellAt(h) || (!apart && dot(own, unit(faces.get(x[endOf(o)]!)!)) > ALIKE)), sum: Vec3 = [0, 0, 0];
      for (const o of mates) faces.get(x[endOf(o)]!)!.forEach((q, k) => { sum[k]! += q; });
      const n = unit(sum), flat = (d: Vec3): Vec3 => { const l = dot(d, n); return [d[0] - l * n[0], d[1] - l * n[1], d[2] - l * n[2]]; }, from = flat(to(v, x[endOf(h)]!));
      for (const o of mates) {
        // The triangle lies to the left of the side it begins with, so the opening is to the right of it: that way round to where the next fan ends.
        const d = flat(to(x[endOf(o)]!, x[o]!)), left = Math.atan2(dot(n, cross(from, d)), dot(from, d)), turn = left > 1e-6 ? 2 * Math.PI - left : Math.max(0, -left);
        pairs.push({ h, o, turn });
      }
    }
    const next = new Map<number, number>(), taken = new Set<number>();
    for (const { h, o } of pairs.sort((a, b) => a.turn - b.turn)) if (!next.has(h) && !taken.has(o)) { next.set(h, o); taken.add(o); }
    // Each one has to have its next, or all stay with their own fan.
    if (next.size < begins.length) continue;
    for (const [h, o] of next) { after.set(h, o); if (x[h] !== x[endOf(o)]) one.push([x[h]!, x[endOf(o)]!]); }
  }
  if (!one.length) return after;
  const up = new Map<number, number>(), root = (v: number): number => { let q = v; while (up.has(q)) q = up.get(q)!; return q; };
  for (const [a, b] of one) { const [r, s] = [root(a), root(b)]; if (r !== s) up.set(Math.max(r, s), Math.min(r, s)); }
  for (let h = 0; h < x.length; h++) if (up.has(x[h]!)) x[h] = root(x[h]!);
  uses.clear();
  for (const [key, list] of usesOf(x, p.length / 3)) uses.set(key, list);
  return after;
}
/** Two surfaces that touch in a point face alike when they lean less than 60° from each other. */
const ALIKE = 0.5;

/** The triangles that were divided, and how good each piece can be where the triangle it is of was a splinter itself. */
export interface Pieces { list: Set<number>; floor: Map<number, number> }
/** Closes openings no wider than `reach`, mm, along all of their length or a part of it. Not between surfaces that are not connected, where `apart`. */
export function closeSlits(m: Triangles, uses: Map<number, number[]>, reach: number, sizes: ThinPatchSizes, apart: boolean): Pieces {
  const { p, x, source } = m, { side, facing, good, faces, link, unlink } = tools(m, uses, sizes), out: Pieces = { list: new Set(), floor: new Map() };
  let open: number[] = [];
  for (const list of uses.values()) if (list.length === 1) open.push(list[0]!);
  if (!open.length) return out;
  const first = apart ? edges(Uint32Array.from(x)).shell : null, shell = first ? [...first] : null, ofOpen = (h: number): number => (shell ? shell[Math.floor(h / 3)]! : 0);
  if (onePoint(m, uses, open, ofOpen)) { open = []; for (const list of uses.values()) if (list.length === 1) open.push(list[0]!); }
  // A piece of an edge may lie along more points than the whole of it did.
  for (let round = 0; round < ROUNDS && open.length; round++) {
    const tree = new TriTree(Float32Array.from(p), Uint32Array.from(open.flatMap((h) => [x[h]!, x[endOf(h)]!, x[endOf(h)]!]))), at = new Map<number, Set<number>>(), on = new Map<number, { v: number; along: number }[]>();
    for (const h of open) for (const v of [x[h]!, x[endOf(h)]!]) { const s = ofOpen(h), l = at.get(v); if (l) l.add(s); else at.set(v, new Set([s])); }
    for (const [v, own] of at) {
      const [a, b, c] = [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
      tree.query(a - reach, b - reach, c - reach, a + reach, b + reach, c + reach, (i) => {
        const h = open[i]!, u = x[h]!, w = x[endOf(h)]!;
        if (v === u || v === w || v === x[endOf(endOf(h))] || !own.has(ofOpen(h))) return;
        const { along, mm } = besideSide(p, u, w, v);
        if (along <= 0 || along >= 1 || mm >= reach) return;
        const list = on.get(h);
        if (list) list.push({ v, along }); else on.set(h, [{ v, along }]);
      });
    }
    let went = false;
    const done = new Set<number>();
    for (const [h, list] of on) {
      const t = Math.floor(h / 3), a = x[h]!, b = x[endOf(h)]!, c = x[endOf(endOf(h))]!;
      if (done.has(t)) { went = true; continue; } // its other side, in the next round
      const way = facing(a, b, c), was = good(a, b, c), chain = [a, ...list.sort((q, w) => q.along - w.along).map((q) => q.v), b];
      if (list.some(({ v }) => uses.has(side(v, c)))) continue;
      // Along the opening one other triangle may be there, the one across it.
      const free = (u: number, v: number): boolean => { const there = uses.get(side(u, v)); return !there || (there.length === 1 && x[there[0]!] === v); };
      if (!chain.every((v, i) => !i || (free(chain[i - 1]!, v) && faces(chain[i - 1]!, v, c, way)))) continue;
      went = true;
      done.add(t);
      const floor = Math.min(out.floor.get(t) ?? 1, was);
      unlink(t);
      chain.forEach((v, i) => {
        if (!i) return;
        const o = i === 1 ? t : source.length;
        [x[3 * o], x[3 * o + 1], x[3 * o + 2]] = [chain[i - 1]!, v, c];
        source[o] = source[t]!;
        if (shell) shell[o] = shell[t]!;
        link(o);
        out.list.add(o);
        if (floor < 1) out.floor.set(o, floor);
      });
    }
    if (!went) break;
    open = [];
    for (const list of uses.values()) if (list.length === 1) open.push(list[0]!);
  }
  if (open.length) pointsApart(m, uses);
  return out;
}
const ROUNDS = 8;

/** Takes the splinters among the `pieces` and the triangles from `from` on away, with those beside them, where that helps. `uses`: of the triangles before `from`. */
export function withoutSplinters(m: Triangles, from: number, uses: Map<number, number[]>, sizes: ThinPatchSizes, { list, floor }: Pieces): void {
  const { x, source } = m, { side, long, facing, good, faces, link, unlink } = tools(m, uses, sizes), goodAt = (t: number): number => good(x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!), low = (t: number): boolean => goodAt(t) < (floor.get(t) ?? 1);
  const thin: number[] = [];
  for (let t = from; t < source.length; t++) { link(t); list.add(t); }
  for (const t of list) if (low(t)) thin.push(t);
  /** Lays the side between two triangles the other way, when the worse of the two comes out better and the surface stays where it was. */
  const turned = (h: number): boolean => {
    const beside = uses.get(side(x[h]!, x[endOf(h)]!))!, t = Math.floor(h / 3), g = beside.find((q) => q !== h);
    if (beside.length !== 2 || g === undefined || x[g] === x[h]) return false;
    const o = Math.floor(g / 3), a = x[h]!, b = x[endOf(h)]!, c = x[endOf(endOf(h))]!, d = x[endOf(endOf(g))]!, was = goodAt(o);
    if (c === d || uses.has(side(c, d)) || Math.min(good(a, d, c), good(d, b, c)) <= Math.min(goodAt(t), was)) return false;
    // The triangle beside it tells which way to face, or both together where that is a splinter too.
    const n = facing(b, a, d), whole = was >= 1 ? n : facing(a, b, c).map((v, k) => v + n[k]!) as Vec3;
    if (!faces(a, d, c, whole) || !faces(d, b, c, whole)) return false;
    const least = Math.min(floor.get(t) ?? 1, floor.get(o) ?? 1, list.has(o) ? 1 : was);
    // Both pieces are of the better one: the other was hardly there.
    source[t] = source[o] = source[was >= goodAt(t) ? o : t]!;
    unlink(t);
    unlink(o);
    [x[3 * t], x[3 * t + 1], x[3 * t + 2], x[3 * o], x[3 * o + 1], x[3 * o + 2]] = [a, d, c, d, b, c];
    link(t);
    link(o);
    for (const q of [t, o]) { list.add(q); if (least < 1) floor.set(q, least); if (low(q)) thin.push(q); }
    return true;
  };
  const longest = (t: number): number => [3 * t, 3 * t + 1, 3 * t + 2].reduce((g, h) => (long(x[h]!, x[endOf(h)]!) > long(x[g]!, x[endOf(g)]!) ? h : g));
  // Where nothing helps at first, it may once those around it are better. The worse of two gets better each time, so it ends.
  for (let round = thin.splice(0); ; ) {
    let went = false;
    const stay = [...new Set(round)].filter((t) => { if (!low(t)) return false; const now = turned(longest(t)); went ||= now; return !now; });
    if (!went) return;
    round = [...stay, ...thin.splice(0)];
  }
}

/** Triangles of a filling lower than `leastMm` that are still there, by their middle. A filling has the points of the model itself (`was`), which tells it from what other steps made. */
export function flatFilled({ positions: p, indices: x, source }: TriMesh & { source: ArrayLike<number> }, was: TriMesh, { leastMm, times }: ThinPatchSizes): Vec3[] {
  const flat: number[] = [], at = (q: ArrayLike<number>, i: number): string => `${q[i]! + 0},${q[i + 1]! + 0},${q[i + 2]! + 0}`;
  for (let t = 0; t < source.length; t++) if (source[t]! < 0) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as Vec3, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as Vec3;
    const l = Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])), high = l && Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / l;
    if (high < leastMm && l >= high * times) flat.push(t);
  }
  if (!flat.length) return [];
  const known = new Set<string>();
  for (let i = 0; i < was.positions.length; i += 3) known.add(at(was.positions, i));
  return flat.filter((t) => [0, 1, 2].every((k) => known.has(at(p, 3 * x[3 * t + k]!)))).map((t) => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3);
}
