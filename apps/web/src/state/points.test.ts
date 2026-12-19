import { expect, it } from 'vitest';
import { designFromOutlines } from '@charm-studio/document';
import { simpleStroke, type Ring } from '@charm-studio/contours';
import { changePoints, checkPoints, handles, pointPaths } from './points';
import { thinPieceIds } from './designOps';

const square: Ring = [[0, 0], [10, 0], [10, 10], [0, 10]];
const design = (outer: Ring, holes: Ring[] = []) => designFromOutlines([{ outer, holes }], {
  heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: [{ outer: square, holes: [] }],
});

it('bounds the number of handles without simplifying a dense drawing, even after a drag', () => {
  const trace: Ring = Array.from({ length: 800 }, (_, i) => [30 * Math.cos(i * Math.PI / 400), 30 * Math.sin(i * Math.PI / 400)]);
  const piece = design(trace).entities[0]!;
  const path = pointPaths(piece)[0]!;
  const anchors = handles(path, []).map(i => path.ids[i]!);
  expect(anchors.length).toBeLessThanOrEqual(36);
  expect(path.points).toEqual(trace);
  const next = changePoints(piece, { kind: 'move', ids: [anchors[0]!], anchors, dx: 0.2, dy: 0 });
  checkPoints(next);
  const result = pointPaths(next)[0]!;
  expect(result.points).toHaveLength(800);
  expect(result.points[0]).toEqual([30.2, 0]);
  expect(result.points[799]![0]).toBeGreaterThan(trace[799]![0]);
  expect(result.points[400]).toEqual(trace[400]);
  expect(pointPaths(piece)[0]!.points).toEqual(trace);
  const added = changePoints(piece, { kind: 'add', ring: 0, after: 798, at: [30, -0.3], id: 'extra' });
  expect(handles(pointPaths(added)[0]!, ['extra', ...anchors])).toContain(799);
});

it('rejects crossed lines, missing corners and overlapping holes', () => {
  expect(simpleStroke([[0, 0], [5, 5], [0, 5], [5, 0]], false)).toBe(false);
  expect(simpleStroke([[0, 0], [5, 0], [0, 5], [5, 5]], false)).toBe(true);
  const piece = design(square).entities[0]!;
  const anchors = pointPaths(piece)[0]!.ids;
  expect(() => checkPoints(changePoints(piece, { kind: 'delete', ids: anchors.slice(2) }))).toThrow(/three/);
  expect(() => checkPoints(changePoints(piece, { kind: 'move', anchors, ids: [anchors[0]!], dx: 5, dy: 12 }))).toThrow(/cross/);
  const nested = design(square, [[[1, 1], [1, 8], [8, 8], [8, 1]], [[2, 2], [2, 3], [3, 3], [3, 2]]]);
  expect(() => checkPoints(nested.entities[0]!)).toThrow(/separate/);
});

it('keeps thin-part checks working when moving several points', () => {
  const d = design(square);
  const piece = d.entities[0]!;
  const anchors = pointPaths(piece)[0]!.ids;
  expect(thinPieceIds(d)).toEqual([]);
  d.entities[0] = changePoints(piece, { kind: 'move', anchors, ids: anchors.slice(2), dx: 0, dy: -9.8 });
  checkPoints(d.entities[0]);
  expect(thinPieceIds(d)).toEqual([piece.id]);
});
