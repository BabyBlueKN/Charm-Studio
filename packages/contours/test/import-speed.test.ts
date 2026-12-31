import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { defaultContourOptions, settleFootprint, thicken, traceRaster, validateRegions } from '../src/index';
import { checkWidened, widen } from '../src/thicken';
import { countHoles } from '../src/clip';
import { decodePng } from './png';

// First sizing trial at f2a386711, including every ordered point of the traced
// rings, pen strokes, widened lines, width checks and settled footprint.
for (const [name, hash] of [
  ['jumpsuit-decoded', '378789efc613c3ba86bc5277d3c2c0bc8060ae2b3af1c197a7817e680a528b37'],
  ['goat', 'd3a1789ffbcb2f13dfacb1bb11ed203c433268f7ea00d0b8c0be6d0b71f6c0f2'],
] as const) {
  it(`keeps the same outline and line points when importing ${name}`, () => {
    const img = decodePng(readFileSync(new URL(`../../../fixtures/artwork/${name}.png`, import.meta.url)));
    const longestMm = 65;
    const art = traceRaster(img, { ...defaultContourOptions(), redraw: true, stickerBorder: 'leave-out', size: { mode: 'fit', longestMm } });
    const { minFeatureWidthMm, minGapMm, thickenStepMm: stepMm } = contourDefaults;
    const options = { minFeatureWidthMm, minGapMm, stepMm, longestMm, fair: art.fair, pen: art.drawing };
    const grown = widen(art.detail, options);
    const check = checkWidened(grown.regions, options);
    const footprint = settleFootprint(art, grown.regions);
    expect(validateRegions(grown.regions).valid).toBe(true);
    expect(createHash('sha256').update(JSON.stringify([art, grown, check, footprint])).digest('hex')).toBe(hash);
  }, 90_000);
}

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
