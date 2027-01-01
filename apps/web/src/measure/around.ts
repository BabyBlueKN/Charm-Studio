import { Vector3 } from 'three';
import type { Vec3 } from '@charm-studio/core';
import type { Surface } from './surface';

/** A ring straight round an arm, a leg or a braid. `narrow` and `wide`: how thick it is there, the thinnest way and square to that; `a` and `b`: the thin way across. */
export interface Ring { id: string; ring: Vec3[]; narrow: number; wide: number; a: Vec3; b: Vec3 }
/** Nearly as thick both ways: one number says it. */
const ROUND = 1.1;
export const roundRing = (r: Pick<Ring, 'narrow' | 'wide'>): boolean => r.wide < ROUND * r.narrow;

/** The planes tried first, turned about the way straight in. */
const TURNS = 12;
/** How often the plane is set straight across the limb that its ring shows, and how much longer that ring may be than the first. */
const TIMES = 4, LONGER = 1.3;

/** Which triangle lies across each edge, by the place of the corners: a file may have every corner several times. */
interface Web { corners: Uint32Array; at: Float64Array; across: Int32Array }
const webs = new WeakMap<Surface, Web>();
/** Made once for a part, before its first ring: that takes seconds on one of a million triangles. */
export function webOf(s: Surface): Web {
  const known = webs.get(s);
  if (known) return known;
  const { positions, indices } = s.source, ids = new Map<string, number>(), at: number[] = [], own = new Uint32Array(positions.length / 3);
  for (let i = 0; i < own.length; i++) {
    const x = positions[3 * i]!, y = positions[3 * i + 1]!, z = positions[3 * i + 2]!, key = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, (id = at.length / 3)); at.push(x, y, z); }
    own[i] = id;
  }
  const corners = Uint32Array.from(indices, (i) => own[i]!), across = new Int32Array(corners.length).fill(-1), open = new Map<number, number>(), size = at.length / 3;
  for (let e = 0; e < corners.length; e++) {
    const a = corners[e]!, b = corners[e % 3 === 2 ? e - 2 : e + 1]!, key = Math.min(a, b) * size + Math.max(a, b), other = open.get(key);
    if (other === undefined) { open.set(key, e); continue; }
    across[e] = other; across[other] = e;
    open.delete(key);
  }
  const web = { corners, at: Float64Array.from(at), across };
  webs.set(s, web);
  return web;
}

/** The closed line in which the plane through `p` cuts the skin, from triangle `t` on, with the way out of the skin at each step; null where it does not close. */
function loopOf({ corners, at, across }: Web, t: number, p: Vector3, m: Vector3, longest = Infinity): { points: Vector3[]; ways: Vector3[]; long: number } | null {
  const off = (c: number): number => (at[3 * c]! - p.x) * m.x + (at[3 * c + 1]! - p.y) * m.y + (at[3 * c + 2]! - p.z) * m.z;
  /** Where the plane crosses an edge, always counted the same way, whichever triangle asks. */
  const cross = (e: number): Vector3 | null => {
    const one = corners[e]!, two = corners[e % 3 === 2 ? e - 2 : e + 1]!, a = Math.min(one, two), b = Math.max(one, two), da = off(a), db = off(b);
    if (da >= 0 === db >= 0) return null;
    const k = da / (da - db);
    return new Vector3(at[3 * a]! + k * (at[3 * b]! - at[3 * a]!), at[3 * a + 1]! + k * (at[3 * b + 1]! - at[3 * a + 1]!), at[3 * a + 2]! + k * (at[3 * b + 2]! - at[3 * a + 2]!));
  };
  const corner = (e: number): Vector3 => new Vector3().fromArray(at, 3 * corners[e]!);
  let e = [3 * t, 3 * t + 1, 3 * t + 2].find((k) => cross(k)) ?? -1, long = 0;
  if (e < 0) return null;
  const points = [cross(e)!], ways: Vector3[] = [], start = e;
  for (let n = 0; n < corners.length; n++) {
    const f = e - (e % 3), out = [f, f + 1, f + 2].find((k) => k !== e && cross(k));
    if (out === undefined) return null;
    const q = cross(out)!, a = corner(f), way = corner(f + 1).sub(a).cross(corner(f + 2).sub(a));
    long += q.distanceTo(points.at(-1)!);
    if (long > longest) return null;
    ways.push(way.lengthSq() > 0 ? way.normalize() : way);
    e = across[out]!;
    if (e < 0) return null;
    if (e === start) return { points, ways, long };
    points.push(q);
  }
  return null;
}

/** The way that a limb goes on, by its ring: all its sides lean alike to it, those of a cone too. The least of the spread of `ways`, found from `m` on. */
function along({ points, ways }: { points: Vector3[]; ways: Vector3[] }, m: Vector3): Vector3 {
  const weights = ways.map((_, i) => points[i]!.distanceTo(points[(i + 1) % points.length]!)), sum = weights.reduce((a, b) => a + b, 0) || 1, mean = new Vector3();
  ways.forEach((w, i) => mean.addScaledVector(w, weights[i]! / sum));
  const spread = (v: Vector3): Vector3 => { const r = new Vector3(); ways.forEach((w, i) => { const d = w.clone().sub(mean); r.addScaledVector(d, (d.dot(v) * weights[i]!) / sum); }); return r; };
  const all = ways.reduce((a, w, i) => a + (w.distanceToSquared(mean) * weights[i]!) / sum, 0), v = m.clone();
  for (let k = 0; k < 40; k++) v.multiplyScalar(all).sub(spread(v)).normalize();
  return v.lengthSq() > 0.5 ? v : m;
}

/** The ring round what lies under a point of the skin: the shortest way round first, then straight across the limb. Null where the part is not closed. */
export function around(s: Surface, point: Vec3): Ring | null {
  const web = webOf(s), hit = s.tree.closestPointToPoint(new Vector3(...point));
  if (!hit) return null;
  const t = hit.faceIndex, p = hit.point.clone(), corner = (k: number): Vector3 => new Vector3().fromArray(web.at, 3 * web.corners[3 * t + k]!), a = corner(0), n = corner(1).sub(a).cross(corner(2).sub(a)).normalize();
  if (!(n.lengthSq() > 0.5)) return null;
  // A little into the triangle, so that no plane goes just past its corner.
  p.lerp(corner(0).add(corner(1)).add(corner(2)).divideScalar(3), 1e-3);
  const u = new Vector3(Math.abs(n.x) < 0.7 ? 1 : 0, Math.abs(n.x) < 0.7 ? 0 : 1, 0).cross(n).normalize(), v = n.clone().cross(u);
  let m = u, best: ReturnType<typeof loopOf> = null;
  for (let k = 0; k < TURNS; k++) {
    const way = u.clone().multiplyScalar(Math.cos((Math.PI * k) / TURNS)).addScaledVector(v, Math.sin((Math.PI * k) / TURNS)), loop = loopOf(web, t, p, way, best?.long);
    if (loop) { best = loop; m = way; }
  }
  if (!best) return null;
  const longest = LONGER * best.long;
  for (let k = 0; k < TIMES; k++) {
    const way = along(best, m), loop = loopOf(web, t, p, way, longest);
    if (!loop) break;
    const same = Math.abs(way.dot(m)) > 0.99999;
    best = loop; m = way;
    if (same) break;
  }
  const x = best.points[0]!.clone().sub(p).projectOnPlane(m);
  if (x.lengthSq() < 1e-12) x.copy(u).projectOnPlane(m);
  x.normalize();
  const y = m.clone().cross(x), flat = best.points.map((q) => { const d = q.clone().sub(p); return [d.dot(x), d.dot(y)] as const; });
  let narrow = Infinity, turn = 0;
  const across = (w: number): [number, number] => { let lo = Infinity, hi = -Infinity; for (const [i, j] of flat) { const d = i * Math.cos(w) + j * Math.sin(w); lo = Math.min(lo, d); hi = Math.max(hi, d); } return [lo, hi]; };
  for (let k = 0; k < 90; k++) { const w = (Math.PI * k) / 90, [lo, hi] = across(w); if (hi - lo < narrow) { narrow = hi - lo; turn = w; } }
  if (!(narrow > 0)) return null;
  // The line across is drawn through the middle of the ring.
  const [lo, hi] = across(turn), [low, high] = across(turn + Math.PI / 2), way = x.clone().multiplyScalar(Math.cos(turn)).addScaledVector(y, Math.sin(turn)), side = m.clone().cross(way);
  const end = (d: number): Vec3 => p.clone().addScaledVector(way, d).addScaledVector(side, (low + high) / 2).toArray(), wide = high - low;
  return { id: s.source.id, ring: [...best.points, best.points[0]!].map((q) => q.toArray()), narrow, wide, a: end(lo), b: end(hi) };
}
