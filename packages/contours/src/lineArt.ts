import { analyzeWidths } from './analysis';
import { defaultContourOptions, traceRaster } from './pipeline';
import type { Raster, Region } from './types';

export interface LineArtSpot {
  /** Typical width in mm at the final size. */
  widthMm: number;
  /** Where it is, as fractions of the drawing's bounds: 0 = left / top, 1 = right / bottom. */
  x: number;
  y: number;
}

export interface LineArtMeasure {
  /** Gaps and counters narrower than the minimum gap (separate lines too close, or touching). */
  gaps: LineArtSpot[];
  /** Lines thinner than the minimum feature width (the import thickens these). */
  thin: LineArtSpot[];
  /** Longest side of the traced drawing in mm, before the rotation (the rotated drawing is the requested size). */
  longestMm: number;
}

/**
 * Measure a redrawn line drawing the way the picture import will build it: traced at its final
 * size after the panel's rotation, then checked against the standard's minimum line width and gap
 * (redraw check loop: gaps under the minimum are hard problems, owner's pram 2026-12-15).
 */
export function measureLineArt(img: Raster, o: { angleDeg: number; longestMm: number; minFeatureWidthMm: number; minGapMm: number }): LineArtMeasure {
  // The import fits the rotated drawing's ink to the size: find the same scale on the unrotated pixels.
  const { width: W, height: H, data } = img;
  const t = (o.angleDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const a = data[i + 3]! / 255;
      const lum = (0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) * a + 255 * (1 - a);
      if (lum >= 128) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const u = x * c - y * s, v = x * s + y * c;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
  }
  if (x1 < 0) return { gaps: [], thin: [], longestMm: 0 };
  const straight = Math.max(x1 - x0, y1 - y0) + 1, turned = Math.max(u1 - u0, v1 - v0) + 1;
  const fit = (o.longestMm * straight) / turned;
  const art = traceRaster(img, { ...defaultContourOptions(), size: { mode: 'fit', longestMm: fit } });
  const a = analyzeWidths(art.detail, { minFeatureWidthMm: o.minFeatureWidthMm, minGapMm: o.minGapMm });
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const g of art.detail) {
    for (const [x, y] of g.outer) {
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
  }
  const spot = (r: Region, widthMm: number): LineArtSpot => {
    let sx = 0, sy = 0;
    for (const [x, y] of r.outer) {
      sx += x;
      sy += y;
    }
    const n = Math.max(1, r.outer.length);
    const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
    // y is up in mm: 0 at the top of the drawing.
    return { widthMm: Math.round(widthMm * 100) / 100, x: round((sx / n - bx0) / Math.max(1e-9, bx1 - bx0)), y: round((by1 - sy / n) / Math.max(1e-9, by1 - by0)) };
  };
  return {
    gaps: a.narrowGaps.map((r, i) => spot(r, a.gapWidthsMm[i]!)),
    thin: a.thin.map((r, i) => spot(r, a.thinWidthsMm[i]!)),
    longestMm: Math.max(bx1 - bx0, by1 - by0),
  };
}

/** Plain words for a spot, for the redraw instruction: "upper left", "centre", "lower right". */
export function spotWords(p: { x: number; y: number }): string {
  const v = p.y < 0.34 ? 'upper' : p.y > 0.66 ? 'lower' : '';
  const h = p.x < 0.34 ? 'left' : p.x > 0.66 ? 'right' : '';
  return v && h ? `${v} ${h}` : v ? `${v} middle` : h ? `middle ${h}` : 'centre';
}
