/** Synthetic anti-aliased rasters with analytically known geometry. */
import type { Raster } from '../src/types';

export type RGBA = [number, number, number, number];
/** A layer: colour and an inside test in pixel coordinates (pixel (i, j) covers [i, i+1] × [j, j+1]). */
export interface Layer {
  color: RGBA;
  inside: (x: number, y: number) => boolean;
}

/** Paint layers in order over `background`, with ss×ss supersampling for anti-aliasing. */
export function render(w: number, h: number, background: RGBA, layers: Layer[], ss = 8): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const acc: [number, number, number, number] = [0, 0, 0, 0];
      for (let sj = 0; sj < ss; sj++)
        for (let si = 0; si < ss; si++) {
          const x = i + (si + 0.5) / ss, y = j + (sj + 0.5) / ss;
          let c = background;
          for (const l of layers) if (l.inside(x, y)) c = l.color;
          // Premultiplied accumulation, so transparent samples do not darken edges.
          const a = c[3] / 255;
          acc[0] += c[0] * a;
          acc[1] += c[1] * a;
          acc[2] += c[2] * a;
          acc[3] += a;
        }
      const n = ss * ss;
      const a = acc[3]! / n;
      const k = (j * w + i) * 4;
      data[k] = a > 0 ? acc[0]! / n / a : 0;
      data[k + 1] = a > 0 ? acc[1]! / n / a : 0;
      data[k + 2] = a > 0 ? acc[2]! / n / a : 0;
      data[k + 3] = a * 255;
    }
  return { width: w, height: h, data };
}

export const BLACK: RGBA = [0, 0, 0, 255];
export const WHITE: RGBA = [255, 255, 255, 255];
export const CLEAR: RGBA = [0, 0, 0, 0];
export const BROWN: RGBA = [190, 140, 90, 255];

export const disk = (cx: number, cy: number, r: number) => (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
export const box = (x0: number, y0: number, x1: number, y1: number) => (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
export const ring = (cx: number, cy: number, r0: number, r1: number) => (x: number, y: number) => {
  const d = (x - cx) ** 2 + (y - cy) ** 2;
  return d <= r1 * r1 && d >= r0 * r0;
};
