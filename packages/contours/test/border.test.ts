import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { bounds, defaultContourOptions, sizeRaster, totalArea, tracePixels, type ContourOptions } from '../src/index';
import type { Raster } from '../src/types';
import { BLACK, box, CLEAR, disk, render, ring, WHITE, type Layer, type RGBA } from './fixtures';
import { decodePng } from './png';

type Inside = Layer['inside'];
const N = 360, GREEN: RGBA = [200, 212, 186, 255];
const import_ = (img: Raster, stickerBorder: ContourOptions['stickerBorder'] = 'leave-out') => {
  const o = { ...defaultContourOptions(), stickerBorder, size: { mode: 'fit' as const, longestMm: 60 } };
  return sizeRaster(tracePixels(img, o), o);
};
/** Everything within `by` of a shape made of discs and boxes. */
const grown = (by: number, discs: [number, number, number][], boxes: [number, number, number, number][] = []): Inside => {
  const parts = [...discs.map(([x, y, r]) => disk(x, y, r + by)), ...boxes.map(([x0, y0, x1, y1]): Inside => (x, y) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)) <= by || box(x0, y0, x1, y1)(x, y))];
  return (x, y) => parts.some((p) => p(x, y));
};
const line = (outer: Inside, inner: Inside): Inside => (x, y) => outer(x, y) && !inner(x, y);
const any = (...p: Inside[]): Inside => (x, y) => p.some((q) => q(x, y));
/** A bear's head with two ears; `by` further out. */
const BEAR: [number, number, number][] = [[180, 200, 80], [105, 120, 38], [255, 120, 38]];
const bear = (by: number) => grown(by, BEAR);
/** Its lines: the outline, and the ears drawn on. */
const bearLines = any(line(bear(0), bear(-5)), (x, y) => ring(180, 200, 75, 80)(x, y) && bear(-3)(x, y), disk(150, 190, 8), disk(210, 190, 8));
const sticker = (back: RGBA, over: Layer[] = [], margin = 22) => render(N, N, back, [{ color: [238, 238, 238, 255], inside: (x, y) => bear(margin + 5)(x - 2, y - 3) }, { color: BLACK, inside: bear(margin + 4) }, { color: WHITE, inside: bear(margin) }, { color: GREEN, inside: bear(0) }, { color: BLACK, inside: bearLines }, ...over], 3);
const plainPicture = (lines: Inside) => render(N, N, WHITE, [{ color: BLACK, inside: lines }], 3);
const size = (a: ReturnType<typeof import_>) => { const b = bounds(a.detail)!; return Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]); };

it('leaves the border of a sticker out, with its margin and its shadow', () => {
  for (const img of [sticker(WHITE), sticker(CLEAR), plainPicture(any(line(bear(26), bear(22)), bearLines))]) {
    const a = import_(img), kept = import_(img, 'keep'), alone = import_(plainPicture(bearLines));
    expect([a.stickerBorder, kept.stickerBorder, alone.stickerBorder]).toEqual(['left-out', 'kept', undefined]);
    expect(kept.detail.length).toBe(a.detail.length + 1);
    // The size that was asked for is that of the drawing, and its outline is that of the stamp.
    expect(size(a)).toBeCloseTo(60, 1);
    expect(size(kept)).toBeCloseTo(60, 1);
    expect(a.silhouette).toHaveLength(1);
    expect(Math.abs(totalArea(a.silhouette) / totalArea(alone.silhouette) - 1)).toBeLessThan(0.01);
    expect(Math.abs(totalArea(a.detail) / totalArea(alone.detail) - 1)).toBeLessThan(0.05);
  }
});

it('says nothing when nobody asks', () => {
  const o = { ...defaultContourOptions() }, a = sizeRaster(tracePixels(sticker(WHITE), o), o);
  expect(a.stickerBorder).toBeUndefined();
});

const circle = (r: number, w = 5) => ring(180, 180, r - w, r), eyes = any(disk(150, 170, 8), disk(210, 170, 8)), cross = any(box(177, 60, 183, 300), box(60, 177, 300, 183));
it.each<[string, Inside | Raster]>([
  ['a round frame with a picture in it', any(circle(170), (x, y) => bearLines(x, y))],
  ['a plate: two even rims, something in the middle', any(circle(165), circle(140), eyes)],
  ['a badge: two even rims, lines joined to the inner one', any(circle(165), circle(140), (x, y) => cross(x, y) && disk(180, 180, 140)(x, y))],
  ['a square badge', any(line(box(20, 20, 340, 340), box(25, 25, 335, 335)), line(box(45, 45, 315, 315), box(50, 50, 310, 310)), box(177, 45, 183, 315))],
  ['a second rim at an uneven distance', any((x, y) => line(bear(26), bear(22))(x, y - 14), bearLines)],
  ['a rim of uneven thickness', any((x, y) => bear(30)(x, y - 6) && !bear(22)(x, y), bearLines)],
  ['no outline inside: separate features', any(line(bear(26), bear(22)), eyes, ring(180, 230, 14, 18))],
  ['two drawings in one border', any(line(grown(26, [[110, 180, 60], [250, 180, 60]]), grown(22, [[110, 180, 60], [250, 180, 60]])), ring(110, 180, 55, 60), ring(250, 180, 55, 60), box(108, 120, 112, 240), box(248, 120, 252, 240))],
  ['a line joined to the border', any(line(bear(26), bear(22)), bearLines, box(178, 278, 182, 304))],
  ['an outline without lines of its own, as a star in a star', any(line(bear(26), bear(22)), line(bear(5), bear(0)), eyes)],
  ['a drawing without a border', bearLines],
])('keeps %s', (_, picture) => {
  const img = typeof picture === 'function' ? plainPicture(picture) : picture, a = import_(img), before = import_(img, undefined);
  expect(a.stickerBorder).toBeUndefined();
  expect(a.detail).toEqual(before.detail);
});

const png = (name: string) => decodePng(readFileSync(new URL(`../../../fixtures/artwork/${name}.png`, import.meta.url)));
it('the jumpsuit loses its border and nothing else, the goat nothing', () => {
  const a = import_(png('jumpsuit-decoded')), kept = import_(png('jumpsuit-decoded'), 'keep');
  expect([a.stickerBorder, kept.stickerBorder]).toEqual(['left-out', 'kept']);
  expect(kept.detail.length - a.detail.length).toBe(1);
  expect(size(a)).toBeCloseTo(60, 1);
  expect(import_(png('goat')).stickerBorder).toBeUndefined();
}, 60_000);
