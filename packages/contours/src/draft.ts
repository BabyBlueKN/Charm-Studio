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
  /** Hole walls follow the outer walls, in contour order. */
  outerWallCount: number;
  /** The top face (the artwork), at z = H. */
  top: Region;
  /** The base outline at z = 0. */
  base: Region;
  /** Largest outward flare actually used, and the fraction of corners whose flare was clamped. */
  maxFlareMm: number;
  clampedFraction: number;
  /** Optional locations in input coordinates, for preview diagnostics. */
  limitedCorners?: Vec2[];
  /** Mean share of the full flare actually used: 1 = full draft and fillet all round. */
  draftScale: number;
  /** Crossing-repair rounds used (diagnostic; at most 40). */
  repairRounds: number;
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
  constructor(private segs: [Vec2, Vec2][], private cell: number, private owner: number[]) {
    this.seen = new Uint32Array(segs.length);
    segs.forEach(([p, q], i) => {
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
  /** Distance from q to the nearest segment not owned by `self`, searched up to maxR. */
  nearestOther(q: Vec2, self: number, maxR: number): number {
    let best = maxR;
    this.around(q[0] - maxR, q[1] - maxR, q[0] + maxR, q[1] + maxR, (i) => {
      if (this.owner[i] === self) return;
      const [p, r] = this.segs[i]!;
      const d = sub(r, p);
      const l2 = dot(d, d);
      const t = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(q, p), d) / l2)) : 0;
      const dist = len(sub(q, add(p, mul(d, t))));
      if (dist < best) best = dist;
    });
    return best;
  }
}

export type BoundaryIndex = SegmentGrid;

/** Maximum supported miter motion per unit of draft run. */
export const sweepLimits = { expanding: 2, shrinking: 100 } as const;

/** Ring points of one boundary loop; `first[i]` is the index of vertex i's first ring point. */
function loopPoints(loop: Ring, sMax: number, fanTol: number): { pts: RingPoint[]; first: number[] } {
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
        const d1x = qx[a]! - px[a]!, d1y = qy[a]! - py[a]!, d2x = qx[b]! - px[b]!, d2y = qy[b]! - py[b]!;
        const den = d1x * d2y - d1y * d2x;
        const wx = px[b]! - px[a]!, wy = py[b]! - py[a]!;
        let hit = false;
        if (Math.abs(den) > 1e-18) {
          const t = (wx * d2y - wy * d2x) / den, u = (wx * d1y - wy * d1x) / den;
          hit = t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9;
        } else if (Math.abs(wx * d1y - wy * d1x) < 1e-12) {
          hit = true; // collinear overlap or touch: treat as a crossing
        }
        if (hit) {
          mark(a);
          mark(b);
        }
      }
    }
    start = end;
  }
}

/**
 * Tapered, filleted walls for one region. `ctx` gives every detail's boundary (this region is
 * `index`), used to keep flares inside the local free space.
 */
export function draftRegion(region: Region, levels: DraftLevel[], ctx: { grid: SegmentGrid; index: number } | null, opts: { fanTolMm: number; gapMarginMm: number; wallAngle?: (f: Facet) => number }): DraftResult {
  const H = levels[0]!.z;
  const sMax = levels[levels.length - 1]!.s;
  const loops = [region.outer, ...region.holes];
  const built = loops.map((loop) => loopPoints(loop, sMax, opts.fanTolMm));
  // In relief review the sweep refuses near-reversals. A runaway concave
  // miter can put its foot at the far lip of a notch, collapsing the short
  // edge in OCCT. Limit only that tip to the supported projection envelope.
  if (opts.wallAngle) for (const { pts } of built) {
    for (const [i,p] of pts.entries()) {
      const velocity = len(p.w);
      if (velocity <= sweepLimits.shrinking) continue;
      // Keep the two faces planar. Moving just one end can twist a side
      // across its neighbour even when both root edges are individually valid.
      const run = Math.min(p.sMax, sweepLimits.expanding * sMax / velocity);
      for (const j of [i-1,i,i+1]) {
        const q = pts[(j+pts.length)%pts.length]!;
        q.sMax = Math.min(q.sMax, run);
      }
    }
  }
  let clamped = 0, total = 0;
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
  else if (ctx && sMax > 0)
    for (const { pts } of built)
      for (const p of pts) {
        const wl = len(p.w);
        if (wl < 1e-12) continue;
        total++;
        const d = mul(p.w, 1 / wl);
        const reach = p.sMax * wl;
        const m = opts.gapMarginMm;
        const hit = ctx.grid.castOwn(p.o, d, 2 * reach + 2 * m + 1e-6, ctx.index);
        let allowed = Math.max(0, Math.min(reach, hit / 2 - m));
        const ok = (t: number) => ctx.grid.nearestOther(add(p.o, mul(d, t)), ctx.index, t + m + 1e-6) >= t + m;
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
        }
      }
  // Flare changes gradually along each loop (1.1.3): every clamp or repair is a local cut, and a
  // point whose flare drops alone leaves a notch in the wall's foot (jagged edges on thickened
  // pictures). Lowering flare never needs the clamp again, so this only ever narrows the foot.
  for (const { pts } of built) smoothFlare(pts, FLARE_SLOPE);
  const pos = (p: RingPoint, s: number): Vec2 => add(p.o, mul(p.w, Math.min(s, p.sMax)));
  // Repair: wherever any ring crosses itself or another loop, halve the flare of the points
  // involved and try again. At zero flare every ring is the artwork itself.
  // Artwork whose outline touches itself (common after thickening) "crosses" even at zero flare:
  // once every point left in a crossing has no flare, nothing more can change, so stop (1.1.1: a
  // thickened picture spent all 40 rounds here, 6 s per region). After 8 halvings (1/256 of the
  // flare) a point that still crosses gets no flare at all.
  // In measured relief previews, preserve a positive run instead of forcing
  // a vertical wall during late repair. Verify every resulting CAD plane.
  let repairRounds = 0;
  // Every ring point of every loop, end to end (the same order as `built`), reused by every round.
  const all = built.flatMap(({ pts }) => pts);
  const flat = flatRings(built.map(({ pts }) => pts.length));
  const bad = new Uint8Array(all.length);
  for (let round = 0; round < 40; round++) {
    repairRounds = round + 1;
    bad.fill(0);
    for (let li = 1; li < levels.length; li++) {
      const s = levels[li]!.s;
      for (let k = 0; k < all.length; k++) {
        const p = all[k]!, m = Math.min(s, p.sMax);
        // The same arithmetic as pos(p, s).
        flat.xs[k] = p.o[0] + p.w[0] * m;
        flat.ys[k] = p.o[1] + p.w[1] * m;
      }
      markCrossings(flat, bad);
    }
    let changed = false;
    for (let k = 0; k < all.length; k++) {
      if (!bad[k]) continue;
      const p = all[k]!;
      if (p.sMax <= 0) continue;
      p.sMax = round >= (opts.wallAngle ? 20 : 8) ? 0 : Math.min(p.sMax, sMax) / 2;
      changed = true;
    }
    if (!changed) break;
    for (const { pts } of built) smoothFlare(pts, FLARE_SLOPE);
  }
  const walls: Facet[] = [];
  let outerEnd = 0;
  const baseRings: Ring[] = [];
  let maxFlare = 0;
  built.forEach(({ pts, first }, li) => {
    const loop = loops[li]!;
    const n = loop.length;
    const m = pts.length;
    // Use a finer weld in measured relief previews to avoid reversing shallow walls.
    // Close points become the same point in the ring itself,
    // so every facet that shares them stays consistent.
    const rings = levels.map((l) => {
      const mergeDistance = opts.wallAngle ? 1e-6 : 1e-4;
      const ring = pts.map((p) => [...pos(p, l.s), l.z] as [number, number, number]);
      for (let j = 1; j < ring.length; j++) {
        const a = ring[j - 1]!, b = ring[j]!;
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < mergeDistance) ring[j] = a;
      }
      const a = ring[ring.length - 1]!, b = ring[0]!;
      if (ring.length > 1 && Math.hypot(a[0] - b[0], a[1] - b[1]) < mergeDistance) ring[ring.length - 1] = b;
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
    if (li === 0) outerEnd = walls.length;
    baseRings.push(base);
    for (const p of pts) maxFlare = Math.max(maxFlare, Math.min(sMax, p.sMax) * len(p.w));
  });
  // Facets may be degenerate (repeated points where the flare is 0): drop repeated points / slivers.
  // They were built "edge forward, then down", which faces into the material: reverse to face out.
  // Where the clamp acts, a quad's corners are no longer coplanar: split it into two triangles.
  const cleanWalls = (facets: Facet[]) => facets
    .map((f) => dedupe(f).reverse())
    .flatMap((f) => {
      if (f.length !== 4 || planar(f)) return [f];
      const primary = [[f[0]!, f[1]!, f[2]!], [f[0]!, f[2]!, f[3]!]];
      if (!opts.wallAngle) return primary;
      // A twisted strip has two possible diagonals. Prefer the one with the
      // largest positive minimum subject to the nominal upper bound.
      // Both choices preserve the exact crown and root.
      const alternate = [[f[0]!, f[1]!, f[3]!], [f[1]!, f[2]!, f[3]!]];
      const limit = Math.atan2(sMax,H)*180/Math.PI + 1e-7;
      const score = (pair: Facet[]) => {
        const angles = pair.map(opts.wallAngle!);
        const low = Math.min(...angles), high = Math.max(...angles);
        if (low <= 0) return -Infinity;
        return high <= limit ? low : limit-high;
      };
      return score(alternate) > score(primary) ? alternate : primary;
    })
    .filter((f) => f.length >= 3 && facetArea(f) > 1e-12);
  const clean = cleanWalls(walls.slice(0,outerEnd));
  const outerWallCount = clean.length;
  for (const wall of cleanWalls(walls.slice(outerEnd))) clean.push(wall);
  // Mean share of the full flare actually used (1 = full draft and fillet everywhere).
  const limitedCorners: Vec2[] = [];
  let used = 0, possible = 0;
  for (const { pts } of built)
    for (const p of pts) {
      const wl = len(p.w);
      if (wl && p.sMax < sMax) limitedCorners.push(p.o);
      used += Math.min(sMax, p.sMax) * wl;
      possible += sMax * wl;
    }
  return {
    walls: clean, outerWallCount,
    top: region,
    base: { outer: baseRings[0]!, holes: baseRings.slice(1) },
    maxFlareMm: maxFlare,
    limitedCorners,
    clampedFraction: total ? clamped / total : 0,
    draftScale: possible > 0 ? used / possible : 1,
    repairRounds,
  };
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

