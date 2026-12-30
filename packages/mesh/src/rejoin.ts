import type { Manifold } from 'manifold-3d';
import { findBodies, roundingOf } from './bodies';
import { checkMesh } from './check';
import { prepare, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { connect, edges } from './topology';
import { toTriangle, TriTree } from './tree';
import type { Vec3 } from './types';

/**
 * `hairMm`: how far a room goes out through the skin; `onMm`: what lies this near to the skin lies on it. `filmRoundings`: two faces of cuts this many steps
 * of rounding from one another are the same face. `offMm3`, `offMm2`: how far volume and skin of the result may be from what the cuts say; more, and
 * something is there twice. A cut face may lean by the hair at its rim, which comes on top. `sampleMm`: how close the places lie at which a part of the
 * outside that is gone is asked for the cut that took it. `edgeMm`: no place of the outside moves by more than this; further off, it is gone.
 */
export interface RejoinSizes { hairMm: number; onMm: number; filmRoundings: number; offMm3: number; offMm2: number; sampleMm: number; edgeMm: number }

/** A mesh to ask what lies at a place. */
class Skin {
  private readonly tree: TriTree;
  constructor(private readonly p: Float32Array, private readonly x: Uint32Array) { this.tree = new TriTree(p, x); }
  /** Whether a face lies within `far` of a point: any one, or one that looks the way of `n` (`side` 1) or against it (-1). */
  at(q: Vec3, far: number, n?: Vec3, side: 1 | -1 = 1): boolean {
    const { p, x } = this;
    let met = false;
    this.tree.query(q[0] - far, q[1] - far, q[2] - far, q[0] + far, q[1] + far, q[2] + far, (t) => {
      if (met) return;
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
      if (toTriangle(p, a, b, c, ...q) > far * far) return;
      met = !n || side * dot(across(cornerOf(p, a), cornerOf(p, b), cornerOf(p, c)), n) > 0;
    });
    return met;
  }
  /** On a face that looks this way, or inside. */
  holds(q: Vec3, n: Vec3, far: number): boolean {
    if (this.at(q, far, n)) return true;
    let inside = 0;
    this.tree.ray(q, INWARD, (_, __, side) => { inside += side; });
    return inside > 0;
  }
}
/** Slanted, so that it hardly ever runs along an edge. */
const INWARD: Vec3 = [0.5773, 0.5211, 0.6286];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cornerOf = (p: ArrayLike<number>, i: number): Vec3 => [p[i]!, p[i + 1]!, p[i + 2]!];
/** The way a triangle looks, as long as twice its area. */
const across = (a: Vec3, b: Vec3, c: Vec3): Vec3 => { const u = less(b, a), w = less(c, a); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };

/**
 * The triangles that stay once the films are gone. The two sides of a cut lie on one another but for the rounding of their corners, so that taking one from
 * the other leaves thousands of films, and the cutting library goes through its stack when it has to take them apart itself (a figure of 400,000 triangles).
 * How thin a shell is says nothing: it may be real skin. It is a film only when the joining made it, between two faces that coincide: every face that
 * something taken away left in it (`cut`) has its other side within `farMm`, and the rest of it is no more than the rim between those. Null: all stay.
 */
function withoutFilms(p: ArrayLike<number>, x: Uint32Array, cut: (t: number) => boolean, from: () => Skin, taken: () => readonly Skin[], thinMm: number, farMm: number): number[] | null {
  const { shell, shells } = edges(x), volumes = new Float64Array(shells), areas = new Float64Array(shells), cuts = new Uint8Array(shells);
  if (!shells) return null;
  eachTriangle(p, x, (t, volume, area) => { volumes[shell[t]!]! += volume; areas[shell[t]!]! += area; if (cut(t)) cuts[shell[t]!] = 1; });
  // Only what is thin and has a face of a cut at all can be one: that is quick to see.
  const film = Uint8Array.from(cuts, (c, s) => (c && 2 * Math.abs(volumes[s]!) <= thinMm * areas[s]! ? 1 : 0));
  if (!film.includes(1)) return null;
  for (let t = 0; t < shell.length; t++) {
    if (!film[shell[t]!]) continue;
    const a = cornerOf(p, 3 * x[3 * t]!), b = cornerOf(p, 3 * x[3 * t + 1]!), c = cornerOf(p, 3 * x[3 * t + 2]!), n = across(a, b, c), ours = cut(t);
    for (const share of SPOTS) {
      const q = [0, 1, 2].map((k) => share[0] * a[k]! + share[1] * b[k]! + share[2] * c[k]!) as Vec3;
      if (ours ? !from().at(q, farMm, n, -1) && !taken().some((s) => s.at(q, farMm, n)) && dot(n, n) > 0 : !taken().some((s) => s.at(q, farMm))) { film[shell[t]!] = 0; break; }
    }
  }
  if (!film.includes(1)) return null;
  const kept: number[] = [];
  for (let t = 0; t < shell.length; t++) if (!film[shell[t]!]) kept.push(t);
  return kept;
}
const SPOTS: readonly Vec3[] = [[1 / 3, 1 / 3, 1 / 3], [0.98, 0.01, 0.01], [0.01, 0.98, 0.01], [0.01, 0.01, 0.98]];
function eachTriangle(p: ArrayLike<number>, x: Uint32Array, tell: (t: number, volume: number, area: number) => void): void {
  for (let t = 0; t < x.length / 3; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!;
    const ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, wx = p[c]! - ax, wy = p[c + 1]! - ay, wz = p[c + 2]! - az, nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    tell(t, (ax * nx + ay * ny + az * nz) / 6, Math.sqrt(nx * nx + ny * ny + nz * nz) / 2);
  }
}
/**
 * How much there is of a part, and how much of its outside lies on that of the model (`mm2`). A cut can lay a face right on the skin and mark it as its own:
 * the skin is there all the same, so it counts by where it lies and not by what it is called. `cutMm2`: all that is called a face of a cut.
 */
function amount(m: Local, body: () => Skin, edgeMm: number): { mm3: number; mm2: number; cutMm2: number } {
  let mm3 = 0, mm2 = 0, cutMm2 = 0;
  eachTriangle(m.positions, m.indices, (t, volume, area) => {
    mm3 += volume;
    if (m.source[t]! >= 0) { mm2 += area; return; }
    cutMm2 += area;
    const [a, b, c] = [0, 1, 2].map((k) => cornerOf(m.positions, 3 * m.indices[3 * t + k]!)) as [Vec3, Vec3, Vec3], n = across(a, b, c);
    if (dot(n, n) > 0 && SPOTS.every((s) => body().at([0, 1, 2].map((k) => s[0] * a[k]! + s[1] * b[k]! + s[2] * c[k]!) as Vec3, edgeMm, n))) mm2 += area;
  });
  return { mm3, mm2, cutMm2 };
}
const cornersOf = (x: Uint32Array, kept: readonly number[]): Uint32Array => { const out = new Uint32Array(3 * kept.length); kept.forEach((t, i) => out.set(x.subarray(3 * t, 3 * t + 3), 3 * i)); return out; };

interface Room { p: Float64Array; x: Uint32Array }
/** What was cut away between a part and what is left of it, without the films along the cut. Null when that is nothing. `id`: of the part, in the library. */
function roomOf(cut: Manifold, id: number, before: Local, left: readonly Local[], thinMm: number): Room | null {
  const { vertProperties: p, triVerts: x, runOriginalID, runIndex } = cut.getMesh64(), its = new Uint8Array(x.length / 3);
  if (!x.length) return null;
  for (let r = 0; r < runOriginalID.length; r++) if (runOriginalID[r] === id) its.fill(1, runIndex[r]! / 3, runIndex[r + 1]! / 3);
  const kept = left.length ? withoutFilms(p, x, (t) => !its[t], once(() => skinOf(before)), once(() => left.map(skinOf)), thinMm, thinMm) : null;
  if (kept && !kept.length) return null;
  const indices = kept ? cornersOf(x, kept) : x.slice(), at = new Int32Array(p.length / 3).fill(-1), corners: number[] = [];
  for (let i = 0; i < indices.length; i++) { const v = indices[i]!; if (at[v]! < 0) { at[v] = corners.length / 3; corners.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); } indices[i] = at[v]!; }
  return { p: Float64Array.from(corners), x: indices };
}
const once = <T>(make: () => T): (() => T) => { let known: { is: T } | null = null; return () => (known ??= { is: make() }).is; };
const skinOf = ({ positions, indices }: { positions: Float32Array; indices: Uint32Array }): Skin => new Skin(positions, indices);

/**
 * Without the shells that are inside out with nothing round them. They hold no material: they come off where the skin of a model goes through itself and a
 * room ends there. Whether the outside is all there is asked after this.
 */
function withoutNothing(m: Local): Local {
  const e = edges(m.indices), none = new Set(findBodies(m, e).insideOut);
  if (!none.size) return m;
  const kept = Array.from({ length: m.source.length }, (_, t) => t).filter((t) => !none.has(e.shell[t]!));
  return connect({ positions: m.positions, indices: cornersOf(m.indices, kept), source: Int32Array.from(kept, (t) => m.source[t]!) });
}

/**
 * Whether all of the outside of a model is still where it was, but for what the cuts that stay took. `now`: the result, whose `source` is the triangle of the
 * model each of its own is a piece of, or -1. Where a piece of a triangle is gone, a cut must have taken that very place: it is on the part before that cut,
 * and on nothing that was left of it. Where the outside is still there within `edgeMm`, looking the same way, nothing is gone. A petal that hangs over the place is not taken, however near it lies: it looks another way.
 */
export function intact(whole: Local, now: Local, gaps: readonly Gap[], { filmRoundings, sampleMm, edgeMm }: Pick<RejoinSizes, 'filmRoundings' | 'sampleMm' | 'edgeMm'>): boolean {
  const { positions: p, indices: x } = whole, { positions: o, indices: y, source } = now, count = x.length / 3, first = new Int32Array(count + 1), rounding = roundingOf(p), farMm = filmRoundings * rounding, off = edgeMm + 4 * rounding;
  for (const w of source) if (w >= 0) first[w + 1]!++;
  for (let w = 0; w < count; w++) first[w + 1]! += first[w]!;
  const next = first.slice(), pieces = new Int32Array(first[count]!), there = once(() => skinOf(now)), skins = once(() => gaps.map(({ before, left }) => ({ before: skinOf(before), left: left.map(skinOf) })));
  source.forEach((w, t) => { if (w >= 0) pieces[next[w]!++] = t; });
  for (let w = 0; w < count; w++) {
    const a = cornerOf(p, 3 * x[3 * w]!), b = cornerOf(p, 3 * x[3 * w + 1]!), c = cornerOf(p, 3 * x[3 * w + 2]!), n = across(a, b, c), twice = Math.hypot(...n), around = Math.hypot(...less(b, a)) + Math.hypot(...less(c, b)) + Math.hypot(...less(a, c));
    const mine = Array.from(pieces.subarray(first[w]!, first[w + 1]!), (t) => [0, 1, 2].map((k) => cornerOf(o, 3 * y[3 * t + k]!)) as [Vec3, Vec3, Vec3]);
    for (const piece of mine) for (const q of piece) if (toTriangle(p, 3 * x[3 * w]!, 3 * x[3 * w + 1]!, 3 * x[3 * w + 2]!, ...q) > edgeMm ** 2) return false;
    // All there in one piece; or no wider than the rounding, which has no side to look at.
    if (twice <= 4 * rounding * around || (mine.length === 1 && Math.abs(twice - Math.hypot(...across(...mine[0]!))) <= 4 * rounding * around)) continue;
    const up = n.map((v) => v / twice) as Vec3;
    /** How far inside a triangle in this plane a point is, mm; less than 0 outside. */
    const within = (q: Vec3, of: readonly [Vec3, Vec3, Vec3]): number => Math.min(...of.map((from, k) => { const to = of[(k + 1) % 3]!, e = less(to, from), long = Math.hypot(...e); return long ? dot(across(from, to, q), up) / long : Infinity; }));
    const gone = (q: Vec3): boolean => !mine.some((m) => within(q, m) >= -edgeMm) && !there().at(q, edgeMm, up), taken = (q: Vec3): boolean => skins().some(({ before, left }) => before.holds(q, up, farMm) && !left.some((l) => l.holds(q, up, 4 * rounding)));
    // All over it, and just beyond every edge of what is there: no gap in it is so small that it is not asked.
    const steps = Math.min(MOST_STEPS, Math.max(1, Math.ceil(around / 3 / sampleMm)));
    for (let i = 0; i < steps; i++) for (let j = 0; i + j < steps; j++) {
      const u = (i + 1 / 3) / steps, v = (j + 1 / 3) / steps, q = a.map((k, d) => k + u * (b[d]! - k) + v * (c[d]! - k)) as Vec3;
      if (gone(q) && !taken(q)) return false;
    }
    for (const m of mine) for (let k = 0; k < 3; k++) {
      const from = m[k]!, to = m[(k + 1) % 3]!, e = less(to, from), long = Math.hypot(...e);
      if (long < off) continue;
      const out = across([0, 0, 0], e, up).map((v) => v / long) as Vec3;
      for (const share of [0.2, 0.5, 0.8]) {
        const q = from.map((v, d) => v + share * e[d]! + off * out[d]!) as Vec3;
        if (within(q, [a, b, c]) > 0 && gone(q) && !taken(q)) return false;
      }
    }
  }
  return true;
}
/** A very large triangle is not asked at more places along a side than this. */
const MOST_STEPS = 16;
/**
 * The rooms worked out last, by the part each was cut in: putting the same part right once more, or another beside the same cuts, needs the same ones.
 * They hold for the very same meshes and sizes only, and a room worked out anew goes through the same numbers, so that the result is the same.
 */
const rooms = new WeakMap<Local, { whole: Local; left: readonly Local[]; sizes: string; room: Room | null }>();

/**
 * Moves what lies on the outside of a model out by a hair, all of it by one and the same field. A room that is taken away then goes out through the skin,
 * where its own skin lay on that of the model but for the rounding, and left flaps without thickness on it.
 */
function outOf(whole: Local, { hairMm, onMm }: RejoinSizes): (m: Local) => Local {
  const { positions: p, indices: x } = whole, normals = new Float64Array(p.length), tree = new TriTree(p, x), at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  for (let t = 0; t < x.length; t += 3) for (let k = 0; k < 3; k++) {
    const v = x[t + k]!, a = at(v), b = at(x[t + ((k + 1) % 3)]!), c = at(x[t + ((k + 2) % 3)]!), u = b.map((q, i) => q - a[i]!) as Vec3, w = c.map((q, i) => q - a[i]!) as Vec3;
    const n: Vec3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], long = Math.hypot(...n);
    // By the angle at the corner, so that how a face is cut into triangles does not count.
    if (long > 0) { const angle = Math.atan2(long, u[0] * w[0] + u[1] * w[1] + u[2] * w[2]); for (let i = 0; i < 3; i++) normals[3 * v + i]! += (angle * n[i]!) / long; }
  }
  for (let v = 0; v < normals.length; v += 3) { const long = Math.hypot(normals[v]!, normals[v + 1]!, normals[v + 2]!) || 1; for (let i = 0; i < 3; i++) normals[v + i]! /= long; }
  // Where something hangs right over a place it goes out less, so that this is not touched. Asked once for each corner that is needed.
  const least = 4 * roundingOf(p), known = new Float64Array(p.length / 3).fill(-1), hairAt = (v: number): number => {
    if (known[v]! < 0) {
      const n: Vec3 = [normals[3 * v]!, normals[3 * v + 1]!, normals[3 * v + 2]!];
      let free = Infinity;
      tree.ray(at(v), n, (_, far, side) => { if (side < 0 && far > least && far < free) free = far; }, 4 * hairMm + least);
      known[v] = Math.min(hairMm, free / 4);
    }
    return known[v]!;
  };
  /** The way and how far a place on the outside goes out, or null away from the outside. */
  const hairOf = (q: Vec3): Vec3 | null => {
    const t = tree.nearestTriangle(...q, onMm);
    if (t < 0) return null;
    const [i, j, k] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], share = sharesOf(q, at(i), at(j), at(k)), hairs = [i, j, k].map(hairAt) as Vec3;
    return [0, 1, 2].map((c) => share[0] * hairs[0] * normals[3 * i + c]! + share[1] * hairs[1] * normals[3 * j + c]! + share[2] * hairs[2] * normals[3 * k + c]!) as Vec3;
  };
  // The rim of a cut goes out by the rounding only: lifted with it, a face of the cut that runs flat under the skin took a strip off the thin edge of the
  // part that stays over it, eight times as wide as the lift at 7 degrees.
  return (m) => {
    const out = m.positions.slice(), on = new Uint8Array(out.length / 3);
    m.indices.forEach((v, i) => { on[v]! |= m.source[Math.floor(i / 3)]! >= 0 ? 1 : 2; });
    const hairs = Array.from(on, (_, v) => hairOf(cornerOf(m.positions, 3 * v)));
    // Also where the skin beside it counts as the cut's own, as where it took the colour of what lies next to it: a face that goes down from the skin has its rim there.
    m.source.forEach((s, t) => { const its = m.indices.subarray(3 * t, 3 * t + 3); if (s < 0 && its.some((v) => !hairs[v])) for (const v of its) if (hairs[v]) on[v] = 3; });
    for (let v = 0; v < out.length; v += 3) {
      const q = cornerOf(m.positions, v), h = hairs[v / 3], long = h && on[v / 3] === 3 ? Math.hypot(...h) : 0, share = long > least ? least / long : 1;
      if (h) for (let c = 0; c < 3; c++) out[v + c] = q[c]! + share * h[c]!;
    }
    return { ...m, positions: out };
  };
}
/** How much of each corner of a triangle a point in it is. */
function sharesOf(q: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const s = (u: Vec3, w: Vec3): number => u[0] * w[0] + u[1] * w[1] + u[2] * w[2], less = (u: Vec3, w: Vec3): Vec3 => [u[0] - w[0], u[1] - w[1], u[2] - w[2]];
  const u = less(b, a), w = less(c, a), e = less(q, a), uu = s(u, u), uw = s(u, w), ww = s(w, w), eu = s(e, u), ew = s(e, w), d = uu * ww - uw * uw;
  if (!(d > 0)) return [1, 0, 0];
  const j = Math.min(1, Math.max(0, (ww * eu - uw * ew) / d)), k = Math.min(1 - j, Math.max(0, (uu * ew - uw * eu) / d));
  return [1 - j - k, j, k];
}

interface Gap { before: Local; left: readonly Local[] }
/** Cuts made one after another, each in what the last one left, are one: from the part before the first to what the last one left. */
function inOne(gaps: readonly Gap[]): Gap[] {
  const out: Gap[] = [];
  for (const g of gaps) {
    const i = out.findIndex((o) => o.left.includes(g.before));
    if (i < 0) out.push(g);
    else out[i] = { before: out[i]!.before, left: [...out[i]!.left.filter((m) => m !== g.before), ...g.left] };
  }
  return out;
}

/**
 * A model as it was before some of its cuts, with the room that the other cuts took out of it: what they left is not touched, and those that are put
 * right can be made again from here. `whole`: the part before the first cut that goes. `gaps`: each cut that stays, as the part it was made in and what
 * was left of that beside the piece that came off: all between the two is taken away, the piece as well as the play and the pocket round it.
 */
export function rejoin(engine: Engine, whole: Local, gaps: readonly Gap[], sizes: RejoinSizes): { mesh: Local } | { mesh: null; why: /** The parts that stay hold the rest together. */ 'loose' | 'unsound' } {
  // Nothing was taken out of it by a cut that stays: it is that part.
  if (!gaps.length) return { mesh: { positions: whole.positions.slice(), indices: whole.indices.slice(), source: whole.source.slice() } };
  const thinMm = sizes.filmRoundings * roundingOf(whole.positions), no = { mesh: null, why: 'unsound' } as const;
  const asked = JSON.stringify(sizes);
  let field: ((m: Local) => Local) | null = null;
  const out = (m: Local): Local => (field ??= outOf(whole, sizes))(m);
  return withSolids((own) => {
    const all = prepare(engine, whole, own), body = once(() => skinOf(whole)), due = amount(whole, body, sizes.edgeMm), made = (m: Local) => { const { bodies, originalId } = prepare(engine, m, own); return { solid: own(engine.Manifold.union(bodies.map((b) => b.solid()))), originalId }; };
    let faces = 0;
    // It keeps the numbers of the triangles it came with, so that colours and the parts of a plan are found on it again.
    let cut = own(engine.Manifold.union(all.bodies.map((b) => b.solid())));
    const taken: Room[] = [], merged = inOne(gaps);
    for (const { before, left } of merged) {
      const had = rooms.get(before), same = had?.whole === whole && had.sizes === asked && had.left.length === left.length && had.left.every((l, i) => l === left[i]);
      let room = same ? had.room : null;
      if (!same) {
        const from = out(before), rest = left.map(out), { solid, originalId } = made(from);
        room = roomOf(rest.length ? own(solid.subtract(own(engine.Manifold.union(rest.map((l) => made(l).solid))))) : solid, originalId, from, rest, thinMm);
        rooms.set(before, { whole, left, sizes: asked, room });
      }
      if (room) {
        taken.push(room);
        cut = own(cut.subtract(own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: room.p, triVerts: room.x })))));
      }
      for (const [m, sign] of [[before, -1], ...left.map((l) => [l, 1] as const)] as const) { const { mm3, mm2, cutMm2 } = amount(m, body, sizes.edgeMm); due.mm3 += sign * mm3; due.mm2 += sign * mm2; faces += cutMm2; }
    }
    const raw = cut.getMesh64(), at = new Int32Array(raw.triVerts.length / 3).fill(-1), skins = once(() => taken.map((r) => new Skin(Float32Array.from(r.p), r.x))), farMm = Math.max(thinMm, sizes.onMm);
    for (let r = 0; r < raw.runOriginalID.length; r++) if (raw.runOriginalID[r] === all.originalId) for (let t = raw.runIndex[r]! / 3; t < raw.runIndex[r + 1]! / 3; t++) at[t] = raw.faceID[t]!;
    const clean = (p: Float32Array | Float64Array, x: Uint32Array, from: Int32Array): Local => { const kept = withoutFilms(p, x, (t) => from[t]! < 0, body, skins, farMm, farMm); return connect({ positions: Float32Array.from(p), indices: kept ? cornersOf(x, kept) : x, source: kept ? Int32Array.from(kept, (t) => from[t]!) : from }); };
    // Once more when corners that rounding brings together were made one: that leaves films too.
    const first = clean(raw.vertProperties, raw.triVerts, at), piece = withoutNothing(clean(first.positions, first.indices, first.source));
    if (!piece.indices.length || !intact(whole, piece, merged, sizes)) return no;
    const mesh: Local = { ...piece, source: piece.source.map((w) => (w < 0 ? -1 : whole.source[w]!)) }, got = amount(mesh, body, sizes.edgeMm);
    if (Math.abs(got.mm3 - due.mm3) > sizes.offMm3 + sizes.hairMm * faces || Math.abs(got.mm2 - due.mm2) > sizes.offMm2 || !checkMesh(engine, mesh).ready) return no;
    return findBodies(mesh, edges(mesh.indices)).bodies.length > all.bodies.length ? { mesh: null, why: 'loose' } : { mesh };
  });
}
