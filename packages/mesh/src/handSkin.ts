/**
 * Two hands that have grown together: where they are, and whose the skin is. One click where they meet is enough.
 *
 * Seen from the click the skin widens in rings. From some distance on there are two that go round and are alike: the two arms, and all within them is
 * hands. From both arms the skin is handed on, triangle by triangle, to whoever is nearer along it, and a crease that goes inwards counts as very
 * far: hands meet in one. Skin that lies flat across the place where both meet belongs to no hand: there they lay against something else.
 */
import { neighboursOf } from './regions';
import { alongSkin } from './rootJoint';
import { at, cross, dot, length, middle, normal, plus, scale, sub } from './vectors';
import type { TriMesh, Vec3 } from './types';

/** `partHandsDefaults` explains each. All lengths are shares of the width of the wrist. */
export interface HandSkinSizes {
  /** A ring counts as round when it is at most this much longer than a circle of its size. */
  ragged: number;
  /** One arm is at most this much wider than the other. */
  alike: number;
  /** Two wrists are at least so far from each other, in widths: nearer it is one arm, found twice. */
  apart: number;
  /** Two arms straight against each other go on for so many widths above the wrist: a hand does not. */
  goesOn: number;
  /** The hands reach at most this far beyond the rings. */
  handLong: number;
  /** The wrist is looked for this far up the arm. */
  wristWithin: number;
  /** So much of the arm above the wrist is looked at as well. */
  armLong: number;
  /** How much further the way over a crease is. */
  crease: number;
  /** Where the skin on both sides of the border, looked at this far from it, turns inwards by less than so many degrees, there is no crease. When that is longer than `flatLong`, all skin round it that faces the same way (its cosine) is nobody's. */
  beside: number;
  flatDeg: number;
  flatLong: number;
  flatTurn: number;
}
/** Where a hand begins. */
export interface Wrist {
  centre: Vec3;
  /** Up the arm. */
  up: Vec3;
  wide: number;
}
/** 1 and 2 the skin of the two hands with a piece of arm, 3 skin that is made anew, 0 all else. */
export type HandOf = Uint8Array;
export interface FoundHands {
  of: HandOf;
  wrists: [Wrist, Wrist];
  /** Whose skin was clicked: the hand on top, which can be saved. */
  good: 1 | 2;
}
export type HandsWhy = 'one' | 'none';

interface Arm { wrist: Wrist; /** Its skin round the wrist. */ arm: Set<number> }
export interface Ring { triangles: number[]; centre: Vec3; wide: number; way: Vec3; round: number }

/** The rings at a distance: each goes round once, closed. */
export function rings({ positions: p, indices: x }: TriMesh, near: Int32Array, mm: (v: number) => number, level: number, among: readonly number[]): Ring[] {
  const crosses = new Map<number, [Vec3, Vec3]>();
  for (const t of among) {
    const v = at(x, t), d = v.map(mm), e: Vec3[] = [];
    for (let k = 0; k < 3; k++) { const j = (k + 1) % 3; if (d[k]! > level === d[j]! > level || !Number.isFinite(d[k]! + d[j]!)) continue; const f = (level - d[k]!) / (d[j]! - d[k]!); e.push(plus(at(p, v[k]!), sub(at(p, v[j]!), at(p, v[k]!)), f)); }
    // In order, so that the areas below add up: the far side on the left.
    if (e.length === 2) { const [a, b] = e as [Vec3, Vec3], n = normal(at(p, v[0]), at(p, v[1]), at(p, v[2])), far = d.findIndex((q) => q > level); crosses.set(t, dot(cross(n, sub(b, a)), sub(at(p, v[far]!), a)) > 0 ? [a, b] : [b, a]); }
  }
  const seen = new Set<number>(), out: Ring[] = [];
  for (const first of crosses.keys()) if (!seen.has(first)) {
    const triangles = [first];
    seen.add(first);
    for (let i = 0; i < triangles.length; i++) for (let k = 0; k < 3; k++) { const u = near[3 * triangles[i]! + k]!; if (crosses.has(u) && !seen.has(u)) { seen.add(u); triangles.push(u); } }
    let long = 0, centre: Vec3 = [0, 0, 0], way: Vec3 = [0, 0, 0];
    for (const t of triangles) { const [a, b] = crosses.get(t)!, l = length(sub(b, a)); long += l; centre = plus(centre, plus(a, b), l / 2); }
    centre = scale(centre, 1 / (long || 1));
    for (const t of triangles) { const [a, b] = crosses.get(t)!; way = plus(way, cross(sub(a, centre), sub(b, centre)), 0.5); }
    const area = length(way);
    if (area > 0) out.push({ triangles, centre, wide: 2 * Math.sqrt(area / Math.PI), way: scale(way, 1 / area), round: long / (2 * Math.sqrt(Math.PI * area)) });
  }
  return out;
}

/** What hangs together with `from` without going over `cut`. */
function flood(near: Int32Array, from: number, cut: ReadonlySet<number>, may: (t: number) => boolean): Set<number> {
  const out = new Set([from]);
  for (const t of out) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && !cut.has(u) && may(u)) out.add(u); }
  return out;
}

/** Outwards from a place on the hands: both arms, or other places to look from. */
function search(mesh: TriMesh, near: Int32Array, click: number, sizes: HandSkinSizes): { arms: [Arm, Arm] } | { again: number[] } {
  const { positions: p, indices: x } = mesh, from = middle(...(at(x, click).map((v) => at(p, v)) as [Vec3, Vec3, Vec3]));
  const mm = alongSkin(mesh, near, [click], new Map(at(x, click).map((v) => [v, length(sub(at(p, v), from))])), Infinity), far = (v: number): number => mm.get(v) ?? Infinity;
  const all = [...flood(near, click, new Set(), () => true)], least = (t: number): number => Math.min(...at(x, t).map(far)), most = (t: number): number => Math.max(...at(x, t).map(far)), end = all.reduce((m, t) => Math.max(m, most(t)), 0), LEVELS = 240, step = end / LEVELS;
  // The triangles each ring can go through.
  const rows = Array.from({ length: LEVELS + 1 }, () => [] as number[]);
  for (const t of all) for (let i = Math.ceil(least(t) / step); i < most(t) / step; i++) rows[i]!.push(t);
  const ringsOf = new Map<number, Ring[]>(), ringsAt = (i: number): Ring[] => { let r = ringsOf.get(i); if (!r) ringsOf.set(i, (r = rings(mesh, near, far, i * step, rows[i]!).filter((q) => q.round < sizes.ragged))); return r; };
  const centres = new Map<number, Vec3>(), centreOf = (t: number): Vec3 => { let c = centres.get(t); if (!c) centres.set(t, (c = middle(...(at(x, t).map((v) => at(p, v)) as [Vec3, Vec3, Vec3])))); return c; };
  /** The skin round a ring, along the arm from `low` to `high`. */
  const armOf = (ring: Ring, w: Wrist, low: number, high: number): Set<number> => {
    const up = (t: number): number => dot(sub(centreOf(t), w.centre), w.up) / w.wide, out = new Set(ring.triangles);
    for (const t of out) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && up(u) > low && up(u) < high && length(sub(centreOf(u), w.centre)) < 2.5 * w.wide) out.add(u); }
    return out;
  };
  /** Up the arm from a ring, over the rings that follow. */
  const wristOf = (ring: Ring, i: number): Arm | null => {
    let last = ring, j = i;
    while ((j + 1 - i) * step <= 1.5 * ring.wide && j + 1 < LEVELS) {
      const next = ringsAt(j + 1).filter((r) => length(sub(r.centre, last.centre)) < 0.5 * last.wide + 2 * step && r.wide < sizes.alike * last.wide).sort((a, b) => length(sub(a.centre, last.centre)) - length(sub(b.centre, last.centre)))[0];
      if (!next) break;
      last = next; j++;
    }
    const way = sub(last.centre, ring.centre);
    if (length(way) < 0.4 * ring.wide) return null;
    const wrist: Wrist = { centre: ring.centre, up: scale(way, 1 / length(way)), wide: ring.wide }, arm = armOf(ring, wrist, -1.2, 2.6);
    return straightened(cornersOf(mesh, arm), wrist, sizes) ? { wrist, arm } : null;
  };
  /** What lies between two arms, when that is no more than hands. */
  const between = (a: Arm, b: Arm): Set<number> | null => {
    const [one, two] = [a, b].map(({ wrist: w, arm }) => [...arm].filter((t) => { const h = dot(sub(centreOf(t), w.centre), w.up) / w.wide; return h > 0.1 && h < sizes.armLong; })) as [number[], number[]], cut = new Set([...one, ...two]), mid = scale(plus(a.wrist.centre, b.wrist.centre), 0.5), reach = sizes.handLong * Math.max(a.wrist.wide, b.wrist.wide) + length(sub(a.wrist.centre, mid));
    if (cut.has(click) || length(sub(a.wrist.centre, b.wrist.centre)) < sizes.apart * Math.min(a.wrist.wide, b.wrist.wide)) return null;
    const out = new Set([click]), ends = new Set<number>();
    for (const t of out) { if (length(sub(centreOf(t), mid)) > reach) return null; for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u < 0) continue; if (cut.has(u)) ends.add(u); else out.add(u); } }
    // The hands reach both. The same arm found twice, further up as well, is no pair.
    if (cut.size < one.length + two.length || [one, two].some((arm) => !arm.some((t) => ends.has(t)))) return null;
    // Straight against each other they can be the two ends of one arm. Fingers end soon, an arm goes on.
    const goesOn = ({ wrist: w }: Arm, arm: readonly number[]): boolean => { const all = new Set(arm); for (const t of all) { if (dot(sub(centreOf(t), w.centre), w.up) > sizes.goesOn * w.wide) return true; for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && !out.has(u)) all.add(u); } } return false; };
    return dot(a.wrist.up, b.wrist.up) > -0.7 || (goesOn(a, one) && goesOn(b, two)) ? out : null;
  };
  // Outwards from the click, arm by arm, until two of them have only hands between them.
  const arms_: Arm[] = [];
  let found: { arms: [Arm, Arm]; inside: Set<number> } | null = null;
  for (let i = 1; i < LEVELS && !found; i++) for (const ring of ringsAt(i)) {
    if (found || arms_.some(({ wrist: w }) => length(sub(ring.centre, w.centre)) < 2.2 * w.wide && dot(sub(ring.centre, w.centre), w.up) > -0.3 * w.wide)) continue;
    const arm = wristOf(ring, i);
    if (!arm || arms_.some(({ wrist: w }) => length(sub(arm.wrist.centre, w.centre)) < 0.7 * w.wide && dot(arm.wrist.up, w.up) > 0.7)) continue;
    for (const other of arms_) {
      if (Math.max(arm.wrist.wide, other.wrist.wide) > sizes.alike * Math.min(arm.wrist.wide, other.wrist.wide)) continue;
      const inside = between(other, arm);
      if (inside) { found = { arms: [other, arm], inside }; break; }
    }
    arms_.push(arm);
  }
  if (found) return { arms: found.arms };
  // Places round the click, as far from each other as they can be.
  const wide = arms_[0]?.wrist.wide ?? end / 12, some = all.filter((t) => most(t) < 1.2 * wide), others: Vec3[] = [from], again: number[] = [];
  while (again.length < 6 && some.length) { let best = 0, far_ = -1; for (const t of some) { const d = others.reduce((m, o) => Math.min(m, length(sub(centreOf(t), o))), Infinity); if (d > far_) { far_ = d; best = t; } } again.push(best); others.push(centreOf(best)); }
  return { again };
}

export function findHands(mesh: TriMesh, click: number, sizes: HandSkinSizes, near: Int32Array = neighboursOf(mesh.indices, mesh.positions.length / 3)): FoundHands | { why: HandsWhy } {
  const { positions: p, indices: x } = mesh, centreOf = (t: number): Vec3 => middle(...(at(x, t).map((v) => at(p, v)) as [Vec3, Vec3, Vec3]));
  let found = search(mesh, near, click, sizes);
  if ('again' in found) for (const t of found.again) { const next = search(mesh, near, t, sizes); if ('arms' in next) { found = next; break; } }
  if ('again' in found) return { why: 'one' };
  const both = found.arms;
  const wrists: [Wrist, Wrist] = [both[0].wrist, both[1].wrist];
  evenWrists(wrists, [cornersOf(mesh, both[0].arm), cornersOf(mesh, both[1].arm)]);
  // A piece of each arm, along the arm.
  const of = new Uint8Array(x.length / 3), arms = wrists.map((w, a) => new Set([...both[a]!.arm].filter((t) => { const h = dot(sub(centreOf(t), w.centre), w.up) / w.wide; return h > 0.1 && h < sizes.armLong; }))) as [Set<number>, Set<number>];
  const inside = flood(near, click, new Set([...arms[0], ...arms[1]]), (t) => wrists.every((w) => length(sub(centreOf(t), w.centre)) < (sizes.handLong + 2) * w.wide));
  if (!inside.size) return { why: 'none' };
  sortSkin(mesh, near, inside, arms, (wrists[0].wide + wrists[1].wide) / 2, sizes, of);
  // Beside the click, when that is nobody's.
  let good: 1 | 2 = 1;
  for (const t of flood(near, click, new Set(), () => true)) if (of[t] === 1 || of[t] === 2) { good = of[t] as 1 | 2; break; }
  return { of, good, wrists: wrists.map(({ centre, up, wide }) => ({ centre, up, wide })) as [Wrist, Wrist] };
}

/** The corners of some triangles in one row, nine numbers each. */
const cornersOf = ({ positions: p, indices: x }: TriMesh, some: ReadonlySet<number>): Float64Array => { const out = new Float64Array(9 * some.size); let o = 0; for (const t of some) for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) out[o++] = p[3 * x[3 * t + k]! + d]!; return out; };
/** The cut of a plane across an arm: its area and its middle; nothing where the arm is not whole. Asked for hundreds of times, so written out. */
function across(arm: Float64Array, on: Vec3, up: Vec3): { mm2: number; centre: Vec3 } | null {
  const [ox, oy, oz] = on, [ux, uy, uz] = up, d = [0, 0, 0], way: Vec3 = [0, 0, 0], sum: Vec3 = [0, 0, 0], open: Vec3 = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0];
  let long = 0;
  for (let o = 0; o < arm.length; o += 9) {
    for (let k = 0; k < 3; k++) d[k] = (arm[o + 3 * k]! - ox) * ux + (arm[o + 3 * k + 1]! - oy) * uy + (arm[o + 3 * k + 2]! - oz) * uz;
    const high = (d[0]! > 0 ? 1 : 0) + (d[1]! > 0 ? 1 : 0) + (d[2]! > 0 ? 1 : 0);
    if (high === 0 || high === 3) continue;
    // Always from the side that falls to the side that rises, so that the areas add up.
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3;
      if (d[k]! > 0 === d[j]! > 0) continue;
      const f = d[k]! / (d[k]! - d[j]!), to = d[k]! > 0 ? a : b;
      for (let e = 0; e < 3; e++) to[e] = arm[o + 3 * k + e]! + f * (arm[o + 3 * j + e]! - arm[o + 3 * k + e]!) - on[e]!;
    }
    const l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!);
    way[0] += (a[1]! * b[2]! - a[2]! * b[1]!) / 2; way[1] += (a[2]! * b[0]! - a[0]! * b[2]!) / 2; way[2] += (a[0]! * b[1]! - a[1]! * b[0]!) / 2;
    for (let e = 0; e < 3; e++) { sum[e]! += ((a[e]! + b[e]!) * l) / 2; open[e]! += b[e]! - a[e]!; }
    long += l;
  }
  // Only when it goes all the way round.
  return long && length(open) < 0.03 * long ? { mm2: Math.abs(dot(way, up)), centre: plus(on, sum, 1 / long) } : null;
}
/** A ring lies aslant, as the click saw it. The wrist is the narrowest straight cut near it. False when it is no arm: a cut is not whole, or the arm does not go on as wide. */
function straightened(arm: Float64Array, w: Wrist, sizes: HandSkinSizes): boolean {
  const cut = (h: number): ReturnType<typeof across> => across(arm, plus(w.centre, w.up, h * w.wide), w.up);
  for (let go = 0, steady = false; !steady; go++) {
    const [low, high] = [0.35, 1.25].map(cut);
    if (go > 12 || !low || !high || Math.max(low.mm2, high.mm2) > 2.2 * Math.min(low.mm2, high.mm2)) return false;
    const way = sub(high.centre, low.centre), up = scale(way, 1 / length(way));
    if (dot(up, w.up) < 0.7) return false;
    steady = dot(up, w.up) > 0.9998;
    w.centre = plus(low.centre, up, -0.35 * w.wide);
    w.up = up;
  }
  let best = 0, least = Infinity;
  for (let h = 1; h > -sizes.wristWithin; h -= 0.05) { const c = cut(h); if (!c || c.mm2 > 1.5 * least) break; if (c.mm2 < least) { least = c.mm2; best = h; } }
  const at_ = cut(best);
  if (!at_) return false;
  w.centre = at_.centre;
  w.wide = 2 * Math.sqrt(at_.mm2 / Math.PI);
  return true;
}
/** The one that sits lower goes up to where both arms are equally thick: a hand put there makes both arms equally long. */
function evenWrists(wrists: [Wrist, Wrist], arms: readonly [Float64Array, Float64Array]): void {
  const wide = Math.min(wrists[0].wide, wrists[1].wide), HEIGHTS = 24, step = wide / 16, thick = wrists.map((w, a) => Array.from({ length: HEIGHTS + 1 }, (_, i) => across(arms[a]!, plus(w.centre, w.up, (i + 3) * step), w.up)?.mm2 ?? 0));
  let best = 0, least = Infinity;
  for (let by = -12; by <= 12; by++) {
    let sum = 0, count = 0;
    for (let i = Math.max(0, -by); i + Math.max(0, by) <= HEIGHTS; i++) { if (!thick[0]![i + by] || !thick[1]![i]) continue; sum += (thick[0]![i + by]! - thick[1]![i]!) ** 2; count++; }
    if (count >= 6 && sum / count < least) { least = sum / count; best = by; }
  }
  const lower = wrists[best > 0 ? 0 : 1];
  lower.centre = plus(lower.centre, lower.up, Math.abs(best) * step);
  const here = across(arms[best > 0 ? 0 : 1], lower.centre, lower.up);
  if (here) { lower.centre = here.centre; lower.wide = 2 * Math.sqrt(here.mm2 / Math.PI); }
}

function sortSkin({ positions: p, indices: x }: TriMesh, near: Int32Array, inside: ReadonlySet<number>, arms: readonly [Set<number>, Set<number>], wide: number, sizes: HandSkinSizes, of: HandOf): void {
  const all = [...inside, ...arms[0], ...arms[1]], row = new Map(all.map((t, i) => [t, i])), n = all.length, mid: Vec3[] = [], by = new Float64Array(n);
  let out: Vec3[] = all.map((t, i) => { const c = at(x, t).map((v) => at(p, v)) as [Vec3, Vec3, Vec3], m = normal(...c); mid[i] = middle(...c); by[i] = length(m) / 2; return m; });
  const beside = Int32Array.from({ length: 3 * n }, (_, i) => row.get(near[3 * all[Math.floor(i / 3)]! + (i % 3)]!) ?? -1), one = (v: Vec3): Vec3 => scale(v, 1 / (length(v) || 1));
  out = out.map(one);
  // Evened a little, so that a crease counts and a rough triangle does not.
  for (let go = 0; go < 4; go++) out = out.map((v, i) => { let s = v; for (let k = 0; k < 3; k++) { const u = beside[3 * i + k]!; if (u >= 0) s = plus(s, out[u]!); } return one(s); });
  // How easily the skin is handed on over each side.
  const pass = new Float64Array(3 * n), sum = new Float64Array(n), held = new Int8Array(n);
  arms.forEach((arm, a) => { for (const t of arm) held[row.get(t)!] = a ? -1 : 1; });
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const u = beside[3 * i + k]!;
    if (u < 0) continue;
    const way = sub(mid[u]!, mid[i]!), l = length(way), inwards = Math.max(0, dot(way, sub(out[i]!, out[u]!)) / (l || 1)), side = length(sub(at(p, x[3 * all[i]! + k]!), at(p, x[3 * all[i]! + ((k + 1) % 3)]!)));
    sum[i]! += pass[3 * i + k] = Math.max(1e-6, side / wide) / (l / wide + sizes.crease * inwards * inwards + 1e-6);
  }
  const share = solveShares(beside, pass, sum, held);
  const whose = share.map((v) => (v > 0 ? 1 : 2));
  all.forEach((t, i) => { of[t] = whose[i]!; });
  // Where the two meet on flat skin there is no crease to part them: the whole flat piece is nobody's.
  const near_ = sizes.beside * wide, flat: number[] = [], cos = Math.sin((sizes.flatDeg * Math.PI) / 180);
  let facing: Vec3 = [0, 0, 0], long = 0;
  for (let i = 0; i < n; i++) if (whose[i] === 1) for (let k = 0; k < 3; k++) {
    const u = beside[3 * i + k]!;
    if (u < 0 || whose[u] !== 2) continue;
    const a = at(p, x[3 * all[i]! + k]!), b = at(p, x[3 * all[i]! + ((k + 1) % 3)]!), m = scale(plus(a, b), 0.5), sides = [1, 2].map(() => ({ n: [0, 0, 0] as Vec3, c: [0, 0, 0] as Vec3, by: 0 }));
    const seen = new Set([i, u]);
    for (const j of seen) {
      const d = length(sub(mid[j]!, m));
      if (d > near_ && j !== i && j !== u) continue;
      if (d > near_ / 2) { const s = sides[whose[j]! - 1]!; s.n = plus(s.n, out[j]!, by[j]!); s.c = plus(s.c, mid[j]!, by[j]!); s.by += by[j]!; }
      for (let e = 0; e < 3; e++) { const w = beside[3 * j + e]!; if (w >= 0) seen.add(w); }
    }
    const [one_, two] = sides as [(typeof sides)[0], (typeof sides)[0]];
    if (!one_.by || !two.by) continue;
    const way = one(sub(scale(two.c, 1 / two.by), scale(one_.c, 1 / one_.by))), inwards = dot(way, sub(one(one_.n), one(two.n)));
    if (inwards > cos || dot(one(one_.n), one(two.n)) < 0.5) continue;
    flat.push(i, u);
    facing = plus(facing, plus(one(one_.n), one(two.n)), length(sub(a, b)));
    long += length(sub(a, b));
  }
  if (long < sizes.flatLong * wide) return;
  facing = one(facing);
  const piece = new Set(flat.filter((i) => !held[i]));
  for (const i of piece) { if (dot(out[i]!, facing) < sizes.flatTurn) { piece.delete(i); continue; } for (let k = 0; k < 3; k++) { const u = beside[3 * i + k]!; if (u >= 0 && !held[u] && dot(out[u]!, facing) >= sizes.flatTurn) piece.add(u); } }
  for (const i of piece) of[all[i]!] = 3;
}

/** Each triangle gets the mean of those beside it, by how easily they hand on; those that are held stay at 1 or -1. */
function solveShares(beside: Int32Array, pass: Float64Array, sum: Float64Array, held: Int8Array): Float64Array {
  const n = held.length, x = Float64Array.from(held), left = new Float64Array(n), way = new Float64Array(n), made = new Float64Array(n);
  const times = (v: Float64Array, out: Float64Array): void => { for (let i = 0; i < n; i++) { let s = 0; if (!held[i]) { s = sum[i]! * v[i]!; for (let k = 0; k < 3; k++) { const u = beside[3 * i + k]!; if (u >= 0) s -= pass[3 * i + k]! * v[u]!; } } out[i] = s; } };
  times(x, made);
  let now = 0;
  for (let i = 0; i < n; i++) if (!held[i] && sum[i]) { left[i] = -made[i]!; way[i] = left[i]! / sum[i]!; now += left[i]! * way[i]!; }
  const first = now;
  for (let go = 0; go < 4000 && now > 1e-12 * first; go++) {
    times(way, made);
    let s = 0;
    for (let i = 0; i < n; i++) s += way[i]! * made[i]!;
    const far = now / s;
    let next = 0;
    for (let i = 0; i < n; i++) if (!held[i] && sum[i]) { x[i]! += far * way[i]!; left[i]! -= far * made[i]!; next += (left[i]! * left[i]!) / sum[i]!; }
    for (let i = 0; i < n; i++) if (!held[i] && sum[i]) way[i] = left[i]! / sum[i]! + (next / now) * way[i]!;
    now = next;
  }
  return x;
}
