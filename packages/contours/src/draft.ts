/**
 * Tapered walls with an optional root fillet, as exact planar facets (spec §8.2, GEOMETRY_SPECIFICATIONS §3.1–3.2).
 *
 * The top face is the artwork, unchanged. Going down, every boundary edge moves outward (away
 * from the material) by s(z), a profile made of a straight draft line (s = (H − z)·tan θ) and,
 * near the base, a circular root fillet tangent to both the wall and the base plane. Because each
 * edge moves parallel to itself, every wall facet is a planar trapezoid at exactly the draft angle.
 * Convex corners get round fans (arc tolerance from the caller); concave corners use the mitre
 * point, and boundary edges that a concave corner would swallow are collapsed (a pocket smaller
 * than the flare fills in below the top face, as it physically must).
 *
 * The outward flare is clamped locally to just under half the free space in front of each corner
 * (to other details and to the same detail across a slot), so the bases and fillets of separate
 * features never touch or bridge a gap. Where the clamp acts the wall becomes vertical; the result
 * reports where and by how much the draft was reduced.
 */
import type { Region, Ring, Vec2 } from './types';
import { evenFoot } from './evenFoot';

export interface DraftLevel {
  /** Height above the base plane (mm). */
  z: number;
  /** Outward offset at this height (mm). */
  s: number;
}

/** Profile from the top (z = H, s = 0) down to the base (z = 0). */
export function draftProfile(heightMm: number, draftDeg: number, filletMm: number, arcTolMm = 0.01): DraftLevel[] {
  const H = heightMm;
  const th = (draftDeg * Math.PI) / 180;
  const tan = Math.tan(th), sin = Math.sin(th), cos = Math.cos(th);
  const r = Math.max(0, Math.min(filletMm, H / (1 - sin) - 1e-6));
  const levels: DraftLevel[] = [{ z: H, s: 0 }];
  if (r <= 1e-6) {
    levels.push({ z: 0, s: H * tan });
    return levels;
  }
  // Fillet circle centre (sc, r): tangent to the plane z = 0 and to the wall line.
  const sc = (r + (H - r) * sin) / cos;
  const zt = r * (1 - sin);
  levels.push({ z: zt, s: (H - zt) * tan });
  // Arc from the wall tangent point (angle θ from horizontal-left... measured at the centre) down to the base.
  const a0 = Math.PI + th; // direction from centre to the wall tangent point: (−cos θ, −sin θ)
  const a1 = 1.5 * Math.PI; // straight down to the base tangent point
  const step = 2 * Math.acos(Math.max(-1, 1 - arcTolMm / r));
  const n = Math.max(1, Math.ceil((a1 - a0) / step));
  for (let k = 1; k <= n; k++) {
    const a = a0 + ((a1 - a0) * k) / n;
    levels.push({ z: k === n ? 0 : r + r * Math.sin(a), s: sc + r * Math.cos(a) });
  }
  return levels;
}

/**
 * Engraving (embossing pocket) profile, in the same form as `draftProfile`: z runs from the floor
 * (z = depth, s = 0: the floor is the artwork, exactly) to the stamp face (z = 0). The floor
 * fillet is tangent to the floor at the artwork line and curves up into the draft wall, so the
 * engraving narrows toward the bottom and the narrowest width is the artwork's own (spec §11).
 * Map z to the stamp as z_stamp = face − z.
 */
export function pocketProfile(depthMm: number, draftDeg: number, filletMm: number, arcTolMm = 0.01): DraftLevel[] {
  const D = depthMm;
  const th = (draftDeg * Math.PI) / 180;
  const tan = Math.tan(th), sin = Math.sin(th), cos = Math.cos(th);
  const r = Math.max(0, Math.min(filletMm, D / Math.max(1e-9, 1 - sin) - 1e-6));
  const levels: DraftLevel[] = [{ z: D, s: 0 }];
  if (r > 1e-6) {
    // Fillet centre on the artwork line, r above the floor; arc from the floor up to the wall.
    const end = Math.PI / 2 - th;
    const step = 2 * Math.acos(Math.max(-1, 1 - arcTolMm / r));
    const n = Math.max(1, Math.ceil(end / step));
    for (let k = 1; k <= n; k++) {
      const f = (end * k) / n;
      levels.push({ z: D - r * (1 - Math.cos(f)), s: r * Math.sin(f) });
    }
  }
  const zt = r * (1 - sin); // height of the wall tangent point above the floor
  const st = r * cos;
  if (D - zt > 1e-9) levels.push({ z: 0, s: st + (D - zt) * tan });
  else levels[levels.length - 1]!.z = 0;
  return levels;
}

/** A 3D planar polygon (counter-clockwise seen from outside the solid). */
export type Facet = [number, number, number][];

export interface DraftResult {
  /** Wall facets (top and bottom faces excluded). */
  walls: Facet[];
  /** The top face (the artwork), at z = H. */
  top: Region;
  /** The base outline at z = 0. */
  base: Region;
  /** Largest outward flare actually used, and the fraction of corners whose flare was clamped. */
  maxFlareMm: number;
  clampedFraction: number;
  /** Mean share of the full flare actually used: 1 = full draft and fillet all round. */
  draftScale: number;
  /** Crossing-repair rounds used (diagnostic; at most 40). */
  repairRounds: number;
  /**
   * Each flare point's clamped flare, in loop order, before smoothing (with whether it was
   * clamped). Only for a clamp against other details: a later draft of the same outline reuses the
   * points no changed neighbour can reach (see `DraftReuse`).
   */
  clamp?: { sMax: Float64Array; clamped: Uint8Array };
}

/**
 * A previous draft of the same outline, profile and margin, and the boxes of the neighbours that
 * changed since (old and new places). A point's clamp only looks at other details within
 * 2·reach + 2·margin of it, so a point farther than that from every changed box keeps its clamp:
 * the result is the same as drafting from scratch.
 */
export interface DraftReuse {
  clamp: { sMax: Float64Array; clamped: Uint8Array };
  /** That draft. Everything after the clamp uses only this outline, so equal clamps give it back. */
  result: DraftResult;
  changed: { min: Vec2; max: Vec2 }[];
}

interface RingPoint {
  /** Point at offset s: o + s·w, with s capped at sMax. `o` is always a vertex of the artwork. */
  o: Vec2;
  w: Vec2;
  sMax: number;
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];
const len = (a: Vec2) => Math.hypot(a[0], a[1]);
/** Outward normal of edge a→b: material is on the left (outer CCW, holes CW). */
const normal = (a: Vec2, b: Vec2): Vec2 => {
  const d = sub(b, a);
  const l = len(d) || 1;
  return [d[1] / l, -d[0] / l];
};

/** Segment index for ray casting and nearest-distance queries. */
class SegmentGrid {
  /** Cell (x, y) is keyed (x + 2^20) · 2^21 + (y + 2^20): exact in a double for |x|, |y| < 2^20 cells. */
  private cells = new Map<number, number[]>();
  /** Per-segment query stamp: a segment in several cells is visited once per query. */
  private seen: Uint32Array;
  private query = 0;
  private static key = (x: number, y: number) => (x + 1048576) * 2097152 + (y + 1048576);
  /** Start, way and squared length of every segment. */
  private flat: Float64Array;
  constructor(private segs: [Vec2, Vec2][], private cell: number, private owner: number[]) {
    this.seen = new Uint32Array(segs.length);
    this.flat = new Float64Array(5 * segs.length);
    segs.forEach(([p, q], i) => {
      const dx = q[0] - p[0], dy = q[1] - p[1];
      this.flat.set([p[0], p[1], dx, dy, dx * dx + dy * dy], 5 * i);
      const x0 = Math.floor(Math.min(p[0], q[0]) / cell), x1 = Math.floor(Math.max(p[0], q[0]) / cell);
      const y0 = Math.floor(Math.min(p[1], q[1]) / cell), y1 = Math.floor(Math.max(p[1], q[1]) / cell);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const k = SegmentGrid.key(x, y);
          let c = this.cells.get(k);
          if (!c) this.cells.set(k, (c = []));
          c.push(i);
        }
    });
  }
  private around(x0: number, y0: number, x1: number, y1: number, f: (i: number) => void): void {
    if (++this.query === 0xffffffff) {
      this.seen.fill(0);
      this.query = 1;
    }
    const q = this.query;
    for (let x = Math.floor(x0 / this.cell); x <= Math.floor(x1 / this.cell); x++)
      for (let y = Math.floor(y0 / this.cell); y <= Math.floor(y1 / this.cell); y++) {
        const c = this.cells.get(SegmentGrid.key(x, y));
        if (!c) continue;
        for (const i of c) {
          if (this.seen[i] === q) continue;
          this.seen[i] = q;
          f(i);
        }
      }
  }
  /** Distance along unit direction d from o to the first segment of `self` hit, up to maxT. */
  castOwn(o: Vec2, d: Vec2, maxT: number, self: number): number {
    const e = add(o, mul(d, maxT));
    let best = maxT;
    this.around(Math.min(o[0], e[0]), Math.min(o[1], e[1]), Math.max(o[0], e[0]), Math.max(o[1], e[1]), (i) => {
      if (this.owner[i] !== self) return;
      const [p, q] = this.segs[i]!;
      const r = sub(q, p);
      const den = cross(d, r);
      if (Math.abs(den) < 1e-15) return;
      const op = sub(p, o);
      const t = cross(op, r) / den;
      const u = cross(op, d) / den;
      if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    });
    return best;
  }
  /** Segments of other details in the cells meeting the box (a superset of those within it). */
  othersIn(x0: number, y0: number, x1: number, y1: number, self: number): number[] {
    const out: number[] = [];
    this.around(x0, y0, x1, y1, (i) => {
      if (this.owner[i] !== self) out.push(i);
    });
    return out;
  }
  /**
   * Candidates with a lower bound of their distance to the ray segment a→b (every query point of
   * the clamp lies on it): the gap between their bounding boxes, less a rounding margin.
   */
  nearRay(a: Vec2, b: Vec2, cands: number[]): { order: number[]; lower: Float64Array } {
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    const lower = new Float64Array(cands.length);
    for (let k = 0; k < cands.length; k++) {
      const [p, q] = this.segs[cands[k]!]!;
      const gx = Math.max(0, Math.min(p[0], q[0]) - x1, x0 - Math.max(p[0], q[0]));
      const gy = Math.max(0, Math.min(p[1], q[1]) - y1, y0 - Math.max(p[1], q[1]));
      lower[k] = Math.sqrt(gx * gx + gy * gy) - 1e-7;
    }
    return { order: cands, lower };
  }
  /**
   * Whether no other detail comes nearer than `r` to q: the same answer as
   * nearestOther(q, self, r + 1e-6) >= r, with the same distances (Math.hypot), skipping
   * candidates whose lower bound is at least r and stopping at the first one nearer than r.
   */
  clearOf(q: Vec2, near: { order: number[]; lower: Float64Array }, r: number): boolean {
    const qx = q[0], qy = q[1];
    for (let k = 0; k < near.order.length; k++) {
      if (near.lower[k]! >= r) continue;
      const [p, s] = this.segs[near.order[k]!]!;
      const ddx = s[0] - p[0], ddy = s[1] - p[1];
      const l2 = ddx * ddx + ddy * ddy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((qx - p[0]) * ddx + (qy - p[1]) * ddy) / l2)) : 0;
      if (Math.hypot(qx - (p[0] + ddx * t), qy - (p[1] + ddy * t)) < r) return false;
    }
    return true;
  }
  /**
   * Distance from q to the nearest segment not owned by `self`, at most maxR. Looks at the cells
   * around q ring by ring and stops once everything nearer than the best one found has been seen.
   */
  nearestOther(q: Vec2, self: number, maxR: number): number {
    const cell = this.cell, qx = q[0], qy = q[1];
    // The rings would never end for a point or a radius that is not a number.
    if (!Number.isFinite(qx) || !Number.isFinite(qy) || !Number.isFinite(maxR)) return maxR;
    const cx = Math.floor(qx / cell), cy = Math.floor(qy / cell);
    // After ring k every segment within k · cell + edge of q has been seen.
    const edge = Math.min(qx - cx * cell, (cx + 1) * cell - qx, qy - cy * cell, (cy + 1) * cell - qy) - 1e-9;
    // The square only rules out what is clearly farther; a candidate is measured with Math.hypot.
    let best = maxR, limit = maxR * maxR * (1 + 1e-9);
    if (++this.query === 0xffffffff) {
      this.seen.fill(0);
      this.query = 1;
    }
    const query = this.query, { flat, seen, owner } = this;
    for (let k = 0; ; k++) {
      for (let x = cx - k; x <= cx + k; x++) {
        const step = k === 0 || x === cx - k || x === cx + k ? 1 : 2 * k;
        for (let y = cy - k; y <= cy + k; y += step) {
          const c = this.cells.get(SegmentGrid.key(x, y));
          if (!c) continue;
          for (const i of c) {
            if (seen[i] === query) continue;
            seen[i] = query;
            if (owner[i] === self) continue;
            const f = 5 * i, px = flat[f]!, py = flat[f + 1]!, ddx = flat[f + 2]!, ddy = flat[f + 3]!, l2 = flat[f + 4]!;
            const along = l2 > 0 ? ((qx - px) * ddx + (qy - py) * ddy) / l2 : 0, t = along <= 0 ? 0 : along >= 1 ? 1 : along;
            const dx = qx - (px + ddx * t), dy = qy - (py + ddy * t);
            if (dx * dx + dy * dy > limit) continue;
            const dist = Math.hypot(dx, dy);
            if (dist < best) {
              best = dist;
              limit = dist * dist * (1 + 1e-9);
            }
          }
        }
      }
      if (best <= k * cell + edge) return best;
    }
  }
}

export type BoundaryIndex = SegmentGrid;

/** With an even foot the clamp looks at the outline this often (mm): its points may be far apart on a straight line. */
const EVEN_PIECE = 0.5;
function inPieces(loop: Ring): Ring {
  return loop.flatMap((a, i) => {
    const b = loop[(i + 1) % loop.length]!, n = Math.max(1, Math.ceil(len(sub(b, a)) / EVEN_PIECE));
    return Array.from({ length: n }, (_, k): Vec2 => (k ? [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] : a));
  });
}

/**
 * For each point of a loop, how far it is to the part of the same loop that it faces across free
 * space, at most `max`. What is hardly farther along the outline than straight across (the two sides
 * of a corner of more than about 85°) does not count: those walls meet in a crease. With `notches`,
 * nor do the two sides of a sharper notch, down to about 28°.
 */
function gapsAcross(loop: Ring, max: number, notches: boolean): number[] {
  const n = loop.length, run = [0], out = loop.map((_, i) => normal(loop[i]!, loop[(i + 1) % n]!)), cells = new Map<string, number[]>();
  for (let i = 0; i < n; i++) run.push(run[i]! + len(sub(loop[(i + 1) % n]!, loop[i]!)));
  const all = run[n]!, cell = (v: number) => Math.floor(v / max);
  // Pieces are at most EVEN_PIECE long, so the cell of the first end finds them from one cell away.
  loop.forEach((q, i) => {
    const k = `${cell(q[0])},${cell(q[1])}`, c = cells.get(k);
    if (c) c.push(i);
    else cells.set(k, [i]);
  });
  return loop.map((q, i) => {
    let best = max;
    const before = out[(i - 1 + n) % n]!, after = out[i]!;
    for (let x = cell(q[0]) - 1; x <= cell(q[0]) + 1; x++)
      for (let y = cell(q[1]) - 1; y <= cell(q[1]) + 1; y++)
        for (const j of cells.get(`${x},${y}`) ?? []) {
          const a = loop[j]!, e = sub(loop[(j + 1) % n]!, a), l2 = dot(e, e);
          const t = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(q, a), e) / l2)) : 0, d = sub(add(a, mul(e, t)), q), g = len(d);
          if (g >= best || dot(d, out[j]!) >= 0 || Math.max(dot(d, before), dot(d, after)) <= 0) continue;
          const way = Math.abs(run[j]! + t * Math.sqrt(l2) - run[i]!);
          const near = Math.min(way, all - way);
          if (near <= 1.5 * g || (notches && near <= 4.2 * g && Math.min(dot(out[j]!, before), dot(out[j]!, after)) > -0.88)) continue;
          best = g;
        }
    return best;
  });
}

/** How much of the radius of an inside curve its foot may take, and how fast that room grows along the outline (per mm). */
const CURVE_SHARE = 0.9, CURVE_SLOPE = 0.3;

/** Points closer together than this (mm) are one place: clipping leaves a corner in two points now and then. */
const ONE_PLACE = 0.01;

/** An inside turn sharper than this in one place is a corner; a curve that turns by less than the other in all may crease at the foot unseen. */
const CORNER_TURN = (25 * Math.PI) / 180, CURVE_TURN = Math.cos((22 * Math.PI) / 180);

/**
 * For each point of a loop, the radius of the inside curve it is on: a foot wider than that folds
 * into a crease which is not on the wall above. Curves only: the two sides of a real corner meet in
 * a crease from top to foot, as drawn. `max` where the curve is wider; `reach` is how far
 * along the loop the other side of a curve may be.
 */
function curveRoom(loop: Ring, max: number, reach: number): number[] {
  const n = loop.length, out = loop.map((p, i) => normal(p, loop[(i + 1) % n]!));
  const mean = loop.map((_, i): Vec2 => { const b = add(out[(i - 1 + n) % n]!, out[i]!), l = len(b); return l > 1e-9 ? mul(b, 1 / l) : out[i]!; });
  const turn = loop.map((p, i) => { const u = sub(p, loop[(i - 1 + n) % n]!), v = sub(loop[(i + 1) % n]!, p); return Math.atan2(cross(u, v), dot(u, v)); });
  const corner = loop.map((p, i) => {
    let sum = turn[i]!;
    for (const dir of [1, -1]) for (let k = 1; k < n; k++) {
      const j = (i + dir * k + n * k) % n;
      if (len(sub(loop[j]!, p)) > ONE_PLACE) break;
      sum += turn[j]!;
    }
    return sum < -CORNER_TURN;
  });
  const room = loop.map(() => max);
  loop.forEach((p, i) => {
    if (corner[i]) return;
    let way = 0;
    for (let j = (i + 1) % n, last = p; j !== i; j = (j + 1) % n) {
      const q = loop[j]!;
      way += len(sub(q, last));
      last = q;
      if (way > reach || corner[j]) break;
      if (dot(mean[i]!, mean[j]!) < CURVE_TURN) {
        const d = sub(q, p), l2 = dot(d, d), a = dot(d, mean[i]!), b = -dot(d, mean[j]!);
        if (a > 0 && b > 0) {
          room[i] = Math.min(room[i]!, l2 / (2 * a));
          room[j] = Math.min(room[j]!, l2 / (2 * b));
        }
      }
    }
  });
  // Evenly from place to place: it sets the shape of the wall.
  for (const dir of [1, -1, 1, -1]) for (let k = 0; k < n; k++) {
    const i = dir > 0 ? k : n - 1 - k, j = (i - dir + n) % n;
    room[i] = Math.min(room[i]!, room[j]! + CURVE_SLOPE * len(sub(loop[i]!, loop[j]!)));
  }
  return room;
}

/** Ring points of one boundary loop; `first[i]` is the index of vertex i's first ring point. */
function loopPoints(loop: Ring, sMax: number, fanTol: number, even = false): { pts: RingPoint[]; first: number[] } {
  const n = loop.length;
  const nrm = loop.map((p, i) => normal(p, loop[(i + 1) % n]!)); // normal of edge i (i → i+1)
  const pts: RingPoint[] = [];
  const first: number[] = [];
  for (let i = 0; i < n; i++) {
    first.push(pts.length);
    const v = loop[i]!;
    const n0 = nrm[(i - 1 + n) % n]!, n1 = nrm[i]!;
    const turn = cross(sub(v, loop[(i - 1 + n) % n]!), sub(loop[(i + 1) % n]!, v));
    const phi = Math.acos(Math.max(-1, Math.min(1, dot(n0, n1))));
    if (turn > 0 && phi > 1e-3) {
      // Convex corner: round fan from n0 to n1 (normals turn counter-clockwise at a left turn).
      const step = 2 * Math.acos(Math.max(-1, 1 - fanTol / Math.max(sMax, 1e-9)));
      const k = Math.max(1, Math.ceil(phi / step));
      const a0 = Math.atan2(n0[1], n0[0]);
      for (let j = 0; j <= k; j++) {
        const a = a0 + (phi * j) / k;
        pts.push({ o: v, w: [Math.cos(a), Math.sin(a)], sMax });
      }
    } else {
      // Concave or straight corner: mitre point (both neighbouring edges stay parallel offsets).
      const b = add(n0, n1);
      const bl = len(b);
      if (bl < 1e-9) pts.push({ o: v, w: n1, sMax });
      else pts.push({ o: v, w: mul(b, 1 / bl / Math.max(1e-3, bl / 2)), sMax });
    }
  }
  if (even) return { pts, first }; // evenFoot joins them in one crease
  // An edge that a concave corner would swallow stops at zero length: cap its endpoints' offset.
  for (let i = 0; i < n; i++) {
    const a = pts[i + 1 < n ? first[i + 1]! - 1 : pts.length - 1]!; // last ring point of vertex i
    const b = pts[first[(i + 1) % n]!]!;
    const e = sub(loop[(i + 1) % n]!, loop[i]!);
    const L0 = dot(e, e);
    const shrink = dot(sub(a.w, b.w), e); // edge length along e changes by −shrink per unit s
    if (shrink > 0) {
      const sStar = (L0 / shrink) * (1 - 1e-6);
      a.sMax = Math.min(a.sMax, sStar);
      b.sMax = Math.min(b.sMax, sStar);
    }
  }
  return { pts, first };
}

/**
 * Largest change of a loop's flare per millimetre along the artwork outline (1.1.3). 0.5: a point
 * held at no flare (where the outline touches itself) takes the full 3° + 0.6 mm fillet flare back
 * within about 1.5 mm each side, as a smooth dip instead of a notch.
 */
const FLARE_SLOPE = 0.5;

/** Limit how fast flare changes between neighbouring points of a closed loop (two passes each way). */
function smoothFlare(pts: RingPoint[], slope: number): void {
  const n = pts.length;
  if (n < 3) return;
  const gap = pts.map((p, i) => len(sub(pts[(i + 1) % n]!.o, p.o)) * slope); // allowed change from i to i + 1
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const prev = (i - 1 + n) % n;
      const lim = pts[prev]!.sMax + gap[prev]!;
      if (pts[i]!.sMax > lim) pts[i]!.sMax = lim;
    }
    for (let i = n - 1; i >= 0; i--) {
      const next = (i + 1) % n;
      const lim = pts[next]!.sMax + gap[i]!;
      if (pts[i]!.sMax > lim) pts[i]!.sMax = lim;
    }
  }
}

/** The highest places of a loop's flare are rounded over this length to each side (mm), the lowest ones with this bend (1/mm). */
const PEAK = 0.3, DIP = 4;

/**
 * Where the flare grows and then shrinks again, or the other way round, the wall would bend in one line from
 * top to bottom, up to 57° (`FLARE_SLOPE` both ways). Here it becomes a curve. No point gets more flare than it had.
 */
function roundFlare(pts: RingPoint[], sMax: number): void {
  const n = pts.length, run = [0];
  pts.forEach((p, i) => run.push(run[i]! + len(sub(pts[(i + 1) % n]!.o, p.o))));
  const all = run[n]!, w = Math.min(PEAK, all / 4), steps = 6, was = pts.map((p) => Math.min(sMax, p.sMax));
  if (!(w > 0) || was.every((v) => v === was[0])) return;
  // A dip: under a bow that stands on each point. Farther than this a point cannot matter.
  const reach = Math.min(all / 2, FLARE_SLOPE / DIP);
  const f = was.map((v, i) => {
    let low = v;
    for (const dir of [1, -1]) for (let k = 1; k < n; k++) {
      const j = (i + dir * k + n) % n, d = (dir * (run[j]! - run[i]!) + all) % all;
      if (d > reach) break;
      low = Math.min(low, was[j]! + (DIP / 2) * d * d);
    }
    return low;
  });
  // A peak: no point is higher than the average around it.
  pts.forEach((p, i) => {
    let sum = f[i]! * steps, weight = steps;
    for (const dir of [1, -1]) {
      let j = i;
      for (let k = 1; k < steps; k++) {
        // The place this far along the loop, and between which two points it is.
        const far = (run[i]! + (dir * w * k) / steps + all) % all;
        while (!(run[j]! <= far && far <= run[j + 1]!)) j = (j + dir + n) % n;
        const l = run[j + 1]! - run[j]!, a = f[j]!, b = f[(j + 1) % n]!;
        sum += (steps - k) * (l > 0 ? a + ((b - a) * (far - run[j]!)) / l : a);
        weight += steps - k;
      }
    }
    const to = Math.min(f[i]!, sum / weight);
    if (to < was[i]! - 1e-6) p.sMax = to;
  });
}

/** Points (`ring:index`) whose outgoing segments cross or touch another segment of the rings. */
export function crossingPoints(rings: Vec2[][]): Set<string> {
  const flat = flatRings(rings.map((r) => r.length));
  let k = 0;
  for (const ring of rings)
    for (const p of ring) {
      flat.xs[k] = p[0];
      flat.ys[k++] = p[1];
    }
  const flags = new Uint8Array(k);
  markCrossings(flat, flags);
  const bad = new Set<string>();
  for (let r = 0; r < rings.length; r++)
    for (let i = flat.ringStart[r]!; i < flat.ringStart[r + 1]!; i++) if (flags[i]) bad.add(`${r}:${i - flat.ringStart[r]!}`);
  return bad;
}

/** Closed rings stored end to end: point k belongs to the ring r with ringStart[r] <= k < ringStart[r + 1]. */
interface FlatRings {
  xs: Float64Array;
  ys: Float64Array;
  ringStart: Int32Array;
  /** Ring of each point. */
  ringOf: Int32Array;
}

function flatRings(lengths: number[]): FlatRings {
  const ringStart = new Int32Array(lengths.length + 1);
  for (let r = 0; r < lengths.length; r++) ringStart[r + 1] = ringStart[r]! + lengths[r]!;
  const n = ringStart[lengths.length]!;
  const ringOf = new Int32Array(n);
  for (let r = 0; r < lengths.length; r++) ringOf.fill(r, ringStart[r]!, ringStart[r + 1]!);
  return { xs: new Float64Array(n), ys: new Float64Array(n), ringStart, ringOf };
}

/**
 * Sets `flags[k]` for every point k whose outgoing segment (k to the next point of its ring) crosses
 * or touches another segment, and for that segment's end point. Flags already set stay set, so
 * several calls accumulate. Same tests as before 1.1.5; only the bookkeeping is numeric: flat
 * arrays, and a uniform grid sized from the mean segment length whose (cell, segment) entries are
 * sorted instead of kept in a map of arrays. Each pair is tested once (in the cell holding the
 * lower-left corner of the two boxes' overlap), after a box test.
 */
function markCrossings(f: FlatRings, flags: Uint8Array): void {
  const { xs, ys, ringStart, ringOf } = f;
  const n = xs.length;
  if (n < 2) return;
  const next = (s: number) => (s + 1 < ringStart[ringOf[s]! + 1]! ? s + 1 : ringStart[ringOf[s]!]!);
  const px = xs, py = ys, qx = new Float64Array(n), qy = new Float64Array(n);
  let sumLen = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let s = 0; s < n; s++) {
    const q = next(s);
    qx[s] = xs[q]!;
    qy[s] = ys[q]!;
    sumLen += Math.abs(qx[s]! - px[s]!) + Math.abs(qy[s]! - py[s]!);
    if (px[s]! < minX) minX = px[s]!;
    if (px[s]! > maxX) maxX = px[s]!;
    if (py[s]! < minY) minY = py[s]!;
    if (py[s]! > maxY) maxY = py[s]!;
  }
  const extent = Math.max(maxX - minX, maxY - minY, 1e-9);
  // About two mean segments per cell, but no finer than extent / 4096 (bounded cell count per segment).
  const cell = Math.max((2 * sumLen) / n, extent / 4096, 1e-9);
  const cols = Math.floor((maxX - minX) / cell) + 1;
  const cx = (x: number) => Math.floor((x - minX) / cell), cy = (y: number) => Math.floor((y - minY) / cell);
  // (cell key, segment) pairs as key · n + segment, sorted: runs of one key are that cell's segments.
  let entries = 0;
  for (let s = 0; s < n; s++) entries += (cx(Math.max(px[s]!, qx[s]!)) - cx(Math.min(px[s]!, qx[s]!)) + 1) * (cy(Math.max(py[s]!, qy[s]!)) - cy(Math.min(py[s]!, qy[s]!)) + 1);
  const cellSeg = new Float64Array(entries);
  let e = 0;
  for (let s = 0; s < n; s++) {
    const x0 = cx(Math.min(px[s]!, qx[s]!)), x1 = cx(Math.max(px[s]!, qx[s]!));
    const y0 = cy(Math.min(py[s]!, qy[s]!)), y1 = cy(Math.max(py[s]!, qy[s]!));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) cellSeg[e++] = (y * cols + x) * n + s;
  }
  cellSeg.sort();
  const mark = (s: number) => {
    flags[s] = 1;
    flags[next(s)] = 1;
  };
  for (let start = 0; start < entries; ) {
    const key = Math.floor(cellSeg[start]! / n);
    let end = start + 1;
    while (end < entries && Math.floor(cellSeg[end]! / n) === key) end++;
    const kx = key % cols, ky = (key - kx) / cols;
    for (let x = start; x < end; x++) {
      const a = cellSeg[x]! - key * n;
      const ax0 = Math.min(px[a]!, qx[a]!), ax1 = Math.max(px[a]!, qx[a]!), ay0 = Math.min(py[a]!, qy[a]!), ay1 = Math.max(py[a]!, qy[a]!);
      for (let y = x + 1; y < end; y++) {
        const b = cellSeg[y]! - key * n;
        const bx0 = Math.min(px[b]!, qx[b]!), bx1 = Math.max(px[b]!, qx[b]!), by0 = Math.min(py[b]!, qy[b]!), by1 = Math.max(py[b]!, qy[b]!);
        if (ax0 > bx1 + 1e-12 || bx0 > ax1 + 1e-12 || ay0 > by1 + 1e-12 || by0 > ay1 + 1e-12) continue;
        // Test the pair only in the cell holding the lower-left corner of the boxes' overlap.
        if (cx(Math.max(ax0, bx0)) !== kx || cy(Math.max(ay0, by0)) !== ky) continue;
        if (ringOf[a] === ringOf[b]) {
          // Neighbouring segments of one ring share a point: not a crossing.
          if (next(a) === b || next(b) === a) continue;
        }
        const hit = crossesAt(px[a]!, py[a]!, qx[a]!, qy[a]!, px[b]!, py[b]!, qx[b]!, qy[b]!);
        if (hit) {
          mark(a);
          mark(b);
        }
      }
    }
    start = end;
  }
}

/** The crossing test of markCrossings for segments a→a2 and b→b2 (box test included). */
function segmentsCross(xs: Float64Array, ys: Float64Array, a: number, a2: number, b: number, b2: number): boolean {
  const pax = xs[a]!, pay = ys[a]!, qax = xs[a2]!, qay = ys[a2]!, pbx = xs[b]!, pby = ys[b]!, qbx = xs[b2]!, qby = ys[b2]!;
  if (Math.min(pax, qax) > Math.max(pbx, qbx) + 1e-12 || Math.min(pbx, qbx) > Math.max(pax, qax) + 1e-12) return false;
  if (Math.min(pay, qay) > Math.max(pby, qby) + 1e-12 || Math.min(pby, qby) > Math.max(pay, qay) + 1e-12) return false;
  return crossesAt(pax, pay, qax, qay, pbx, pby, qbx, qby);
}

function crossesAt(pax: number, pay: number, qax: number, qay: number, pbx: number, pby: number, qbx: number, qby: number): boolean {
  const d1x = qax - pax, d1y = qay - pay, d2x = qbx - pbx, d2y = qby - pby;
  const den = d1x * d2y - d1y * d2x;
  const wx = pbx - pax, wy = pby - pay;
  if (Math.abs(den) > 1e-18) {
    const t = (wx * d2y - wy * d2x) / den, u = (wx * d1y - wy * d1x) / den;
    return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9;
  }
  return Math.abs(wx * d1y - wy * d1x) < 1e-12; // collinear overlap or touch: treat as a crossing
}

/**
 * Every pair (a, b), a < b, of boxes that meet (within 1e-12), except those `skip` excludes, as
 * a flat [a, b, a, b, ...] list. Uniform grid over the boxes, each pair reported once.
 */
function boxPairs(x0: Float64Array, y0: Float64Array, x1: Float64Array, y1: Float64Array, skip: (a: number, b: number) => boolean): Int32Array {
  const n = x0.length;
  if (n < 2) return new Int32Array(0);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, sum = 0;
  for (let k = 0; k < n; k++) {
    minX = Math.min(minX, x0[k]!);
    minY = Math.min(minY, y0[k]!);
    maxX = Math.max(maxX, x1[k]!);
    maxY = Math.max(maxY, y1[k]!);
    sum += x1[k]! - x0[k]! + y1[k]! - y0[k]!;
  }
  const extent = Math.max(maxX - minX, maxY - minY, 1e-9);
  const cell = Math.max(sum / n, extent / 4096, 1e-9);
  const cols = Math.floor((maxX - minX) / cell) + 1;
  const cx = (x: number) => Math.floor((x - minX) / cell), cy = (y: number) => Math.floor((y - minY) / cell);
  let entries = 0;
  for (let k = 0; k < n; k++) entries += (cx(x1[k]!) - cx(x0[k]!) + 1) * (cy(y1[k]!) - cy(y0[k]!) + 1);
  const cellSeg = new Float64Array(entries);
  let e = 0;
  for (let k = 0; k < n; k++)
    for (let x = cx(x0[k]!); x <= cx(x1[k]!); x++) for (let y = cy(y0[k]!); y <= cy(y1[k]!); y++) cellSeg[e++] = (y * cols + x) * n + k;
  cellSeg.sort();
  const out: number[] = [];
  for (let start = 0; start < entries; ) {
    const key = Math.floor(cellSeg[start]! / n);
    let end = start + 1;
    while (end < entries && Math.floor(cellSeg[end]! / n) === key) end++;
    const kx = key % cols, ky = (key - kx) / cols;
    for (let i = start; i < end; i++) {
      const a = cellSeg[i]! - key * n;
      for (let j = i + 1; j < end; j++) {
        const b = cellSeg[j]! - key * n;
        if (x0[a]! > x1[b]! + 1e-12 || x0[b]! > x1[a]! + 1e-12 || y0[a]! > y1[b]! + 1e-12 || y0[b]! > y1[a]! + 1e-12) continue;
        // Report the pair only in the cell holding the lower-left corner of the boxes' overlap.
        if (cx(Math.max(x0[a]!, x0[b]!)) !== kx || cy(Math.max(y0[a]!, y0[b]!)) !== ky) continue;
        if (skip(a, b)) continue;
        out.push(a, b);
      }
    }
    start = end;
  }
  return Int32Array.from(out);
}

/**
 * Broad phase for nested details. A frame participates in every occupied hole.
 * Test its segments once per round, then run the original group checks wherever
 * a crossing is possible. Pad by twice the markCrossings epsilon to cover rounding:
 * even a near-touch missed by one grid must be considered in another. Keep
 * borderline self contacts too (the grid cell size changes with the group).
 */
export function possibleCrossings(drafts: DraftResult[]): Set<number>[] {
  const rings: Vec2[][] = [], owners: number[] = [];
  drafts.forEach(({ base }, i) => {
    for (const ring of [base.outer, ...base.holes]) {
      owners.push(i);
      rings.push(ring);
    }
  });
  const flat = flatRings(rings.map(r => r.length));
  const { xs, ys, ringOf } = flat, n = xs.length;
  const next = new Int32Array(n);
  const x0 = new Float64Array(n), y0 = new Float64Array(n), x1 = new Float64Array(n), y1 = new Float64Array(n);
  let k = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++, k++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      xs[k] = a[0];
      ys[k] = a[1];
      next[k] = i + 1 < ring.length ? k + 1 : k - i;
      x0[k] = Math.min(a[0], b[0]) - 2e-12;
      y0[k] = Math.min(a[1], b[1]) - 2e-12;
      x1[k] = Math.max(a[0], b[0]);
      y1[k] = Math.max(a[1], b[1]);
    }
  }
  const pairs = boxPairs(x0, y0, x1, y1, (a, b) => next[a] === b || next[b] === a);
  const possible = drafts.map(() => new Set<number>());
  for (let i = 0; i < pairs.length; i += 2) {
    const a = pairs[i]!, b = pairs[i + 1]!, u = owners[ringOf[a]!]!, v = owners[ringOf[b]!]!;
    const c = next[a]!, d = next[b]!;
    if (u === v && Math.min(xs[a]!, xs[c]!) <= x1[b]! && Math.min(xs[b]!, xs[d]!) <= x1[a]!
      && Math.min(ys[a]!, ys[c]!) <= y1[b]! && Math.min(ys[b]!, ys[d]!) <= y1[a]!) continue;
    // A containing piece comes first in its group even when it follows its
    // child in the document. The near-collinear tolerance uses the first edge.
    if (segmentsCross(xs, ys, a, c, b, d) || segmentsCross(xs, ys, b, d, a, c)) {
      possible[u]!.add(v);
      possible[v]!.add(u);
    }
  }
  return possible;
}

/**
 * How far from its own outline `draftRegion` can look for other details: a flare point lies at
 * most `reach` from its vertex, and its clamp queries other boundaries within `reach + margin` of
 * that point. Anything farther away cannot change the result (used to key the draft cache).
 */
export function draftInfluenceMm(region: Region, levels: DraftLevel[], fanTolMm: number, gapMarginMm: number, even = false): number {
  if (!Number.isFinite(gapMarginMm)) return 0;
  const sMax = levels[levels.length - 1]!.s;
  if (!(sMax > 0)) return 0;
  let reach = 0;
  for (const loop of [region.outer, ...region.holes])
    for (const p of loopPoints(loop, sMax, fanTolMm, even).pts) reach = Math.max(reach, p.sMax * len(p.w));
  return 2 * reach + gapMarginMm + 1e-5;
}

const sameClamp = (a: { sMax: Float64Array; clamped: Uint8Array }, b: { sMax: Float64Array; clamped: Uint8Array }) => {
  for (let i = 0; i < a.sMax.length; i++) if (a.sMax[i] !== b.sMax[i] || a.clamped[i] !== b.clamped[i]) return false;
  return true;
};

/**
 * Tapered, filleted walls for one region. `ctx` gives every detail's boundary (this region is
 * `index`), used to keep flares inside the local free space.
 */
export function draftRegion(region: Region, levels: DraftLevel[], ctx: { grid: SegmentGrid; index: number } | null, opts: { fanTolMm: number; gapMarginMm: number; evenFoot?: boolean | 'narrow'; roundFoot?: boolean }, reuse?: DraftReuse): DraftResult {
  const H = levels[0]!.z;
  const sMax = levels[levels.length - 1]!.s;
  const even = !!opts.evenFoot && sMax > 0 && Number.isFinite(opts.gapMarginMm);
  const loops = [region.outer, ...region.holes].map((l) => (even ? inPieces(l) : l));
  const built = loops.map((loop) => loopPoints(loop, sMax, opts.fanTolMm, even));
  let clamped = 0, total = 0;
  let clampOut: { sMax: Float64Array; clamped: Uint8Array } | undefined;
  // Local clamp. Against other details: every flare point stays nearer its own detail than any
  // other, by a margin (so two flares can never meet). Within the detail (a slot or notch, or
  // across a hole): at most half the free distance straight ahead.
  // An infinite margin means no flare at all: every wall foot stays on the artwork.
  if (ctx && sMax > 0 && !Number.isFinite(opts.gapMarginMm))
    for (const { pts } of built)
      for (const p of pts) {
        if (len(p.w) < 1e-12) continue;
        total++;
        if (p.sMax > 0) clamped++;
        p.sMax = 0;
      }
  else if (ctx && sMax > 0) {
    const nPts = built.reduce((k, b) => k + b.pts.length, 0);
    const prior = reuse && reuse.clamp.sMax.length === nPts ? reuse : null;
    clampOut = { sMax: new Float64Array(nPts), clamped: new Uint8Array(nPts) };
    const across = even ? new Map(loops.flatMap((l) => gapsAcross(l, 2 * (sMax + opts.gapMarginMm), opts.evenFoot !== 'narrow').map((g, i) => [l[i]!, g] as const))) : null;
    let at = -1;
    for (const { pts } of built)
      for (const p of pts) {
        at++;
        const wl = len(p.w);
        if (wl < 1e-12) {
          clampOut.sMax[at] = p.sMax;
          continue;
        }
        total++;
        const d = mul(p.w, 1 / wl);
        const reach = p.sMax * wl;
        const m = opts.gapMarginMm;
        if (prior) {
          const R = 2 * reach + 2 * m + 1e-5;
          if (!prior.changed.some((b) => p.o[0] >= b.min[0] - R && p.o[0] <= b.max[0] + R && p.o[1] >= b.min[1] - R && p.o[1] <= b.max[1] + R)) {
            p.sMax = prior.clamp.sMax[at]!;
            if (prior.clamp.clamped[at]) clamped++;
            clampOut.sMax[at] = p.sMax;
            clampOut.clamped[at] = prior.clamp.clamped[at]!;
            continue;
          }
        }
        // The discs of an even foot reach out to all sides, so it needs the distance across and not only straight ahead.
        // Half the way to the nearest other detail each keeps the discs of the two apart.
        const hit = even ? Math.min(across!.get(p.o)!, ctx.grid.nearestOther(p.o, ctx.index, 2 * (sMax + m)) + m) : ctx.grid.castOwn(p.o, d, 2 * reach + 2 * m + 1e-6, ctx.index);
        let allowed = Math.max(0, Math.min(reach, even ? (hit / 2 - m) * wl : hit / 2 - m));
        // Every query below is at a point o + d·t with t <= allowed, within radius t + m + 1e-6:
        // gather the other details' segments in that reach once.
        let near: { order: number[]; lower: Float64Array } | null = null;
        const ok = (t: number) => {
          if (!near) {
            const e = add(p.o, mul(d, allowed)), R = allowed + m + 1e-6;
            near = ctx.grid.nearRay(p.o, e, ctx.grid.othersIn(Math.min(p.o[0], e[0]) - R, Math.min(p.o[1], e[1]) - R, Math.max(p.o[0], e[0]) + R, Math.max(p.o[1], e[1]) + R, ctx.index));
          }
          return ctx.grid.clearOf(add(p.o, mul(d, t)), near, t + m);
        };
        if (allowed > 0 && !ok(allowed)) {
          let lo = 0, hi = allowed;
          for (let it = 0; it < 24; it++) {
            const mid = (lo + hi) / 2;
            if (ok(mid)) lo = mid;
            else hi = mid;
          }
          allowed = lo;
        }
        if (allowed < reach - 1e-12) {
          p.sMax = allowed / wl;
          clamped++;
          clampOut.clamped[at] = 1;
        }
        clampOut.sMax[at] = p.sMax;
      }
    if (prior && sameClamp(prior.clamp, clampOut)) return prior.result;
  }
  // Flare changes gradually along each loop (1.1.3): every clamp or repair is a local cut, and a
  // point whose flare drops alone leaves a notch in the wall's foot (jagged edges on thickened
  // pictures). Lowering flare never needs the clamp again, so this only ever narrows the foot.
  const curves = even && opts.roundFoot ? loops.map((l) => curveRoom(l, 2 * sMax, Math.PI * sMax)) : null;
  curves?.forEach((room, l) => {
    const { pts, first } = built[l]!;
    room.forEach((r, i) => { for (let j = first[i]!; j < (first[i + 1] ?? pts.length); j++) pts[j]!.sMax = Math.min(pts[j]!.sMax, CURVE_SHARE * r); });
  });
  for (const { pts } of built) {
    smoothFlare(pts, FLARE_SLOPE);
    if (curves) roundFlare(pts, sMax);
  }
  if (even) {
    const foot = evenFoot(region, levels, built.map(({ pts, first }, l) => loops[l]!.map((at, i) => {
      let flare = Infinity;
      for (let j = first[i]!; j < (first[i + 1] ?? pts.length); j++) flare = Math.min(flare, pts[j]!.sMax);
      return { at, flare, ...(curves ? { curve: curves[l]![i]! } : {}) };
    })), opts.roundFoot);
    // Notches filled at the foot may close off a floor: then they are left open, and failing that each point goes its own way.
    if (!foot) return draftRegion(region, levels, ctx, { ...opts, evenFoot: opts.evenFoot === 'narrow' ? false : 'narrow' });
    const share = built.flatMap(({ pts }) => pts).reduce((t, p) => [t[0] + Math.min(sMax, p.sMax) * len(p.w), t[1] + sMax * len(p.w)] as const, [0, 0] as readonly [number, number]);
    return {
      walls: foot.walls,
      top: region,
      base: foot.base,
      maxFlareMm: built.reduce((t, { pts }) => pts.reduce((u, p) => Math.max(u, Math.min(sMax, p.sMax)), t), 0),
      clampedFraction: total ? clamped / total : 0,
      draftScale: share[1] > 0 ? share[0] / share[1] : 1,
      repairRounds: 1,
      ...(clampOut ? { clamp: clampOut } : {}),
    };
  }
  const pos = (p: RingPoint, s: number): Vec2 => add(p.o, mul(p.w, Math.min(s, p.sMax)));
  // Repair: wherever any ring crosses itself or another loop, halve the flare of the points
  // involved and try again. At zero flare every ring is the artwork itself.
  // Artwork whose outline touches itself (common after thickening) "crosses" even at zero flare:
  // once every point left in a crossing has no flare, nothing more can change, so stop (1.1.1: a
  // thickened picture spent all 40 rounds here, 6 s per region). After 8 halvings (1/256 of the
  // flare) a point that still crosses gets no flare at all.
  let repairRounds = 0;
  // Every ring point of every loop, end to end (the same order as `built`), reused by every round.
  const all = built.flatMap(({ pts }) => pts);
  const flat = flatRings(built.map(({ pts }) => pts.length));
  const bad = new Uint8Array(all.length);
  // Repair only ever lowers flare, so every ring point at level s moves only along the line from
  // its artwork vertex to where it starts: each segment stays inside a box fixed now. Pairs whose
  // boxes never meet cannot cross in any round, and a pair whose segments did not move keeps last
  // round's answer. The flags are exactly those of testing every pair each round (markCrossings).
  const n = all.length;
  const nextPt = new Int32Array(n);
  for (let k = 0; k < n; k++) nextPt[k] = k + 1 < flat.ringStart[flat.ringOf[k]! + 1]! ? k + 1 : flat.ringStart[flat.ringOf[k]!]!;
  const perLevel = levels.slice(1).map(({ s }) => {
    const x0 = new Float64Array(n), y0 = new Float64Array(n), x1 = new Float64Array(n), y1 = new Float64Array(n);
    const px = new Float64Array(n), py = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const p = all[k]!, m = Math.min(s, p.sMax);
      px[k] = p.o[0] + p.w[0] * m;
      py[k] = p.o[1] + p.w[1] * m;
    }
    for (let k = 0; k < n; k++) {
      const j = nextPt[k]!, a = all[k]!, b = all[j]!;
      x0[k] = Math.min(a.o[0], px[k]!, b.o[0], px[j]!);
      x1[k] = Math.max(a.o[0], px[k]!, b.o[0], px[j]!);
      y0[k] = Math.min(a.o[1], py[k]!, b.o[1], py[j]!);
      y1[k] = Math.max(a.o[1], py[k]!, b.o[1], py[j]!);
    }
    const pairs = boxPairs(x0, y0, x1, y1, (a, b) => flat.ringOf[a] === flat.ringOf[b] && (nextPt[a] === b || nextPt[b] === a));
    return { s, xs: new Float64Array(n), ys: new Float64Array(n), moved: new Uint8Array(n), pairs, hit: new Uint8Array(pairs.length / 2) };
  });
  for (let round = 0; round < 40; round++) {
    repairRounds = round + 1;
    bad.fill(0);
    for (const L of perLevel) {
      for (let k = 0; k < n; k++) {
        const p = all[k]!, m = Math.min(L.s, p.sMax);
        // The same arithmetic as pos(p, s).
        const x = p.o[0] + p.w[0] * m, y = p.o[1] + p.w[1] * m;
        L.moved[k] = round === 0 || x !== L.xs[k] || y !== L.ys[k] ? 1 : 0;
        L.xs[k] = x;
        L.ys[k] = y;
      }
      const { xs, ys, moved, pairs, hit } = L;
      for (let i = 0; i < hit.length; i++) {
        const a = pairs[2 * i]!, b = pairs[2 * i + 1]!;
        if (moved[a] || moved[nextPt[a]!] || moved[b] || moved[nextPt[b]!]) hit[i] = segmentsCross(xs, ys, a, nextPt[a]!, b, nextPt[b]!) ? 1 : 0;
        if (hit[i]) {
          bad[a] = 1;
          bad[nextPt[a]!] = 1;
          bad[b] = 1;
          bad[nextPt[b]!] = 1;
        }
      }
    }
    let changed = false;
    for (let k = 0; k < all.length; k++) {
      if (!bad[k]) continue;
      const p = all[k]!;
      if (p.sMax <= 0) continue;
      p.sMax = round >= 8 ? 0 : Math.min(p.sMax, sMax) / 2;
      changed = true;
    }
    if (!changed) break;
    for (const { pts } of built) smoothFlare(pts, FLARE_SLOPE);
  }
  const walls: Facet[] = [];
  const baseRings: Ring[] = [];
  let maxFlare = 0;
  built.forEach(({ pts, first }, li) => {
    const loop = loops[li]!;
    const n = loop.length;
    const m = pts.length;
    // Points closer than 1e-4 mm become the same point (OCCT meshes edges that short badly), in the ring itself,
    // so every facet that shares them stays consistent.
    const rings = levels.map((l) => {
      const ring = pts.map((p) => [...pos(p, l.s), l.z] as [number, number, number]);
      for (let j = 1; j < ring.length; j++) {
        const a = ring[j - 1]!, b = ring[j]!;
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) ring[j] = a;
      }
      const a = ring[ring.length - 1]!, b = ring[0]!;
      if (ring.length > 1 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) ring[ring.length - 1] = b;
      return ring;
    });
    const top3 = (i: number): [number, number, number] => [loop[i % n]![0], loop[i % n]![1], H];
    const r1 = rings[1]!;
    for (let i = 0; i < n; i++) {
      const f = first[i]!, last = i + 1 < n ? first[i + 1]! - 1 : m - 1;
      // Convex fan: triangles from the top vertex.
      for (let j = f; j < last; j++) walls.push([top3(i), r1[j + 1]!, r1[j]!]);
      // The edge from vertex i to vertex i + 1: top edge forward, then down.
      walls.push([top3(i), top3(i + 1), r1[(last + 1) % m]!, r1[last]!]);
    }
    for (let l = 1; l + 1 < rings.length; l++) {
      const A = rings[l]!, B = rings[l + 1]!;
      for (let j = 0; j < m; j++) walls.push([A[j]!, A[(j + 1) % m]!, B[(j + 1) % m]!, B[j]!]);
    }
    const base: Vec2[] = [];
    for (const p of rings[rings.length - 1]!) {
      const q = base[base.length - 1];
      if (!q || q[0] !== p[0] || q[1] !== p[1]) base.push([p[0], p[1]]);
    }
    while (base.length > 1 && base[0]![0] === base[base.length - 1]![0] && base[0]![1] === base[base.length - 1]![1]) base.pop();
    baseRings.push(base);
    for (const p of pts) maxFlare = Math.max(maxFlare, Math.min(sMax, p.sMax) * len(p.w));
  });
  // Mean share of the full flare actually used (1 = full draft and fillet everywhere).
  let used = 0, possible = 0;
  for (const { pts } of built)
    for (const p of pts) {
      const wl = len(p.w);
      used += Math.min(sMax, p.sMax) * wl;
      possible += sMax * wl;
    }
  return withDraftWalls(walls, {
    top: region,
    base: { outer: baseRings[0]!, holes: baseRings.slice(1) },
    maxFlareMm: maxFlare,
    clampedFraction: total ? clamped / total : 0,
    draftScale: possible > 0 ? used / possible : 1,
    repairRounds,
    ...(clampOut ? { clamp: clampOut } : {}),
  });
}

// Wider-margin retries only inspect the base. Clean the surviving draft once,
// without retaining the segment grid or the per-level repair arrays.
function withDraftWalls(walls: Facet[], result: Omit<DraftResult, 'walls'>): DraftResult {
  let ready = false;
  return {
    get walls() {
      if (!ready) {
        walls = cleanWalls(walls);
        ready = true;
      }
      return walls;
    },
    ...result,
  };
}

function cleanWalls(walls: Facet[]): Facet[] {
  // Facets may be degenerate (repeated points where the flare is 0): drop repeated points / slivers.
  // They were built "edge forward, then down", which faces into the material: reverse to face out.
  // Where the clamp acts, a quad's corners are no longer coplanar: split it into two triangles.
  return walls
    .map((f) => dedupe(f).reverse())
    .flatMap((f) => (f.length === 4 && !planar(f) ? [[f[0]!, f[1]!, f[2]!], [f[0]!, f[2]!, f[3]!]] : [f]))
    .filter((f) => f.length >= 3 && facetArea(f) > 1e-12);
}

function dedupe(f: Facet): Facet {
  const out: Facet = [];
  for (const p of f) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-9) out.push(p);
  }
  while (out.length > 1 && Math.hypot(out[0]![0] - out[out.length - 1]![0], out[0]![1] - out[out.length - 1]![1], out[0]![2] - out[out.length - 1]![2]) <= 1e-9) out.pop();
  return out;
}

/** True when the 4th point of a quad lies on the plane of the first three (1e-9 mm). */
function planar(f: Facet): boolean {
  const [a, b, c, d] = f as [Facet[0], Facet[0], Facet[0], Facet[0]];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  const nl = Math.hypot(n[0]!, n[1]!, n[2]!);
  if (nl < 1e-15) return false;
  return Math.abs((n[0]! * (d[0] - a[0]) + n[1]! * (d[1] - a[1]) + n[2]! * (d[2] - a[2])) / nl) < 1e-9;
}

function facetArea(f: Facet): number {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < f.length; i++) {
    const a = f[i]!, b = f[(i + 1) % f.length]!;
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return Math.hypot(x, y, z) / 2;
}

/** Ray-cast index over every boundary of a design (all regions, outer and holes). */
export function boundaryGrid(regions: Region[], cellMm = 1): SegmentGrid {
  const segs: [Vec2, Vec2][] = [];
  const owner: number[] = [];
  regions.forEach((g, k) => {
    for (const r of [g.outer, ...g.holes])
      for (let i = 0; i < r.length; i++) {
        segs.push([r[i]!, r[(i + 1) % r.length]!]);
        owner.push(k);
      }
  });
  return new SegmentGrid(segs, cellMm, owner);
}

