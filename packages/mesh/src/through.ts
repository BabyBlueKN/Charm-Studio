/**
 * Where a surface passes through itself (CX-62; owner, 2026-12-23: "one button to smooth out and repair surfaces"): a finger through a leg,
 * two bodies in one file that run into each other, skin that curls over itself.
 *
 * The triangles are cut along the line where they meet. That line divides the surface into patches, and each patch has the same number of
 * layers of material before it everywhere: none, for one that is seen from outside. Those stay; the others lie inside the body, or are skin
 * turned inside out by a curl, and go. What stays closes along the line by itself, as both surfaces were cut at the same points.
 *
 * What the cutting library gives for this (Manifold 4, measured on the shapes in throughShapes.ts): a model that passes through itself comes
 * back from a union as it was, with the same crossings; a union with itself takes the doubled space out, so that a finger through a leg leaves
 * a hole there; and its `decompose` takes the shells apart, which joins bodies but cannot part a finger from its own leg. So this is its own.
 *
 * A place that cannot be repaired without harm stays exactly as it is: a thin wall whose two sides went through each other would get a hole.
 */
import { checkMesh } from './check';
import { findBodies, roundingOf } from './bodies';
import type { Local } from './cut';
import { crossingAt, crossings, type Crossing } from './crossings';
import type { Engine } from './engine';
import { alongLine, Grid, lookAt, TooClose, turn, type ExactPoint } from './exact';
import { divideFlat } from './flatDivide';
import { withoutSplinters } from './splinters';
import { edges, triangleArea, type Edges } from './topology';
import { TriTree } from './tree';
import type { MeshHealth, Vec3 } from './types';

export interface ThroughSizes {
  /** Skin turned inside out is a curl up to this long, or up to this thick, mm. More of it may be a part that is meant, and stays. */
  curlMm: number;
  curlThickMm: number;
  /** Pieces thinner than this beside the new line are given to their neighbours, mm. */
  splinterMm: number;
}
export type ThroughStage = 'looking' | 'cutting' | 'checking';
export interface Through {
  /** Null when nothing could be repaired. */
  mesh: Local | null;
  health: MeshHealth;
  /** Places where a body went through itself that were repaired, and so many bodies fewer than before. */
  places: number;
  joined: number;
  /** Places that stay as they are, as they could not be repaired without harm. */
  left: number;
  /** Points along the lines of what was repaired, and of what stays, to be shown. */
  at: Vec3[];
  leftAt: Vec3[];
}

/** Other hairs are tried so many times when points cannot be told apart. */
const TRIES = 4;
/** Slanted on purpose, so a ray rarely runs along an edge or a flat face. */
const RAYS: readonly Vec3[] = [[0.5773, 0.5211, 0.6286], [-0.4127, 0.7713, 0.4843], [0.2719, -0.6317, 0.7259], [-0.6671, -0.3389, 0.6634], [0.7411, 0.1287, -0.6589]];

/** Whether there is anything for it to do in a model that was checked. */
export const passesThrough = (health: MeshHealth): boolean => health.issues.some((i) => i.kind === 'self-intersecting' || i.kind === 'overlapping-shells') && health.issues.every((i) => i.kind === 'self-intersecting' || i.kind === 'overlapping-shells');

/** Null when there is nothing to do. The mesh has to be closed (`passesThrough`). */
export function mendThrough(engine: Engine, mesh: Local, sizes: ThroughSizes, health: MeshHealth, onStage?: (stage: ThroughStage) => void): Through | null {
  onStage?.('looking');
  const { positions: p, indices: x } = mesh, tree = new TriTree(p, x), least = 4 * roundingOf(p), bodies = health.issues.some((i) => i.kind === 'overlapping-shells');
  const met = crossings(p, x, undefined, Infinity, tree, true).filter((c) => c.depthMm > least);
  if (!met.length && !bodies) return null;
  const s: Surface = { mesh, tree, across: twins(x, p.length / 3), shells: edges(x), met, bodies, least }, spared: Place[] = [];
  onStage?.('cutting');
  for (let round = 0; round < ROUNDS; round++) {
    const cut = arranged(s, spared);
    if (!cut) break;
    // A place that cannot be repaired is taken out, and the others are done without it.
    const bad = cut.places.filter((q) => harm(s, cut, q, sizes));
    if (bad.length) { spared.push(...bad); continue; }
    if (!cut.places.length) break;
    onStage?.('checking');
    // Crossings are looked for beside what was cut: every other one that there was is known, unless places stay.
    const raw = kept(s, cut), touched = new Set(cut.of.map((t) => mesh.source[t]!)), only = spared.length ? undefined : (t: number): boolean => touched.has(t);
    let wrong: Place[] = [];
    for (const made of [withoutSplinters(raw, p, sizes.splinterMm), raw]) {
      const now = checkMesh(engine, made, only);
      wrong = stillWrong(now, made, cut.places, spared, least);
      if (!wrong.length) return { ...saidOf(s, cut.places, spared, made), mesh: made, health: now };
    }
    spared.push(...wrong);
  }
  const said = saidOf(s, [], spared, mesh);
  // Not even told apart: what was found is all that can be said.
  return { ...said, ...(!said.left && met.length && { left: 1, leftAt: met.slice(0, 200).flatMap((c) => crossingAt(p, x, c).slice(0, 1)) }), mesh: null, health };
}
/** What is told of it. A place that only touches is no fault, and is not spoken of. */
function saidOf({ mesh, shells }: Surface, done: readonly Place[], spared: readonly Place[], now: Local): Pick<Through, 'places' | 'joined' | 'left' | 'at' | 'leftAt'> {
  const count = (m: Local, e: Edges): number => (e.shells > 1 ? findBodies(m, e).bodies.length : 1), joined = shells.shells > 1 && done.length ? Math.max(0, count(mesh, shells) - count(now, edges(now.indices))) : 0, own = done.filter((q) => q.own || !joined), left = spared.filter((q) => !q.touch);
  return { places: own.length, joined, left: left.length, at: done.flatMap((q) => q.at), leftAt: left.flatMap((q) => q.at) };
}
/** The places that did not come out right: all of them when it cannot be told which. */
function stillWrong(now: MeshHealth, made: Local, places: readonly Place[], spared: readonly Place[], least: number): Place[] {
  if (!now.ready) return [...places];
  if (!now.issues.length) return [];
  const { positions: p, indices: x } = made, near = (q: Place, at: Vec3): boolean => at.every((v, k) => v >= q.lo[k]! - BESIDE_MM && v <= q.hi[k]! + BESIDE_MM), wrong = new Set<Place>();
  for (const c of crossings(p, x)) {
    if (c.depthMm <= least) continue;
    const at = crossingAt(p, x, c)[0];
    if (!at || spared.some((q) => near(q, at))) continue;
    const of = places.filter((q) => near(q, at));
    if (!of.length) return [...places];
    for (const q of of) wrong.add(q);
  }
  return [...wrong];
}
const BESIDE_MM = 0.1;
/** So many times places are taken out and the rest is tried again. */
const ROUNDS = 5;

/** `across`: the side of the neighbour along each side. `met`: the triangles that pass through each other by more than `least`. `bodies`: there are some that share space. */
interface Surface { mesh: Local; tree: TriTree; across: Int32Array; shells: Edges; met: readonly Crossing[]; bodies: boolean; least: number }
/** Two triangles that pass through each other, and the points of the line they meet in, in order. */
interface Pair { a: number; b: number; ends: [number, number]; points: number[] }
/** Where three triangles meet, or one side of a triangle goes through another. Points of the model come before them. */
interface Made { point: ExactPoint; at: Vec3; /** The side that goes through, of the lower number of its two. */ side: number; triangle: number }
interface Arranged {
  points: Made[];
  pairs: Pair[];
  /** The pieces of the triangles that were cut, three points each, and the triangle each lies on. */
  pieces: number[];
  of: number[];
  /** Whether a triangle was cut. */
  isCut: Uint8Array;
  /** The patch of each triangle and, after them, of each piece. */
  patch: Int32Array;
  /** Layers of material before each patch: 0 for one that is seen from outside. */
  before: Int32Array;
  /** For each stretch of a line: its two points, its pair, and the four pieces beside it: outside and inside the other one, of `a` and of `b`. */
  stretches: Stretch[];
  places: Place[];
  /** Made when it is first asked for: a model with a thousand places would otherwise be gone through a thousand times. */
  sorted?: Sorted;
}
/** The faces of each patch and at each point, from the lowest number; the stretch between two points; and how many groups of patches hang together with every place as it is. */
interface Sorted { ofPatch: Listed; atPoint: Listed; stretchOf: Map<string, Stretch>; together: number }
interface Listed { first: Uint32Array; list: Uint32Array }
interface Stretch { u: number; v: number; pair: number; aOut: number; aIn: number; bOut: number; bIn: number }
interface Place {
  /** Points along its lines, one for each cell of `SHOWN_MM`. */
  at: Vec3[];
  lo: Vec3;
  hi: Vec3;
  /** The pairs of triangles that meet there, as `keyOf`, and as numbers of `Arranged.pairs`. */
  keys: number[];
  pairs: number[];
  /** The patches that go, and of those the ones that belong to a shell that lies in another body altogether: that shell by one of its triangles. */
  gone: number[];
  whole: number[];
  /** It could not be told how many layers lie there. */
  unsure: boolean;
  /** One shell meets itself there. */
  own: boolean;
  /** The two only touch: nothing is wrong there. */
  touch: boolean;
}

/** For each side of each triangle the same side of its neighbour, -1 for none. The mesh is closed, each side used once each way. */
function twins(x: Uint32Array, points: number): Int32Array {
  const first = new Uint32Array(points + 1), list = new Uint32Array(x.length), out = new Int32Array(x.length).fill(-1);
  for (const v of x) first[v + 1]!++;
  for (let v = 0; v < points; v++) first[v + 1]! += first[v]!;
  const fill = first.slice();
  for (let h = 0; h < x.length; h++) list[fill[x[h]!]!++] = h;
  for (let h = 0; h < x.length; h++) {
    if (out[h]! >= 0) continue;
    const a = x[h]!, b = x[next(h)]!;
    for (let i = first[b]!; i < first[b + 1]!; i++) { const o = list[i]!; if (x[next(o)] === a && out[o]! < 0) { out[h] = o; out[o] = h; break; } }
  }
  return out;
}
const next = (h: number): number => (h % 3 === 2 ? h - 2 : h + 1);
const triangleOf = (h: number): number => (h / 3) | 0;

/** The surface cut along every line where it meets itself, but for those of the places to spare. Null when it cannot be told apart. */
function arranged(s: Surface, spared: readonly Place[]): Arranged | null {
  for (let seed = 1; seed <= TRIES; seed++) {
    try {
      return arrange(s, spared, seed);
    } catch (e) {
      if (!(e instanceof TooClose)) throw e;
      if (e instanceof TooMany || e instanceof Spared) break;
    }
  }
  return null;
}

function arrange({ mesh, tree, across, shells, met, bodies, least }: Surface, spared: readonly Place[], seed: number): Arranged {
  const { positions: p, indices: x } = mesh, T = x.length / 3, n = p.length / 3, grid = new Grid(p, seed, shells.shells > 1 ? lifted(mesh, shells) : undefined);
  const keyOf = (a: number, b: number): number => (a < b ? a * T + b : b * T + a), not = new Set(spared.flatMap((q) => q.keys)), stay = new Set(spared.flatMap((q) => q.whole));
  const corners = (t: number): [number, number, number] => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], sideNo = (h: number): number => Math.min(h, across[h]!);
  const points: Made[] = [], known = new Map<number, number>(), triples = new Map<string, number>(), pairs: Pair[] = [], pairAt = new Map<number, number>(), onTriangle = new Map<number, number[]>(), onSide = new Map<number, number[]>(), inside = new Map<number, number[]>();
  const push = (m: Map<number, number[]>, k: number, v: number): void => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };

  /** The point where a side goes through a triangle, or -1. */
  const pierce = (h: number, t: number): number => {
    const id = h * T + t, was = known.get(id);
    if (was !== undefined) return was;
    const u = x[h]!, v = x[next(h)]!, [a, b, c] = corners(t);
    let made = -1;
    if (u !== a && u !== b && u !== c && v !== a && v !== b && v !== c && grid.side(a, b, c, u) !== grid.side(a, b, c, v)) {
      const way = grid.side(u, v, a, b);
      if (way === grid.side(u, v, b, c) && way === grid.side(u, v, c, a)) {
        const { point, along } = grid.through(u, v, a, b, c);
        made = n + points.length;
        points.push({ point, side: h, triangle: t, at: [0, 1, 2].map((k) => p[3 * u + k]! + along * (p[3 * v + k]! - p[3 * u + k]!)) as Vec3 });
        push(onSide, h, made);
        push(inside, t, made);
        known.set(id, made);
      }
    }
    return made;
  };
  /** Follows the line two triangles meet in from triangle to triangle, to its end or round to its beginning. */
  const follow = (a0: number, b0: number): void => {
    const todo: [number, number][] = [[a0, b0]];
    while (todo.length) {
      const [t, u] = todo.pop()!, key = keyOf(t, u);
      if (pairAt.has(key) || not.has(key)) continue;
      const a = Math.min(t, u), b = Math.max(t, u), ends: number[] = [], both = corners(a).filter((v) => corners(b).includes(v));
      for (const [s, o] of [[a, b], [b, a]] as const) for (let h = 3 * s; h < 3 * s + 3; h++) { const q = pierce(sideNo(h), o); if (q >= 0) ends.push(q); }
      if (!ends.length) { pairAt.set(key, -1); continue; }
      if (pairs.length >= MOST_PAIRS) throw new TooMany('The surface passes through itself almost everywhere.');
      if (both.length === 1 && ends.length === 1) ends.unshift(both[0]!);
      if (ends.length !== 2 || both.length > 1) throw new TooClose('A line has no end.');
      pairAt.set(key, pairs.length);
      push(onTriangle, a, pairs.length);
      push(onTriangle, b, pairs.length);
      pairs.push({ a, b, ends: ends as [number, number], points: [] });
      for (const e of ends) if (e >= n) { const { side, triangle } = points[e - n]!; todo.push([triangleOf(side), triangle], [triangleOf(across[side]!), triangle]); }
    }
  };
  for (const { a, b } of met) follow(a, b);
  if (bodies) {
    // Bodies whose faces lie in one plane meet along edges only, which counts as no crossing: all their triangles are asked.
    const room = boxes(mesh, shells), box = new Float32Array(6 * T);
    for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) { const a = p[3 * x[3 * t]! + k]!, b = p[3 * x[3 * t + 1]! + k]!, c = p[3 * x[3 * t + 2]! + k]!; box[6 * t + k] = Math.min(a, b, c) - least; box[6 * t + k + 3] = Math.max(a, b, c) + least; }
    const near = (t: number, u: number): boolean => box[6 * t]! <= box[6 * u + 3]! && box[6 * t + 1]! <= box[6 * u + 4]! && box[6 * t + 2]! <= box[6 * u + 5]! && box[6 * u]! <= box[6 * t + 3]! && box[6 * u + 1]! <= box[6 * t + 4]! && box[6 * u + 2]! <= box[6 * t + 5]!;
    /** Whether both have corners on both sides of the other: most that are near do not. */
    const both = (t: number, u: number): boolean => { const a = x[3 * t]!, b = x[3 * t + 1]!, c = x[3 * t + 2]!, i = grid.side(a, b, c, x[3 * u]!), j = grid.side(a, b, c, x[3 * u + 1]!); return i * j < 0 || (i || j) * grid.side(a, b, c, x[3 * u + 2]!) < 0; }, may = (t: number, u: number): boolean => both(t, u) && both(u, t);
    for (let t = 0; t < T; t++) {
      const o = shells.shell[t]!, b = box.subarray(6 * t, 6 * t + 6);
      if (!room.some((r, s) => s !== o && [0, 1, 2].every((k) => r[k]! <= b[k + 3]! && r[k + 3]! >= b[k]!))) continue;
      tree.query(b[0]!, b[1]!, b[2]!, b[3]!, b[4]!, b[5]!, (u) => { if (u > t && shells.shell[u] !== o && near(t, u) && may(t, u)) follow(t, u); });
    }
  }

  // Where three surfaces meet: a point on three lines. A line found by it alone is followed too.
  const pointOf = (v: number): ExactPoint => (v < n ? grid.corner(v) : points[v - n]!.point), between = new Map<number, Set<number>>(), looked = new Map<number, number>();
  for (let more = true; more; ) {
    more = false;
    for (const [t, list] of [...onTriangle]) {
      if (list.length < 2 || looked.get(t) === list.length) continue;
      looked.set(t, list.length);
      const boxes = list.map((i) => { const [u, v] = pairs[i]!.ends.map((e) => pointOf(e).near) as [Vec3, Vec3]; return { i, lo: u.map((w, k) => Math.min(w, v[k]!) - 1), hi: u.map((w, k) => Math.max(w, v[k]!) + 1) }; }).sort((q, r) => q.lo[0]! - r.lo[0]!);
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length && boxes[j]!.lo[0]! <= boxes[i]!.hi[0]!; j++) {
        const q = boxes[i]!, r = boxes[j]!, one = pairs[q.i]!, two = pairs[r.i]!;
        if (q.lo[1]! > r.hi[1]! || r.lo[1]! > q.hi[1]! || q.lo[2]! > r.hi[2]! || r.lo[2]! > q.hi[2]! || one.ends.some((e) => two.ends.includes(e))) continue;
        const b = one.a === t ? one.b : one.a, c = two.a === t ? two.b : two.a, name = [t, b, c].sort((f, g) => f - g).join();
        if (triples.has(name)) continue;
        const parted = (o: number, { ends }: Pair): boolean => { const [f, g] = ends.map((e) => (e < n ? grid.side(...corners(o), e) : grid.sideOf(...corners(o), pointOf(e)))) as [number, number]; if (!f || !g) throw new TooClose('A line runs through a corner.'); return f !== g; };
        if (!parted(c, one) || !parted(b, two)) continue;
        const key = keyOf(b, c);
        if (!pairAt.has(key)) { follow(b, c); more = true; }
        const third = pairAt.get(key);
        if (third === undefined || third < 0) throw not.has(key) ? new Spared() : new TooClose('Three surfaces do not meet.');
        const point = grid.meet([corners(t), corners(b), corners(c)]), id = n + points.length;
        points.push({ point, side: -1, triangle: -1, at: point.near.map((w) => w / grid.scale) as Vec3 });
        triples.set(name, id);
        for (const k of [q.i, r.i, third]) { const l = between.get(k); if (l) l.add(id); else between.set(k, new Set([id])); }
        for (const k of [t, b, c]) push(inside, k, id);
      }
    }
  }
  const stretchAt = new Map<number, number>(), V = n + points.length, stretches: Stretch[] = [], edgeKey = (u: number, v: number): number => (u < v ? u * V + v : v * V + u);
  pairs.forEach((q, i) => {
    const [from, to] = q.ends, mid = [...(between.get(i) ?? [])];
    q.points = [from, ...(mid.length > 1 ? alongLine(mid, pointOf, pointOf(from), pointOf(to)) : mid), to];
    for (let k = 0; k + 1 < q.points.length; k++) { stretchAt.set(edgeKey(q.points[k]!, q.points[k + 1]!), stretches.length); stretches.push({ u: q.points[k]!, v: q.points[k + 1]!, pair: i, aOut: -1, aIn: -1, bOut: -1, bIn: -1 }); }
  });

  // Each triangle that was met, divided along its lines.
  const isCut = new Uint8Array(T), pieces: number[] = [], of: number[] = [];
  for (const [t, list] of onTriangle) {
    isCut[t] = 1;
    const c = corners(t), ids: number[] = [...c], local = new Map<number, number>(c.map((v, i) => [v, i])), add = (v: number): number => { let l = local.get(v); if (l === undefined) { l = ids.length; local.set(v, l); ids.push(v); } return l; };
    const sides = [0, 1, 2].map((k) => { const on = onSide.get(sideNo(3 * t + k)) ?? []; return (on.length > 1 ? alongLine([...on], pointOf, pointOf(c[k]!), pointOf(c[(k + 1) % 3]!)) : on).map(add); }) as [number[], number[], number[]];
    const within = (inside.get(t) ?? []).map(add), lines = list.flatMap((i) => { const l = pairs[i]!.points; return l.slice(1).map((v, k): [number, number] => [local.get(l[k]!)!, local.get(v)!]); });
    for (const tri of divideFlat({ look: lookAt(grid, ...c), points: ids.map(pointOf), sides, inside: within, lines })) { pieces.push(ids[tri[0]]!, ids[tri[1]]!, ids[tri[2]]!); of.push(t); }
  }

  // Patches: surface that hangs together without going over a line.
  const F = T + of.length, faces = new Groups(F), open = new Map<number, number>();
  for (let h = 0; h < 3 * T; h++) { const o = across[h]!; if (o > h && !isCut[triangleOf(h)] && !isCut[triangleOf(o)]) faces.join(triangleOf(h), triangleOf(o)); }
  /** For each pair whether the piece of `a` left of its line lies inside `b`, and of `b` inside `a`. */
  const leftIn = pairs.map(({ a, b, ends }) => [[a, b], [b, a]].map(([t, o]) => {
    const look = lookAt(grid, ...corners(t!)), v = corners(t!).find((c) => !corners(o!).includes(c))!, inIt = grid.side(...corners(o!), v) > 0, left = turn(look, pointOf(ends[0]), pointOf(ends[1]), grid.corner(v));
    if (!left) throw new TooClose('A line runs through a corner.');
    return left > 0 === inIt;
  }));
  for (let i = 0; i < of.length; i++) for (let k = 0; k < 3; k++) {
    const u = pieces[3 * i + k]!, v = pieces[3 * i + ((k + 1) % 3)]!, t = of[i]!, key = edgeKey(u, v), line = stretchAt.get(key);
    if (line !== undefined) {
      const s = stretches[line]!, { a } = pairs[s.pair]!, mine = t === a, inIt = leftIn[s.pair]![mine ? 0 : 1]! === (u === s.u), name = mine ? (inIt ? 'aIn' : 'aOut') : inIt ? 'bIn' : 'bOut';
      if (s[name] >= 0) throw new TooClose('A line has more than two sides.');
      s[name] = T + i;
      continue;
    }
    const c = corners(t), j = c.indexOf(u), o = j >= 0 && c[(j + 1) % 3] === v ? triangleOf(across[3 * t + j]!) : -1;
    if (o >= 0 && !isCut[o]) { faces.join(T + i, o); continue; }
    const other = open.get(key);
    if (other === undefined) open.set(key, i);
    else { faces.join(T + i, T + other); open.delete(key); }
  }
  if (open.size || stretches.some((s) => s.aIn < 0 || s.aOut < 0 || s.bIn < 0 || s.bOut < 0)) throw new TooClose('The cut surface does not hang together.');
  const patch = new Int32Array(F).fill(-1), number = new Map<number, number>();
  for (let f = 0; f < F; f++) { if (f < T && isCut[f]) continue; const r = faces.root(f); if (!number.has(r)) number.set(r, number.size); patch[f] = number.get(r)!; }

  // How many layers lie before each patch: over a line it changes by one, and one of each group is counted.
  const P = number.size, links: { to: number; more: number }[][] = Array.from({ length: P }, () => []), seen = new Set<string>();
  const link = (from: number, to: number, more: number): void => { const name = `${from},${to},${more}`; if (seen.has(name)) return; seen.add(name); links[from]!.push({ to, more }); links[to]!.push({ to: from, more: -more }); };
  for (const s of stretches) { const [ao, ai, bo, bi] = [s.aOut, s.aIn, s.bOut, s.bIn].map((f) => patch[f]!) as [number, number, number, number]; link(ao, ai, 1); link(bo, bi, 1); link(ao, bo, 0); }
  const before = new Int32Array(P), unsure = new Uint8Array(P), done = new Uint8Array(P), faceArea = (f: number): number => (f < T ? triangleArea(p, x, f) : areaOf(corner3(f)));
  const place3 = (v: number): Vec3 => (v < n ? [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!] : points[v - n]!.at), corner3 = (f: number): Vec3[] => (f < T ? corners(f) : pieces.slice(3 * (f - T), 3 * (f - T) + 3)).map(place3);
  /** The largest faces of each patch, up to `ASKED`. */
  const largest: { f: number; mm2: number }[][] = Array.from({ length: P }, () => []);
  for (let f = 0; f < F; f++) if (patch[f]! >= 0) { const l = largest[patch[f]!]!, mm2 = faceArea(f); if (l.length < ASKED || mm2 > l.at(-1)!.mm2) { l.push({ f, mm2 }); l.sort((a, b) => b.mm2 - a.mm2 || a.f - b.f); l.length = Math.min(l.length, ASKED); } }
  for (let s = 0; s < P; s++) {
    if (done[s] || (!links[s]!.length && !bodies)) continue;
    const list = [s];
    let sure = true;
    done[s] = 1;
    for (let i = 0; i < list.length; i++) for (const { to, more } of links[list[i]!]!) {
      const want = before[list[i]!]! + more;
      if (!done[to]) { done[to] = 1; before[to] = want; list.push(to); }
      else if (before[to] !== want) sure = false;
    }
    // The largest faces are asked: a ray from them is least likely to run through a corner. One that lies on another body cannot tell.
    const votes = new Map<number, number>();
    let told = 0;
    for (const { f, q } of list.flatMap((q) => largest[q]!.map((l) => ({ ...l, q }))).sort((a, b) => b.mm2 - a.mm2 || a.f - b.f).slice(0, 8 * ASKED)) {
      const w = layers(tree, corner3(f), f < T ? f : of[f - T]!, mesh);
      if (w === null) continue;
      votes.set(w - before[q]!, (votes.get(w - before[q]!) ?? 0) + 1);
      if (++told === ASKED) break;
    }
    if (votes.size !== 1) sure = false;
    const add = [...votes.keys()][0] ?? 0;
    for (const q of list) { before[q]! += add; if (!sure) unsure[q] = 1; }
  }

  // A place: lines, and the patches between them that go.
  const all = new Groups(P + pairs.length), byPoint = new Map<number, number>();
  pairs.forEach((q, i) => { for (const v of q.points) { const o = byPoint.get(v); if (o === undefined) byPoint.set(v, i); else all.join(P + o, P + i); } });
  for (const s of stretches) for (const f of [s.aOut, s.aIn, s.bOut, s.bIn]) if (before[patch[f]!]) all.join(P + s.pair, patch[f]!);
  type Found = Place & { mm3: number; mm2: number; cells: Set<string> };
  const found = new Map<number, Found>(), placeAt = (i: number): Found => { const r = all.root(i); let q = found.get(r); if (!q) { q = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], keys: [], pairs: [], gone: [], whole: [], unsure: false, own: false, touch: false, at: [], mm3: 0, mm2: 0, cells: new Set() }; found.set(r, q); } return q; };
  const see = (o: Found, c: Vec3): void => { c.forEach((w, k) => { o.lo[k] = Math.min(o.lo[k]!, w); o.hi[k] = Math.max(o.hi[k]!, w); }); const cell = c.map((w) => Math.round(w / SHOWN_MM)).join(); if (!o.cells.has(cell)) { o.cells.add(cell); o.at.push(c); } };
  pairs.forEach((q, i) => { const o = placeAt(P + i); o.keys.push(keyOf(q.a, q.b)); o.pairs.push(i); o.own ||= shells.shell[q.a] === shells.shell[q.b]; for (const v of q.points) see(o, place3(v)); });
  for (let q = 0; q < P; q++) {
    // A shell that lies in another body goes; one that is inside out, or is to be spared, stays.
    if (!links[q]!.length && (before[q]! < 0 || largest[q]!.some(({ f }) => stay.has(f)))) before[q] = 0;
    if (!before[q]) continue;
    const o = placeAt(q);
    o.gone.push(q);
    if (unsure[q]) o.unsure = true;
    if (!links[q]!.length) { o.whole.push(largest[q]![0]!.f); corner3(largest[q]![0]!.f).forEach((c) => see(o, c)); }
  }
  for (const s of stretches) if (unsure[patch[s.aOut]!]) placeAt(P + s.pair).unsure = true;
  // How much space is there twice: a film as thin as rounding is only a touch.
  for (let f = 0; f < F; f++) if (patch[f]! >= 0 && before[patch[f]!]) { const [a, b, c] = corner3(f) as [Vec3, Vec3, Vec3], o = found.get(all.root(patch[f]!)); if (o) { const [d, e, g] = [a, b, c].map((v) => v.map((w, k) => w - o.lo[k]!)) as [Vec3, Vec3, Vec3]; o.mm3 += (d[0] * (e[1] * g[2] - e[2] * g[1]) - d[1] * (e[0] * g[2] - e[2] * g[0]) + d[2] * (e[0] * g[1] - e[1] * g[0])) / 6; o.mm2 += areaOf([a, b, c]); } }
  const deep = new Set(met.map(({ a, b }) => keyOf(a, b))), places = [...found.values()].map(({ mm3, mm2, cells: _, ...q }): Place => ({ ...q, touch: !q.whole.length && Math.abs(mm3) <= least * mm2 && !q.keys.some((k) => deep.has(k)) }));
  return { points, pairs, pieces, of, isCut, patch, before, stretches, places };
}
class Spared extends TooClose {}
class TooMany extends TooClose {}
/** More triangles than this passing through each other are no places to repair, and would take minutes. */
const MOST_PAIRS = 60_000;

/** The box round each shell. */
function boxes({ positions: p, indices: x }: Local, { shell, shells }: Edges): number[][] {
  const out = Array.from({ length: shells }, () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  for (let i = 0; i < x.length; i++) { const b = out[shell[triangleOf(i)]!]!; for (let k = 0; k < 3; k++) { const v = p[3 * x[i]! + k]!; b[k] = Math.min(b[k]!, v); b[k + 3] = Math.max(b[k + 3]!, v); } }
  return out;
}
/** Of two faces in one plane that of the larger body lies above, so that no pattern of both comes out: the points of each shell are moved outward, those of a larger one further. */
function lifted({ positions: p, indices: x }: Local, { shell, shells }: Edges): (v: number) => Vec3 {
  const out = new Float64Array(p.length), size = new Float64Array(shells), of = new Int32Array(p.length / 3);
  for (let t = 0; t < shell.length; t++) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!), m = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...m) || 1;
    size[shell[t]!]! += l / 2;
    for (const w of [a, b, c]) { of[w / 3] = shell[t]!; for (let k = 0; k < 3; k++) out[w + k]! += m[k]! / l; }
  }
  const rank = new Float64Array(shells);
  Array.from(size, (_, s) => s).sort((a, b) => size[a]! - size[b]! || a - b).forEach((s, i, l) => { rank[s] = l.length < 2 ? 0 : (LIFT * i) / (l.length - 1); });
  return (v) => { const l = Math.max(Math.abs(out[3 * v]!), Math.abs(out[3 * v + 1]!), Math.abs(out[3 * v + 2]!)) || 1, r = rank[of[v]!]! / l; return [out[3 * v]! * r, out[3 * v + 1]! * r, out[3 * v + 2]! * r]; };
}
const SHOWN_MM = 2;
/** So many faces are asked how many layers lie before them. */
const ASKED = 3;
/** So many hairs the largest shell is lifted, the smallest not at all. */
const LIFT = 6;

/** So many layers of material lie before a face, or null when the rays do not agree. */
function layers(tree: TriTree, c: readonly Vec3[], own: number, { positions: p, indices: x }: Local): number | null {
  const from = [0, 1, 2].map((k) => (c[0]![k]! + c[1]![k]! + c[2]![k]!) / 3) as Vec3, at = (i: number): Vec3 => [p[3 * x[3 * own + i]!]!, p[3 * x[3 * own + i]! + 1]!, p[3 * x[3 * own + i]! + 2]!], [a, b, d] = [at(0), at(1), at(2)];
  const u = [0, 1, 2].map((k) => b[k]! - a[k]!), v = [0, 1, 2].map((k) => d[k]! - a[k]!), m = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  const votes = new Map<number, number>();
  for (const d of RAYS) {
    // Behind its own face it goes in there first.
    let w = m[0]! * d[0] + m[1]! * d[1] + m[2]! * d[2] < 0 ? -1 : 0;
    tree.ray(from, d, (t, _far, side) => { if (t !== own) w += side; });
    votes.set(w, (votes.get(w) ?? 0) + 1);
  }
  const [w, count] = [...votes].sort((q, r) => r[1] - q[1])[0]!;
  return count >= 4 ? w : null;
}
const areaOf = ([a, b, c]: readonly Vec3[]): number => { const u = [0, 1, 2].map((k) => b![k]! - a![k]!), v = [0, 1, 2].map((k) => c![k]! - a![k]!); return Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; };

/** Whether a place has to stay as it is. */
function harm(s: Surface, cut: Arranged, place: Place, sizes: ThroughSizes): boolean {
  if (place.unsure || place.touch) return true;
  const { before } = cut, inverted = place.gone.filter((q) => before[q]! < 0);
  if (!inverted.length) return false;
  // Skin that is inside out: only a small curl, and only when nothing gets a hole or comes apart by it.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let mm3 = 0, mm2 = 0;
  for (const c of facesOf(s, cut, new Set(inverted))) {
    const q = c.map((v) => placeOf(s, cut, v)) as [Vec3, Vec3, Vec3], [a, b, d] = q.map((v) => v.map((w, k) => w - place.lo[k]!)) as [Vec3, Vec3, Vec3];
    for (const v of q) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, v[k]!); hi[k] = Math.max(hi[k]!, v[k]!); }
    mm3 += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    mm2 += areaOf(q);
  }
  if (Math.max(...hi.map((v, k) => v - lo[k]!)) > sizes.curlMm && (2 * Math.abs(mm3)) / mm2 > sizes.curlThickMm) return true;
  const gone = new Set(place.gone), mine = new Set(place.pairs);
  return sortedOf(s, cut).together !== together(cut, gone, mine) || holes(s, cut, gone, mine);
}
/** How many groups of patches hang together, once these are gone and what stays is closed along these pairs. */
function together({ before, patch, stretches }: Pick<Arranged, 'before' | 'patch' | 'stretches'>, gone: ReadonlySet<number>, mine: ReadonlySet<number>): number {
  const g = new Groups(before.length);
  for (const e of stretches) {
    const ao = patch[e.aOut]!, ai = patch[e.aIn]!, bo = patch[e.bOut]!, bi = patch[e.bIn]!;
    if (!mine.has(e.pair)) { g.join(ao, ai); g.join(bo, bi); }
    else { const stays = [ao, ai, bo, bi].filter((q) => !gone.has(q)); if (stays.length === 2) g.join(stays[0]!, stays[1]!); }
  }
  const seen = new Uint8Array(before.length);
  let count = 0;
  for (let q = 0; q < before.length; q++) if (!gone.has(q)) { const r = g.root(q); if (!seen[r]) { seen[r] = 1; count++; } }
  return count;
}
const placeOf = ({ mesh: { positions: p } }: Surface, { points }: Arranged, v: number): Vec3 => { const n = p.length / 3; return v < n ? [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!] : points[v - n]!.at; };
/** The three points of each face of some patches. */
function facesOf(s: Surface, cut: Arranged, of: ReadonlySet<number>): [number, number, number][] {
  return listed(sortedOf(s, cut).ofPatch, of).map((f) => faceAt(s, cut, f));
}
const faceAt = ({ mesh: { indices: x } }: Surface, { pieces }: Arranged, f: number): [number, number, number] => { const T = x.length / 3, l = f < T ? x : pieces, i = 3 * (f < T ? f : f - T); return [l[i]!, l[i + 1]!, l[i + 2]!]; };
/** All that is listed for some of them, each once, from the lowest number. */
function listed({ first, list }: Listed, of: Iterable<number>, more: readonly number[] = []): number[] {
  const all = new Set(more);
  for (const q of of) for (let i = first[q]!; i < first[q + 1]!; i++) all.add(list[i]!);
  return [...all].sort((a, b) => a - b);
}
function sortedOf(s: Surface, cut: Arranged): Sorted {
  if (cut.sorted) return cut.sorted;
  const { patch, points, stretches, before } = cut, F = patch.length, V = s.mesh.positions.length / 3 + points.length, stretchOf = new Map<string, Stretch>();
  for (const e of stretches) stretchOf.set(sideName(e.u, e.v), e);
  /** `each`: tells for a face what it is listed at. */
  const lists = (count: number, each: (f: number, put: (at: number) => void) => void): Listed => {
    const first = new Uint32Array(count + 1);
    for (let f = 0; f < F; f++) if (patch[f]! >= 0) each(f, (at) => { first[at + 1]!++; });
    for (let i = 0; i < count; i++) first[i + 1]! += first[i]!;
    const list = new Uint32Array(first[count]!), fill = first.slice();
    for (let f = 0; f < F; f++) if (patch[f]! >= 0) each(f, (at) => { list[fill[at]!++] = f; });
    return { first, list };
  };
  // Only points on a line are ever asked for.
  const onLine = new Uint8Array(V);
  for (const e of stretches) onLine[e.u] = onLine[e.v] = 1;
  return (cut.sorted = {
    stretchOf, ofPatch: lists(before.length, (f, put) => put(patch[f]!)), atPoint: lists(V, (f, put) => { for (const v of faceAt(s, cut, f)) if (onLine[v]) put(v); }),
    together: together(cut, new Set(), new Set()),
  });
}
const sideName = (u: number, v: number): string => (u < v ? `${u},${v}` : `${v},${u}`);
/** Whether the surface would have more or fewer ways through it, once some patches are gone and what stays is closed along the line: counted by corners, sides and faces. */
function holes(surface: Surface, cut: Arranged, gone: ReadonlySet<number>, mine: ReadonlySet<number>): boolean {
  const { patch, pairs } = cut, { ofPatch, atPoint, stretchOf } = sortedOf(surface, cut), line = new Set<number>(), name = sideName;
  for (const i of mine) for (const v of pairs[i]!.points) line.add(v);
  const faces = listed(atPoint, line, listed(ofPatch, gone)).map((f) => ({ f, v: faceAt(surface, cut, f), goes: gone.has(patch[f]!) }));
  const count = (after: boolean): number => {
    const list = faces.filter((q) => !after || !q.goes), g = new Groups(3 * list.length), open = new Map<string, number>();
    let sides = 0;
    list.forEach(({ f, v }, i) => v.forEach((u, k) => {
      const w = v[(k + 1) % 3]!, s = stretchOf.get(name(u, w)), sheet = !s || (after && mine.has(s.pair)) ? '' : f === s.aOut || f === s.aIn ? 'a' : 'b', key = `${name(u, w)}${sheet}`, o = open.get(key);
      if (o === undefined) { open.set(key, 3 * i + k); sides++; return; }
      open.delete(key);
      // The two run along it in opposite ways.
      g.join(3 * i + k, o - (o % 3) + ((o + 1) % 3));
      g.join(3 * i + ((k + 1) % 3), o);
    }));
    return new Set(Array.from({ length: 3 * list.length }, (_, i) => g.root(i))).size - sides + list.length;
  };
  return count(false) !== count(true);
}

/** What stays, with the triangles that were not cut first, as they were. */
function kept({ mesh: { positions: p, indices: x, source } }: Surface, { points, pieces, of, isCut, patch, before }: Arranged): Local {
  const T = source.length, n = p.length / 3, id = new Int32Array(n + points.length).fill(-1), positions: number[] = [], indices: number[] = [], sources: number[] = [];
  const add = (v: number): void => { if (id[v]! < 0) { id[v] = positions.length / 3; if (v < n) positions.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); else positions.push(...points[v - n]!.at); } indices.push(id[v]!); };
  for (let t = 0; t < T; t++) if (!isCut[t] && !before[patch[t]!]) { add(x[3 * t]!); add(x[3 * t + 1]!); add(x[3 * t + 2]!); sources.push(source[t]!); }
  for (let i = 0; i < of.length; i++) if (!before[patch[T + i]!]) { add(pieces[3 * i]!); add(pieces[3 * i + 1]!); add(pieces[3 * i + 2]!); sources.push(source[of[i]!]!); }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), source: Int32Array.from(sources) };
}

/** Things that belong together. */
class Groups {
  private readonly up: Int32Array;
  constructor(count: number) { this.up = Int32Array.from({ length: count }, (_, i) => i); }
  root(i: number): number { const { up } = this; while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; }
  join(a: number, b: number): void { const r = this.root(a), s = this.root(b); if (r !== s) this.up[Math.max(r, s)] = Math.min(r, s); }
}
