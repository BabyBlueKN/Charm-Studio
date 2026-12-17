import { describe, expect, it } from 'vitest';
import { difference, totalArea, union } from './clip';
import { pathLength } from './paths';
import { mergeOverlaps } from './stamp';
import { eraserArea, slicePath, sliceRegion } from './slice';
import type { Region, Vec2 } from './types';

const box = (x: number, y: number, w: number, h: number): Vec2[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const areas = (rs: Region[]) => rs.map((r) => totalArea([r])).sort((a, b) => a - b);

describe('cutting a shape with a straight line', () => {
  const bar: Region = { outer: box(0, 0, 20, 2), holes: [] };

  it('separates it where the line passes all the way through, and loses nothing', () => {
    const { parts } = sliceRegion(bar, [[[15, -1], [15, 3]]]);
    expect(areas(parts)).toEqual([10, 30]);
    expect(union(parts, [])).toHaveLength(1);
    // The other direction, and a slanted line.
    expect(areas(sliceRegion(bar, [[[15, 3], [15, -1]]]).parts)).toEqual([10, 30]);
    const slant = sliceRegion(bar, [[[4, -1], [8, 3]]]).parts;
    expect(slant).toHaveLength(2);
    expect(totalArea(slant)).toBeCloseTo(40, 3);
  });

  it('leaves it whole when the line stops inside, misses, or is only a dot', () => {
    expect(sliceRegion(bar, [[[15, -1], [15, 1]]])).toEqual({ parts: [bar], touched: true, across: false });
    expect(sliceRegion(bar, [[[30, -1], [30, 3]]])).toEqual({ parts: [bar], touched: false, across: false });
    expect(sliceRegion(bar, [[[15, 5], [15, 9]]])).toEqual({ parts: [bar], touched: false, across: false });
    expect(sliceRegion(bar, [[[15, 1], [15, 1]]])).toEqual({ parts: [bar], touched: false, across: false });
  });

  it('cuts only under the drawn line, not where its continuation meets the shape again', () => {
    // A U: the line crosses the left leg only, the right leg lies further along the same line.
    const u = difference([{ outer: box(0, 0, 10, 10), holes: [] }], [{ outer: box(2, 2, 6, 9), holes: [] }])[0]!;
    const { parts } = sliceRegion(u, [[[-1, 6], [3, 6]]]);
    expect(areas(parts)).toEqual([8, totalArea([u]) - 8]);
    expect(areas(sliceRegion(u, [[[-1, 6], [11, 6]]]).parts)).toHaveLength(3);
  });

  it('a loop needs a cut through both sides', () => {
    const loop: Region = { outer: box(0, 0, 10, 10), holes: [box(2, 2, 6, 6).reverse()] };
    expect(sliceRegion(loop, [[[-1, 5], [3, 5]]])).toEqual({ parts: [loop], touched: true, across: true });
    expect(areas(sliceRegion(loop, [[[-1, 5], [11, 5]]]).parts)).toEqual([32, 32]);
    // Two cuts of their own free the part between them: 3 mm of the left side, and round a corner.
    expect(areas(sliceRegion(loop, [[[-1, 3], [3, 3]], [[-1, 6], [3, 6]]]).parts)).toEqual([6, 58]);
    expect(areas(sliceRegion(loop, [[[-1, 5], [3, 5]], [[6, -1], [6, 3]]]).parts)).toEqual([18, 46]);
    // Three cuts make three parts; the same cut twice is one cut.
    expect(sliceRegion(loop, [[[-1, 3], [3, 3]], [[-1, 6], [3, 6]], [[7, 5], [11, 5]]]).parts).toHaveLength(3);
    expect(sliceRegion(loop, [[[-1, 5], [3, 5]], [[-1, 5], [3, 5]]]).parts).toEqual([loop]);
  });

  it('handles a line through corners', () => {
    expect(areas(sliceRegion({ outer: box(0, 0, 4, 4), holes: [] }, [[[-1, -1], [5, 5]]]).parts)).toEqual([8, 8]);
  });
});

describe('cutting a drawn line', () => {
  it('cuts an open line at each crossing and keeps its length', () => {
    const p = { points: [[0, 0], [10, 0], [10, 5], [0, 5]] as Vec2[], closed: false };
    const parts = slicePath(p, [4, -1], [4, 6]);
    expect(parts.map(pathLength)).toEqual([4, 17, 4]);
    expect(slicePath(p, [4, -1], [4, 3]).map(pathLength)).toEqual([4, 21]);
    expect(slicePath(p, [20, -1], [20, 6])).toEqual([p]);
  });

  it('opens a closed line crossed once, and halves it when crossed twice', () => {
    const p = { points: box(0, 0, 10, 10), closed: true };
    const one = slicePath(p, [5, -1], [5, 5]);
    expect(one).toHaveLength(1);
    expect(one[0]!.closed).toBe(false);
    expect(pathLength(one[0]!)).toBeCloseTo(40);
    expect(slicePath(p, [5, -1], [5, 11]).map(pathLength)).toEqual([20, 20]);
  });
});

it('the eraser covers a dot or a stroke with round ends', () => {
  expect(totalArea(eraserArea([[0, 0]], 2))).toBeCloseTo(Math.PI, 1);
  expect(totalArea(eraserArea([[0, 0], [10, 0]], 2))).toBeCloseTo(20 + Math.PI, 1);
  expect(eraserArea([], 2)).toEqual([]);
});

it('two strokes on the same straight line, one through each side of a loop, open it', () => {
  const ring: Region = { outer: box(0, 0, 10, 10), holes: [[...box(2, 2, 6, 6)].reverse()] };
  for (const dy of [0, 0.0003, 0.02]) expect(sliceRegion(ring, [[[7, 5], [12, 5]], [[-1, 5 + dy], [3, 5 + dy]]]).parts).toHaveLength(2);
  // The second stroke must reach the far side: one that stops inside the wall frees nothing.
  expect(sliceRegion(ring, [[[7, 5], [12, 5]], [[-1, 5], [1, 5]]]).parts).toHaveLength(1);
});

describe('joining pieces that touch', () => {
  it('gives back the outline a shape had before it was cut, without extra points', () => {
    const whole: Region = { outer: box(0, 0, 20, 10), holes: [[...box(4, 3, 5, 4)].reverse()] };
    let parts = [whole];
    for (const line of [[[2, -1], [11, 12]], [[-1, 8.37], [21, 2.91]], [[16, -1], [5, 11]]] as const) parts = parts.flatMap((g) => sliceRegion(g, [line as never]).parts);
    expect(parts.length).toBeGreaterThan(4);
    const joined = mergeOverlaps(parts);
    expect(joined).toHaveLength(1);
    expect(joined[0]!.outer).toHaveLength(4);
    expect(joined[0]!.holes.map((h) => h.length)).toEqual([4]);
  });

  it('bridges two pieces that meet at one point and leaves separate pieces alone', () => {
    const a: Region = { outer: box(0, 0, 5, 5), holes: [] }, b: Region = { outer: box(5, 5, 5, 5), holes: [] };
    const joined = mergeOverlaps([a, b]);
    expect(joined).toHaveLength(1);
    expect(totalArea(joined)).toBeCloseTo(50, 1);
    const far = [a, { outer: box(5.01, 0, 5, 5), holes: [] }];
    expect(mergeOverlaps(far)).toBe(far);
  });
});
