/**
 * One stroke of a knife across a limb: the whole closed line round it, of a cut straight in the way it is looked at. Where a groove or a border
 * of two colours goes round the limb near there, the cut is moved, turned and tilted to lie along it: the hand sees only the front of the line,
 * and a limb seldom stands square to the eye.
 */
import earcut from 'earcut';
import { thinnest } from './limbs';
import { outlines } from './outline';
import { hitOn, planeOf, type SeamSkin } from './seam';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface KnifeSizes {
  /** The stroke may end this far inside what it goes across, as a share of its width, on either side. */
  shortShare: number;
  /** A groove is looked for no further from the stroke than this, mm, and than this share of the width of the limb. */
  asideMm: number; asideShare: number;
  /** ...with the cut turned on the screen by up to this, degrees, and tilted away from the eye by up to this. */
  turnDeg: number; tiltDeg: number;
  /** How many steps to either side, and how often it is looked again from the best, each time half as far apart. */
  steps: number; rounds: number;
  /** Only a line between this share of the length of the one that was drawn, and as many times longer, is still the one round the same limb. */
  sameLength: number;
  /** The cut moves only where at least this share of its line then lies on an edge, and this much more than before. */
  leastShare: number; moreShare: number;
  /** What a whole `asideMm`, `turnDeg` or `tiltDeg` away from the stroke costs, in shares of the line. */
  awayCost: number;
  /** Places looked at along a line. */
  places: number;
}
export interface KnifeLine {
  /** The closed line round the limb, and the plane it lies in. */
  points: Vec3[]; normal: Vec3;
  /** The share of it that lies on an edge, 0 to 1, and how far the cut was moved for that, mm. */
  onEdge: number; movedMm: number;
  /** So many other places were crossed whole by the stroke: two legs side by side. */
  others: number;
}

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): Vec3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: readonly number[]): Vec3 => { const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1; return [a[0]! / l, a[1]! / l, a[2]! / l]; };
const plus = (a: readonly number[], f: number, b: readonly number[]): Vec3 => [a[0]! + f * b[0]!, a[1]! + f * b[1]!, a[2]! + f * b[2]!];
/** `v` turned about the axis `k` (length 1). */
const turned = (v: Vec3, k: Vec3, deg: number): Vec3 => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), x = cross(k, v), d = dot(k, v) * (1 - c); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
const lengthOf = (ring: readonly Vec3[]): number => ring.reduce((l, q, i) => { const r = ring[(i + 1) % ring.length]!; return l + Math.hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]); }, 0);
/** `on`: the triangle each step of the line goes over, from that point to the next. */
interface Ring { points: Vec3[]; on: number[] }
/** How much of a line lies on triangles for which this is so. */
function shareOf({ points, on }: Ring, edged: (t: number) => boolean): number {
  let all = 0, its = 0;
  points.forEach((q, i) => { const r = points[(i + 1) % points.length]!, l = Math.hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]); all += l; if (edged(on[i]!)) its += l; });
  return all ? its / all : 0;
}

/**
 * `mesh`: the part, closed and connected; `skin`: the same for drawing lines. `eye`: where the view is from, `ways`: from there through each
 * point of the stroke, both in the place of the part. `edge`: whether a place on the skin lies on a groove or a border of colours; null: the
 * cut stays where it was drawn.
 */
export function knifeLine(mesh: TriMesh, skin: SeamSkin, eye: Vec3, ways: readonly Vec3[], sizes: KnifeSizes, edge: ((q: Vec3) => boolean) | null): KnifeLine {
  const S = sizes, to = ways.map(unit), sums = [0, 0, 0, 0, 0, 0];
  for (const [x, y, z] of to) [x * x, x * y, x * z, y * y, y * z, z * z].forEach((v, i) => { sums[i]! += v; });
  const first = to[0], last = to.at(-1);
  if (!first || !last || Math.hypot(...cross(first, last)) < 1e-4) throw new MeshError('bad-pick', 'That was too short. Draw all the way across.');
  // A hand does not draw quite straight: the plane that the whole stroke lies nearest to.
  const normal = thinnest(sums), ahead = unit(plus(first, 1, last)), along = unit(plus(last, -1, first)), side = unit(plus(along, -dot(along, normal), normal));
  const deep = unit(cross(side, normal)), into = dot(deep, ahead) < 0 ? (deep.map((v) => -v) as Vec3) : deep;
  /** How far to the side a place is seen, along the stroke. */
  const seen = (q: readonly number[]): number => { const w = plus(q, -1, eye), f = dot(w, into); return f > 0 ? dot(w, side) / f : Infinity; };
  const across = to.map((w) => dot(w, side) / dot(w, into)), from = Math.min(...across), until = Math.max(...across);
  const rings = (n: Vec3, at: Vec3): Vec3[][] => outlines(mesh, n, dot(n, at)).map((o) => Array.from({ length: o.rim }, (_, i) => [0, 1, 2].map((k) => o.face.positions[3 * i + k]!) as Vec3));
  const ends = (ring: readonly Vec3[]): [number, number] => { let lo = Infinity, hi = -Infinity; for (const q of ring) { const v = seen(q); lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; };
  // What is seen first under the stroke, place by place.
  const hits = Array.from({ length: S.places }, (_, i) => hitOn(skin.tree, eye, unit(plus(into, from + ((i + 0.5) * (until - from)) / S.places, side)), true)).filter((q) => q !== null);
  if (!hits.length) throw new MeshError('bad-pick', 'That line missed the model. Draw it across the part that should come off.');
  const all = rings(normal, eye).map((ring) => { const [lo, hi] = ends(ring), slack = S.shortShare * (hi - lo); return { ring, lo, hi, whole: lo >= from - slack && hi <= until + slack, hits: 0 }; });
  for (const q of hits) {
    let least = Infinity, its: typeof all[number] | null = null;
    for (const r of all) for (let i = 0; i < r.ring.length; i++) { const d = offLeg(q, r.ring[i]!, r.ring[(i + 1) % r.ring.length]!); if (d < least) [least, its] = [d, r]; }
    if (its) its.hits++;
  }
  const crossed = all.filter((r) => r.whole && r.hits).sort((a, b) => b.hits - a.hits || b.hi - b.lo - (a.hi - a.lo)), its = crossed[0];
  if (!its) throw new MeshError('bad-pick', 'Draw all the way across: begin beside the part that should come off, and end beside it on the other side.');
  const middle = (its.lo + its.hi) / 2, pivot = hitOn(skin.tree, eye, unit(plus(into, middle, side)), true) ?? hits[hits.length >> 1]!, wide = (its.hi - its.lo) * dot(plus(pivot, -1, eye), into);
  const none = { points: its.ring, normal, movedMm: 0, others: crossed.length - 1 };
  if (!edge) return { ...none, onEdge: 0 };
  // The same limb, a little beside: the ring that is still crossed about where the stroke was, and is not suddenly all of the body.
  const aside = Math.min(S.asideMm, S.asideShare * wide), most = [aside, S.turnDeg, S.tiltDeg] as const;
  const planeAt = ([, turn, tilt]: readonly number[]): Vec3 => turned(turned(normal, into, turn!), side, tilt!);
  // Only the skin round the limb there is cut again and again, and only as far from the stroke as a cut can go: the rest of a large model costs most of the time and is never met.
  const far = Math.max(...its.ring.map((q) => Math.hypot(...plus(q, -1, pivot)))), near = around(mesh, pivot, 1.5 * far + aside, normal, aside, Math.sin((Math.hypot(S.turnDeg, S.tiltDeg) * Math.PI) / 180)), long = lengthOf(its.ring);
  /** Whether each of those triangles lies on an edge; asked once. */
  const onIt = new Int8Array(near.x.length / 3).fill(-1), edged = (t: number): boolean => {
    if (onIt[t]! < 0) onIt[t] = Number(edge([0, 1, 2].map((k) => (near.p[3 * near.x[3 * t]! + k]! + near.p[3 * near.x[3 * t + 1]! + k]! + near.p[3 * near.x[3 * t + 2]! + k]!) / 3) as Vec3));
    return onIt[t] === 1;
  };
  interface Look { at: Vec3; ring: Vec3[]; share: number; worth: number }
  const known = new Map<string, Look | null>();
  const look = (at: Vec3): Look | null => {
    const key = at.map((v) => v.toFixed(4)).join();
    if (!known.has(key)) {
      const n = planeAt(at), point = plus(pivot, at[0], normal), wide = its.hi - its.lo;
      let one: Ring | null = null, off = Infinity;
      for (const r of closedRings(near, n, dot(n, point))) {
        // About as long as the one that was drawn, and no wider: not a wrinkle beside it, and not suddenly all of the body.
        const l = lengthOf(r.points), [lo, hi] = ends(r.points);
        if (l < S.sameLength * long || l > long / S.sameLength || lo < its.lo - wide / 2 || hi > its.hi + wide / 2) continue;
        for (const q of r.points) { const d = Math.hypot(q[0] - point[0], q[1] - point[1], q[2] - point[2]); if (d < off) [off, one] = [d, r]; }
      }
      const share = one ? shareOf(one, edged) : 0;
      known.set(key, one && { at, ring: one.points, share, worth: share - S.awayCost * Math.hypot(...at.map((v, k) => v / (most[k]! || 1))) });
    }
    return known.get(key)!;
  };
  const start = look([0, 0, 0]);
  if (!start) return { ...none, onEdge: 0 };
  let best: Look = start;
  for (let round = 0, step = 1; round < S.rounds; round++, step /= 2) {
    const middleNow = best.at, grid = Array.from({ length: 2 * S.steps + 1 }, (_, i) => ((i - S.steps) / S.steps) * step);
    // All three together at first, as a slanted groove is met only by a cut that is both turned and moved.
    for (const a of grid) for (const b of grid) for (const c of grid) {
      const at = [a, b, c].map((v, k) => Math.max(-most[k]!, Math.min(most[k]!, middleNow[k]! + v * most[k]!))) as Vec3, r = look(at);
      if (r && r.worth > best.worth) best = r;
    }
  }
  if (best.share < S.leastShare || best.share < start.share + S.moreShare) return { ...none, onEdge: start.share };
  return { points: best.ring, normal: planeAt(best.at), onEdge: best.share, movedMm: Math.abs(best.at[0]), others: none.others };
}
/** A face over a closed line, about as it is cut, while the line is pulled: quick, and only to look at. */
export function lineFace(line: readonly Vec3[]): { positions: Float32Array; indices: Uint32Array } {
  if (line.length < 3) return { positions: new Float32Array(), indices: new Uint32Array() };
  const n = planeOf(line).plane.normal, u = unit(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(n, u);
  return { positions: Float32Array.from(line.flat()), indices: Uint32Array.from(earcut(line.flatMap((q) => [dot(q, u), dot(q, v)]))) };
}
/** How far a place lies from a stretch between two others. */
function offLeg(q: Vec3, a: Vec3, b: Vec3): number {
  const d = plus(b, -1, a), l = dot(d, d), f = l ? Math.max(0, Math.min(1, dot(plus(q, -1, a), d) / l)) : 0;
  return Math.hypot(...plus(q, -1, plus(a, f, d)));
}
interface Piece { p: Float64Array; x: Uint32Array }
/** The triangles of a part that come within `mm` of a place and as near to the plane there as a cut can get that is moved by `aside` and leans by up to `lean` (sine), as they are: with open edges where the rest was. */
function around({ positions: p, indices: x }: TriMesh, [cx, cy, cz]: Vec3, mm: number, n: Vec3, aside: number, lean: number): Piece {
  const count = p.length / 3, now = new Int32Array(count).fill(-1), sideOf = new Int8Array(count), points: number[] = [], out: number[] = [];
  // -1 and 1: too far to one side of the plane or to the other, 2: too far away, 0: near.
  for (let v = 0; v < count; v++) {
    const a = p[3 * v]! - cx, b = p[3 * v + 1]! - cy, c = p[3 * v + 2]! - cz, d = Math.hypot(a, b, c), h = a * n[0] + b * n[1] + c * n[2];
    sideOf[v] = d > mm ? 2 : Math.abs(h) > aside + lean * d ? Math.sign(h) : 0;
  }
  for (let t = 0; t < x.length; t += 3) {
    const a = sideOf[x[t]!]!, b = sideOf[x[t + 1]!]!, c = sideOf[x[t + 2]!]!;
    if (a && a === b && b === c) continue;
    for (let k = 0; k < 3; k++) {
      const v = x[t + k]!;
      if (now[v]! < 0) { now[v] = points.length / 3; points.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); }
      out.push(now[v]!);
    }
  }
  return { p: Float64Array.from(points), x: Uint32Array.from(out) };
}
/** The lines a plane makes on a piece of skin that come back to where they began, in order. One that runs out at an open edge is none. */
function closedRings({ p, x }: Piece, n: Vec3, offset: number): Ring[] {
  const count = p.length / 3, height = new Float64Array(count), next = new Map<number, [to: number, t: number]>(), name = (a: number, b: number): number => Math.min(a, b) * count + Math.max(a, b);
  for (let v = 0; v < count; v++) height[v] = n[0] * p[3 * v]! + n[1] * p[3 * v + 1]! + n[2] * p[3 * v + 2]! - offset;
  for (let t = 0; t < x.length; t += 3) {
    const a = x[t]!, b = x[t + 1]!, c = x[t + 2]!, ua = height[a]! >= 0, ub = height[b]! >= 0, uc = height[c]! >= 0;
    if (ua === ub && ub === uc) continue;
    const ab = name(a, b), bc = name(b, c), ca = name(c, a);
    next.set(ua && !ub ? ab : ub && !uc ? bc : ca, [!ua && ub ? ab : !ub && uc ? bc : ca, t / 3]);
  }
  const out: Ring[] = [];
  while (next.size) {
    const first = next.keys().next().value!, ring: Ring = { points: [], on: [] };
    for (let at = first; ; ) {
      const step = next.get(at);
      if (!step) break;
      next.delete(at);
      const i = Math.floor(at / count), j = at % count, s = height[i]! / (height[i]! - height[j]!);
      ring.points.push([p[3 * i]! + s * (p[3 * j]! - p[3 * i]!), p[3 * i + 1]! + s * (p[3 * j + 1]! - p[3 * i + 1]!), p[3 * i + 2]! + s * (p[3 * j + 2]! - p[3 * i + 2]!)]);
      ring.on.push(step[1]);
      if (step[0] === first) { if (ring.points.length > 2) out.push(ring); break; }
      at = step[0];
    }
  }
  return out;
}
