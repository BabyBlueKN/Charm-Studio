/**
 * The study's 84 stamp outlines and their handle places, for checks in Python (cad/latch_place.py). Writes the git-ignored tools/validate/out/lock-coupon/outlines.json.
 *   TSX_TSCONFIG_PATH=docs/research/universal-locking-mechanism/scripts/tsconfig.json node --import tsx docs/research/universal-locking-mechanism/scripts/outlines.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { balancePoint, bounds, cookieShape, COOKIE_SHAPES, defaultContourOptions, ringArea, simplify, stampBacking, traceRaster, type Region } from '../../../../packages/contours/src/index';
import { decodePng } from '../../../../packages/contours/test/png';

const art = (file: string, longestMm: number) => {
  const a = traceRaster(decodePng(readFileSync(new URL(`../../../../fixtures/artwork/${file}`, import.meta.url))), { ...defaultContourOptions(), size: { mode: 'fit', longestMm } });
  return stampBacking(a.detail, a.silhouette, { mode: 'deboss', backingMm: 4, detailMm: 3, draftDeg: 5, filletMm: 0, backingClearanceMm: 1.5, mirror: true, minFaceWallMm: 0.5, minRemainingMm: 1.5, recess: null });
};
const shapes: [string, (mm: number) => Region[]][] = [
  ...COOKIE_SHAPES.map((s) => [s.id, (mm: number) => { const b = bounds(cookieShape(s.id, 100, 100))!, r = mm / Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]); return cookieShape(s.id, 100 * r, 100 * r); }] as [string, (mm: number) => Region[]]),
  ['goat', (mm) => art('goat.png', mm - 3.5)], ['jumpsuit', (mm) => art('jumpsuit-decoded.png', mm - 3.5)],
];
const rows = shapes.flatMap(([shape, make]) => [40, 50, 65, 75, 90, 110].map((mm) => {
  const region = make(mm), g = simplify(region, 0.02).reduce((a, b) => (Math.abs(ringArea(b.outer)) > Math.abs(ringArea(a.outer)) ? b : a));
  return { shape, mm, pieces: region.length, outer: g.outer, holes: g.holes, handle: balancePoint(region, region, { mirror: false, mode: 'deboss' }) };
}));
const dir = new URL('../../../../tools/validate/out/lock-coupon/', import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('outlines.json', dir), JSON.stringify(rows));
console.log(rows.length);
