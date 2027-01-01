/**
 * How good a split of a made-up figure is, measured on the finished parts against what a person would want (figures.ts): which parts are right,
 * missing or too many, how far each seam lies from where it belongs, how it was cut, and whether a part has a flat side and is closed.
 * What each number means, in words: docs/development/SPLIT_TEST_SET.md.
 */
import type { Vec3 } from '../src/types';
import { neighboursOf } from '../src/regions';
import { nearestOn } from '../src/slit';
import type { Want } from './figures';
import type { Made } from './solids';

interface Skin { positions: ArrayLike<number>; indices: ArrayLike<number> }
/** A finished part, where the figure stands. `cut`: its new faces. `supportMm3`: as the app would lay it. */
export interface GotPart { name: string; skin: Skin; cut: Skin; supportMm3: number | null }
/** `taper`: its edge runs inward to a flat floor. `straight`: to a floor, but straight down. `flat`: one flat cut that ends in the seam. `follows`: no floor at all. */
export type CutKind = 'taper' | 'straight' | 'flat' | 'follows';
export interface PartScore {
  /** The part that was wanted; null for one that is too many. `got`: what the app calls it; null when it is missing. */
  want: string | null; got: string | null;
  /** The best match, 0 to 1: shared skin by all skin of the two. */
  alike: number;
  /** 95 in 100 of the seam lie within this far of where it belongs, mm; null for a closed piece without a seam. */
  seamMm: number | null;
  cut: CutKind | null;
  /** What lies flat when it is put on its best side, mm2, and whether that is enough; `wantsFlat`: it was asked for. */
  flatMm2: number; flat: boolean; wantsFlat: boolean;
  openEdges: number; supportMm3: number | null;
}
export interface SplitScore { wanted: number; right: number; parts: PartScore[]; /** The body, by the same measures. */ body: PartScore | null; /** Parts that are right as well, whether they are there or not. */ also: PartScore[]; /** Skin that no part has any more, share. */ lost: number }

export const SCORE = {
  /** A part is right when it has at least this share of the skin that was wanted, and is made of that to at least this share. */
  has: 0.85, pure: 0.8,
  /** Skin this far away is not the same skin, mm. */
  reachMm: 1.2,
  /** A floor: this share of a cut lies in one plane. A cut is flat when this share of its rim lies in that plane. */
  floor: 0.15, rim: 0.8, planeMm: 0.08,
  /** A wall that leans at least so much from straight down is tapered, degrees. */
  leanDeg: 3,
  /** Enough to stand on: this share of what the part covers, seen from there, and never less than `flatMm2`. */
  flatShare: 0.15, flatMm2: 2,
  /** Less support than this is none, mm3. */
  freeMm3: 10,
} as const;

const at = (s: Skin, i: number): Vec3 => [s.positions[3 * i]!, s.positions[3 * i + 1]!, s.positions[3 * i + 2]!];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const corners = (s: Skin, t: number): [Vec3, Vec3, Vec3] => [at(s, s.indices[3 * t]!), at(s, s.indices[3 * t + 1]!), at(s, s.indices[3 * t + 2]!)];
const middle = ([a, b, c]: [Vec3, Vec3, Vec3]): Vec3 => [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
/** Which way a triangle looks, and its area. */
function facing([a, b, c]: [Vec3, Vec3, Vec3]): { n: Vec3; area: number } {
  const u = minus(b, a), v = minus(c, a), n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
  return { n: l ? [n[0] / l, n[1] / l, n[2] / l] : [0, 0, 0], area: l / 2 };
}
/** The same place gets the same number, whichever list it is in. */
const placeOf = (p: Vec3): string => p.map((v) => Math.round(v * 1e4)).join();

/** For each triangle of the figure, the part that has its skin now; -1: none. */
function owners(whole: Skin, parts: readonly GotPart[], reach: number): Int16Array {
  interface Near { k: number; t: number; c: Vec3; r: number; n: Vec3 }
  const net = new Map<string, Near[]>(), key = (v: number): number => Math.floor(v / reach), reachOf = new Map<Near, number>();
  parts.forEach(({ skin }, k) => {
    for (let t = 0; t < skin.indices.length / 3; t++) {
      const q = corners(skin, t), c = middle(q), one: Near = { k, t, c, r: Math.max(...q.map((p) => Math.hypot(...minus(p, c)))), n: facing(q).n }, id = c.map(key).join(), was = net.get(id);
      if (was) was.push(one); else net.set(id, [one]);
      // A triangle larger than a place of the net is looked for from further away.
      if (one.r > reach) reachOf.set(one, one.r);
    }
  });
  const large = [...reachOf.keys()], next = [0, -1, 1];
  return Int16Array.from({ length: whole.indices.length / 3 }, (_, t) => {
    const q = corners(whole, t), p = middle(q), { n } = facing(q);
    let best = reach, who = -1;
    const look = (o: Near): void => {
      if (Math.hypot(p[0] - o.c[0], p[1] - o.c[1], p[2] - o.c[2]) - o.r >= best || dot(o.n, n) < 0.3) return;
      const { skin } = parts[o.k]!, d = Math.hypot(...minus(nearestOn(skin.positions, skin.indices, o.t, p), p));
      if (d < best) [best, who] = [d, o.k];
    };
    for (const x of next) for (const y of next) for (const z of next) { if (best < 1e-3) return who; for (const o of net.get(`${key(p[0]) + x},${key(p[1]) + y},${key(p[2]) + z}`) ?? []) look(o); }
    for (const o of large) look(o);
    return who;
  });
}
/** The edges of the figure where a piece of its skin ends, each as its two ends. */
function borderOf(whole: Skin, near: ArrayLike<number>, on: (t: number) => boolean): [Vec3, Vec3][] {
  const out: [Vec3, Vec3][] = [];
  for (let t = 0; t < whole.indices.length / 3; t++) if (on(t)) { const c = corners(whole, t); for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !on(o)) out.push([c[k]!, c[(k + 1) % 3]!]); } }
  return out;
}
const toLine = (p: Vec3, [a, b]: [Vec3, Vec3]): number => { const d = minus(b, a), t = Math.max(0, Math.min(1, dot(minus(p, a), d) / (dot(d, d) || 1))); return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1], p[2] - a[2] - t * d[2]); };
/** 95 in 100 of each of the two lines lie within so far of the other one. */
function apart(a: [Vec3, Vec3][], b: [Vec3, Vec3][]): number | null {
  if (!a.length || !b.length) return null;
  const far = (from: [Vec3, Vec3][], to: [Vec3, Vec3][]): number => {
    const all = from.map(([p, q]) => ({ d: Math.min(...to.map((l) => toLine([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], l))), long: Math.hypot(...minus(p, q)) })).sort((u, v) => u.d - v.d);
    let left = 0.95 * all.reduce((s, q) => s + q.long, 0);
    return all.find((q) => (left -= q.long) <= 0)?.d ?? all.at(-1)!.d;
  };
  return Math.max(far(a, b), far(b, a));
}

/** The plane most of these triangles lie in: its way, how far out, and how much of them. */
function floorOf(tris: readonly { c: [Vec3, Vec3, Vec3]; n: Vec3; area: number }[]): { n: Vec3; h: number; area: number } {
  let best = { n: [0, 0, 1] as Vec3, h: 0, area: 0 };
  for (const s of [...tris].sort((a, b) => b.area - a.area).slice(0, 60)) {
    const h = dot(s.n, s.c[0]), area = tris.reduce((sum, t) => sum + (dot(t.n, s.n) > 0.999 && t.c.every((q) => Math.abs(dot(s.n, q) - h) < SCORE.planeMm) ? t.area : 0), 0);
    if (area > best.area) best = { n: s.n, h, area };
  }
  return best;
}
/** How a part was cut, by that one of its new faces with the longest rim: the others are seats for what was taken out of it. */
export function kindOfCut(cut: Skin): CutKind | null {
  const all = Array.from({ length: cut.indices.length / 3 }, (_, t) => { const c = corners(cut, t); return { c, ...facing(c) }; }).filter((t) => t.area > 0), sides = new Map<string, number[]>(), root = all.map((_, i) => i);
  const top = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]!]!; return i; };
  all.forEach((t, i) => { for (let k = 0; k < 3; k++) { const id = [t.c[k]!, t.c[(k + 1) % 3]!].map(placeOf).sort().join(' '), was = sides.get(id); if (was) { root[top(was[0]!)] = top(i); was.push(i); } else sides.set(id, [i]); } });
  const faces = new Map<number, { tris: typeof all; rim: [Vec3, Vec3][]; long: number }>();
  all.forEach((t, i) => { const r = top(i), f = faces.get(r) ?? { tris: [], rim: [], long: 0 }; faces.set(r, f); f.tris.push(t); for (let k = 0; k < 3; k++) { const e: [Vec3, Vec3] = [t.c[k]!, t.c[(k + 1) % 3]!]; if (sides.get(e.map(placeOf).sort().join(' '))!.length === 1) { f.rim.push(e); f.long += Math.hypot(...minus(e[0], e[1])); } } });
  const face = [...faces.values()].sort((a, b) => b.long - a.long)[0];
  if (!face) return null;
  const whole = face.tris.reduce((s, t) => s + t.area, 0), floor = floorOf(face.tris), inIt = face.rim.reduce((s, e) => s + (e.every((p) => Math.abs(dot(floor.n, p) - floor.h) < 2 * SCORE.planeMm) ? Math.hypot(...minus(e[0], e[1])) : 0), 0);
  if (floor.area < SCORE.floor * whole) return 'follows';
  if (inIt >= SCORE.rim * (face.long || 1)) return 'flat';
  const walls = face.tris.filter((t) => Math.abs(dot(t.n, floor.n)) < 0.995), area = walls.reduce((s, t) => s + t.area, 0), lean = walls.reduce((s, t) => s + t.area * Math.abs(Math.asin(Math.max(-1, Math.min(1, dot(t.n, floor.n))))), 0) / (area || 1);
  return (lean * 180) / Math.PI >= SCORE.leanDeg ? 'taper' : 'straight';
}
/** The best side to lay a part on: how much of it lies flat then, and how much it covers seen from there. */
export function flatSide(part: Pick<GotPart, 'skin' | 'cut'>): { mm2: number; covers: number } {
  const tris = [part.skin, part.cut].flatMap((s) => Array.from({ length: s.indices.length / 3 }, (_, t) => { const c = corners(s, t); const f = facing(c); return { c, ...f, way: f.n.map((v) => Math.round(v * 40)).join() }; })).filter((t) => t.area > 0), planes = new Map<string, number>();
  // Ways that a good deal of the surface looks: only those can have a flat side.
  for (const t of tris) planes.set(t.way, (planes.get(t.way) ?? 0) + t.area);
  let best = { mm2: 0, covers: 1 };
  for (const [id] of [...planes].sort((a, b) => b[1] - a[1]).slice(0, 24)) {
    const like = tris.filter((t) => t.way === id).sort((a, b) => b.area - a.area)[0]!, h = tris.reduce((m, t) => Math.max(m, dot(like.n, t.c[0]), dot(like.n, t.c[1]), dot(like.n, t.c[2])), -Infinity);
    const mm2 = tris.reduce((s, t) => s + (dot(t.n, like.n) > 0.995 && t.c.every((p) => h - dot(like.n, p) < 2 * SCORE.planeMm) ? t.area : 0), 0);
    if (mm2 > best.mm2) best = { mm2, covers: tris.reduce((s, t) => s + t.area * Math.abs(dot(t.n, like.n)), 0) / 2 };
  }
  return best;
}
/** Edges that have no other side: 0 for a closed part. */
export function openEdges({ skin, cut }: Pick<GotPart, 'skin' | 'cut'>): number {
  const sides = new Map<string, number>();
  for (const s of [skin, cut]) for (let t = 0; t < s.indices.length / 3; t++) { const c = corners(s, t).map(placeOf); if (new Set(c).size < 3) continue; for (let k = 0; k < 3; k++) { const [a, b] = [c[k]!, c[(k + 1) % 3]!], id = a < b ? `${a} ${b}` : `${b} ${a}`; sides.set(id, (sides.get(id) ?? 0) + (a < b ? 1 : -1)); } }
  return [...sides.values()].reduce((s, v) => s + Math.abs(v), 0);
}

export function scoreSplit(figure: { parts: readonly Want[]; either?: readonly Want[] }, { mesh, names, truth, seen }: Made, parts: readonly GotPart[]): SplitScore {
  const n = truth.length, near = neighboursOf(mesh.indices, mesh.positions.length / 3), area = Float64Array.from({ length: n }, (_, t) => (seen[t] ? facing(corners(mesh, t)).area : 0)), own = owners(mesh, parts, SCORE.reachMm), all = area.reduce((s, v) => s + v, 0);
  const has = new Float64Array(parts.length);
  let lost = 0;
  own.forEach((k, t) => { if (k < 0) lost += area[t]!; else has[k]! += area[t]!; });
  const wants = figure.parts.map((w) => ({ w, in: names.map((q) => w.of.includes(q)) })), either = (figure.either ?? []).map((w) => ({ w, in: names.map((q) => w.of.includes(q)) }));
  const shares = (is: boolean[]): { of: number; with: Float64Array } => { const out = { of: 0, with: new Float64Array(parts.length) }; for (let t = 0; t < n; t++) if (is[truth[t]!]) { out.of += area[t]!; if (own[t]! >= 0) out.with[own[t]!]! += area[t]!; } return out; };
  const fits = (is: boolean[], i: number, strict: boolean): { i: number; k: number; alike: number }[] => { const s = shares(is); return parts.flatMap((_, k) => { const both = s.with[k]!; return !strict || (both >= SCORE.has * s.of && both >= SCORE.pure * has[k]!) ? [{ i, k, alike: both / (s.of + has[k]! - both || 1) }] : []; }); };
  const score = (k: number, is: boolean[] | null, want: Want | null, alike: number): PartScore => {
    const p = parts[k]!, flat = flatSide(p), line = is && borderOf(mesh, near, (t) => seen[t] === 1 && is[truth[t]!]!);
    return { want: want?.name ?? null, got: p.name, alike, seamMm: line && apart(line, borderOf(mesh, near, (t) => seen[t] === 1 && own[t] === k)), cut: kindOfCut(p.cut), flatMm2: flat.mm2, flat: flat.mm2 >= Math.max(SCORE.flatMm2, SCORE.flatShare * flat.covers), wantsFlat: !!want?.flat, openEdges: openEdges(p), supportMm3: p.supportMm3 };
  };
  // The body: the part with most of what is in no list. It is neither right nor too many.
  const rest = shares(names.map((_, q) => !wants.some((w) => w.in[q]))), body = parts.length ? rest.with.indexOf(Math.max(...rest.with)) : -1, taken = new Set<number>(), found = new Map<number, { k: number; alike: number }>();
  for (const f of wants.flatMap((w, i) => fits(w.in, i, true)).sort((a, b) => b.alike - a.alike)) if (!found.has(f.i) && !taken.has(f.k)) { found.set(f.i, f); taken.add(f.k); }
  if (body >= 0) taken.add(body);
  const list = wants.map(({ w, in: is }, i): PartScore => {
    const f = found.get(i);
    return f ? score(f.k, is, w, f.alike) : { want: w.name, got: null, alike: Math.max(0, ...fits(is, i, false).map((q) => q.alike)), seamMm: null, cut: null, flatMm2: 0, flat: false, wantsFlat: !!w.flat, openEdges: 0, supportMm3: null };
  });
  // What may be there or not: a part that is made of it, whole or not, is not too many.
  const may = names.map((_, q) => either.some((w) => w.in[q])), allowed = shares(may), also: PartScore[] = [];
  parts.forEach((_, k) => { if (!taken.has(k)) (allowed.with[k]! < SCORE.pure * has[k]! ? list : also).push(score(k, null, null, 0)); });
  return { wanted: wants.length, right: found.size, parts: list, body: body < 0 ? null : score(body, null, null, 0), also, lost: lost / (all || 1) };
}
