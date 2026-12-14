import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { centrelines, defaultContourOptions, totalArea, nearestOnPath, removeSpan, normalize, strokePolylines, traceRaster } from '../src/index';
import { decodePng } from './png';

it('recovers the jumpsuit seams and outline with their original holes', () => {
  const image = decodePng(readFileSync('fixtures/artwork/jumpsuit-decoded.png'));
  const { detail } = traceRaster(image, { ...defaultContourOptions(), size: { mode: 'fit', longestMm: 59.1107 } });
  expect(detail).toHaveLength(25);
  let total = 0;
  const results = detail.map((region, i) => {
    const start = performance.now();
    const result = centrelines(region, { maxWidthMm: 1.5 });
    const ms = performance.now() - start;
    total += ms;
    console.log(i, result.fidelity.maxDeviationMm.toFixed(5), result.paths.length, ms.toFixed(1));
    return result;
  });
  console.log('Total ms', total.toFixed(1));
  expect(detail[23]!.holes).toHaveLength(10);
  for (const [i, { paths, residual, fidelity }] of results.entries()) {
    const region = detail[i]!;
    if (i === 23 || i === 24) expect(paths.length).toBeGreaterThan(0);
    if (!paths.length) {
      expect(residual).toEqual([region]);
      continue;
    }
    expect(fidelity.maxDeviationMm).toBeLessThanOrEqual(0.05);
    if (i === 23) {
      expect(totalArea(residual)).toBeLessThan(0.05 * totalArea([region]));
      // The cross seam must be independently cuttable through its middle.

      const seam = paths.find(p => nearestOnPath(p, [0, 19.76]).distance < 0.1)!;
      const parts = removeSpan(seam, nearestOnPath(seam, [-2, 19.76]).pos, nearestOnPath(seam, [2, 19.76]).pos);
      expect(parts).toHaveLength(2);
      expect(parts.every(p => nearestOnPath(p, [0, 19.76]).distance > 1.9)).toBe(true);
    }
    if (i === 24) expect(residual).toHaveLength(0);
    const ink = paths.flatMap(p => strokePolylines([p.points], p.widthMm, [p.closed], 'round', 'round'));
    const rebuilt = normalize([...ink, ...residual]);
    expect(rebuilt).toHaveLength(1);
    expect(rebuilt[0]!.holes).toHaveLength(region.holes.length);
  }
}, 15000);
