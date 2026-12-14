import { expect, test } from 'vitest';
import { defaultCutterSettings, type StampArtwork } from '@charm-studio/document';
import { sizeArtwork } from '../src/occt/sizeArtwork';

test('size the footprint by default and the actual bore when supplied, preserving aspect and source', () => {
  const shape: StampArtwork['detail'] = [{ outer: [[0,0],[65,0],[65,39],[0,39]], holes: [] }];
  const req = { projectId: 'new', revision: 0, artwork: { detail: shape, silhouette: shape, source: null, text: null } };
  const initial = sizeArtwork(req);
  expect(sizeArtwork({ ...req, measureOnly: true }).stampMm).toBeGreaterThan(65);
  expect(sizeArtwork({ ...req, stampOnly: true, stampMm: 72 })).toMatchObject({ insideMm: null, outerMm: null });
  expect(initial.stampMm).toBeCloseTo(65, 2);
  expect(initial.insideMm).toBeGreaterThan(65);
  const custom = sizeArtwork({ ...req, boreMm: 78, cutter: { ...defaultCutterSettings(), clearanceMm: 0.6 } });
  expect(Math.abs(custom.insideMm! - 78)).toBeLessThan(0.01);
  expect(custom.stampMm).toBeCloseTo(76.8, 1);
  const [x,y] = custom.artwork.detail[0]!.outer[2]!;
  expect(y/x).toBeCloseTo(0.6);
  expect(shape[0]!.outer[2]).toEqual([65,39]);
  expect(() => sizeArtwork({ ...req, boreMm: 0 })).toThrow();
});
