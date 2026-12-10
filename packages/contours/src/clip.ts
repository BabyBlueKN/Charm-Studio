/**
 * Robust 2D booleans and offsets on regions, via Clipper2 (integer coordinates).
 * Coordinates are quantised to 1e-4 mm, far below every manufacturing tolerance.
 */
import {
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
  const paths = inflatePaths(regionsToPaths(rs), delta * SCALE, JoinType.Round, EndType.Polygon, 2, Math.max(1, arcToleranceMm * SCALE));
  return run(ClipType.Union, paths, null, FillRule.NonZero);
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

/** Regions of `parts` that overlap `mask` with at least `minArea` of area. */
export function touching(parts: Region[], mask: Region[], minArea = 1e-6): Region[] {
  if (mask.length === 0) return [];
  const mb = mask.map(regionBounds);
  return parts.filter((p) => {
    const pb = regionBounds(p);
    const near = mask.filter((_, i) => overlaps(pb, mb[i]!));
    return near.length > 0 && totalArea(intersection([p], near)) >= minArea;
  });
}

export const countPoints = (rs: Region[]) => rs.reduce((s, g) => s + g.outer.length + g.holes.reduce((t, h) => t + h.length, 0), 0);
export const countHoles = (rs: Region[]) => rs.reduce((s, g) => s + g.holes.length, 0);
