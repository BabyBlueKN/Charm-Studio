/**
 * The same split on a model that was posed after it. The triangles are the same ones, at other places: what a step chose by triangles stays as it is, and a place
 * goes along with the triangle it lies on. A straight cut is laid again through the line it makes on the skin, so that it lies across the limb as before.
 */
import { TriTree, connect, outlines, spotOf, type Spot, type TriMesh } from '@charm-studio/mesh';
import type { Vec3 } from '@charm-studio/core';
import type { CutStep, Plane } from './recipe';

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], long = (v: Vec3): number => Math.hypot(...v);
const unit = (v: Vec3): Vec3 => { const l = long(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** The middle of a closed line, each piece as much as it is long, and its area as a vector: the way it faces. */
function facing(line: readonly Vec3[]): { middle: Vec3; area: Vec3 } {
  const middle: Vec3 = [0, 0, 0], area: Vec3 = [0, 0, 0], o = line[0]!;
  let all = 0;
  line.forEach((a, i) => {
    const b = line[(i + 1) % line.length]!, l = long(sub(b, a)), c = cross(sub(a, o), sub(b, o));
    all += l;
    for (let k = 0; k < 3; k++) { middle[k]! += (l * (a[k]! + b[k]!)) / 2; area[k]! += c[k]! / 2; }
  });
  return { middle: middle.map((v) => v / (all || 1)) as Vec3, area };
}

/** When an outline is still that of the limb: at most so many `times` as large or as small, its middle no further off than `away` of its width. Else planes that lean by `tilts` (degrees) in so many `ways`, and lie further along by `shifts` of its width, 0 first; none whose line is further off the old one than `off` of its width. */
export interface FollowSizes { times: number; away: number; tilts: readonly number[]; ways: number; shifts: readonly number[]; off: number }

/** The part that is cut, as it was then and as it is now: other parts are off it already. Both connected (`connect`). Missing: the whole figure. */
export interface Cutting { was?: TriMesh; now?: TriMesh }

/** From the model as it was split to the model as it is posed, both as they stand in the splitter and with the same triangles in the same order. */
export class Follow {
  private readonly tree: TriTree;
  private readonly was: TriMesh;
  /** The posed model with the points of `was`. */
  private readonly now: TriMesh;
  constructor(was: TriMesh, posed: TriMesh, private readonly sizes: FollowSizes) {
    if (was.indices.length !== posed.indices.length) throw new Error('These two do not have the same triangles.');
    const { positions, indices, source } = connect(was), to = new Float32Array(positions.length);
    for (let i = 0; i < indices.length; i++) { const q = 3 * posed.indices[3 * source[Math.floor(i / 3)]! + (i % 3)]!; to.set(posed.positions.subarray(q, q + 3), 3 * indices[i]!); }
    this.was = { positions, indices };
    this.now = { positions: to, indices };
    this.tree = new TriTree(positions, indices);
  }

  private corners({ positions: p, indices: x }: TriMesh, t: number): [Vec3, Vec3, Vec3] { return [0, 1, 2].map((k) => { const v = 3 * x[3 * t + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; }) as [Vec3, Vec3, Vec3]; }
  /** The three ways of a triangle: along its first side, across that, and out of it. */
  private frame(m: TriMesh, t: number): [Vec3, Vec3, Vec3] { const [a, b, c] = this.corners(m, t), u = unit(sub(b, a)), n = unit(cross(sub(b, a), sub(c, a))); return [u, cross(n, u), n]; }
  /** A way at a place turns as the skin there does. */
  turned(way: Vec3, at: Vec3): Vec3 {
    const t = this.tree.nearestTriangle(...at), a = this.frame(this.was, t), b = this.frame(this.now, t), s = a.map((e) => dot(e, way));
    return [0, 1, 2].map((k) => s[0]! * b[0][k]! + s[1]! * b[1][k]! + s[2]! * b[2][k]!) as Vec3;
  }
  place(q: Vec3): Vec3 {
    const t = this.tree.nearestTriangle(...q), [a, b, c] = this.corners(this.was, t), u = sub(b, a), v = sub(c, a), d = sub(q, a), n = cross(u, v), nn = dot(n, n);
    if (!(nn > 0)) return q.map((x, k) => x + this.corners(this.now, t)[0][k]! - a[k]!) as Vec3;
    const g = dot(cross(u, d), n) / nn, f = dot(cross(d, v), n) / nn, out = dot(d, n) / Math.sqrt(nn), [A, B, C] = this.corners(this.now, t), N = this.frame(this.now, t)[2];
    return [0, 1, 2].map((k) => A[k]! + f * (B[k]! - A[k]!) + g * (C[k]! - A[k]!) + out * N[k]!) as Vec3;
  }
  /**
   * A straight cut: each outline it goes through is carried over with the skin, and the plane is laid through them again. `offMm`: how far the line on the skin is off
   * that plane at most. Where that plane meets more than the limb, as the chin that came down over a neck, the nearest one is taken that goes round the limb alone. Nothing when there is none.
   */
  plane(plane: Plane, at: readonly Spot[] | null, { was = this.was, now = this.now }: Cutting = {}): { plane: Plane; at: Spot[] | null; offMm: number } | null {
    const all = (m: TriMesh, p: Plane) => outlines(m, p.normal, dot(p.normal, p.point)), here = all(was, plane), spots = here.map(spotOf), far = (a: Spot, b: Spot): number => long(sub(a.centre, b.centre)) + Math.abs(Math.sqrt(a.areaMm2) - Math.sqrt(b.areaMm2));
    const nearest = (q: Spot, of: readonly Spot[]): number => of.reduce((best, s, i) => (best < 0 || far(q, s) < far(q, of[best]!) ? i : best), -1);
    const own = at ? [...new Set(at.map((q) => nearest(q, spots)))] : here.map((_, i) => i);
    if (!own.length || own.includes(-1)) return null;
    const rims = own.map((i) => { const { face, rim } = here[i]!; return Array.from({ length: rim }, (_, v) => [face.positions[3 * v]!, face.positions[3 * v + 1]!, face.positions[3 * v + 2]!] as Vec3); }), moved = rims.map((r) => r.map((q) => this.place(q)));
    const area: Vec3 = [0, 0, 0], middle: Vec3 = [0, 0, 0];
    let weight = 0;
    moved.forEach((r, i) => {
      const a = facing(rims[i]!), b = facing(r), side = dot(a.area, plane.normal) < 0 ? -1 : 1, w = long(b.area);
      weight += w;
      for (let k = 0; k < 3; k++) { area[k]! += side * b.area[k]!; middle[k]! += w * b.middle[k]!; }
    });
    if (!(long(area) > 0) || !(weight > 0)) return null;
    const normal = unit(area), point = middle.map((v) => v / weight) as Vec3, like = moved.map((r): Spot => { const { middle: centre, area: a } = facing(r); return { centre, areaMm2: long(a), reachMm: 0 }; });
    /** The outlines of the limb on a plane, or nothing where it has none that are only that. */
    const own1 = (p: Plane): Spot[] | null => {
      const there = all(now, p).map(spotOf), found = like.map((q) => nearest(q, there)), same = found.every((i, k) => { const q = like[k]!, s = there[i]; return s && s.areaMm2 < this.sizes.times * q.areaMm2 && q.areaMm2 < this.sizes.times * s.areaMm2 && long(sub(s.centre, q.centre)) < this.sizes.away * Math.sqrt(q.areaMm2); });
      return same && new Set(found).size === found.length ? found.map((i) => there[i]!) : null;
    };
    const wide = Math.sqrt(Math.max(...like.map((q) => q.areaMm2))), side = unit(Math.abs(normal[0]) < 0.8 ? cross(normal, [1, 0, 0]) : cross(normal, [0, 1, 0])), up = cross(normal, side), { tilts, shifts, ways } = this.sizes;
    const offOf = (p: Plane): number => Math.max(...moved.flat().map((q) => Math.abs(dot(sub(q, p.point), p.normal))));
    for (const tilt of [0, ...tilts]) {
      let best: { plane: Plane; at: Spot[]; offMm: number } | null = null;
      for (let w = 0; w < (tilt ? ways : 1); w++) for (const shift of shifts) {
        const a = (2 * Math.PI * w) / ways, n = unit([0, 1, 2].map((k) => normal[k]! + Math.tan((tilt * Math.PI) / 180) * (Math.cos(a) * side[k]! + Math.sin(a) * up[k]!)) as Vec3), p = { normal: n, point: point.map((v, k) => v + shift * wide * normal[k]!) as Vec3 }, offMm = offOf(p);
        if (offMm > this.sizes.off * wide || (best && offMm >= best.offMm)) continue;
        const spots1 = own1(p);
        if (spots1) best = { plane: p, at: spots1, offMm };
        // Nearly always the first plane does, and the others need not be looked at.
        if (best && !tilt && !shift) return at ? best : { ...best, at: null };
      }
      if (best) return at ? best : { ...best, at: null };
    }
    return null;
  }

  /** One step on the posed model; `offMm` of a straight cut. What it made is left out: that is known once it is made again. Nothing when it cannot go along. */
  step(step: CutStep, cutting?: Cutting): { step: CutStep; offMm: number } | null {
    const { made: _, ...s } = step, line = (l: readonly (readonly number[])[]): Vec3[] => l.map((q) => this.place(q as Vec3)), mid = (l: readonly (readonly number[])[]): Vec3 => l[0] as Vec3, as = (x: unknown): { step: CutStep; offMm: number } => ({ step: x as CutStep, offMm: 0 });
    if ('plane' in s) {
      const r = this.plane(s.plane, s.at, cutting);
      return r && { step: { ...s, plane: r.plane, at: r.at, ...(s.bend && { bend: { line: line(s.bend.line) } }) } as CutStep, offMm: r.offMm };
    }
    if ('object' in s) {
      // A claw that stands on a shelf, or an area that ends at a plane, was fitted to the way it stood.
      if (s.stand || s.end) return null;
      return as({ ...s, ...(s.line && { line: s.line.map((l) => ({ ...l, points: line(l.points) })) }) });
    }
    if ('seam' in s) return as({ ...s, seam: { ...s.seam, dots: line(s.seam.dots) } });
    if ('loop' in s) return s.loop.footStop ? null : as({ ...s, loop: { ...s.loop, points: line(s.loop.points), way: this.turned(s.loop.way, mid(s.loop.points)), ...(s.loop.foot && { foot: line(s.loop.foot) }) } });
    if ('band' in s) return as({ ...s, band: { points: line(s.band.points), way: this.turned(s.band.way, mid(s.band.points)) } });
    if ('outline' in s) return as({ ...s, outline: { ...s.outline, line: line(s.outline.line), ...(s.outline.way && { way: this.turned(s.outline.way, mid(s.outline.line)) }) } });
    if ('taper' in s) return as({ ...s, taper: { ...s.taper, line: line(s.taper.line), way: this.turned(s.taper.way, mid(s.taper.line)) } });
    if ('divide' in s) return as({ ...s, divide: { ...s.divide, line: line(s.divide.line), along: this.turned(s.divide.along, mid(s.divide.line)) } });
    return 'drop' in s || 'base' in s || 'smooth' in s ? as(s) : null;
  }
}
