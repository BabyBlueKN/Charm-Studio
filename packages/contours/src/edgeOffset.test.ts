import { expect, test } from 'vitest';
import { offsetRegionEdge, rect, regionArea } from './index';

test('oblique normal shift preserves neighbours, segment order and original coordinates', () => {
  const source = { outer: [[0,0],[3,0],[0,4]] as [number,number][], holes: [] };
  const r = offsetRegionEdge(source,0,1,1.2);
  expect(r.outer).toEqual([[0,0],[4.5,0],[0,6]]);
  expect(source.outer[1]).toEqual([3,0]);
  expect(() => offsetRegionEdge(source,0,1,-2.5)).toThrow();
});

test('closing edge, counters and collision rejection', () => {
  const r = rect(0,0,10,10);
  r.holes.push(rect(2,2,8,8).outer.reverse());
  expect(regionArea(offsetRegionEdge(r,0,3,0.75))).toBeCloseTo(71.5);
  expect(regionArea(offsetRegionEdge(r,1,0,0.5))).toBeCloseTo(67);
  expect(() => offsetRegionEdge(r,0,0,-3)).toThrow();
  expect(() => offsetRegionEdge(r,1,0,6)).toThrow();
});