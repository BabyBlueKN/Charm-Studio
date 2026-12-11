/** Area edits after detection (owner request, 2026-12-11): remove or add areas of a traced picture. */
import { describe, expect, it } from 'vitest';
import { defaultContourOptions, polygonCoverage, totalArea, traceRaster, type AreaEdit, type Artwork, type ContourOptions, type Vec2 } from '../src/index';
import { BLACK, BROWN, CLEAR, WHITE, box, disk, render } from './fixtures';

const opts = (o: Partial<ContourOptions> = {}): ContourOptions => ({ ...defaultContourOptions(), smoothing: 0, ...o });
const rectPx = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const toPx = (a: Artwork, [x, y]: Vec2): Vec2 => [x / a.scale[0] + a.pixelOrigin![0], -y / a.scale[1] + a.pixelOrigin![1]];
const bboxPx = (a: Artwork) => {
  const pts = a.detail.flatMap((g) => g.outer).map((p) => toPx(a, p));
  return { minX: Math.min(...pts.map((p) => p[0])), maxX: Math.max(...pts.map((p) => p[0])), minY: Math.min(...pts.map((p) => p[1])), maxY: Math.max(...pts.map((p) => p[1])) };
};

describe('polygon coverage', () => {
  /** Coverage 0..1 per pixel, from the signed distance. */
  const cover = (poly: Vec2[], w: number, h: number) => {
    const c = new Float32Array(w * h);
    polygonCoverage([poly], w, h, (k, d) => (c[k] = Math.max(0, Math.min(1, 0.5 + d))));
    return c;
  };
  it('covers a pixel-aligned square exactly and puts a half-pixel edge through the centre', () => {
    expect(cover(rectPx(2, 2, 6, 6), 10, 10).reduce((s, v) => s + v, 0)).toBeCloseTo(16, 6);
    const d = cover(rectPx(2, 2, 6.5, 6), 10, 10);
    expect(d[3 * 10 + 6]).toBeCloseTo(0.5, 6); // the edge runs through this pixel's centre
    expect(d.reduce((s, v) => s + v, 0)).toBeCloseTo(18, 6);
  });
  it('fills a concave lasso by the even-odd rule, clipped to the image', () => {
    // A U shape shifted 5 px off the left edge: arms at x −3..3 and 7..13, the notch x 3..7 below y 8.
    const u: Vec2[] = [[-3, 2], [13, 2], [13, 18], [7, 18], [7, 8], [3, 8], [3, 18], [-3, 18]];
    const c = cover(u, 20, 20);
    expect(c[10 * 20 + 5]).toBe(0); // in the notch
    expect(c[10 * 20 + 0]).toBe(1); // left arm
    expect(c[10 * 20 + 10]).toBe(1); // right arm
    expect(c[5 * 20 + 5]).toBe(1); // above the notch
    expect(c[10 * 20 + 15]).toBe(0); // right of the shape
  });
});

describe('area edits on traced pictures', () => {
  // Two black disks on white: a large one (the artwork) and a small stray mark.
  const img = render(200, 120, WHITE, [
    { color: BLACK, inside: disk(70, 60, 40) },
    { color: BLACK, inside: disk(170, 20, 8) },
  ]);

  it('reports where source pixels land, so drawn areas can be mapped back', () => {
    const a = traceRaster(img, opts());
    const b = bboxPx(a);
    // The footprint spans both disks: x 30..178, y 12..100 in pixels.
    expect(b.minX).toBeCloseTo(30, 0);
    expect(b.maxX).toBeCloseTo(178, 0);
    expect(b.minY).toBeCloseTo(12, 0);
    expect(b.maxY).toBeCloseTo(100, 0);
  });

  it('removing the stray mark drops it and resizes the artwork from what remains', () => {
    const edits: AreaEdit[] = [{ mode: 'remove', points: rectPx(155, 5, 190, 35) }];
    const a = traceRaster(img, opts({ edits }));
    expect(a.detail).toHaveLength(1);
    expect(a.silhouette).toHaveLength(1);
    // The remaining disk now fills the 65 mm footprint.
    expect(a.widthMm).toBeCloseTo(65, 1);
    expect(a.heightMm).toBeCloseTo(65, 1);
    const b = bboxPx(a);
    expect(b.minX).toBeCloseTo(30, 0);
    expect(b.maxX).toBeCloseTo(110, 0);
  });

  it('keeps edits in place when the size changes (they are in pixels, not millimetres)', () => {
    const edits: AreaEdit[] = [{ mode: 'remove', points: rectPx(155, 5, 190, 35) }];
    const a = traceRaster(img, opts({ edits, size: { mode: 'fit', longestMm: 30 } }));
    expect(a.detail).toHaveLength(1);
    expect(a.widthMm).toBeCloseTo(30, 1);
  });

  it('adding an area joins it to the artwork with the drawn edge (sub-pixel, not a staircase)', () => {
    // A bar from the big disk to the right edge, 10.5 px tall.
    const edits: AreaEdit[] = [{ mode: 'add', points: rectPx(100, 55, 150.25, 65.5) }];
    const a = traceRaster(img, opts({ edits, size: { mode: 'native' } }));
    const b = bboxPx(a);
    expect(b.maxX).toBeCloseTo(178, 0); // the stray mark is still there
    // The bar's right end is where it was drawn (native size: 1 px = 1 mm).
    const bar = a.detail.find((g) => g.outer.some((p) => Math.abs(toPx(a, p)[0] - 150.25) < 0.05));
    expect(bar).toBeDefined();
    const plain = traceRaster(img, opts({ size: { mode: 'native' } }));
    expect(totalArea(a.detail) - totalArea(plain.detail)).toBeGreaterThan(30 * 10.5 * 0.95);
  });

  it('a later edit wins where edits overlap', () => {
    const removeAll: AreaEdit = { mode: 'remove', points: rectPx(0, 0, 200, 120) };
    const addBack: AreaEdit = { mode: 'add', points: rectPx(20, 20, 60, 50) };
    const a = traceRaster(img, opts({ edits: [removeAll, addBack], size: { mode: 'native' } }));
    expect(totalArea(a.detail)).toBeCloseTo(40 * 30, -1);
    const none = traceRaster(img, opts({ edits: [addBack, removeAll] }));
    expect(none.detail).toHaveLength(0);
    expect(none.issues.some((i) => i.code === 'empty')).toBe(true);
  });

  it('removing a feature inside the footprint leaves the silhouette (cutter outline) alone', () => {
    // A brown face with a black eye: removing the eye keeps the face's outline.
    const face = render(160, 160, CLEAR, [
      { color: BROWN, inside: disk(80, 80, 60) },
      { color: BLACK, inside: disk(60, 60, 10) },
      { color: BLACK, inside: box(70, 100, 110, 108) },
    ]);
    const before = traceRaster(face, opts());
    const after = traceRaster(face, opts({ edits: [{ mode: 'remove', points: rectPx(45, 45, 75, 75) }] }));
    expect(after.detail.length).toBe(before.detail.length - 1);
    expect(totalArea(after.silhouette)).toBeCloseTo(totalArea(before.silhouette), 0);
  });

  it('an edit with a hole leaves what is inside the hole alone (removing a frame keeps the logo)', () => {
    const framed = render(160, 160, WHITE, [
      { color: BLACK, inside: (x, y) => disk(80, 80, 70)(x, y) && !disk(80, 80, 60)(x, y) },
      { color: BLACK, inside: disk(80, 80, 20) },
    ]);
    const plain = traceRaster(framed, opts({ size: { mode: 'native' } }));
    expect(plain.detail).toHaveLength(2);
    const circle = (r: number): Vec2[] => Array.from({ length: 96 }, (_, i) => [80 + r * Math.cos((i / 96) * 2 * Math.PI), 80 + r * Math.sin((i / 96) * 2 * Math.PI)] as Vec2);
    const a = traceRaster(framed, opts({ edits: [{ mode: 'remove', points: circle(72), holes: [circle(58)] }], size: { mode: 'native' } }));
    expect(a.detail).toHaveLength(1);
    expect(totalArea(a.detail)).toBeCloseTo(Math.PI * 400, -1);
  });

  it('removing at the footprint edge trims the silhouette too', () => {
    const face = render(160, 160, CLEAR, [{ color: BROWN, inside: disk(80, 80, 60) }]);
    const before = traceRaster(face, opts({ size: { mode: 'native' } }));
    const after = traceRaster(face, opts({ edits: [{ mode: 'remove', points: rectPx(0, 0, 160, 40) }], size: { mode: 'native' } }));
    expect(totalArea(after.silhouette)).toBeLessThan(totalArea(before.silhouette) * 0.95);
  });
});
