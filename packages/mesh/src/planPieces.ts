/**
 * The quick preview of a planned split: each part of the plan as a piece of its own, from the triangles of the model as they are. The line
 * between two parts is evened out by moving its points along the surface, both sides together, and what lies open behind it is closed by a
 * skin stretched over the edge. Nothing is cut and no solid is worked out, so it takes seconds, and it is only to be looked at.
 */
import type { TriMesh, Vec3 } from './types';

export interface PlanPieceSizes {
  /** How often the line is evened out: each time a point goes halfway to the middle of the two beside it, and most of that way back, so that small loops do not shrink. */
  rounds: number;
  /** No point of the line moves further than this, mm. */
  mostMm: number;
  /** So many rows of points beside the line go along with it, less and less. */
  rows: number;
  /** A closing skin has triangles of about this share of the size of its edge, and none finer than `leastMm`. */
  share: number;
  leastMm: number;
  /** How often the points of a closing skin are moved to the middle of those around them. */
  stretch: number;
}
type Mesh = TriMesh & { source: Int32Array };
export interface PlanPiece {
  /** Its place in the plan; -1: the body. */
  part: number;
  /** `source` -1: the closing skins. */
  mesh: Mesh;
  /** Edges that could not be closed: they are left open. */
  open: number;
  /** The way it comes off: away from its closing skins. Null when they say nothing, as those of a ring do not. */
  out: Vec3 | null;
}

/** The loop is taken in so many steps at first; what lies between two of them is closed after. */
const COARSE = 72;

/** The line between the parts evened out: the points of the model, those on the line and beside it moved along the surface. */
export function evenPlan({ positions: p, indices: x }: TriMesh, beside: Int32Array, owner: Int32Array, sizes: Pick<PlanPieceSizes, 'rounds' | 'mostMm' | 'rows'>): Float32Array {
  // The points of the line, each with those next to it along the line.
  const along = new Map<number, number[]>(), join = (a: number, b: number): void => { const l = along.get(a); if (!l) along.set(a, [b]); else if (!l.includes(b)) l.push(b); };
  for (let t = 0; t < owner.length; t++) for (let k = 0; k < 3; k++) {
    const o = beside[3 * t + k]!;
    if (o <= t || owner[o] === owner[t]) continue;
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!;
    join(a, b);
    join(b, a);
  }
  if (!along.size) return p;
  // Where three parts meet, or the line crosses itself, it stays.
  const free = [...along].filter(([, l]) => l.length === 2).map(([v, l]) => [v, l[0]!, l[1]!] as const);
  const at = new Map<number, number>([...along.keys()].map((v, i) => [v, i])), now = new Float64Array(3 * at.size), next = new Float64Array(3 * at.size);
  for (const [v, i] of at) for (let k = 0; k < 3; k++) now[3 * i + k] = p[3 * v + k]!;
  const chain = free.map(([v, a, b]) => [at.get(v)!, at.get(a)!, at.get(b)!, v] as const);
  for (let round = 0; round < 2 * sizes.rounds; round++) {
    const go = round % 2 ? -0.52 : 0.5;
    next.set(now);
    for (const [i, a, b, v] of chain) {
      let far = 0;
      for (let k = 0; k < 3; k++) {
        next[3 * i + k] = now[3 * i + k]! + go * ((now[3 * a + k]! + now[3 * b + k]!) / 2 - now[3 * i + k]!);
        far += (next[3 * i + k]! - p[3 * v + k]!) ** 2;
      }
      far = Math.sqrt(far);
      if (far > sizes.mostMm) for (let k = 0; k < 3; k++) next[3 * i + k] = p[3 * v + k]! + ((next[3 * i + k]! - p[3 * v + k]!) * sizes.mostMm) / far;
    }
    now.set(next);
  }
  // The rows of points beside it, by the triangles they share.
  const row = new Map<number, number>([...along.keys()].map((v) => [v, 0]));
  let near: number[] = [];
  const inRow = new Uint8Array(p.length / 3);
  for (const v of row.keys()) inRow[v] = 1;
  for (let r = 1; r <= sizes.rows + 1; r++) {
    near = [];
    const fresh: number[] = [];
    for (let t = 0; t < owner.length; t++) {
      const a = x[3 * t]!, b = x[3 * t + 1]!, c = x[3 * t + 2]!;
      if (!inRow[a] && !inRow[b] && !inRow[c]) continue;
      near.push(t);
      if (r <= sizes.rows) for (const v of [a, b, c]) if (!inRow[v] && !row.has(v)) { row.set(v, r); fresh.push(v); }
    }
    for (const v of fresh) inRow[v] = 1;
  }
  const id = new Map([...row.keys()].map((v, i) => [v, i])), moved = new Float64Array(3 * id.size), normal = new Float64Array(3 * id.size), links: number[][] = Array.from({ length: id.size }, () => []), corners = near.map((t) => [0, 1, 2].map((k) => id.get(x[3 * t + k]!) ?? -1));
  for (const [n, t] of near.entries()) {
    const f = cross(p, x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!), c = corners[n]!;
    for (let k = 0; k < 3; k++) {
      const i = c[k]!;
      if (i < 0) continue;
      for (let q = 0; q < 3; q++) normal[3 * i + q]! += f[q]!;
      links[i]!.push(c[(k + 1) % 3]!, c[(k + 2) % 3]!);
    }
  }
  const flat = (i: number): void => {
    const n = [normal[3 * i]!, normal[3 * i + 1]!, normal[3 * i + 2]!], l = Math.hypot(...n) || 1, up = n.reduce((s, v, k) => s + (v * moved[3 * i + k]!) / l, 0);
    for (let k = 0; k < 3; k++) moved[3 * i + k]! -= (up * n[k]!) / l;
  };
  for (const [v, i] of at) {
    const m = id.get(v)!;
    for (let k = 0; k < 3; k++) moved[3 * m + k] = now[3 * i + k]! - p[3 * v + k]!;
    flat(m);
  }
  const others = [...row].filter(([, r]) => r > 0).map(([v]) => id.get(v)!);
  for (let round = 0; round < 3 * sizes.rows; round++) for (const i of others) {
    const l = links[i]!;
    for (let k = 0; k < 3; k++) moved[3 * i + k] = l.reduce((s, j) => s + (j < 0 ? 0 : moved[3 * j + k]!), 0) / l.length;
    flat(i);
  }
  // Where a triangle would turn over or be squeezed flat, its points go back halfway, at last all the way.
  const out = p.slice(), points = [...id.keys()], put = (i: number): void => { const v = points[i]!; for (let k = 0; k < 3; k++) out[3 * v + k] = p[3 * v + k]! + moved[3 * i + k]!; };
  for (let i = 0; i < points.length; i++) put(i);
  for (let round = 0; round < 6; round++) {
    const back = new Set<number>();
    for (const [n, t] of near.entries()) {
      const v = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!] as const, a = cross(p, ...v), b = cross(out, ...v), was = Math.hypot(...a);
      if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0.15 * was * was) for (const i of corners[n]!) if (i >= 0) back.add(i);
    }
    if (!back.size) break;
    for (const i of back) {
      for (let k = 0; k < 3; k++) moved[3 * i + k]! *= round < 5 ? 0.5 : 0;
      put(i);
    }
  }
  return out;
}

/** Twice its area, along its normal. */
function cross(p: ArrayLike<number>, a: number, b: number, c: number): Vec3 {
  const ux = p[3 * b]! - p[3 * a]!, uy = p[3 * b + 1]! - p[3 * a + 1]!, uz = p[3 * b + 2]! - p[3 * a + 2]!, vx = p[3 * c]! - p[3 * a]!, vy = p[3 * c + 1]! - p[3 * a + 1]!, vz = p[3 * c + 2]! - p[3 * a + 2]!;
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

/** The edges of each part, as loops of points with the part on their left. `open`: those that end where the model itself is open. */
export function planLoops({ indices: x }: TriMesh, beside: Int32Array, owner: Int32Array, parts?: ReadonlySet<number>): Map<number, { loops: number[][]; open: number }> {
  const out = new Map<number, { loops: number[][]; open: number }>(), done = new Uint8Array(x.length);
  for (let h = 0; h < x.length; h++) {
    const t = (h / 3) | 0, mine = owner[t]!, o = beside[h]!;
    if (done[h] || o < 0 || owner[o] === mine || (parts && !parts.has(mine))) continue;
    let of = out.get(mine);
    if (!of) out.set(mine, (of = { loops: [], open: 0 }));
    const loop: number[] = [];
    let at = h, whole = true;
    while (!done[at]) {
      done[at] = 1;
      loop.push(x[at]!);
      // Round the point where it ends, through the triangles of the part, to the next side that is an edge.
      let q = 3 * ((at / 3) | 0) + ((at + 1) % 3 === 0 ? 0 : (at % 3) + 1), turns = 0;
      const point = x[q]!;
      while (beside[q]! >= 0 && owner[beside[q]!] === mine && turns++ < 1000) {
        const n = beside[q]!, k = x[3 * n] === point ? 0 : x[3 * n + 1] === point ? 1 : 2;
        q = 3 * n + k;
      }
      if (beside[q]! < 0 || turns >= 1000) { whole = false; break; }
      at = q;
    }
    if (whole && at === h && loop.length > 2) of.loops.push(loop);
    else of.open++;
  }
  return out;
}

/** The triangles that close a polygon in space with the least skin, by its corners: every polygon has such an answer, however it bends. */
export function leastSkin(q: readonly Vec3[]): [number, number, number][] {
  const n = q.length;
  if (n < 3) return [];
  const best = new Float64Array(n * n), by = new Int32Array(n * n), area = (a: Vec3, b: Vec3, c: Vec3): number => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  };
  for (let wide = 2; wide < n; wide++) for (let i = 0; i + wide < n; i++) {
    const j = i + wide;
    let least = Infinity, m = i + 1;
    for (let k = i + 1; k < j; k++) {
      const a = best[i * n + k]! + best[k * n + j]! + area(q[i]!, q[k]!, q[j]!);
      if (a < least) { least = a; m = k; }
    }
    best[i * n + j] = least;
    by[i * n + j] = m;
  }
  const out: [number, number, number][] = [], todo: [number, number][] = [[0, n - 1]];
  while (todo.length) {
    const [i, j] = todo.pop()!;
    if (j - i < 2) continue;
    const k = by[i * n + j]!;
    out.push([i, k, j]);
    todo.push([i, k], [k, j]);
  }
  return out;
}

/** A skin over a loop: its triangles by point, those of the loop first, then `more`. It turns the way the loop goes. */
export function closeLoop(loop: readonly Vec3[], sizes: Pick<PlanPieceSizes, 'share' | 'leastMm' | 'stretch'>): { triangles: [number, number, number][]; more: Vec3[] } {
  const n = loop.length, step = Math.max(1, n / COARSE), first = [...new Set(Array.from({ length: Math.min(n, COARSE) }, (_, i) => Math.floor(i * step)))];
  let tris = leastSkin(first.map((i) => loop[i]!)).map((t) => t.map((i) => first[i]!) as [number, number, number]);
  if (first.length < n) first.forEach((a, i) => {
    const between = Array.from({ length: (first[i + 1] ?? n) - a + 1 }, (_, k) => (a + k) % n);
    for (const t of leastSkin(between.map((v) => loop[v]!))) tris.push(t.map((k) => between[k]!) as [number, number, number]);
  });
  // Long sides are halved until the skin is fine enough to be stretched; the edge itself stays as it is.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], q = loop.map((v) => [...v] as Vec3), far = (a: number, b: number): number => Math.hypot(q[a]![0] - q[b]![0], q[a]![1] - q[b]![1], q[a]![2] - q[b]![2]);
  for (const v of loop) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, v[k]!); hi[k] = Math.max(hi[k]!, v[k]!); }
  const most = Math.max(sizes.leastMm, sizes.share * Math.hypot(...hi.map((v, k) => v - lo[k]!))), key = (a: number, b: number): number => Math.min(a, b) * 1e7 + Math.max(a, b);
  const edge = (a: number, b: number): boolean => a < n && b < n && (Math.abs(a - b) === 1 || Math.abs(a - b) === n - 1);
  for (let round = 0; round < 12; round++) {
    const mid = new Map<number, number>();
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const a = t[k]!, b = t[(k + 1) % 3]!;
      if (edge(a, b) || far(a, b) <= most || mid.has(key(a, b))) continue;
      mid.set(key(a, b), q.length);
      q.push(q[a]!.map((v, c) => (v + q[b]![c]!) / 2) as Vec3);
    }
    if (!mid.size) break;
    tris = tris.flatMap(([a, b, c]): [number, number, number][] => {
      const x = mid.get(key(a, b)), y = mid.get(key(b, c)), z = mid.get(key(c, a)), cut = [x, y, z].filter((v) => v !== undefined).length;
      if (!cut) return [[a, b, c]];
      if (cut === 3) return [[a, x!, z!], [x!, b, y!], [z!, y!, c], [x!, y!, z!]];
      // Turned so that the first side is halved, and the last is whole.
      const [d, e, f, m, o] = x !== undefined && z === undefined ? [a, b, c, x, y] : y !== undefined && x === undefined ? [b, c, a, y, z] : [c, a, b, z!, x];
      if (o === undefined) return [[d, m, f], [m, e, f]];
      return far(m, f) < far(d, o) ? [[d, m, f], [m, e, o], [m, o, f]] : [[d, m, o], [m, e, o], [d, o, f]];
    });
  }
  const around: Set<number>[] = Array.from({ length: q.length - n }, () => new Set());
  for (const t of tris) for (const v of t) if (v >= n) for (const w of t) if (w !== v) around[v - n]!.add(w);
  for (let round = 0; round < sizes.stretch; round++) around.forEach((near, i) => {
    const sum: Vec3 = [0, 0, 0];
    for (const w of near) for (let k = 0; k < 3; k++) sum[k]! += q[w]![k]!;
    q[n + i] = sum.map((v) => v / near.size) as Vec3;
  });
  return { triangles: tris, more: q.slice(n) };
}

/** The pieces of a plan: every triangle of the model in exactly one. `only`: of these parts alone. */
export function planPieces(mesh: Mesh, beside: Int32Array, owner: Int32Array, sizes: PlanPieceSizes, only?: ReadonlySet<number>): PlanPiece[] {
  const { indices: x, source } = mesh, p = evenPlan(mesh, beside, owner, sizes), loops = planLoops(mesh, beside, owner, only), count = new Map<number, number>();
  for (const o of owner) if (!only || only.has(o)) count.set(o, (count.get(o) ?? 0) + 1);
  // One loop between two parts is one skin, seen from both sides.
  const known = new Map<string, { loop: number[]; made: ReturnType<typeof closeLoop> }>();
  const made = new Map([...count].map(([part, n]) => {
    const { loops: mine = [], open = 0 } = loops.get(part) ?? {}, points: number[] = [], id = new Int32Array(mesh.positions.length / 3).fill(-1);
    const caps = mine.map((loop) => {
      const low = loop.indexOf(loop.reduce((a, b) => Math.min(a, b))), turned = [...loop.slice(low), ...loop.slice(0, low)], back = [turned[0]!, ...turned.slice(1).reverse()], name = (l: number[]): string => `${l.length} ${l[0]} ${l[1]} ${l.at(-1)}`;
      const seen = known.get(name(back));
      if (seen && seen.loop.every((v, i) => v === back[i])) return { loop: back, ...seen.made, flip: false };
      const skin = closeLoop(turned.map((v): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]), sizes);
      known.set(name(turned), { loop: turned, made: skin });
      return { loop: turned, ...skin, flip: true };
    });
    const indices = new Uint32Array(3 * (n + caps.reduce((s, c) => s + c.triangles.length, 0))), from = new Int32Array(indices.length / 3).fill(-1);
    const own = (v: number): number => { if (id[v]! < 0) { id[v] = points.length / 3; points.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); } return id[v]!; };
    let at = 0;
    for (let t = 0; t < owner.length; t++) if (owner[t] === part) {
      from[at] = source[t]!;
      for (let k = 0; k < 3; k++) indices[3 * at + k] = own(x[3 * t + k]!);
      at++;
    }
    const out: Vec3 = [0, 0, 0];
    let all = 0;
    for (const { loop, triangles, more, flip } of caps) {
      const first = points.length / 3, sure = loop.map(own), place = (v: number): number => (v < loop.length ? sure[v]! : first + v - loop.length);
      for (const v of more) points.push(...v);
      for (const [a, b, c] of triangles) {
        const t = (flip ? [a, c, b] : [a, b, c]).map(place) as [number, number, number], f = cross(points, ...t);
        indices.set(t, 3 * at++);
        for (let k = 0; k < 3; k++) out[k]! -= f[k]!;
        all += Math.hypot(...f);
      }
    }
    const long = Math.hypot(...out);
    return [part, { part, mesh: { positions: Float32Array.from(points), indices, source: from }, open, out: long > 0.2 * all && long > 0 ? (out.map((v) => v / long) as Vec3) : null }] as const;
  }));
  return [...made.values()].sort((a, b) => a.part - b.part);
}

/** Which pieces have to be made again when triangles go from one part to another: those on both sides, and what touches the place. */
export function piecesTouched({ positions, indices: x }: TriMesh, was: Int32Array, now: Int32Array): Set<number> {
  const at = new Uint8Array(positions.length / 3), out = new Set<number>();
  for (let t = 0; t < now.length; t++) if (was[t] !== now[t]) { out.add(was[t]!); out.add(now[t]!); for (let k = 0; k < 3; k++) at[x[3 * t + k]!] = 1; }
  if (out.size) for (let t = 0; t < now.length; t++) if (at[x[3 * t]!] || at[x[3 * t + 1]!] || at[x[3 * t + 2]!]) out.add(now[t]!);
  return out;
}
