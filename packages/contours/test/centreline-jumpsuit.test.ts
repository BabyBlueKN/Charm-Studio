import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { commands, createProject, designFromOutlines, DocumentStore } from '@charm-studio/document';
import { contourDefaults } from '@charm-studio/defaults';
import { thicken, thinLines, removeThinParts, regionArea, centrelines, defaultContourOptions, totalArea, nearestOnPath, removeSpan, normalize, strokePolylines, traceRaster } from '../src/index';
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

it('recovers the thickened jumpsuit seams from the editable stamp', () => {
  const longestMm = 59.1107;
  const image = decodePng(readFileSync('fixtures/artwork/jumpsuit-decoded.png'));
  const art = traceRaster(image, { ...defaultContourOptions(), size: { mode: 'fit', longestMm } });
  const th = thicken(art.detail, {
    minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm, fair: art.fair,
  });
  const store = new DocumentStore(createProject());
  const { stampId } = commands.addCookieSet(store, {
    name: 'Suit', artwork: { detail: th.regions, silhouette: art.silhouette, source: { kind: 'png', fileName: 'jumpsuit.png' }, text: null },
  });
  const stamp = store.project.nodes[stampId]!;
  if (stamp.kind !== 'stamp') throw new Error('Expected stamp');
  const design = designFromOutlines(stamp.artwork.detail, { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
  const detail = design.entities.map(e => {
    if (e.kind === 'stroke') throw new Error('Expected region');
    return { outer: e.outer.segments.map(s => s.start), holes: e.holes.map(h => h.segments.map(s => s.start)) };
  });
  expect(detail).toHaveLength(25);
  expect(detail[23]!.outer).toHaveLength(th.regions[23]!.outer.length);
  expect(detail[23]!.holes).toHaveLength(10);
  const start = performance.now();
  const results = detail.map((region, i) => {
    const t = performance.now();
    const r = centrelines(region, { maxWidthMm: 1.5 });
    if (i === 23) console.log('Inner seams', r.paths.length, r.fidelity.maxDeviationMm, performance.now() - t, 'ms');
    return r;
  });
  console.log('Converted', results.filter(r => r.paths.length).length, 'in ms', performance.now() - start);
  const { paths, residual, fidelity } = results[23]!;
  const pocket = results[8]!.paths[0]!;
  expect(results[8]!.paths).toHaveLength(1);
  expect(pocket.closed).toBe(true);
  // 0.09 mm lower than before W-64: the soft shadow under the picture no longer counts as part of the footprint, which places and sizes the rest.
  expect(nearestOnPath(pocket, [0, 1.51]).distance).toBeLessThan(0.05);
  const cut = removeSpan(pocket, nearestOnPath(pocket, [-5, 2.6]).pos, nearestOnPath(pocket, [5, 2.6]).pos);
  expect(cut).toHaveLength(1);
  expect(nearestOnPath(cut[0]!, [0, 1.51]).distance).toBeGreaterThan(4);
  for (const [i, result] of results.entries()) {
    if (!result.paths.length) expect(result.residual).toEqual([detail[i]]);
  }
  expect(paths.length).toBeGreaterThan(0);
  expect(fidelity.maxDeviationMm).toBeLessThanOrEqual(0.05);
  const ink = paths.flatMap(p => strokePolylines([p.points], p.widthMm, [p.closed], 'round', 'round'));
  const rebuilt = normalize([...ink, ...residual]);
  expect(rebuilt).toHaveLength(1);
  expect(rebuilt[0]!.holes).toHaveLength(10);
}, 60000);

it('widens the jumpsuit at a size where tidying up its edges had cost the whole widening (W-64)', () => {
  const image = decodePng(readFileSync('fixtures/artwork/jumpsuit-decoded.png'));
  const art = traceRaster(image, { ...defaultContourOptions(), size: { mode: 'fit', longestMm: 59.3 } });
  const th = thicken(art.detail, { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: contourDefaults.thickenStepMm, longestMm: 59.3, fair: art.fair });
  expect(th.issues.filter((i) => i.severity === 'error')).toEqual([]);
  expect(th.addedAreaMm2).toBeGreaterThan(200);
}, 90_000);

it('widens a line beside a button on its free side, so leaving out thin parts does not cut the outline to pieces (W-64)', () => {
  const image = decodePng(readFileSync('fixtures/artwork/jumpsuit-decoded.png')), longestMm = 59.37;
  const art = traceRaster(image, { ...defaultContourOptions(), size: { mode: 'fit', longestMm } });
  const th = thicken(art.detail, { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: contourDefaults.thickenStepMm, longestMm, fair: art.fair });
  const outline = th.regions.reduce((a, b) => (regionArea(a) > regionArea(b) ? a : b));
  // The seams beside the two rows of buttons; half-grown necks had been taken for the tips of sharp corners, and there were ten.
  // Four until the curves stopped swinging out beside corners (smooth feet); the fourth, 0.12 mm², reaches its width now.
  expect(thinLines([outline], 0.5)).toHaveLength(3);
  expect(th.regions.flatMap((g) => removeThinParts([g], 0.5).regions).length).toBeLessThanOrEqual(th.regions.length);
}, 90_000);
