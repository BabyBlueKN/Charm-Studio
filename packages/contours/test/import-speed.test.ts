import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { defaultContourOptions, thicken, traceRaster, validateRegions } from '../src/index';
import { countHoles } from '../src/clip';
import { decodePng } from './png';

// Full ThickenResult at 54e965b, including coordinates and width analysis.
// The fixed Node size gives 31 thin parts. Chrome solves the size separately.
for (const [name, regions, holes, thin, hash] of [
  ['jumpsuit-decoded', 25, 24, 31, 'f074a10eb31c54f0f23746408141f38d69e72055a155299e7392f9d5d693507c'],
  ['goat', 5, 17, 0, 'a1910db0a63b55eef164c17e7a8b1ba15282c105e26232e3a973b6e9323f18e0'],
] as const) {
  it.runIf(process.env.PERF === '1')(`imports ${name} in under 3 s`, () => {
    const img = decodePng(readFileSync(new URL(`../../../fixtures/artwork/${name}.png`, import.meta.url)));
    const longestMm = 59.1107;
    const start = performance.now();
    const { detail } = traceRaster(img, { ...defaultContourOptions(), size: { mode: 'fit', longestMm } });
    const traced = performance.now();
    const result = thicken(detail, { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm });
    const thickened = performance.now();
    const check = validateRegions(result.regions);
    const end = performance.now();
    console.log(name, { traceMs: traced - start, thickenMs: thickened - traced, validationMs: end - thickened, totalMs: end - start });
    expect(check.valid).toBe(true);
    expect(result.issues.filter(i => i.severity === 'error')).toEqual([]);
    expect(result.regions).toHaveLength(regions);
    expect(countHoles(result.regions)).toBe(holes);
    expect(result.remainingThin).toHaveLength(thin);
    expect(createHash('sha256').update(JSON.stringify(result)).digest('hex')).toBe(hash);
    expect(end - start).toBeLessThan(3000);
  }, 60000);
}
