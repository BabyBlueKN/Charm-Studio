/**
 * Whole pictures against the outlines from before the import was made quicker (24 December 2026, 65 mm),
 * and the work that they take. Seconds say little on a busy computer; the points and edges that the
 * clipper goes through do not depend on it.
 */
import { readFileSync } from 'node:fs';
import { contourDefaults } from '@charm-studio/defaults';
import { expect, it } from 'vitest';
import { countHoles } from '../src/clip';
import { EdgeIndex } from '../src/fair';
import { defaultContourOptions, sizeRaster, thicken, tracePixels } from '../src/index';
import { work } from '../src/sweep';
import type { Raster, Region, Ring } from '../src/types';
import { spots } from './fixtures';
import { decodePng } from './png';

const stored = JSON.parse(readFileSync(new URL('./outlines-2026-12-24.json', import.meta.url), 'utf8')) as Record<string, string[][]>;
/** Whole ten-thousandths of a millimetre, every point as the step from the one before it. */
const ringOf = (s: string): Ring => { let x = 0, y = 0; return s.split(' ').map((p) => { const [a, b] = p.split(','); return [(x += parseInt(a!, 36)) / 1e4, (y += parseInt(b!, 36)) / 1e4]; }); };
const rings = (rs: Region[]) => rs.flatMap((g) => [g.outer, ...g.holes]);
const png = (name: string) => () => decodePng(readFileSync(new URL(`../../../fixtures/artwork/${name}.png`, import.meta.url)));

/** How far any point of `a` lies from the edges of `b`; the square around it is searched, 0.05 mm wide. */
function farthest(a: Ring[], b: Ring[]): number {
  const edges = new EdgeIndex(b, 0.05);
  return a.reduce((m, r) => r.reduce((k, p) => Math.max(k, edges.nearest(p)?.d ?? Infinity), m), 0);
}

for (const [name, picture, most] of [
  ['goat', png('goat'), { points: 1_604_000, edges: 36_510_000 }],
  ['jumpsuit', png('jumpsuit-decoded'), { points: 6_058_000, edges: 144_100_000 }],
  ['spots40', () => spots(1200, 1200, 40, 7), { points: 3_716_000, edges: 101_290_000 }],
] as [string, () => Raster, { points: number; edges: number }][]) {
  it(`${name}: the same outlines to 0.001 mm, and no more work`, () => {
    const o = { ...defaultContourOptions(), size: { mode: 'fit' as const, longestMm: 65 } }, d = contourDefaults;
    Object.assign(work, { runs: 0, points: 0, steps: 0, edges: 0 });
    const a = sizeRaster(tracePixels(picture(), o), o);
    const { regions } = thicken(a.detail, { minFeatureWidthMm: d.minFeatureWidthMm, minGapMm: d.minGapMm, stepMm: d.thickenStepMm, fair: a.fair!, longestMm: Math.max(a.widthMm, a.heightMm) });
    const before = stored[name]!.map((g) => g.map(ringOf)), then = before.flat(), now = rings(regions);
    expect([regions.length, countHoles(regions)]).toEqual([before.length, then.length - before.length]);
    expect(farthest(now, then)).toBeLessThan(1e-3);
    expect(farthest(then, now)).toBeLessThan(1e-3);
    // A tenth above what it took on that day; far less would mean that something goes past the counter.
    expect(work.points / most.points).toBeLessThan(1);
    expect(work.edges / most.edges).toBeLessThan(1);
    expect(work.points / most.points).toBeGreaterThan(0.3);
  }, 240000);
}
