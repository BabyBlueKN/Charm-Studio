/** Area edits in the import dialog: pixel mapping and click picking (owner request, 2026-12-11). */
import { describe, expect, it } from 'vitest';
import { defaultContourOptions, totalArea, traceRaster, type Raster } from '@charm-studio/contours';
import { clickEdit, mmToPx, pxToMm } from './importEdits';

/** White picture with black pixels where `ink` says so (no anti-aliasing needed here). */
function picture(w: number, h: number, ink: (x: number, y: number) => boolean): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = ink(x + 0.5, y + 0.5) ? 0 : 255;
      data.set([v, v, v, 255], (y * w + x) * 4);
    }
  return { width: w, height: h, data };
}
const disk = (cx: number, cy: number, r: number) => (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const opts = { ...defaultContourOptions(), smoothing: 0 };

// A ring (frame) with a dot in its middle, and a stray speck at the top right.
const img = picture(200, 160, (x, y) => (disk(80, 80, 60)(x, y) && !disk(80, 80, 50)(x, y)) || disk(80, 80, 15)(x, y) || disk(180, 20, 6)(x, y));

describe('import area edits', () => {
  const a = traceRaster(img, opts);

  it('maps millimetres to source pixels and back', () => {
    for (const p of [[0, 0], [12.5, -7.25], [-30, 20]] as [number, number][]) {
      const q = pxToMm(a, mmToPx(a, p));
      expect(q[0]).toBeCloseTo(p[0], 9);
      expect(q[1]).toBeCloseTo(p[1], 9);
    }
    // The dot's centre (pixel 80, 80) is where the dot is in millimetres.
    const c = pxToMm(a, [80, 80]);
    const dot = a.detail.find((g) => g.holes.length === 0 && g.outer.some(([x]) => Math.abs(x - c[0]) < 20))!;
    const xs = dot.outer.map((p) => p[0]), ys = dot.outer.map((p) => p[1]);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(c[0], 1);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(c[1], 1);
  });

  it('a click on the speck removes just the speck', () => {
    const r = clickEdit(a, [a.detail], pxToMm(a, [180, 20]), 'remove');
    expect('edit' in r).toBe(true);
    const after = traceRaster(img, { ...opts, edits: [(r as { edit: never }).edit] });
    expect(after.detail).toHaveLength(2); // frame and dot
  });

  it('a click on the frame removes the frame and keeps the dot inside it', () => {
    const r = clickEdit(a, [a.detail], pxToMm(a, [80, 25]), 'remove');
    expect('edit' in r && r.edit.holes?.length).toBe(1);
    const after = traceRaster(img, { ...opts, edits: [(r as { edit: never }).edit], size: { mode: 'native' } });
    expect(after.detail).toHaveLength(2); // dot and speck
    const dot = after.detail.find((g) => Math.abs(totalArea([g]) - Math.PI * 225) < 30);
    expect(dot).toBeDefined();
  });

  it('a click inside the frame fills it (the dot is covered too)', () => {
    const r = clickEdit(a, [a.detail], pxToMm(a, [80, 40]), 'add');
    expect('edit' in r).toBe(true);
    const after = traceRaster(img, { ...opts, edits: [(r as { edit: never }).edit], size: { mode: 'native' } });
    const big = after.detail.reduce((m, g) => (totalArea([g]) > totalArea([m]) ? g : m));
    expect(big.holes).toHaveLength(0);
    expect(totalArea([big])).toBeCloseTo(Math.PI * 3600, -2);
  });

  it('a click where there is nothing to pick gives a hint instead', () => {
    expect('hint' in clickEdit(a, [a.detail], pxToMm(a, [150, 140]), 'remove')).toBe(true);
    expect('hint' in clickEdit(a, [a.detail], pxToMm(a, [150, 140]), 'add')).toBe(true);
    expect('hint' in clickEdit(a, [a.detail], pxToMm(a, [80, 40]), 'remove')).toBe(true); // inside the frame's counter
  });
});
