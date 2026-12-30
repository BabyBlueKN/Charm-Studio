/**
 * Faults of an opened model put right (CX-62; owner, 2026-12-23: "one button to smooth out and repair surfaces"): what keeps a model from
 * being cut at all. In this order:
 *
 * 1. Skin that is there twice goes, once. Points of open edges that lie within `gapMm` of each other become one: a crack that closes by itself.
 * 2. Where more than two walls meet at one edge, each wall goes on into the one that has the same material behind it.
 * 3. Triangles that face the wrong way are turned like their neighbours.
 * 4. Holes are filled flat across their edge, in the colour beside them. A ring-shaped opening, as at the end of a tube, is filled as a ring.
 *    An opening no higher than a splinter is closed instead, and a splinter in what was filled goes into the surface beside it (thinPatch.ts).
 * 5. Shells without thickness go, shells that are inside out are turned, and bodies that share space become one (in a step from before
 *    through.ts, or where that cannot).
 *
 * Two open surfaces that are not connected and lie within `gapMm` of each other can be one surface with a crack, or two walls with air between
 * them. That can not be told from the triangles, so it is not decided here: the model stays as it is, with that as the `finding`.
 *
 * What could be repaired before there were `shells` and `thin` can be repaired with them: where the new way gives no sound model, or one that goes
 * through itself, the old way is tried too, and the one that goes through itself less is taken.
 *
 * It gives a model that can be cut, or none. Colours stay: each triangle is the one it was, and a new one looks like the one beside it.
 */
import { checkMesh } from './check';
import { findBodies, pick } from './bodies';
import { concat, type Local } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import { passesThrough } from './through';
import { besideSide, closeSlits, flatFilled, openingsApart, usesOf, withoutSplinters, type ThinPatchSizes, type Triangles } from './thinPatch';
import { connect, edges, weld } from './topology';
import { TriTree } from './tree';
import { likeOf, madeLike, type MeshHealth, type Vec3 } from './types';

export interface MendSizes {
  /** Open edges this near to each other were meant to be one, mm. */
  gapMm: number;
  /** Where these are of two surfaces that are not connected: 'ask' leaves the model as it is and says so, 'join' makes them one, 'apart' closes each by itself. Missing in a step from before this was asked: they are joined. */
  shells?: 'ask' | 'join' | 'apart';
  /** What is a splinter in a filled hole. Missing in a step from before there was any: they stay. */
  thin?: ThinPatchSizes;
}
/** Why a model was left as it is: `near-shells`, someone has to say whether two surfaces are one. */
export interface MendFinding { kind: 'near-shells'; at: Vec3[] }
export interface Mended {
  mesh: Local;
  health: MeshHealth;
  /** What was put right, as counts to say. */
  holes: number;
  /** Triangles that were there twice, and shells without thickness. */
  doubled: number;
  turned: number;
  /** Bodies that shared space with another one and are one with it now. */
  joined: number;
  /** A point at each filled hole, and at what else was wrong. */
  places: Vec3[];
  /** Splinters that had to stay where a hole was filled, by their middle. */
  thin?: Vec3[];
  /** Nothing was changed, and `health` is not ready. */
  finding?: MendFinding;
}

/** Null when it could not be made a sound model this way. `known`: its check, when it was made already. `joins`: false leaves bodies that share space, when that is all that is still wrong, as through.ts joins them. */
export function mend(engine: Engine, mesh: Local, sizes: MendSizes, joins = true, known?: MeshHealth): Mended | null {
  const start = connect(mesh), was = known ?? checkMesh(engine, start), out = { holes: 0, doubled: 0, turned: 0, joined: 0, places: was.issues.filter((i) => i.kind !== 'self-intersecting' && i.kind !== 'open').flatMap((i) => i.at.slice(0, 20)) };
  if (was.ready) return { mesh, health: was, ...out, places: [] };
  if (was.issues.some((i) => i.kind === 'bad-numbers')) return null;
  const once = (how: MendSizes): Mended | null => attempt(engine, mesh, start, was, how, joins, { ...out, places: [...out.places] });
  if (!sizes.thin) return once(sizes);
  let now: Mended | null = null;
  try { now = once(sizes); } catch (e) { if (isFatal(e)) throw e; }
  if (now?.finding) return now;
  const told = (r: Mended | null): Mended | null => { const thin = r ? flatFilled(r.mesh, start, sizes.thin!) : []; return r && thin.length ? { ...r, thin } : r; };
  if (now && !faulty(now)) return told(now);
  const plain = once({ gapMm: sizes.gapMm, shells: sizes.shells === 'apart' ? 'apart' : 'join' });
  return told(faulty(plain) < faulty(now) ? plain : now);
}
/** How often it goes through itself or into another body; none is worse than any, and one that is not ready worse than one that is. */
const faulty = (r: Mended | null): number => (r ? r.health.issues.reduce((n, i) => n + i.count, r.health.ready ? 0 : 1e9) : Infinity);
function attempt(engine: Engine, mesh: Local, start: Local, was: MeshHealth, sizes: MendSizes, joins: boolean, out: Pick<Mended, 'holes' | 'doubled' | 'turned' | 'joined' | 'places'>): Mended | null {
  const made: Triangles = { p: [...start.positions], x: [...start.indices], source: [...start.source] };
  const near = closeCracks(made, sizes.gapMm, sizes.shells);
  if (near.length) return { mesh, health: was, holes: 0, doubled: 0, turned: 0, joined: 0, places: near, finding: { kind: 'near-shells', at: near } };
  out.doubled += withoutDoubles(made);
  const pairs = turnAlike(made);
  if (!pairs) return null;
  out.turned += pairs.turned;
  const holes = fill(engine, made, sizes);
  out.holes = holes.length;
  out.places.push(...holes);
  let now: Local = { positions: Float32Array.from(made.p), indices: Uint32Array.from(made.x), source: Int32Array.from(made.source) }, e = edges(now.indices);
  if (!now.source.length || e.open.length || e.nonManifold.length || e.flipped.length) return null;
  const { flat, insideOut } = findBodies(now, e);
  if (flat.length === e.shells) return null;
  if (flat.length || insideOut.length) {
    const keep = Array.from({ length: e.shells }, (_, s) => s).filter((s) => !flat.includes(s));
    now = concat(keep.map((s) => { const q = pick(now, e.shell, [s], insideOut.includes(s)); return { ...q, source: q.source.map((t) => now.source[t]!) }; }));
    // A sheet that was closed on itself was no hole of the model.
    out.doubled += flat.length;
    out.turned += insideOut.length;
    e = edges(now.indices);
  }
  let health = checkMesh(engine, now);
  if (joins && health.issues.some((i) => i.kind === 'overlapping-shells')) {
    const before = findBodies(now, e).bodies.length, one = joinedBodies(engine, now);
    if (!one) return null;
    now = one;
    health = checkMesh(engine, now);
    out.joined = Math.max(1, before - findBodies(now, edges(now.indices)).bodies.length);
  }
  return health.ready || (!joins && passesThrough(health)) ? { mesh: now, health, ...out } : null;
}

const pointOf = (p: readonly number[], v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * Points of open edges that lie within `gap` of each other become one, each with the nearest of an earlier one: all of them for 'join', else
 * only those of one surface. For 'ask', a point at each open edge that lies along another surface.
 */
function closeCracks(m: Triangles, gap: number, shells: MendSizes['shells'] = 'join'): Vec3[] {
  const first = openPoints(m, shells !== 'join');
  joinPoints(m, gap, first);
  if (shells !== 'ask' || first.shells < 2) return [];
  // What closed by itself within one surface is no question any more.
  const { sides } = openPoints(m, true), tree = new TriTree(Float32Array.from(m.p), Uint32Array.from(sides.flatMap(([a, b]) => [a, b, b]))), beside = new Map<number, Set<number>>();
  /** The surfaces with an open edge at this point. */
  const near = ([a, b, c]: Vec3): Set<number> => {
    const out = new Set<number>(), q = [a, b, c];
    tree.query(a - gap, b - gap, c - gap, a + gap, b + gap, c + gap, (i) => { const [u, w, s] = sides[i]!; if (besideSide([...pointOf(m.p, u), ...pointOf(m.p, w), ...q], 0, 1, 2).mm <= gap) out.add(s); });
    return out;
  }, at = (v: number): Set<number> => { let out = beside.get(v); if (!out) beside.set(v, (out = near(pointOf(m.p, v)))); return out; };
  // All along, not at its two ends only: an island in a hole can touch the rim with its corners, and there is an opening between them.
  return sides.map((side) => ({ side, middle: pointOf(m.p, side[0]).map((v, k) => (v + m.p[3 * side[1] + k]!) / 2) as Vec3 })).filter(({ side: [a, b, own], middle }) => {
    const end = at(b), both = [...at(a)].filter((s) => s !== own && end.has(s));
    if (!both.length) return false;
    const there = near(middle);
    return both.some((s) => there.has(s));
  }).map(({ middle }) => middle);
}
/** The open edges with the surface each is of, and for each of their points the surfaces it is of. */
function openPoints(m: Triangles, apart: boolean): { sides: [number, number, number][]; of: Map<number, Set<number>>; shells: number } {
  const sides: [number, number, number][] = [], of = new Map<number, Set<number>>(), open: number[] = [];
  for (const list of usesOf(m.x, m.p.length / 3).values()) if (list.length === 1) open.push(list[0]!);
  const shell = apart && open.length ? edges(Uint32Array.from(m.x)).shell : null, all = new Set<number>();
  for (const h of open) {
    const a = m.x[h]!, b = m.x[h - (h % 3) + ((h + 1) % 3)]!, s = shell ? shell[Math.floor(h / 3)]! : 0;
    sides.push([a, b, s]);
    all.add(s);
    for (const v of [a, b]) { const l = of.get(v); if (l) l.add(s); else of.set(v, new Set([s])); }
  }
  return { sides, of, shells: all.size };
}
function joinPoints(m: Triangles, gap: number, { of }: { of: Map<number, Set<number>> }): void {
  if (!of.size) return;
  const cells = new Map<string, number[]>(), to = new Map<number, number>();
  for (const v of [...of.keys()].sort((a, b) => a - b)) {
    const q = pointOf(m.p, v), c = q.map((s) => Math.floor(s / gap)) as Vec3, own = [...of.get(v)!];
    let best = -1, near = gap;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const o of cells.get(`${c[0] + i},${c[1] + j},${c[2] + k}`) ?? []) {
      const d = Math.hypot(...sub(pointOf(m.p, o), q));
      if (d <= near && own.some((s) => of.get(o)!.has(s))) [best, near] = [o, d];
    }
    if (best >= 0) to.set(v, best);
    else { const key = c.join(), list = cells.get(key); if (list) list.push(v); else cells.set(key, [v]); }
  }
  if (!to.size) return;
  const x: number[] = [], source: number[] = [];
  for (let t = 0; t < m.source.length; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => { const v = m.x[3 * t + k]!; return to.get(v) ?? v; }) as Vec3;
    if (a === b || b === c || c === a) continue;
    x.push(a, b, c);
    source.push(m.source[t]!);
  }
  m.x = x;
  m.source = source;
}

/** A triangle that is there more than once stays once; two that face each other are a sheet without thickness, and both go. How many went. */
function withoutDoubles(m: Triangles): number {
  const seen = new Map<string, { t: number[]; sum: number }>(), side = (t: number): number => {
    // The same three points in one order or the other.
    const [a, b, c] = m.x.slice(3 * t, 3 * t + 3) as Vec3;
    return (a < b ? 1 : -1) * (b < c ? 1 : -1) * (c < a ? 1 : -1);
  };
  for (let t = 0; t < m.source.length; t++) {
    const key = m.x.slice(3 * t, 3 * t + 3).sort((a, b) => a - b).join(), known = seen.get(key);
    if (known) { known.t.push(t); known.sum += side(t); }
    else seen.set(key, { t: [t], sum: side(t) });
  }
  const drop = new Set<number>();
  for (const { t, sum } of seen.values()) if (t.length > 1) {
    const stays = sum === 0 ? -1 : t.find((q) => side(q) === Math.sign(sum))!;
    for (const q of t) if (q !== stays) drop.add(q);
  }
  if (!drop.size) return 0;
  m.x = m.x.filter((_, i) => !drop.has(Math.floor(i / 3)));
  m.source = m.source.filter((_, t) => !drop.has(t));
  return drop.size;
}

/**
 * Triangles turned like their neighbours, the fewer of a shell like the more, and the points divided so that each edge has two triangles at
 * most. Null when a surface has one side only.
 */
function turnAlike(m: Triangles): { turned: number } | null {
  const T = m.source.length, points = m.p.length / 3, uses = usesOf(m.x, points), turn = new Int8Array(T).fill(-1), beside = (t: number, k: number): number[] => { const a = m.x[3 * t + k]!, b = m.x[3 * t + ((k + 1) % 3)]!; return uses.get(a < b ? a * points + b : b * points + a)!; };
  let turned = 0;
  for (let s = 0; s < T; s++) {
    if (turn[s]! >= 0) continue;
    const shell = [s];
    turn[s] = 0;
    for (let i = 0; i < shell.length; i++) for (let k = 0; k < 3; k++) {
      const t = shell[i]!, list = beside(t, k);
      if (list.length !== 2) continue;
      const h = list[0] === 3 * t + k ? list[1]! : list[0]!, o = Math.floor(h / 3), same = m.x[h] === m.x[3 * t + k], want = turn[t]! ^ (same ? 1 : 0);
      if (turn[o]! < 0) { turn[o] = want; shell.push(o); }
      else if (turn[o] !== want) return null;
    }
    const other = shell.reduce((sum, t) => sum + turn[t]!, 0), flip = 2 * other > shell.length ? 1 : 0;
    for (const t of shell) if (turn[t] !== flip) { const b = m.x[3 * t + 1]!; m.x[3 * t + 1] = m.x[3 * t + 2]!; m.x[3 * t + 2] = b; turned++; }
  }
  // Which triangle each one goes on into across each side. The sides may have moved, so they are looked up anew.
  const up = Int32Array.from({ length: 3 * T }, (_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  const go = (h: number, o: number): void => {
    const end = (q: number): number => q - (q % 3) + ((q + 1) % 3);
    up[root(h)] = root(end(o));
    up[root(end(h))] = root(o);
  };
  for (const list of usesOf(m.x, points).values()) {
    if (list.length === 1) continue;
    if (list.length === 2) { if (m.x[list[0]!] !== m.x[list[1]!]) go(list[0]!, list[1]!); continue; }
    // Round the edge: the material of a wall lies on one side of it, and goes on to the next wall there.
    const from = list[0]!, a = pointOf(m.p, m.x[from]!), axis = unit(sub(pointOf(m.p, m.x[from - (from % 3) + ((from + 1) % 3)]!), a)), first: Vec3 = Math.abs(axis[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], u = unit(cross(axis, first)), v = cross(axis, u);
    const round = list.map((h) => { const c = sub(pointOf(m.p, m.x[h - (h % 3) + ((h + 2) % 3)]!), a); return { h, at: Math.atan2(dot(c, v), dot(c, u)), forward: m.x[h] === m.x[from], done: false }; }).sort((p, q) => p.at - q.at);
    round.forEach((w, i) => {
      if (!w.forward) return;
      for (let j = 1; j < round.length; j++) {
        const o = round[(i - j + round.length) % round.length]!;
        if (o.done) continue;
        if (!o.forward) { o.done = w.done = true; go(w.h, o.h); }
        return;
      }
    });
  }
  const id = new Map<number, number>(), p: number[] = [];
  m.x = m.x.map((v, i) => {
    const r = root(i);
    if (!id.has(r)) { id.set(r, p.length / 3); p.push(...pointOf(m.p, v)); }
    return id.get(r)!;
  });
  m.p = p;
  return { turned };
}

interface Hole { points: number[]; /** The triangle beside each side. */ beside: number[]; normal: Vec3; middle: Vec3; inner: Hole[] }
/** Fills every hole and gives a point at each. */
function fill(engine: Engine, m: Triangles, { gapMm: gap, shells = 'join', thin }: MendSizes): Vec3[] {
  const next = new Map<number, number>(), uses = usesOf(m.x, m.p.length / 3);
  const pieces = thin && closeSlits(m, uses, gap, thin, shells !== 'join'), after = pieces && openingsApart(m, uses, shells === 'apart'), whole = m.source.length;
  for (const list of uses.values()) if (list.length === 1) { const h = list[0]!; next.set(m.x[h - (h % 3) + ((h + 1) % 3)]!, h); }
  // The edge of a hole as its filling goes round it: against the triangles beside it.
  const holes: Hole[] = [], open = new Set(after?.size ? [...uses.values()].flatMap((l) => (l.length === 1 ? l : [])) : next.values());
  for (const first of open) {
    const points: number[] = [], beside: number[] = [];
    for (let h: number | undefined = first; h !== undefined && open.delete(h); h = after?.get(h) ?? next.get(m.x[h]!)) { points.push(m.x[h - (h % 3) + ((h + 1) % 3)]!); beside.push(Math.floor(h / 3)); }
    if (points.length < 3) continue;
    const q = points.map((v) => pointOf(m.p, v)), middle = [0, 1, 2].map((k) => q.reduce((s, c) => s + c[k]!, 0) / q.length) as Vec3, sum: Vec3 = [0, 0, 0];
    q.forEach((c, i) => cross(sub(c, middle), sub(q[(i + 1) % q.length]!, middle)).forEach((w, k) => { sum[k]! += w; }));
    holes.push({ points, beside, normal: Math.hypot(...sum) > 1e-12 ? unit(sum) : [0, 0, 1], middle, inner: [] });
  }
  const flatOn = (o: Hole, n: Vec3, at: Vec3): boolean => o.points.every((v) => Math.abs(dot(n, sub(pointOf(m.p, v), at))) <= Math.max(gap, 0.02));
  const plane = (n: Vec3): [Vec3, Vec3] => { const u = unit(cross(n, Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0])); return [u, cross(n, u)]; };
  const inside = (o: Hole, q: Vec3): boolean => {
    const [u, v] = plane(o.normal), x = dot(q, u), y = dot(q, v), l = o.points.map((i) => { const c = pointOf(m.p, i); return [dot(c, u), dot(c, v)] as const; });
    let yes = false;
    l.forEach(([a, b], i) => { const [c, d] = l[(i + 1) % l.length]!; if (b > y !== d > y && x < a + ((y - b) * (c - a)) / (d - b)) yes = !yes; });
    return yes;
  };
  // Where two surfaces are to stay apart, two openings that lie along each other are no tube: each is closed by itself.
  const along = (h: Hole, o: Hole): boolean => shells === 'apart' && h.points.some((v) => o.points.some((a, i) => besideSide(m.p, a, o.points[(i + 1) % o.points.length]!, v).mm <= gap));
  // An opening in an opening, on one plane: the end of a tube.
  const alone = holes.filter((h) => {
    const around = holes.find((o) => o !== h && dot(o.normal, h.normal) < -0.99 && flatOn(o, o.normal, o.middle) && flatOn(h, o.normal, o.middle) && inside(o, pointOf(m.p, h.points[0]!)) && !inside(h, pointOf(m.p, o.points[0]!)) && !along(h, o));
    around?.inner.push(h);
    return !around;
  });
  for (const h of alone) {
    const [u, v] = plane(h.normal), rings = [h, ...h.inner], all = rings.flatMap((r) => r.points), beside = rings.flatMap((r) => r.beside), flat = rings.map((r) => r.points.map((i): [number, number] => { const c = sub(pointOf(m.p, i), h.middle); return [dot(c, u), dot(c, v)]; }));
    for (const [a, b, c] of (pieces && evenQuad(m, h, uses)) ?? engine.triangulate(flat)) {
      const s = m.source[beside[a]!]!, like = Math.max(s, likeOf(s));
      m.x.push(all[a]!, all[b]!, all[c]!);
      m.source.push(like < 0 ? -1 : madeLike(like));
    }
  }
  if (pieces) {
    withoutSplinters(m, whole, uses, thin!, pieces);
    // Points that became one with another are no longer used.
    const to = new Int32Array(m.p.length / 3).fill(-1);
    for (const v of m.x) to[v] = 0;
    if (to.includes(-1)) {
      let n = 0;
      m.p = m.p.filter((_, i) => to[Math.floor(i / 3)]! >= 0);
      to.forEach((v, i) => { if (v >= 0) to[i] = n++; });
      m.x = m.x.map((v) => to[v]!);
    }
  }
  return alone.map((h) => h.middle);
}

/**
 * A hole with four corners can be filled in two ways, and seen flat both look alike: on a round surface one follows it and the other makes a
 * dent. The one that bends less against what is beside it, or null where neither will do.
 */
function evenQuad({ p, x }: Triangles, { points: q, beside, inner }: Hole, uses: Map<number, number[]>): [number, number, number][] | null {
  if (q.length !== 4 || inner.length || new Set(q).size !== 4) return null;
  const n = p.length / 3, way = (a: number, b: number, c: number): Vec3 => cross(sub(pointOf(p, b), pointOf(p, a)), sub(pointOf(p, c), pointOf(p, a))), bend = (a: Vec3, b: Vec3): number => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));
  const rim = beside.map((t) => way(x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!));
  let best: [number, number, number][] | null = null, least = Infinity;
  for (const i of [0, 1]) {
    const [a, b, c, d] = [i, i + 1, i + 2, (i + 3) % 4] as [number, number, number, number], [u, v] = [way(q[a]!, q[b]!, q[c]!), way(q[a]!, q[c]!, q[d]!)], bends = [bend(u, v), bend(u, rim[a]!), bend(u, rim[b]!), bend(v, rim[c]!), bend(v, rim[d]!)], sum = bends.reduce((s, k) => s + k, 0);
    if (uses.has(Math.min(q[a]!, q[c]!) * n + Math.max(q[a]!, q[c]!)) || !Math.hypot(...u) || !Math.hypot(...v) || bends[0]! > Math.PI / 2 || sum >= least) continue;
    least = sum;
    best = [[a, b, c], [c, d, a]];
  }
  return best;
}

/** All bodies of a model as one solid, each triangle still the one it was. */
function joinedBodies(engine: Engine, mesh: Local): Local | null {
  return withSolids((own) => {
    const e = edges(mesh.indices), { bodies } = findBodies(mesh, e), id = engine.Manifold.reserveIDs(1);
    const solids = bodies.map((shells) => {
      const q = pick(mesh, e.shell, shells);
      return own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(q.positions), triVerts: q.indices, runIndex: new Uint32Array([0, q.indices.length]), runOriginalID: new Uint32Array([id]), faceID: Uint32Array.from(q.source) })));
    });
    const m = own(engine.Manifold.union(solids)).getMesh64(), source = Int32Array.from(m.faceID, (t) => mesh.source[t]!);
    if (!source.length) return null;
    const out = weld({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts, source }), q = edges(out.indices);
    return q.open.length || q.nonManifold.length || q.flipped.length ? connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts, source }) : out;
  });
}

