/**
 * A crumpled patch is taken out of the surface and closed with a plain skin that knows nothing of the crumple: folds over folds, pockets and
 * tunnels in it are gone. `repair.ts` then gives that skin its shape and its colours from the surface around.
 *
 * The skin is the closing of the rim with the least area (Barequet and Sharir, "Filling gaps in the boundary of a polyhedron", 1995).
 */
import type { CarrySizes } from './carry';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { MeshError, type TriMesh } from './types';

export interface RebuildSizes {
  /** A rim of more points than this takes too long to close. */
  mostRim: number;
  /** A line between two places on the edge of the choice is a fold of the model when it is no longer than this many times the way straight across. */
  straight: number;
  /** Two ends of lines nearer than this share of the size of the choice are one. */
  apart: number;
  /** What the patch closes in is a part of it when it lies within this many times its size; more is a limb with the choice round it. */
  within: number;
  /** A colour on less than this share of the edge does not grow into the new skin. */
  colourShare: number;
  /** Folds that run into the place are carried on in it (`carry.ts`). */
  carry: CarrySizes;
}

/** The triangles joined over their sides, as far as `on` says the same. */
function pieces(near: Int32Array, on: (t: number) => boolean, from: Iterable<number>): number[][] {
  const seen = new Set<number>(), out: number[][] = [];
  for (const s of from) {
    if (seen.has(s) || !on(s)) continue;
    const list = [s];
    seen.add(s);
    for (const t of list) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && !seen.has(o) && on(o)) { seen.add(o); list.push(o); }
    }
    out.push(list);
  }
  return out;
}

/**
 * What of a choice made on the screen is one place to be rebuilt, a 1 for each triangle. `seen`: what lies in the loop and is seen; `under`: whether
 * a triangle lies in it, seen or not; `line`: on a fold or a line of colours.
 *
 * Lines that begin and end in the choice are its crumple. One that runs across it, from edge to edge, is a fold of the model: it stays, and only
 * the larger side of it is taken. What hangs together with the rest only outside the loop, as a lock of hair in front of a dress, is left alone.
 */
export function onePlace(mesh: TriMesh, seen: ArrayLike<number>, under: (t: number) => boolean, line: (t: number) => boolean, { straight, apart }: Pick<RebuildSizes, 'straight' | 'apart'>): { on: Uint8Array; /** Folds that come into the place over its edge and end in it. */ foldsIn: number; /** A triangle of each, where it comes in. */ enter: number[] } {
  const { positions: p, indices: x } = mesh, tris = x.length / 3, near = neighboursOf(x, p.length / 3), on = new Uint8Array(tris), all: number[] = [], lines: number[] = [];
  const middle = (t: number): number[] => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3), far = (a: number, b: number): number => { const u = middle(a), v = middle(b); return Math.hypot(u[0]! - v[0]!, u[1]! - v[1]!, u[2]! - v[2]!); };
  let area = 0;
  for (let t = 0; t < tris; t++) if (seen[t]) { on[t] = 1; all.push(t); area += triangleArea(p, x, t); if (line(t)) lines.push(t); }
  // The triangles of a line hang together by their points: those on both sides of it.
  const points = new Map<number, number[]>();
  for (let t = 0; t < tris; t++) if (line(t)) for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!, l = points.get(v); if (l) l.push(t); else points.set(v, [t]); }
  const beside = (t: number): number[] => [0, 1, 2].flatMap((k) => points.get(x[3 * t + k]!)!);
  // The side of a fold that is turned away is not seen, and is a part of it all the same.
  const inside = new Set(lines);
  for (const t of lines) for (const o of beside(t)) if (!inside.has(o) && under(o)) { inside.add(o); lines.push(o); }
  const wide = 2 * Math.sqrt(area / Math.PI), ends: number[] = [];
  for (const t of lines) if (beside(t).some((o) => !inside.has(o)) && !ends.some((e) => far(e, t) < apart * wide)) ends.push(t);
  const stay = new Set<number>(), through = new Set<number>();
  for (const from of ends) {
    // The shortest way along the lines to each of the other ends, a triangle at a time.
    const back = new Map([[from, -1]]), long = new Map([[from, 0]]), walk = [from];
    for (const t of walk) for (const o of beside(t)) if (inside.has(o) && !back.has(o)) { back.set(o, t); long.set(o, long.get(t)! + far(t, o)); walk.push(o); }
    // Going from middle to middle of a row of triangles is longer than the row.
    for (const to of ends) if (to > from && back.has(to) && long.get(to)! <= 1.5 * straight * far(from, to)) { through.add(from).add(to); for (let t = to; t >= 0; t = back.get(t)!) stay.add(t); }
  }
  // The line with the triangles on both sides of it.
  const kept = new Uint8Array(tris);
  for (const t of stay) for (const o of beside(t)) { on[o] = 0; kept[o] = 1; }
  const left = all.filter((t) => on[t]);
  const parts = pieces(near, (t) => on[t] === 1, left).map((list) => ({ list, area: list.reduce((n, t) => n + triangleArea(p, x, t), 0) })).sort((a, b) => b.area - a.area), out = new Uint8Array(tris);
  if (parts.length) for (const t of pieces(near, (o) => !kept[o] && (on[o] === 1 || under(o)), [parts[0]!.list[0]!])[0]!) out[t] = on[t]!;
  return { on: out, foldsIn: ends.length - through.size, enter: ends.filter((t) => !through.has(t)) };
}

/**
 * Which triangles go (a 1 for each of `chosen`, with what it closes in), and the skin over the holes they leave, as points of the mesh. `fixed`:
 * triangles that may not go. `held`: those that go only when the patch closes them in. The sides of the skin run the way the surface around needs.
 */
export function closeOver(mesh: TriMesh, chosen: ArrayLike<number>, fixed: (t: number) => boolean, held: (t: number) => boolean, { within, mostRim }: Pick<RebuildSizes, 'within' | 'mostRim'>): { gone: Uint8Array; skin: [number, number, number][] } {
  const { positions: p, indices: x } = mesh, tris = x.length / 3, near = neighboursOf(x, p.length / 3), gone = Uint8Array.from({ length: tris }, (_, t) => (chosen[t] ? 1 : 0)), all: number[] = [];
  for (let t = 0; t < tris; t++) if (gone[t]) all.push(t);
  const at = new Map<number, number[]>(), skin: [number, number, number][] = [];
  // Only triangles near the patch are asked for by their points.
  const around = (): void => {
    const points = new Set<number>();
    for (let t = 0; t < tris; t++) if (gone[t]) for (let k = 0; k < 3; k++) points.add(x[3 * t + k]!);
    at.clear();
    for (const v of points) at.set(v, []);
    for (let i = 0; i < x.length; i++) at.get(x[i]!)?.push((i / 3) | 0);
  };
  for (const list of pieces(near, (t) => gone[t] === 1, all)) {
    const mid = [0, 0, 0];
    for (const t of list) for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) mid[k]! += p[3 * x[3 * t + i]! + k]! / (3 * list.length);
    const off = (t: number): number => Math.max(...[0, 1, 2].map((i) => Math.hypot(...mid.map((m, k) => p[3 * x[3 * t + i]! + k]! - m)))), wide = within * list.reduce((n, t) => Math.max(n, off(t)), 0);
    const rim = new Set<number>();
    for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !gone[o]) rim.add(o); }
    // Closed in: a piece of the rest that comes to its end near the patch. The walk stops as soon as it is out.
    const seen = new Set<number>();
    for (const s of rim) {
      if (seen.has(s)) continue;
      const walk = [s], mine = new Set(walk);
      let out = false;
      for (const t of walk) {
        if (off(t) > wide || fixed(t) || seen.has(t)) { out = true; break; }
        for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !gone[o] && !mine.has(o)) { mine.add(o); walk.push(o); } }
      }
      for (const t of mine) seen.add(t);
      if (!out) for (const t of walk) gone[t] = 1;
    }
  }
  // Where the patch touches itself at a point, all round that point goes too: its rim is then a plain ring.
  let next: Map<number, number>;
  for (let round = 0; ; round++) {
    around();
    next = new Map();
    const twice = new Set<number>();
    for (let t = 0; t < tris; t++) if (gone[t]) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && gone[o]) continue;
      const a = x[3 * t + k]!;
      if (next.has(a)) twice.add(a);
      next.set(a, x[3 * t + ((k + 1) % 3)]!);
    }
    if (!twice.size) break;
    if (round > 40) throw new MeshError('cut-failed', 'The edge of this place is too ragged. Draw a little larger.');
    // Beside something that stays, what is chosen there stays as well.
    for (const v of twice) { const beside = at.get(v)!.some((t) => !gone[t] && held(t)); for (const t of at.get(v)!) if (!fixed(t)) gone[t] = beside ? 0 : 1; }
  }
  const left: number[] = [];
  for (let t = 0; t < tris; t++) if (gone[t]) left.push(t);
  const patches = pieces(near, (t) => gone[t] === 1, left), of = new Map<number, number>(), rims = patches.map(() => 0);
  patches.forEach((list, i) => { for (const t of list) for (let k = 0; k < 3; k++) of.set(x[3 * t + k]!, i); });
  const done = new Set<number>();
  for (const start of next.keys()) {
    if (done.has(start)) continue;
    const ring = [start];
    done.add(start);
    for (let v = next.get(start)!; v !== start; v = next.get(v)!) {
      if (v === undefined || done.has(v)) throw new MeshError('cut-failed', 'The edge of this place is not whole. Repair the model first.');
      done.add(v);
      ring.push(v);
    }
    if (++rims[of.get(start)!]! > 1) throw new MeshError('cut-failed', 'This place goes all the way round. Draw around one side of it at a time.');
    for (const f of close(p, ring, mostRim)) skin.push(f);
  }
  if (rims.some((n) => !n)) throw new MeshError('cut-failed', 'Nothing of the old surface is left here to carry on.');
  return { gone, skin };
}

/** The triangles over a ring of points with the least area, each going round as the ring does. */
export function close(p: ArrayLike<number>, ring: readonly number[], mostRim: number): [number, number, number][] {
  const n = ring.length, q = Float64Array.from(ring.flatMap((v) => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]));
  if (n > mostRim) throw new MeshError('cut-failed', 'This place is too large to rebuild at once. Draw around a smaller one.');
  const best = new Float64Array(n * n), by = new Int32Array(n * n);
  for (let wide = 2; wide < n; wide++) for (let i = 0; i + wide < n; i++) {
    const j = i + wide, ux = q[3 * j]! - q[3 * i]!, uy = q[3 * j + 1]! - q[3 * i + 1]!, uz = q[3 * j + 2]! - q[3 * i + 2]!;
    let least = Infinity, mid = i + 1;
    for (let m = i + 1; m < j; m++) {
      const sum = best[i * n + m]! + best[m * n + j]!;
      if (sum >= least) continue;
      const vx = q[3 * m]! - q[3 * i]!, vy = q[3 * m + 1]! - q[3 * i + 1]!, vz = q[3 * m + 2]! - q[3 * i + 2]!, a = uy * vz - uz * vy, b = uz * vx - ux * vz, c = ux * vy - uy * vx, all = sum + Math.sqrt(a * a + b * b + c * c);
      if (all < least) { least = all; mid = m; }
    }
    best[i * n + j] = least;
    by[i * n + j] = mid;
  }
  const out: [number, number, number][] = [], todo: [number, number][] = [[0, n - 1]];
  while (todo.length) {
    const [i, j] = todo.pop()!;
    if (j - i < 2) continue;
    const m = by[i * n + j]!;
    out.push([ring[i]!, ring[m]!, ring[j]!]);
    todo.push([i, m], [m, j]);
  }
  return out;
}
