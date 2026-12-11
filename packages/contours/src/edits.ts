/**
 * Area edits on a traced picture (owner request, 2026-12-11): after seeing the detected outline,
 * the user removes areas (specks, a watermark, a feature they do not want) or adds areas the
 * detection missed (a faint line, a counter to fill).
 *
 * Edits are polygons in source-image pixels (x right, y down), so they stay put when the size,
 * threshold or smoothing change, or when an edit itself changes the artwork's bounds. They are
 * applied to the scalar fields before tracing, in order (a later edit wins where edits overlap).
 * Edges are anti-aliased from their exact distance, so a drawn edge becomes a sub-pixel boundary
 * rather than a pixel staircase.
 *
 * Removing an area inside the footprint only cuts a hole in the silhouette field, and the
 * silhouette keeps outer boundaries only, so removing an eye leaves the cutter outline alone while
 * removing something at the edge (or a stray mark outside) changes it.
 */
import type { Fields } from './raster';
import type { Vec2 } from './types';

export interface AreaEdit {
  mode: 'remove' | 'add';
  /** Closed polygon in source-image pixels (x right, y down). */
  points: Vec2[];
  /** Areas inside `points` that the edit leaves alone (a clicked piece's counters, with what is in them). */
  holes?: Vec2[][];
}

/** Distance from a point to a segment. */
function segDist(px: number, py: number, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2)) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}

/** Even-odd inside test over all rings. */
function inside(px: number, py: number, rings: readonly (readonly Vec2[])[]): boolean {
  let c = false;
  for (const poly of rings)
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i]!, b = poly[j]!;
      if (a[1] > py !== b[1] > py && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
  return c;
}

/**
 * Signed distance (pixels, inside positive, clamped to ±1) from each pixel centre to an area given
 * as rings (even-odd: an outline and its holes): calls `set(index, d)` for every pixel with d > −1.
 * Interior pixels (d = 1) come from scanlines; pixels within a pixel of an edge from the exact
 * distance. A field set to iso + k·d crosses iso exactly on the drawn edge under marching squares'
 * linear interpolation. Cost is proportional to the covered area plus the perimeter.
 */
export function polygonCoverage(rings: readonly (readonly Vec2[])[], w: number, h: number, set: (i: number, d: number) => void): void {
  rings = rings.filter((r) => r.length >= 3);
  if (!rings.length) return;
  const edges: [Vec2, Vec2][] = [];
  for (const r of rings) for (let e = 0; e < r.length; e++) edges.push([r[e]!, r[(e + 1) % r.length]!]);
  // Pixels near an edge (centre within one pixel): exact distance.
  const near = new Map<number, number>();
  for (const [a, b] of edges) {
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - 1.5)), x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0]) + 0.5));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - 1.5)), y1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1]) + 0.5));
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const d = segDist(i + 0.5, j + 0.5, a, b);
        if (d >= 1) continue;
        const k = j * w + i;
        const old = near.get(k);
        if (old === undefined || d < old) near.set(k, d);
      }
  }
  for (const [k, d] of near) {
    const i = k % w, j = (k - i) / w;
    set(k, inside(i + 0.5, j + 0.5, rings) ? d : -d);
  }
  // Interior: scanlines through pixel centres (even-odd), skipping the edge pixels done above.
  let minY = Infinity, maxY = -Infinity;
  for (const r of rings)
    for (const p of r) {
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    }
  const xs: number[] = [];
  for (let j = Math.max(0, Math.floor(minY)); j <= Math.min(h - 1, Math.ceil(maxY)); j++) {
    const y = j + 0.5;
    xs.length = 0;
    for (const [a, b] of edges) if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    xs.sort((p, q) => p - q);
    for (let s = 0; s + 1 < xs.length; s += 2) {
      // Pixel centres i + 0.5 strictly inside (xs[s], xs[s + 1]).
      const i0 = Math.max(0, Math.ceil(xs[s]! - 0.5)), i1 = Math.min(w - 1, Math.floor(xs[s + 1]! - 0.5));
      for (let i = i0; i <= i1; i++) {
        const k = j * w + i;
        if (!near.has(k)) set(k, 1);
      }
    }
  }
}

function range(f: Float32Array, iso: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < f.length; i++) {
    const v = f[i]!;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  // A uniform field (nothing found, or everything ink) still needs values either side of iso.
  return [Math.min(lo, iso - 1), Math.max(hi, iso + 1)];
}

/** Apply area edits to the fields in place (both the detail and the silhouette field). */
export function applyAreaEdits(f: Fields, edits: readonly AreaEdit[]): void {
  if (!edits.length) return;
  const fields: [Float32Array, number][] = [[f.detail, f.detailIso]];
  if (f.silhouette !== f.detail) fields.push([f.silhouette, f.silhouetteIso]);
  const ranges = fields.map(([a, iso]) => {
    const [lo, hi] = range(a, iso);
    // The same slope on both sides of iso keeps the interpolated edge on the drawn one.
    return { lo, hi, k: Math.min(hi - iso, iso - lo) };
  });
  for (const e of edits) {
    polygonCoverage([e.points, ...(e.holes ?? [])], f.width, f.height, (idx, d) => {
      fields.forEach(([a, iso], n) => {
        const { lo, hi, k } = ranges[n]!;
        if (e.mode === 'add') a[idx] = Math.max(a[idx]!, d >= 1 ? hi : iso + k * d);
        else a[idx] = Math.min(a[idx]!, d >= 1 ? lo : iso - k * d);
      });
    });
  }
}
