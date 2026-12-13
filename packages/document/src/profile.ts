/**
 * Profile: closed 2D regions (from imported artwork) extruded along local Z. The regions are
 * stored in the node's local XY plane in millimetres; holes are kept as holes.
 */
import type { Aabb, Vec3 } from '@charm-studio/core';

export type Point2 = [number, number];

export interface ProfileRegion {
  /** Outer boundary, counter-clockwise; the closing edge is implicit. */
  outer: Point2[];
  /** Holes, clockwise. */
  holes: Point2[][];
}

/** Where the outline came from, for the user's information. */
export interface ProfileSource {
  kind: 'png' | 'svg';
  fileName: string;
}

/** Hard limits that keep hostile project files from exhausting memory. */
export const PROFILE_LIMITS = { maxRegions: 20_000, maxPointsPerNode: 2_000_000, maxHeightMm: 1000, maxExtentMm: 10_000 };

export function profilePointCount(regions: readonly ProfileRegion[]): number {
  let n = 0;
  for (const g of regions) {
    n += g.outer.length;
    for (const h of g.holes) n += h.length;
  }
  return n;
}

const ringArea = (r: readonly Point2[]) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j]![0] - r[i]![0]) * (r[j]![1] + r[i]![1]);
  return a / 2;
};

/** Readable error for invalid profile data, or null. */
export function validateProfile(regions: unknown, height: unknown): string | null {
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) return 'Height must be greater than 0 mm';
  if (height > PROFILE_LIMITS.maxHeightMm) return `Height must be at most ${PROFILE_LIMITS.maxHeightMm} mm`;
  if (!Array.isArray(regions) || regions.length === 0) return 'The outline has no regions';
  if (regions.length > PROFILE_LIMITS.maxRegions) return 'The outline has too many regions';
  let points = 0;
  const ring = (r: unknown, outer: boolean): string | null => {
    if (!Array.isArray(r) || r.length < 3) return 'An outline ring has fewer than 3 points';
    points += r.length;
    if (points > PROFILE_LIMITS.maxPointsPerNode) return 'The outline has too many points';
    for (const p of r) {
      if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'number' || typeof p[1] !== 'number' || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return 'An outline point is invalid';
      if (Math.abs(p[0]) > PROFILE_LIMITS.maxExtentMm || Math.abs(p[1]) > PROFILE_LIMITS.maxExtentMm) return 'An outline point is too far from the origin';
    }
    const a = ringArea(r as Point2[]);
    if (a === 0) return 'An outline ring has zero area';
    if (outer !== a > 0) return outer ? 'An outer boundary is clockwise' : 'A hole is counter-clockwise';
    return null;
  };
  for (const g of regions) {
    if (typeof g !== 'object' || g === null || Array.isArray(g)) return 'An outline region is invalid';
    const gr = g as Record<string, unknown>;
    const e = ring(gr.outer, true);
    if (e) return e;
    if (!Array.isArray(gr.holes)) return 'An outline region has invalid holes';
    for (const h of gr.holes) {
      const eh = ring(h, false);
      if (eh) return eh;
    }
  }
  return null;
}

/** Local bounds: the footprint of the outer boundaries, Z from 0 to height. */
export function profileBounds(regions: readonly ProfileRegion[], height: number): Aabb {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const g of regions)
    for (const [x, y] of g.outer) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  if (!(minX <= maxX)) return { min: [0, 0, 0], max: [0, 0, height] };
  return { min: [minX, minY, 0], max: [maxX, maxY, height] };
}

// Imported details keep their order across translation and scaling. The parent stamp ID
// plus this ordinal identifies a region. Shaped text can reflow and is excluded.
export const REGION_EDIT_POINT_LIMIT = 10_000;

export function regionCenter(region: ProfileRegion): Point2 {
  if (profilePointCount([region]) > REGION_EDIT_POINT_LIMIT) throw new Error('This region exceeds the interactive edit limit');
  const b = profileBounds([region], 1);
  return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];
}

export function profileSize(regions: readonly ProfileRegion[], height: number): Vec3 {
  const b = profileBounds(regions, height);
  return [b.max[0] - b.min[0], b.max[1] - b.min[1], height];
}

/**
 * Scale about the footprint centre by per-axis factors. Mirroring is done with the transform's
 * mirror flags, so factors must be positive.
 */
export function scaleProfile(regions: readonly ProfileRegion[], f: Vec3): ProfileRegion[] {
  if (!(f[0] > 0 && f[1] > 0)) throw new Error('Resize factors must be positive');
  const b = profileBounds(regions, 1);
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  const m = (p: Point2): Point2 => [cx + (p[0] - cx) * f[0], cy + (p[1] - cy) * f[1]];
  return regions.map((g) => ({ outer: g.outer.map(m), holes: g.holes.map((h) => h.map(m)) }));
}
