/**
 * Robust 2D booleans and offsets on regions, via Clipper2 (integer coordinates).
 * Coordinates are quantised to 1e-4 mm, far below every manufacturing tolerance.
 */
import {
  ClipperOffset,
  ClipType,
  EndType,
  FillRule,
  JoinType,
  PolyTree64,
  booleanOpWithPolyTree,
  inflatePaths,
  simplifyPaths,
  type Path64,
  type Paths64,
  type PolyPath64,
} from 'clipper2-ts';
import type { Bounds2, Region, Ring, Vec2 } from './types';

export const SCALE = 1e4;
export { FillRule };

const toPath = (r: Ring): Path64 => r.map(([x, y]) => ({ x: Math.round(x * SCALE), y: Math.round(y * SCALE) }));
const fromPath = (p: Path64): Ring => p.map((q) => [q.x / SCALE, q.y / SCALE] as Vec2);

/** Signed area (positive = counter-clockwise). */
export function ringArea(r: Ring): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j]![0] - r[i]![0]) * (r[j]![1] + r[i]![1]);
  return a / 2;
}

export function regionArea(g: Region): number {
  return Math.abs(ringArea(g.outer)) - g.holes.reduce((s, h) => s + Math.abs(ringArea(h)), 0);
}

export const totalArea = (rs: Region[]) => rs.reduce((s, g) => s + regionArea(g), 0);

export function regionsToPaths(rs: Region[]): Paths64 {
  const out: Paths64 = [];
  for (const g of rs) {
    out.push(toPath(ringArea(g.outer) >= 0 ? g.outer : [...g.outer].reverse()));
    for (const h of g.holes) out.push(toPath(ringArea(h) <= 0 ? h : [...h].reverse()));
  }
  return out;
}

const ringsToPaths = (rings: Ring[]): Paths64 => rings.filter((r) => r.length >= 3).map(toPath);

function treeToRegions(tree: PolyPath64): Region[] {
  const out: Region[] = [];
  const visit = (node: PolyPath64) => {
    for (let i = 0; i < node.count; i++) {
      const outer = node.child(i);
      if (!outer.poly || outer.poly.length < 3) continue;
      const holes: Ring[] = [];
      for (let j = 0; j < outer.count; j++) {
        const hole = outer.child(j);
        if (hole.poly && hole.poly.length >= 3) holes.push(orient(fromPath(hole.poly), false));
        visit(hole); // islands inside this hole
      }
      out.push({ outer: orient(fromPath(outer.poly), true), holes });
    }
  };
  visit(tree);
  return out;
}

function orient(r: Ring, ccw: boolean): Ring {
  return ringArea(r) >= 0 === ccw ? r : r.reverse();
}

function run(type: ClipType, subject: Paths64, clip: Paths64 | null, fill: FillRule): Region[] {
  const tree = new PolyTree64();
  booleanOpWithPolyTree(type, subject, clip, tree, fill);
  return treeToRegions(tree);
}

/** Turn arbitrary closed rings (possibly self-intersecting or overlapping) into valid regions. */
export function ringsToRegions(rings: Ring[], fill: FillRule = FillRule.EvenOdd): Region[] {
  return run(ClipType.Union, ringsToPaths(rings), null, fill);
}

/** Normalise regions: merge overlaps, fix orientation and self-intersections. */
export const normalize = (rs: Region[]) => run(ClipType.Union, regionsToPaths(rs), null, FillRule.NonZero);
export const union = (a: Region[], b: Region[]) => run(ClipType.Union, regionsToPaths(a), regionsToPaths(b), FillRule.NonZero);
export const difference = (a: Region[], b: Region[]) => run(ClipType.Difference, regionsToPaths(a), regionsToPaths(b), FillRule.NonZero);
export const intersection = (a: Region[], b: Region[]) => run(ClipType.Intersection, regionsToPaths(a), regionsToPaths(b), FillRule.NonZero);

/** Round offset by `delta` mm (negative shrinks). */
export function offset(rs: Region[], delta: number, arcToleranceMm = 0.002): Region[] {
  if (rs.length === 0) return [];
  if (delta === 0) return normalize(rs);
  // ClipperOffset already unions the result. Request its hierarchy directly.
  const engine = new ClipperOffset(2, Math.max(1, arcToleranceMm * SCALE));
  engine.addPaths(regionsToPaths(rs), JoinType.Round, EndType.Polygon);
  const tree = new PolyTree64();
  engine.execute(delta * SCALE, tree);
  return treeToRegions(tree);
}

/**
 * `offset` for searching (thin parts, narrow gaps), several times as fast on smooth outlines. Clipper
 * gives every point of a curve two or three points and, on the inner side, a tiny loop to clear away.
 * Where the outline hardly turns, one point does: exact on the inner side, and within a quarter of
 * the tolerance of the arc on the outer. Real corners get Clipper's own arcs and loops.
 */
export function searchOffset(rs: Region[], delta: number, arcToleranceMm: number): Region[] {
  if (rs.length === 0) return [];
  if (delta === 0) return normalize(rs);
  const d = delta * SCALE, r = Math.abs(d), tol = Math.max(1, arcToleranceMm * SCALE);
  const step = 2 * Math.acos(Math.max(0, 1 - tol / r)), slight = 1 / (1 + tol / (4 * r));
  const out: Paths64 = [];
  for (const path of regionsToPaths(rs)) {
    const ps = path.filter((p, i) => { const q = path[(i + 1) % path.length]!; return p.x !== q.x || p.y !== q.y; }), n = ps.length;
    if (n < 3) continue;
    // Outward normal and length of the edge from each point; how sharply the outline turns there.
    const nx = new Float64Array(n), ny = new Float64Array(n), len = new Float64Array(n), turn = new Float64Array(n), used = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p = ps[i]!, q = ps[(i + 1) % n]!, l = Math.hypot(q.x - p.x, q.y - p.y);
      nx[i] = (q.y - p.y) / l;
      ny[i] = (p.x - q.x) / l;
      len[i] = l;
    }
    for (let i = 0; i < n; i++) {
      const h = (i + n - 1) % n;
      turn[i] = Math.atan2(nx[h]! * ny[i]! - ny[h]! * nx[i]!, nx[h]! * nx[i]! + ny[h]! * ny[i]!);
      // The part of both edges that an inner corner takes away.
      if (turn[i]! * d < 0) used[i] = r * Math.tan(Math.min(1.5, Math.abs(turn[i]!) / 2));
    }
    const to: Path64 = [];
    const add = (x: number, y: number) => to.push({ x: Math.round(x), y: Math.round(y) });
    for (let i = 0; i < n; i++) {
      const h = (i + n - 1) % n, p = ps[i]!, half = Math.cos(turn[i]! / 2), inner = turn[i]! * d < 0;
      const one = inner ? Math.abs(turn[i]!) < 1 && len[h]! >= used[h]! + used[i]! && len[i]! >= used[i]! + used[(i + 1) % n]! : half >= slight;
      if (one) {
        const k = d / (2 * half * half);
        add(p.x + (nx[h]! + nx[i]!) * k, p.y + (ny[h]! + ny[i]!) * k);
        continue;
      }
      add(p.x + nx[h]! * d, p.y + ny[h]! * d);
      if (inner) to.push(p);
      else {
        const m = Math.ceil(Math.abs(turn[i]!) / step);
        for (let k = 1; k < m; k++) {
          const a = (turn[i]! * k) / m, c = Math.cos(a), s = Math.sin(a);
          add(p.x + (nx[h]! * c - ny[h]! * s) * d, p.y + (nx[h]! * s + ny[h]! * c) * d);
        }
      }
      add(p.x + nx[i]! * d, p.y + ny[i]! * d);
    }
    out.push(to);
  }
  return run(ClipType.Union, out, null, FillRule.Positive);
}

/** Thicken open polylines into closed outlines (SVG strokes). */
export function strokePolylines(lines: Ring[], width: number, closed: boolean[], cap: 'butt' | 'round' | 'square', join: 'miter' | 'round' | 'bevel', miterLimit = 4): Region[] {
  const jt = join === 'round' ? JoinType.Round : join === 'bevel' ? JoinType.Bevel : JoinType.Miter;
  const all: Paths64 = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.length < 2) continue;
    const et = closed[i] ? EndType.Joined : cap === 'round' ? EndType.Round : cap === 'square' ? EndType.Square : EndType.Butt;
    all.push(...inflatePaths([toPath(l)], (width / 2) * SCALE, jt, et, miterLimit, 0.002 * SCALE));
  }
  return run(ClipType.Union, all, null, FillRule.NonZero);
}

/** Remove vertices that deviate less than `eps` mm from a straight line (shape changes by at most `eps`), then repair. */
export function simplify(rs: Region[], eps: number): Region[] {
  if (rs.length === 0) return rs;
  return run(ClipType.Union, simplifyPaths(regionsToPaths(rs), eps * SCALE, true), null, FillRule.NonZero);
}

/** Morphological opening: removes every part narrower than 2r. */
export const opening = (rs: Region[], r: number, arcToleranceMm?: number) => offset(offset(rs, -r, arcToleranceMm), r, arcToleranceMm);
/** Morphological closing: fills every gap narrower than 2r. */
export const closing = (rs: Region[], r: number, arcToleranceMm?: number) => offset(offset(rs, r, arcToleranceMm), -r, arcToleranceMm);

export function bounds(rs: Region[]): Bounds2 | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const g of rs)
    for (const [x, y] of g.outer) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  return minX <= maxX ? { min: [minX, minY], max: [maxX, maxY] } : null;
}

/** Map every point. Pass `mirrors` for a reflecting map: rings are reversed to keep outer CCW, holes CW. */
export function mapRegions(rs: Region[], f: (p: Vec2) => Vec2, mirrors = false): Region[] {
  const m = (r: Ring) => (mirrors ? r.map(f).reverse() : r.map(f));
  return rs.map((g) => ({ outer: m(g.outer), holes: g.holes.map(m) }));
}

/** Axis-aligned rectangle region. */
export const rect = (minX: number, minY: number, maxX: number, maxY: number): Region => ({
  outer: [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ],
  holes: [],
});

/** Connected regions whose bounds overlap `b`. */
export function regionBounds(g: Region): Bounds2 {
  return bounds([g])!;
}
const overlaps = (a: Bounds2, b: Bounds2) => a.min[0] <= b.max[0] && b.min[0] <= a.max[0] && a.min[1] <= b.max[1] && b.min[1] <= a.max[1];

// A box with no boundary nearby lies entirely inside or outside a region.
// Return 0 for ambiguous cases and leave those to the full polygon boolean.
function classifyBox(g: Region, x: number, y: number, right: number, top: number): number {
  let winding = 0;
  for (const ring of [g.outer, ...g.holes]) {
    let a = ring[ring.length - 1]!;
    let turns = 0;
    for (const p of ring) {
      if (!(a[1] < y && p[1] < y || a[1] > top && p[1] > top ||
            a[0] < x && p[0] < x || a[0] > right && p[0] > right)) return 0;
      if (a[0] > right && p[0] > right) turns += Number(p[1] > y) - Number(a[1] > y);
      a = p;
    }
    winding += ring === g.outer ? Math.abs(turns) : -Math.abs(turns);
  }
  return winding === 0 ? -1 : 1;
}

// Only large outlines justify an extra edge scan before clipping.
const SCAN_THRESHOLD = 80;

export function mayIntersect(g: Region, b: Bounds2): boolean {
  const pad = 2 / SCALE;
  return g.outer.length < SCAN_THRESHOLD || classifyBox(g,
    b.min[0] - pad, b.min[1] - pad, b.max[0] + pad, b.max[1] + pad) >= 0;
}

/** The paths cut to a box, a hair wider. Edges may run to and fro along its border: good for the area inside, not as an outline. */
function inBox(paths: Paths64, b: Bounds2): Paths64 {
  const out: Paths64 = [];
  for (let path of paths) {
    if (path.length > 8) for (const [axis, sign, lim] of [['x', 1, b.max[0]], ['x', -1, -b.min[0]], ['y', 1, b.max[1]], ['y', -1, -b.min[1]]] as const) {
      const most = Math.ceil(lim * SCALE) + 2, next: Path64 = [];
      let p = path[path.length - 1], pd = p ? sign * p[axis] - most : 0;
      for (const q of path) {
        const qd = sign * q[axis] - most;
        if (pd > 0 !== qd > 0) {
          const t = pd / (pd - qd);
          next.push({ x: Math.round(p!.x + t * (q.x - p!.x)), y: Math.round(p!.y + t * (q.y - p!.y)) });
        }
        if (qd <= 0) next.push(q);
        p = q;
        pd = qd;
      }
      path = next;
    }
    if (path.length > 2) out.push(path);
  }
  return out;
}

// Try to certify an overlap with a small interior square before intersecting
// a thin fragment with a many-thousand-point parent. Leave room for rounding.
export function overlapsArea(part: Region, mask: Region[], minArea: number): boolean {
  const b = regionBounds(part);
  if (minArea <= 0) return true;
  const near = mask.filter(g => mayIntersect(g, b));
  if (!near.length) return false;
  if (near.length === 1 && near[0]!.outer.length >= SCAN_THRESHOLD) {
    const r = Math.sqrt(minArea) + 2 / SCALE;
    const y = (b.min[1] + b.max[1]) / 2;
    const xs: number[] = [];
    for (const ring of [part.outer, ...part.holes]) {
      let a = ring[ring.length - 1]!;
      for (const p of ring) {
        if ((a[1] > y) !== (p[1] > y)) xs.push(a[0] + (y - a[1]) * (p[0] - a[0]) / (p[1] - a[1]));
        a = p;
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 2) {
      const x = (xs[i - 1]! + xs[i]!) / 2;
      if (classifyBox(part, x - r, y - r, x + r, y + r) > 0 &&
          classifyBox(near[0]!, x - r, y - r, x + r, y + r) > 0) return true;
    }
  }
  // Only what lies in the part's own box counts: most of a large mask is cut away before the clipping.
  return totalArea(run(ClipType.Intersection, regionsToPaths([part]), inBox(regionsToPaths(near), b), FillRule.NonZero)) >= minArea;
}

/** Regions of `parts` that overlap `mask` with at least `minArea` of area. */
export function touching(parts: Region[], mask: Region[], minArea = 1e-6): Region[] {
  if (mask.length === 0) return [];
  const mb = mask.map(regionBounds);
  return parts.filter((p) => {
    const pb = regionBounds(p);
    const near = mask.filter((_, i) => overlaps(pb, mb[i]!));
    return near.length > 0 && overlapsArea(p, near, minArea);
  });
}

export const countPoints = (rs: Region[]) => rs.reduce((s, g) => s + g.outer.length + g.holes.reduce((t, h) => t + h.length, 0), 0);
export const countHoles = (rs: Region[]) => rs.reduce((s, g) => s + g.holes.length, 0);
