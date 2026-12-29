/** A picture becomes a cutter in under 15 seconds: the lines are drawn anew once, not once for every size, and come out the same to the last digit. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { bounds, defaultContourOptions, sizeRaster, traceOutline, tracePixels, type ContourOptions } from '../src/index';
import { decodePng } from './png';

const at = (longestMm: number, o: Partial<ContourOptions> = {}): ContourOptions => ({ ...defaultContourOptions(), redraw: true, ...o, size: { mode: 'fit', longestMm } });
const picture = (name: string) => decodePng(readFileSync(new URL(`../../../fixtures/artwork/${name}.png`, import.meta.url)));

for (const name of ['goat', 'jumpsuit-decoded']) {
  it(`${name}: a later size takes the lines that are there, and is the same as made alone`, () => {
    const img = picture(name), kept = tracePixels(img, at(75)), sizes = [75, 69.13, 69.38, 100, 94.23, 75];
    const plain = () => ({ ...kept, redrawn: [] });
    const drawn = sizes.map((mm) => {
      // As it goes from one worker to the next.
      const now = sizeRaster(Object.assign(kept, { redrawn: structuredClone(kept.redrawn) }), at(mm));
      expect(now).toEqual(sizeRaster(plain(), at(mm)));
      return kept.redrawn.length;
    });
    // One drawing for each neighbouring scale that came up, never one for each size; the same size again takes none.
    expect(drawn[0]).toBe(1);
    expect(drawn.at(-1)).toBe(drawn.at(-2));
    expect(drawn.at(-1)!).toBeLessThan(4);
  }, 120_000);
}

it('other settings of the lines are drawn for themselves', () => {
  const kept = tracePixels(picture('goat'), at(75)), smoother = at(75, { smoothing: 1, simplifyMm: 0.08 });
  sizeRaster(kept, at(75));
  expect(sizeRaster(kept, smoother)).toEqual(sizeRaster({ ...kept, redrawn: [] }, smoother));
  expect(kept.redrawn).toHaveLength(2);
}, 60_000);

it('the outline shown first is the outer edge of the finished one', () => {
  const kept = tracePixels(picture('goat'), at(75)), early = traceOutline(kept, at(75)), done = sizeRaster(kept, at(75)).silhouette;
  expect(early).toHaveLength(done.length);
  expect(early.every((g) => !g.holes.length)).toBe(true);
  const a = bounds(early)!, b = bounds(done)!;
  for (const end of ['min', 'max'] as const) for (const i of [0, 1] as const) expect(Math.abs(a[end][i] - b[end][i])).toBeLessThan(0.3);
}, 60_000);
