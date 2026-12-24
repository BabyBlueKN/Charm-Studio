/** The owner's goat as SVG and PNG (the permanent artwork fixture, spec §18.1): import, analysis and thickening. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { analyzeWidths, defaultContourOptions, difference, importSvgArtwork, intersection, narrowGaps, offset, thicken, thinParts, totalArea, traceRaster, union, validateRegions } from '../src/index';
import { decodePng } from './png';

const dir = fileURLToPath(new URL('../../../fixtures/artwork/', import.meta.url));
const svg = readFileSync(dir + 'goat.svg', 'utf8');
const png = decodePng(readFileSync(dir + 'goat.png'));
const o = defaultContourOptions();
/** Without fair curves (W-64): goat.svg is a trace of the picture, steps and all, and is compared as it is. How far the curves go from a trace is held in fair.test.ts. */
const exact = { ...o, smoothing: 0 };
const timings: Record<string, number> = {};
const time = <T,>(k: string, f: () => T): T => {
  const t0 = performance.now();
  const r = f();
  timings[k] = Math.round(performance.now() - t0);
  return r;
};

describe('goat fixture', () => {
  const fromSvg = time('svg import', () => importSvgArtwork(svg, exact));
  const fromPng = time('png trace (1200 × 1310)', () => traceRaster(png, o));

  it('imports from SVG as valid geometry, 65 mm on its longest side, one footprint', () => {
    expect(Math.max(fromSvg.widthMm, fromSvg.heightMm)).toBeCloseTo(65, 6);
    expect(fromSvg.silhouette).toHaveLength(1);
    expect(fromSvg.validation.valid).toBe(true);
    expect(fromSvg.stats.holes).toBe(17); // every area the line art closes off: face, ears, horns, legs, eye highlights
    expect(fromSvg.issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('imports from PNG (transparent background) as valid geometry of the same size', () => {
    expect(fromPng.background).toBe('alpha');
    expect(fromPng.validation.valid).toBe(true);
    expect(fromPng.silhouette).toHaveLength(1);
    expect(fromPng.widthMm).toBeCloseTo(fromSvg.widthMm, 0);
    expect(fromPng.heightMm).toBeCloseTo(fromSvg.heightMm, 0);
  });

  it('PNG tracing agrees with the exact SVG geometry: footprint overlap above 99.5 %, ink above 99 %', () => {
    const iou = (a: typeof fromSvg.detail, b: typeof fromSvg.detail) => totalArea(intersection(a, b)) / totalArea(union(a, b));
    expect(iou(fromSvg.silhouette, fromPng.silhouette)).toBeGreaterThan(0.995);
    expect(iou(fromSvg.detail, traceRaster(png, exact).detail)).toBeGreaterThan(0.99);
  });

  it('finds the thin tips of the mouth, hair, horn and hoof lines, and thickening fixes them without eroding anything', () => {
    const a = time('width analysis', () => analyzeWidths(fromSvg.detail, { minFeatureWidthMm: 1, minGapMm: 0.6 }));
    expect(a.thin.length).toBeGreaterThanOrEqual(4);
    const strokes = a.thinWidthsMm.filter((w) => w > 0.45 && w < 0.6);
    expect(strokes.length).toBeGreaterThanOrEqual(4);
    const t = time('thicken', () => thicken(fromSvg.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 }));
    expect(totalArea(difference(fromSvg.detail, t.regions))).toBeLessThan(1e-4);
    expect(validateRegions(t.regions).crossings).toBe(0);
    // Everything thin either reached the minimum or is reported with alternatives.
    if (thinParts(t.regions, 1).length) expect(t.alternatives.length).toBeGreaterThan(0);
    expect(t.regions.length).toBe(fromSvg.detail.length); // no details merged
    // Regression: growth from two seeds of one detail must not seal off a hairline channel. Every
    // gap narrower than the minimum in the result was already in the drawing.
    const before = offset(narrowGaps(fromSvg.detail, 0.6), 0.005);
    const fresh = difference(narrowGaps(t.regions, 0.6), before).filter((g) => totalArea([g]) > 1e-6);
    expect(fresh.length).toBe(0);
    expect(t.addedAreaMm2).toBeGreaterThan(1);
    // Regression: growth must not seal off pockets (found by the independent shapely check): the
    // result has exactly the drawing's holes, each still open.
    expect(t.regions.reduce((k, g) => k + g.holes.length, 0)).toBe(fromSvg.detail.reduce((k, g) => k + g.holes.length, 0));
    if (process.env.GOAT_OUT) writeFileSync(process.env.GOAT_OUT, JSON.stringify({ ...timings, svgPoints: fromSvg.stats.points, pngPoints: fromPng.stats.points, remainingThin: t.remainingThin.length, iterations: t.iterations }));
  });
});
