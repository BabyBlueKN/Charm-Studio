import { describe, expect, it } from 'vitest';
import { countHoles, defaultContourOptions, marchingSquares, ringArea, totalArea, traceRaster, validateRegions, type ContourOptions } from '../src/index';
import { computeFields } from '../src/raster';
import { sizeRaster, tracePixels } from '../src/pipeline';
import { BLACK, BROWN, CLEAR, WHITE, box, disk, render, ring } from './fixtures';

const opts = (o: Partial<ContourOptions> = {}): ContourOptions => ({ ...defaultContourOptions(), ...o });

it('reuses pixel rings without carrying physical noise removal across size trials', () => {
  const img = render(100, 100, CLEAR, [
    { color: BLACK, inside: disk(50, 50, 32) },
    { color: BLACK, inside: box(4, 4, 7, 7) },
  ]);
  const options = opts({ noiseAreaMm2: 1 });
  const rings = tracePixels(img, options);
  for (const longestMm of [12, 90, 12]) {
    const trial = opts({ ...options, size: { mode: 'fit', longestMm } });
    const resized = sizeRaster(structuredClone(rings), trial);
    expect(resized).toEqual(traceRaster(img, trial));
    expect(resized.detail).toHaveLength(longestMm === 12 ? 1 : 2);
  }
});

describe('marching squares', () => {
  it('traces a filled 3 × 2 block exactly on pixel boundaries, closed against the image edge', () => {
    const f = [0, 0, 0, 0, 0, 1, 1, 1, 0, 1, 1, 1];
    const rings = marchingSquares(f, 4, 3, 0.5);
    expect(rings).toHaveLength(1);
    // A binary field has no sub-pixel information: each convex corner is cut by half a pixel diagonal.
    expect(Math.abs(ringArea(rings[0]!))).toBeCloseTo(6 - 4 / 8, 9);
    const xs = rings[0]!.map((p) => p[0]), ys = rings[0]!.map((p) => p[1]);
    expect(Math.min(...xs)).toBe(1);
    expect(Math.max(...xs)).toBe(4); // pixel 3 extends to the image edge at x = 4
    expect(Math.min(...ys)).toBe(1);
    expect(Math.max(...ys)).toBe(3);
  });
  it('keeps diagonal neighbours apart or together according to the saddle centre', () => {
    // Checkerboard 2 × 2: centre average 0.5 is not above iso 0.5 → two separate pixels.
    const rings = marchingSquares([1, 0, 0, 1], 2, 2, 0.5);
    expect(rings).toHaveLength(2);
    // Lower iso: centre counts as inside → one connected shape.
    expect(marchingSquares([1, 0, 0, 1], 2, 2, 0.4)).toHaveLength(1);
  });
  it('gives outer boundaries and holes opposite orientations', () => {
    const f = new Array(25).fill(1);
    f[12] = 0; // a hole in the middle of a 5 × 5 block
    const rings = marchingSquares(f, 5, 5, 0.5);
    expect(rings).toHaveLength(2);
    expect(Math.sign(ringArea(rings[0]!))).toBe(-Math.sign(ringArea(rings[1]!)));
  });
});

describe('raster tracing with known geometry', () => {
  it('a 40 px anti-aliased disk on transparency becomes a 65 mm circle (area within 0.2 %)', () => {
    const img = render(120, 100, CLEAR, [{ color: BLACK, inside: disk(60.3, 49.7, 40) }]);
    const a = traceRaster(img, opts());
    expect(a.background).toBe('alpha');
    expect(a.stats.regions).toBe(1);
    expect(a.stats.holes).toBe(0);
    expect(a.widthMm).toBeCloseTo(65, 1);
    expect(a.heightMm).toBeCloseTo(65, 1);
    const exact = Math.PI * 32.5 * 32.5;
    expect(Math.abs(totalArea(a.detail) - exact) / exact).toBeLessThan(0.002);
    expect(a.validation.valid).toBe(true);
  });

  it('transparent margins are ignored: a 40 × 20 px bar in a 200 × 200 image is 65 × 32.5 mm', () => {
    const img = render(200, 200, CLEAR, [{ color: BLACK, inside: box(37, 101, 77, 121) }]);
    const a = traceRaster(img, opts());
    expect(a.widthMm).toBeCloseTo(65, 2);
    expect(a.heightMm).toBeCloseTo(32.5, 1); // raster edges are good to a few hundredths of a pixel
    // Sharp corners survive smoothing and simplification: a rectangle stays a rectangle.
    expect(a.detail[0]!.outer.length).toBeLessThanOrEqual(8);
    // Pixel-aligned edges carry no sub-pixel information: each corner is cut by half a pixel (1/8 px²).
    const mmPerPx = 65 / 40;
    expect(totalArea(a.detail)).toBeCloseTo(65 * 32.5 - 4 * (1 / 8) * mmPerPx ** 2, 1);
  });

  it('a black ring on white: colour background removed, one region with one hole, radii within 0.5 %', () => {
    const img = render(160, 160, WHITE, [{ color: BLACK, inside: ring(80, 80, 30, 60) }]);
    const a = traceRaster(img, opts());
    expect(a.background).toBe('color');
    expect(a.stats.regions).toBe(1);
    expect(countHoles(a.detail)).toBe(1);
    const outerR = Math.sqrt(Math.abs(ringArea(a.detail[0]!.outer)) / Math.PI);
    const innerR = Math.sqrt(Math.abs(ringArea(a.detail[0]!.holes[0]!)) / Math.PI);
    expect(outerR).toBeCloseTo(32.5, 0);
    expect(Math.abs(innerR / outerR - 0.5)).toBeLessThan(0.005);
    // The silhouette is the outer footprint only.
    expect(a.silhouette).toHaveLength(1);
    expect(countHoles(a.silhouette)).toBe(0);
  });

  it('two-tone artwork: brown face with black eyes → detail is the eyes, silhouette the face', () => {
    const img = render(200, 200, WHITE, [
      { color: BROWN, inside: disk(100, 100, 80) },
      { color: BLACK, inside: disk(70, 80, 10) },
      { color: BLACK, inside: disk(130, 80, 10) },
    ]);
    const a = traceRaster(img, opts());
    expect(a.stats.silhouetteRegions).toBe(1);
    expect(a.widthMm).toBeCloseTo(65, 1);
    expect(a.stats.regions).toBe(2); // two eyes
    const eye = Math.PI * (10 * (65 / 160)) ** 2;
    expect(Math.abs(totalArea(a.detail) - 2 * eye) / (2 * eye)).toBeLessThan(0.01);
    // Inverted: the light face is the detail, with the eyes as holes.
    const inv = traceRaster(img, opts({ invert: true }));
    expect(inv.stats.regions).toBe(1);
    expect(inv.stats.holes).toBe(2);
  });

  it('a manual threshold overrides the automatic one', () => {
    const img = render(100, 100, WHITE, [
      { color: [128, 128, 128, 255], inside: disk(50, 50, 40) },
      { color: BLACK, inside: disk(50, 50, 10) },
    ]);
    const dark = traceRaster(img, opts({ threshold: 60 }));
    const grey = traceRaster(img, opts({ threshold: 200 }));
    expect(totalArea(dark.detail)).toBeLessThan(totalArea(grey.detail) / 5);
  });

  it('removes specks and pinholes below the noise area, keeps real holes', () => {
    const layers = [
      { color: BLACK, inside: box(20, 20, 180, 180) },
      { color: WHITE, inside: disk(100, 100, 30) }, // real hole
      { color: WHITE, inside: disk(50.5, 50.5, 0.65) }, // pinhole (centred on a pixel, so it is traced)
    ];
    for (let k = 0; k < 6; k++) layers.push({ color: BLACK, inside: disk(5.5 + k * 30, 192.5, 0.65) }); // specks
    const img = render(200, 200, WHITE, layers);
    const a = traceRaster(img, opts());
    expect(a.stats.regions).toBe(1);
    expect(a.stats.holes).toBe(1);
    expect(a.issues.some((i) => i.code === 'noise')).toBe(true);
  });

  it('box sizing stretches to the requested width and height (aspect unlocked)', () => {
    const img = render(100, 100, CLEAR, [{ color: BLACK, inside: disk(50, 50, 40) }]);
    const a = traceRaster(img, opts({ size: { mode: 'box', widthMm: 80, heightMm: 40 } }));
    expect(a.widthMm).toBeCloseTo(80, 1);
    expect(a.heightMm).toBeCloseTo(40, 1);
  });

  it('every traced result passes validation (no crossings, correct orientation)', () => {
    const img = render(150, 150, WHITE, [
      { color: BLACK, inside: (x, y) => Math.sin(x / 7) * Math.cos(y / 9) > 0.2 },
    ]);
    const a = traceRaster(img, opts());
    const v = validateRegions(a.detail);
    expect(v.crossings).toBe(0);
    expect(v.valid).toBe(true);
    expect(a.stats.regions).toBeGreaterThan(5);
  });

  it('a fully opaque image with no plain border keeps everything and says so', () => {
    const img = render(60, 60, BLACK, [{ color: WHITE, inside: (x) => x > 30 }, { color: [200, 30, 30, 255], inside: (_, y) => y > 30 }]);
    const a = traceRaster(img, opts());
    expect(a.background).toBe('none');
    expect(a.issues.some((i) => i.code === 'no-background')).toBe(true);
    expect(a.widthMm).toBeCloseTo(65, 1);
  });

  it('rejects an image above the pixel limit before doing any work', () => {
    expect(() => traceRaster({ width: 5000, height: 5000, data: new Uint8ClampedArray(4) }, opts())).toThrow(/megapixels/);
  });
});

describe('layered artwork: line art over coloured fills (1.1.1: goat horns and hooves became blobs)', () => {
  const CREAM: [number, number, number, number] = [250, 235, 215, 255];
  const FILL: [number, number, number, number] = [171, 91, 41, 255]; // brown horn, luminance ≈ 106
  const STRIPE: [number, number, number, number] = [112, 62, 30, 255]; // darker ridge on it, ≈ 70
  const img = render(200, 200, CLEAR, [
    { color: BLACK, inside: disk(100, 100, 92) },
    { color: CREAM, inside: disk(100, 100, 86) },
    { color: BLACK, inside: box(40, 40, 110, 110) },
    { color: FILL, inside: box(44, 44, 106, 106) },
    { color: STRIPE, inside: box(44, 70, 106, 76) },
  ]);
  const opts = { background: 'auto' as const, backgroundTolerance: 48, alphaThreshold: 128, threshold: null, invert: false };
  const inkAt = (f: ReturnType<typeof computeFields>, x: number, y: number) => f.detail[y * f.width + x]! > f.detailIso;

  it('raises the outlines and the thin ridge, and keeps the large brown fill flat', () => {
    const f = computeFields(img, opts);
    expect(f.issues.map((i) => i.code)).toContain('layered');
    expect(inkAt(f, 100, 10)).toBe(true); // outer outline
    expect(inkAt(f, 42, 60)).toBe(true); // the fill's own outline
    expect(inkAt(f, 75, 73)).toBe(true); // the ridge drawn on the fill
    expect(inkAt(f, 75, 55)).toBe(false); // the fill itself
    expect(inkAt(f, 75, 95)).toBe(false);
    expect(inkAt(f, 140, 140)).toBe(false); // cream
  });

  it('a threshold set by hand still raises the fill (the previous behaviour)', () => {
    const f = computeFields(img, { ...opts, threshold: 150 });
    expect(f.issues.map((i) => i.code)).not.toContain('layered');
    expect(inkAt(f, 75, 55)).toBe(true);
  });

  it('plain black-on-white line art is not treated as layered', () => {
    const plain = render(160, 160, WHITE, [{ color: BLACK, inside: ring(80, 80, 30, 60) }]);
    expect(computeFields(plain, opts).issues.map((i) => i.code)).not.toContain('layered');
  });
});
