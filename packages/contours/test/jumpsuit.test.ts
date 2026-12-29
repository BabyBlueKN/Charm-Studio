import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { analyzeWidths, defaultContourOptions, difference, opening, removeThinParts, sizeRaster, thicken, thinParts, totalArea, tracePixels, traceRaster, union, usualFair, validateRegions, widen } from '../src/index';
import { countHoles, rect, offset, regionArea } from '../src/clip';
import { decodePng } from './png';

const longestMm = 59.1107;
const options = { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm };

it('preserves jumpsuit counters at the 65 mm stamp footprint', () => {
  const img = decodePng(readFileSync(new URL('../../../fixtures/artwork/jumpsuit-decoded.png', import.meta.url)));
  const { detail } = traceRaster(img, { ...defaultContourOptions(), size: { mode: 'fit', longestMm } });
  expect(detail).toHaveLength(25);
  expect(countHoles(detail)).toBe(24);
  const start = performance.now();
  const t = thicken(detail, options);
  console.log('Jumpsuit thicken (ms)', Math.round(performance.now() - start), 'lost (mm²)', totalArea(difference(detail, t.regions)), 'thin', t.remainingThin.length);
  expect(t.regions).toHaveLength(detail.length);
  expect(countHoles(t.regions)).toBe(countHoles(detail));
  expect(validateRegions(t.regions).valid).toBe(true);
  expect(t.addedAreaMm2).toBeGreaterThan(0);

  // Match smallest first so an island's hole cannot stand in for its parent.
  const counters = (regions: typeof detail) => regions.flatMap(g => g.holes.map(h => ({ outer: [...h].reverse(), holes: [] })));
  const remaining = counters(t.regions);
  for (const hole of counters(detail).sort((a, b) => totalArea([a]) - totalArea([b]))) {
    const mask = offset([hole], 0.001);
    const index = remaining.findIndex(h => totalArea(difference([h], mask)) < 1e-4);
    expect(index).toBeGreaterThanOrEqual(0);
    remaining.splice(index, 1);
  }
  expect(t.issues.filter(i => i.severity === 'error')).toEqual([]);
  expect(totalArea(difference(detail, t.regions))).toBeLessThan(1e-4);
  if (t.remainingThin.length) expect(t.issues.some(i => i.code === 'thicken-conflict')).toBe(true);
  expect(t.remainingThin).toEqual(thinParts(t.regions, options.minFeatureWidthMm));
  expect(t.alternatives.some((a) => a.code === 'remove-thin')).toBe(true);

  // "Leave out parts that cannot be printed": only the thin parts go; every full-width part stays.
  const cut = removeThinParts(t.regions, options.minFeatureWidthMm);
  const wide = opening(t.regions, options.minFeatureWidthMm / 2 - 0.002);
  console.log('Jumpsuit remove thin: removed (mm²)', totalArea(cut.removed).toFixed(3), 'regions', cut.regions.length, 'holes', countHoles(cut.regions), 'thin after', analyzeWidths(cut.regions, options).thin.length);
  // (the cut edge moves at most 0.001 mm into the wide parts)
  expect(totalArea(difference(offset(wide, -0.002), cut.regions))).toBeLessThan(1e-4);
  expect(totalArea(cut.removed)).toBeGreaterThan(totalArea(t.remainingThin) * 0.9);
  expect(totalArea(cut.removed)).toBeLessThan(totalArea(t.remainingThin) * 1.2);
  expect(totalArea(difference(union(cut.regions, cut.removed), t.regions))).toBeLessThan(1e-4);
  expect(validateRegions(cut.regions).valid).toBe(true);
}, 120000);

it('leaves no loose crumb where a narrow gap is filled on a small jumpsuit', () => {
  const img = decodePng(readFileSync(new URL('../../../fixtures/artwork/jumpsuit-decoded.png', import.meta.url)));
  const o = { ...defaultContourOptions(), redraw: true, stickerBorder: 'leave-out' as const, size: { mode: 'fit' as const, longestMm: 50 } }, a = sizeRaster(tracePixels(img, o), o);
  const { regions } = widen(a.detail, { minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm: 50, fair: a.fair ?? usualFair(o), pen: a.drawing });
  // Every piece holds a piece of the drawing, so none is smaller than a dot of the least line width.
  expect(regions).toHaveLength(a.detail.length);
  expect(Math.min(...regions.map(regionArea))).toBeGreaterThan(Math.PI * (contourDefaults.minFeatureWidthMm / 2) ** 2);
}, 120000);

it('removeThinParts takes out a thin tail and keeps the body exactly', () => {
  const body = rect(0, 0, 5, 5);
  const tail = rect(5, 2.4, 8, 2.6); // 0.2 mm wide
  const art = union([body], [tail]);
  const { regions, removed } = removeThinParts(art, 0.5);
  expect(totalArea(difference([body], regions))).toBeLessThan(1e-6);
  expect(totalArea(regions)).toBeLessThan(25.01); // at most a stub of the tail where it meets the body
  expect(totalArea(removed)).toBeCloseTo(0.6, 2);
  // A detail that is thin everywhere is left out entirely; nothing thin, nothing changes.
  expect(removeThinParts([rect(0, 0, 3, 0.2)], 0.5).regions).toEqual([]);
  expect(removeThinParts([body], 0.5).regions).toEqual([body]);
});

it('keeps both nested rings when the inner counter occupies most of the outer one', () => {
  const ring = (d: number) => difference([rect(d, d, 12 - d, 12 - d)], [rect(d + 0.15, d + 0.15, 11.85 - d, 11.85 - d)]);
  const t = thicken([...ring(0), ...ring(1.2)], options);
  expect(t.issues.filter(i => i.severity === 'error')).toEqual([]);
  expect(t.regions.map(g => g.holes.length)).toEqual([1, 1]);
  expect(t.addedAreaMm2).toBeGreaterThan(0);
});
