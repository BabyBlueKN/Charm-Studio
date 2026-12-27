/**
 * Tunnels finer than a printed line, right beside the edge of a contact. Once a gap is open they would run just under its new skin.
 * Each is stopped up near both of its mouths and the stretch between taken out; the skin is smoothed over the dents that are left.
 */
import { neighboursOf } from './regions';
import type { TriTree } from './tree';
import type { Vec3 } from './types';
import { after, at, dot, length, normal, plus, scale, sub } from './vectors';

export interface PoreSizes {
  /** The longest way round a tunnel that is stopped up. */
  poreMm: number;
  /** How far beside the lines they are looked for. */
  wallMm: number;
  /** Look at this many triangles on each side of a ring to see whether it goes round a tunnel. */
  poreFaces: number;
}
/** The end of a tunnel is looked for in steps of this share of the way round it. */
const STEP = 0.1;

type Ring = { points: number[]; round: number };
export interface Plugged {
  positions: Float32Array;
  indices: Uint32Array;
  /** The triangle each one was before, for those of a plug the one beside it. */
  from: number[];
  /** So many at the end are plugs, and these are their points. */
  caps: number;
  plugs: number[];
}

/** The model with its tunnels beside `lines` stopped up. Points keep their numbers; what is taken out leaves its points unused. */
export function plugPores(mesh: { positions: Float32Array; indices: Uint32Array }, chosen: ArrayLike<number>, lines: TriTree, { poreMm, wallMm, poreFaces }: PoreSizes, tick: () => void): Plugged | undefined {
  let pos: ArrayLike<number> & { length: number } = mesh.positions, idx: ArrayLike<number> = mesh.indices, from = Array.from({ length: mesh.indices.length / 3 }, (_, t) => t), caps = 0;
  const plugs: number[] = [], one = Array<number>(pos.length / 3).fill(-1); // the side a point lies on, 2 for both
  for (let i = 0; i < idx.length; i++) { const v = idx[i]!, s = chosen[Math.floor(i / 3)]!; one[v] = one[v] === -1 || one[v] === s ? s : 2; }
  let near: Int32Array, first: Int32Array, next: Int32Array;
  const link = () => {
    near = neighboursOf(Uint32Array.from(idx), pos.length / 3);
    first = new Int32Array(pos.length / 3).fill(-1); next = new Int32Array(idx.length);
    for (let i = 0; i < idx.length; i++) { next[i] = first[idx[i]!]!; first[idx[i]!] = i; }
  };
  link();
  const corners = (v: number) => { const list: number[] = []; for (let i = first[v]!; i >= 0; i = next[i]!) list.push(i); return list; };
  const middleOf = (ring: number[]) => scale(ring.reduce<Vec3>((s, v) => plus(s, at(pos, v)), [0, 0, 0]), 1 / ring.length), span = (a: number, b: number) => length(sub(at(pos, a), at(pos, b)));

  /** The corners where a step along the ring begins on its left, and those of the same steps back on its right. */
  const steps = (ring: number[]) => {
    const left = ring.map((a, k) => corners(a).find(i => idx[after(i)] === ring[(k + 1) % ring.length])!);
    return [left, left.map(i => { const t = 3 * near[i]!; return t + [0, 1, 2].find(k => idx[t + k] === idx[after(i)] && idx[after(t + k)] === idx[i])!; })] as const;
  };
  /** Whether the skin on both sides of the ring is the same skin, and the ring lies round air rather than round material. */
  const tunnel = (ring: number[]) => {
    const [left, right] = steps(ring), walls = new Set([...left, ...right]), mid = middleOf(ring);
    if ([...walls].reduce((s, i) => s + dot(normal(...(at(idx, Math.floor(i / 3)).map(v => at(pos, v)) as [Vec3, Vec3, Vec3])), sub(mid, at(pos, idx[i]!))), 0) <= 0) return false;
    const skins = [left, right].map(side => new Set([Math.floor(side[0]! / 3)])), lists = skins.map(s => s.values());
    for (let k = 0; k < poreFaces; k++) for (const [s, list] of lists.entries()) {
      const t = list.next();
      if (t.done) return false;
      for (let i = 3 * t.value; i < 3 * t.value + 3; i++) if (!walls.has(i)) {
        if (skins[1 - s]!.has(near[i]!)) return true;
        skins[s]!.add(near[i]!);
      }
    }
    return false;
  };
  /** How far the tunnel goes on one side of the ring before it gets wider: what is taken out there, and the ring round the end. */
  const stretch = (ring: number[], begin: readonly number[], other: readonly number[]) => {
    const walls = new Set([...begin, ...other]), away = (t: number) => Math.max(...at(idx, t).map(v => Math.min(...ring.map(r => span(r, v))))), side = one[ring[0]!]!;
    let best: { out: Set<number>; ring: number[] } | undefined;
    for (let reach = STEP * poreMm, last = 0; reach <= last + poreMm; reach += STEP * poreMm) {
      const out = new Set(begin.map(i => Math.floor(i / 3))), rim = new Map<number, number>();
      for (const t of out) for (let i = 3 * t; i < 3 * t + 3; i++) if (!walls.has(i) && away(near[i]!) <= reach) out.add(near[i]!);
      if (out.size > poreFaces) break;
      let good = true, count = 0;
      for (const t of out) for (let i = 3 * t; i < 3 * t + 3; i++) if (!walls.has(i) && !out.has(near[i]!)) { count++; rim.set(idx[i]!, idx[after(i)]!); good &&= one[idx[i]!] === side && !ring.includes(idx[i]!); }
      if (!good || rim.size < 3 || rim.size < count) continue;
      const end = [rim.keys().next().value!];
      while (end.length <= count && rim.get(end.at(-1)!) !== end[0]) end.push(rim.get(end.at(-1)!)!);
      if (end.length === count && end.reduce((s, v, k) => s + span(v, end[(k + 1) % count]!), 0) <= poreMm) { best = { out, ring: end }; last = reach; }
    }
    return best;
  };
  /** The shortest ring through a point that goes round a tunnel. */
  const ringAt = (v: number): Ring | undefined => {
    const far = new Map([[v, 0]]), back = new Map<number, number>(), branch = new Map<number, number>(), done = new Set<number>();
    for (;;) {
      let a = -1, d = poreMm / 2;
      for (const [u, f] of far) if (!done.has(u) && f <= d) { a = u; d = f; }
      if (a < 0) break;
      done.add(a);
      for (const i of corners(a)) for (const b of [idx[after(i)]!, idx[after(after(i))]!]) {
        const f = d + span(a, b);
        if (one[b] === one[v] && f < (far.get(b) ?? Infinity)) { far.set(b, f); back.set(b, a); branch.set(b, a === v ? b : branch.get(a)!); }
      }
    }
    // A patch without a hole has no such ring.
    let ends = 0, thirds = 0;
    const found: { a: number; b: number; round: number }[] = [];
    for (const a of done) for (const i of corners(a)) {
      const b = idx[after(i)]!, c = idx[after(after(i))]!;
      if (done.has(b) && done.has(c)) thirds++;
      if (!done.has(b)) continue;
      ends++;
      const round = far.get(a)! + far.get(b)! + span(a, b);
      if (a < b && a !== v && b !== v && branch.get(a) !== branch.get(b) && round <= poreMm) found.push({ a, b, round });
    }
    if (done.size - ends / 2 + thirds / 3 === 1) return;
    const way = (a: number) => { const list = [a]; while (list.at(-1) !== v) list.push(back.get(list.at(-1)!)!); return list; };
    for (const { a, b, round } of found.sort((e, f) => e.round - f.round || e.a - f.a || e.b - f.b)) {
      const points = [...way(a).reverse(), ...way(b).slice(0, -1)];
      if (points.length > 2 && tunnel(points)) return { points, round };
    }
  };

  let seeds = new Set(one.flatMap((s, v) => (s === 0 || s === 1) && lines.nearest(...at(pos, v), wallMm) < wallMm ? [v] : []));
  for (;;) {
    const rings: Ring[] = [], again = new Set<number>();
    let count = 0;
    for (const v of seeds) { if (count++ % 100 === 0) tick(); const ring = first![v]! >= 0 && ringAt(v); if (ring) { rings.push(ring); again.add(v); } }
    if (!rings.length) break;
    const { points } = rings.reduce((a, b) => b.round < a.round ? b : a), [left, right] = steps(points), before = stretch(points, left, right), behind = stretch(points, right, left);
    const list = Array.from(idx), spots = Array.from(pos), out = new Set([...before?.out ?? [], ...behind?.out ?? []]), beside = Math.floor(left[0]! / 3), side = one[points[0]!]!, added: number[] = [];
    /** Closes the skin that is left at a ring; it goes the way the skin taken out went. */
    const cap = (ring: number[]) => {
      const m = spots.push(...middleOf(ring)) / 3 - 1;
      ring.forEach((v, k) => added.push(v, ring[(k + 1) % ring.length]!, m));
      one.push(side); plugs.push(...ring, m);
    };
    if (behind) cap(behind.ring);
    else cap(points); // the skin on its left goes this way, so the plug on the right does too
    if (before) cap(before.ring);
    else {
      const own = points.map((v, k) => {
        const w = spots.push(...at(pos, v)) / 3 - 1, stop = points[(k + points.length - 1) % points.length]!;
        one.push(side);
        for (let i = left[k]!; ;) { list[i] = w; const j = after(after(i)); if (idx[j] === stop) break; const t = 3 * near![j]!; i = t + [0, 1, 2].find(c => idx[t + c] === v)!; }
        return w;
      });
      cap(own.reverse());
    }
    from = [...from.filter((_, t) => !out.has(t)), ...Array<number>(added.length / 3).fill(from[beside]!)];
    caps += added.length / 3;
    idx = [...list.filter((_, i) => !out.has(Math.floor(i / 3))), ...added];
    pos = spots;
    link();
    seeds = again;
  }
  return caps ? { positions: Float32Array.from(pos), indices: Uint32Array.from(idx), from, caps, plugs } : undefined;
}
