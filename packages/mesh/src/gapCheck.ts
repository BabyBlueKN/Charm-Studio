/**
 * Whether a model with a gap opened in it (`smallGaps`) is acceptable against what it was before. Every triangle near one that changed is
 * looked at, whatever made it change; where a check cannot be sure, it refuses. Nothing here knows how the gap was made.
 */
import { unit } from './jointFace';
import { neighboursOf } from './regions';
import { toTriangle, TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';
import { after, at, corners, cross, dot, face, length, middle, normal, plus, scale, sub, type Corners } from './vectors';

export interface GapCheckSizes {
  gapMm: number;
  marginMm: number;
  wallMm: number;
  /** Old skin that stood at the limit may come this much nearer. */
  hairMm: number;
  jointMm: number;
  /** A wedge sharper than this cosine is looked at as one of it, so its point has to be near. */
  flat: number;
  /** A corner blunter than this cosine may be rounded or cut off; under a sharper one that would leave a wall. */
  blunt: number;
  /** Skin belongs to one face of a wedge down to this cosine. */
  alike: number;
  fold: number;
}
/** What is judged. Triangles from `old` on are new skin; the ones before lay at `before`, with the same corners. */
export interface Opened {
  mesh: TriMesh;
  before: Float32Array;
  /** 1 for the thing, 0 for the body. */
  side: Uint8Array;
  old: number;
  /** Lines given as flat triangles: where it stays joined, and that together with the edges of the new skin. */
  roots: TriTree;
  edge: TriTree;
  /** Lengths below this are rounding. */
  eps: number;
  tick: () => void;
}

/** Whether two triangles are at least `gap` apart. Any direction that separates them proves it; the nearest features always give one. */
function apart(a: Corners, b: Corners, gap: number) {
  const separates = (n: Vec3) => {
    const d = length(n) * gap;
    if (!(length(n) > 0)) return false;
    const x = dot(n, a[0]), y = dot(n, a[1]), z = dot(n, a[2]), u = dot(n, b[0]), v = dot(n, b[1]), w = dot(n, b[2]);
    return Math.max(x, y, z) + d <= Math.min(u, v, w) || Math.max(u, v, w) + d <= Math.min(x, y, z);
  };
  if (separates(normal(...a)) || separates(normal(...b))) return true;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const u = sub(a[after(i)]!, a[i]!), v = sub(b[after(j)]!, b[j]!), d = sub(a[i]!, b[j]!);
    if (separates(d) || separates(cross(u, v)) || separates(cross(u, cross(d, u))) || separates(cross(v, cross(d, v)))) return true;
  }
  return false;
}

const box = (points: Vec3[], more: number) => [...[0, 1, 2].map(k => Math.min(...points.map(q => q[k]!)) - more), ...[0, 1, 2].map(k => Math.max(...points.map(q => q[k]!)) + more)] as [number, number, number, number, number, number];

/** The triangles that come within `mm` of the box round all marked ones, every corner of each; `ids` are their numbers in the whole. */
export function nearby({ positions: p, indices: x }: TriMesh, marked: ArrayLike<number>, mm: number, take: (t: number) => boolean = () => true) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], ids: number[] = [];
  for (let i = 0; i < x.length; i++) if (marked[Math.floor(i / 3)]) for (let k = 0; k < 3; k++) { const q = p[3 * x[i]! + k]!; lo[k] = Math.min(lo[k]!, q - mm); hi[k] = Math.max(hi[k]!, q + mm); }
  for (let t = 0; t < x.length / 3; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    let near = take(t);
    for (let k = 0; near && k < 3; k++) near = Math.min(p[a + k]!, p[b + k]!, p[c + k]!) <= hi[k]! && Math.max(p[a + k]!, p[b + k]!, p[c + k]!) >= lo[k]!;
    if (near) ids.push(t);
  }
  const indices = new Uint32Array(3 * ids.length);
  ids.forEach((t, i) => indices.set(x.subarray(3 * t, 3 * t + 3), 3 * i));
  return { ids, indices, tree: new TriTree(p, indices) };
}
export type Nearby = ReturnType<typeof nearby>;

/** How far two triangles run through each other, 0 when they only touch, -1 when they do neither. Two that share a corner touch there anyway: that does not count. */
export function meet(m: TriMesh, t: number, u: number, eps: number): number {
  const ids = at(m.indices, t), others = at(m.indices, u), shared = ids.filter(v => others.includes(v)).length;
  if (shared > 1) return -1;
  const a = corners(m, t), b = corners(m, u);
  if (!shared && apart(a, b, eps)) return -1;
  /** Seen straight on to the other one: whether a side of this one runs out from the shared corner over it, its border included. Without that they part there. */
  const over = (q: Corners, mine: Vec3, o: Corners, theirs: Vec3) => {
    const k = mine.findIndex(v => theirs.includes(v)), l = theirs.indexOf(mine[k]!), [e, f] = [sub(o[after(l)]!, o[l]!), sub(o[after(after(l))]!, o[l]!)], n = cross(e, f);
    return [after(k), after(after(k))].some(i => { const w = sub(q[i]!, q[k]!), least = -eps * length(n) * length(w); return dot(cross(e, w), n) >= least * length(e) && dot(cross(w, f), n) >= least * length(f); });
  };
  if (shared && !over(a, ids, b, others) && !over(b, others, a, ids)) return -1;
  const na = unit(normal(...a)), nb = unit(normal(...b)), along = unit(cross(na, nb));
  /** Where the triangle meets the plane of the other one along their common line, and how far it reaches past the plane on its shorter side. */
  const cut = (q: Corners, ids: Vec3, others: Vec3, n: Vec3, on: Vec3) => {
    const d = q.map((v, k) => { const far = dot(sub(v, on), n); return others.includes(ids[k]!) || Math.abs(far) <= eps ? 0 : far; });
    if (d.every(v => !v)) return; // both lie in one plane
    const met = q.flatMap((v, k) => { const l = after(k), f = d[k]!, g = d[l]!; return f === 0 ? [v] : f * g < 0 ? [plus(v, sub(q[l]!, v), f / (f - g))] : []; }).map(v => dot(sub(v, a[0]), along));
    return { from: Math.min(...met), to: Math.max(...met), reach: Math.max(0, Math.min(Math.max(...d), -Math.min(...d))) };
  };
  const s = cut(a, ids, others, nb, b[0]), r = cut(b, others, ids, na, a[0]);
  if (!s || !r) return 0;
  const run = Math.min(s.to, r.to) - Math.max(s.from, r.from);
  return run > 4 * eps ? Math.min(run, s.reach, r.reach) : shared ? -1 : 0;
}

/** Triangles that run through or touch another and did not before, or less deep. New skin of the two sides lay on itself before, and still does where it stays joined; that of one side must not. */
export function crossed({ mesh, before, side, old, eps, tick }: Opened, changed: Uint8Array, { ids, tree }: Nearby) {
  const bad = new Set<number>(), was = { positions: before, indices: mesh.indices };
  let deepest = 0;
  ids.forEach((t, i) => {
    if (i % 5000 === 0) tick();
    if (!changed[t]) return;
    tree.query(...box(corners(mesh, t), eps), j => {
      const u = ids[j]!;
      if (u === t || changed[u] && u < t) return;
      const depth = meet(mesh, t, u, eps);
      if (depth > (t >= old && u >= old && side[t] === side[u] ? -1 : meet(was, t, u, eps)) + (depth > 0 ? eps : 0)) { bad.add(t).add(u); deepest = Math.max(deepest, depth); }
    });
  });
  return { bad, deepest };
}

/** Triangles that lie folded onto a neighbour or have no height left, and did not before. */
export function folded({ mesh, before, old, eps }: Opened, changed: Uint8Array, near: Int32Array, fold: number) {
  const bad = new Set<number>(), was = { positions: before, indices: mesh.indices };
  const flat = (m: TriMesh, t: number) => { const q = corners(m, t); return length(normal(...q)) <= eps * Math.max(...q.map((a, k) => length(sub(a, q[after(k)]!)))); };
  const over = (m: TriMesh, t: number, u: number) => dot(unit(face(m, t)), unit(face(m, u))) < -fold;
  changed.forEach((yes, t) => {
    if (!yes) return;
    if (flat(mesh, t)) { if (t >= old || !flat(was, t)) bad.add(t); return; }
    for (const u of at(near, t)) if (!flat(mesh, u) && over(mesh, t, u) && (t >= old || u >= old || !over(was, t, u))) bad.add(t).add(u);
  });
  return bad;
}

/** Whether every point has one fan of triangles round it. */
export function fans(x: Uint32Array, points: number, near = neighboursOf(x, points)) {
  const left = new Int32Array(points), seen = new Uint8Array(points);
  for (const v of x) left[v]!++;
  return x.every((v, start) => {
    if (seen[v]) return true;
    seen[v] = 1;
    let i = start;
    do { left[v]!--; const t = 3 * near[i]!; i = t + [0, 1, 2].find(k => x[t + k] === v)!; } while (i !== start);
    return !left[v];
  });
}

/** `points` in the plane they lie in, cut down to where `inside` is above 0. */
const clip = (points: Vec3[], inside: (w: Vec3) => number) => {
  const far = points.map(inside);
  return points.flatMap((a, k) => {
    const l = (k + 1) % points.length, f = far[k]!, g = far[l]!, edge = f > 0 !== g > 0 ? [plus(a, sub(points[l]!, a), f / (f - g))] : [];
    return f > 0 ? [a, ...edge] : edge;
  });
};
/** Whether a place of the triangle is `bad`: its corners and middle, and those of ever smaller pieces down to `mm`. */
const anywhere = (points: Corners, mm: number, bad: (q: Vec3) => boolean): boolean => {
  const pieces = (q: Corners): boolean => {
    if (bad(middle(...q))) return true;
    const spans = q.map((v, k) => length(sub(v, q[after(k)]!))), long = Math.max(...spans);
    if (long <= mm) return false;
    const k = spans.indexOf(long), v = q[k]!, w = q[after(k)]!, o = q[after(after(k))]!, m = scale(plus(v, w), 0.5);
    return bad(m) || pieces([v, m, o]) || pieces([m, w, o]);
  };
  return points.some(bad) || pieces(points);
};

/**
 * Triangles with less than `wallMm` of material straight behind them, and the ones there, where it or what lies behind it changed. Two things are allowed: old
 * skin that was already that near, and no more than `marginMm` nearer now, or that stood at the limit and moved by no more than `hairMm`; and an edge or corner of the model, where every solid is thin.
 * That is one where the skin of the two triangles, each bent only a little, meets at one edge no further off than the point of such a
 * wedge can lie, now or before the new edge was rounded; or both reach a joint or an edge of the new skin there.
 * A side between them, however low, makes it a wall; only at a blunt corner, it does not.
 */
export function thin({ mesh, before, old, edge, eps, tick }: Opened, changed: Uint8Array, { ids, tree }: Nearby, near: Int32Array, { wallMm, marginMm, hairMm, flat, blunt, alike }: GapCheckSizes) {
  const { positions: p, indices: x } = mesh, ways = ids.map(t => unit(face(mesh, t)));
  const from = (list: Float32Array, t: number, q: Vec3) => Math.sqrt(toTriangle(list, 3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!, ...q));
  const key = (a: number, b: number) => Math.min(a, b) * 2 ** 26 + Math.max(a, b), lines = new Set(Array.from({ length: edge.idx.length / 3 }, (_, i) => key(edge.idx[3 * i]!, edge.idx[3 * i + 1]!)));
  const old3 = { positions: before, indices: x }, facing = (m: TriMesh) => { const known = new Map<number, Vec3>(); return (t: number) => known.get(t) ?? known.set(t, unit(face(m, t))).get(t)!; };
  const shapes = [{ p, way: facing(mesh) }, { p: before, way: facing(old3) }];
  /** Whether the faces of a wedge that `t` and `u` belong to meet within `reach` of `a`. */
  const meets = ({ p, way }: typeof shapes[number], t: number, u: number, a: Vec3, deep: number, known: { edge?: number }) => {
    const facing = -dot(way(t), way(u)), reach = deep / Math.sqrt(1 - Math.min(flat, Math.max(0, facing)) ** 2) + marginMm, same = facing < blunt ? -1 : alike;
    const off = (i: number) => toTriangle(p, 3 * x[i]!, 3 * x[after(i)]!, 3 * x[i]!, ...a);
    if (known.edge !== undefined && off(known.edge) <= reach ** 2) return true;
    // Round a point they share they always do.
    for (let i = 3 * t; i < 3 * t + 3; i++) if (at(x, u).includes(x[i]!) && length(sub(at(p, x[i]!), a)) <= reach) return true;
    const sides = [t, u].map(first => {
      const own = new Set([first]), beside = new Map<number, number>();
      let line = false;
      for (const f of own) for (let i = 3 * f; i < 3 * f + 3; i++) {
        const g = near[i]!, there: boolean = !line && lines.has(key(x[i]!, x[after(i)]!));
        if (!there && own.has(g) || off(i) > reach ** 2) continue;
        line ||= there;
        beside.set(g, i);
        if (dot(way(g), way(first)) >= same) own.add(g);
      }
      return { own, beside, line };
    });
    for (const [g, i] of sides[0]!.beside) if (sides[1]!.own.has(g)) { known.edge = i; return true; }
    return sides.every(s => s.line);
  };
  const bad = new Set<number>();
  ids.forEach((t, i) => {
    if (i % 2000 === 0) tick();
    const q = corners(mesh, t), n = ways[i]!, deep = (w: Vec3) => dot(sub(q[0], w), n), behind: number[] = [];
    if (!(length(n) > 0)) return;
    tree.query(...box([...q, ...q.map(a => plus(a, n, -wallMm))], 0), j => {
      if (!changed[t] && !changed[ids[j]!] || dot(ways[j]!, n) >= 0) return;
      const far = corners(mesh, ids[j]!).map(deep);
      if (Math.max(...far) > eps && Math.min(...far) < wallMm - eps) behind.push(j);
    });
    if (!behind.length) return;
    const within = [...q.map((a, k) => { const out = cross(n, unit(sub(q[after(k)]!, a))); return (w: Vec3) => dot(sub(w, a), out) - eps; }), (w: Vec3) => deep(w) - eps, (w: Vec3) => wallMm - eps - deep(w)];
    // A place on this triangle by its corners, to find where it was.
    const [u, v] = [sub(q[1], q[0]), sub(q[2], q[0])], uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), all = uu * vv - uv * uv, had = at(x, t).map(c => at(before, c)) as Corners;
    const was = (a: Vec3) => { const w = sub(a, q[0]), wu = dot(w, u), wv = dot(w, v); return plus(plus(had[0], sub(had[1], had[0]), (vv * wu - uv * wv) / all), sub(had[2], had[0]), (uu * wv - uv * wu) / all); };
    for (const j of behind) {
      const o = ids[j]!;
      if (bad.has(t) && bad.has(o)) continue;
      let part: Vec3[] = corners(mesh, o);
      for (const inside of within) if (part.length) part = clip(part, inside);
      if (!part.length) continue;
      const known = shapes.map(() => ({})), weak = (w: Vec3) => {
        const a = plus(w, n, deep(w)), a0 = was(a);
        // The lip at a sound edge gets sharper where the skin below is rounded off, so before counts how thick it was there.
        const kept = t < old && o < old, far = kept ? from(before, o, a0) : deep(w);
        if (kept && from(p, o, a) >= far - (far < wallMm ? marginMm : hairMm)) return false;
        return !meets(shapes[0]!, t, o, a, deep(w), known[0]!) && !meets(shapes[1]!, t, o, a0, Math.min(far, wallMm), known[1]!);
      };
      if (part.slice(2).some((c, k) => anywhere([part[0]!, part[k + 1]!, c], wallMm / 4, weak))) bad.add(t).add(o);
    }
  });
  return bad;
}

/** Whether the thing comes nearer to the body than `gapMm`, other than within `jointMm` of where it stays joined. */
export function tight({ mesh, side, roots, tick }: Opened, { ids, tree }: Nearby, { gapMm, marginMm, jointMm }: GapCheckSizes) {
  const clear = (points: Corners, against: number[]): boolean => {
    const left = against.filter(u => !apart(points, corners(mesh, u), gapMm));
    if (!left.length) return true;
    const mid = middle(...points), wide = Math.max(...points.map(q => length(sub(q, mid)))), off = roots.nearest(...mid, jointMm + wide);
    if (off + wide <= jointMm) return true;
    // Only the pieces wholly beside the joint are left out; the smallest ones on the limit count whole.
    if (off - wide >= jointMm || wide < marginMm / 4) return false;
    const spans = points.map((q, k) => length(sub(q, points[after(k)]!))), k = spans.indexOf(Math.max(...spans)), a = points[k]!, b = points[after(k)]!, c = points[after(after(k))]!, m = scale(plus(a, b), 0.5);
    return clear([a, m, c], left) && clear([m, b, c], left);
  };
  return side.some((yes, t) => {
    if (t % 5000 === 0) tick();
    if (!yes) return false;
    const points = corners(mesh, t), near: number[] = [];
    tree.query(...box(points, gapMm), i => { if (!side[ids[i]!]) near.push(ids[i]!); });
    return !clear(points, near);
  });
}

/** What moved, is new or got other corners, and all that is near it. */
export function region({ mesh: { positions: p, indices: x, ...rest }, before, old }: Opened, indices: Uint32Array, mm: number) {
  const changed = new Uint8Array(x.length / 3);
  for (let i = 0; i < x.length; i++) { const v = 3 * x[i]!; if (i >= 3 * old || v !== 3 * indices[i]! || p[v] !== before[v] || p[v + 1] !== before[v + 1] || p[v + 2] !== before[v + 2]) changed[Math.floor(i / 3)] = 1; }
  return { changed, around: nearby({ positions: p, indices: x, ...rest }, changed, mm) };
}

/** The first fault of the finished model, or none; `at` is one place of it. */
export function gapFault(opened: Opened, { changed, around }: ReturnType<typeof region>, near: Int32Array, sizes: GapCheckSizes): { kind: 'rough' | 'thin' | 'room'; at?: Vec3 } | undefined {
  const { mesh } = opened;
  if (!fans(mesh.indices, mesh.positions.length / 3, near) || folded(opened, changed, near, sizes.fold).size) return { kind: 'rough' };
  for (const t of thin(opened, changed, around, near, sizes)) return { kind: 'thin', at: middle(...corners(mesh, t)) };
  for (const t of crossed(opened, changed, around).bad) return { kind: 'room', at: middle(...corners(mesh, t)) };
  return tight(opened, around, sizes) ? { kind: 'room' } : undefined;
}
