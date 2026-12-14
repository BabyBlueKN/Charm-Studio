import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { defaultContourOptions, difference, thicken, thinParts, totalArea, traceRaster, validateRegions } from '../src/index';
import { countHoles, rect, offset } from '../src/clip';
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
}, 60000);

it('keeps both nested rings when the inner counter occupies most of the outer one', () => {
  const ring = (d: number) => difference([rect(d, d, 12 - d, 12 - d)], [rect(d + 0.15, d + 0.15, 11.85 - d, 11.85 - d)]);
  const t = thicken([...ring(0), ...ring(1.2)], options);
  expect(t.issues.filter(i => i.severity === 'error')).toEqual([]);
  expect(t.regions.map(g => g.holes.length)).toEqual([1, 1]);
  expect(t.addedAreaMm2).toBeGreaterThan(0);
});
