import { describe, expect, it } from 'vitest';
import { DOT_REACH, gapOf, LINE_REACH, nearestDot, nearestOnLine } from './dotsHit';

describe('finding the dots of Draw dots under the pointer', () => {
  it('takes the nearest dot in reach, never one off the screen', () => {
    expect(nearestDot([[10, 10], [30, 10], null], [27, 12], DOT_REACH.mouse)).toBe(1);
    expect(nearestDot([[10, 10], [30, 10]], [60, 60], DOT_REACH.mouse)).toBe(-1);
    expect(nearestDot([null, [100, 100]], [100, 100], DOT_REACH.mouse)).toBe(1);
  });

  it('reaches farther for a finger than for a mouse', () => {
    expect(nearestDot([[0, 0]], [18, 0], DOT_REACH.mouse)).toBe(-1);
    expect(nearestDot([[0, 0]], [18, 0], DOT_REACH.touch)).toBe(0);
    expect(nearestOnLine([[0, 0], [100, 0]], false, [50, 14], LINE_REACH.mouse)).toBeNull();
    expect(nearestOnLine([[0, 0], [100, 0]], false, [50, 14], LINE_REACH.touch)).toEqual({ index: 0, along: 0.5 });
  });

  it('finds the piece of the line under the pointer, the closing piece only on a loop', () => {
    const square = [[0, 0], [100, 0], [100, 100], [0, 100]] as const;
    expect(nearestOnLine(square, false, [100, 40], 8)?.index).toBe(1);
    expect(nearestOnLine(square, false, [0, 50], 8)).toBeNull();
    expect(nearestOnLine(square, true, [0, 50], 8)).toEqual({ index: 3, along: 0.5 });
    expect(nearestOnLine([[0, 0], null, [100, 100]], false, [50, 50], 8)).toBeNull();
  });

  it('says which gap between two dots a piece of the line is in', () => {
    // A line of 10 points along x; dots at points 0, 3 and 7.
    const line = Float32Array.from(Array.from({ length: 10 }, (_, i) => [i, 0, 0]).flat()), dots = Float32Array.from([0, 0, 0, 3, 0, 0, 7, 0, 0]);
    expect([0, 1, 2, 3, 6, 7, 8].map((p) => gapOf(line, dots, p))).toEqual([0, 0, 0, 1, 1, 2, 2]);
  });

  it('finds the dots in the line also where a groove drew it a little away from them', () => {
    const line = Float32Array.from(Array.from({ length: 12 }, (_, i) => [i, 0.4, 0]).flat()), dots = Float32Array.from([0.2, 0, 0, 5.3, 0, 0, 9.1, 0, 0]);
    expect(gapOf(line, dots, 4)).toBe(0);
    expect(gapOf(line, dots, 5)).toBe(1);
    // After the last dot on a closed line: the gap back to the first.
    expect(gapOf(line, dots, 11)).toBe(2);
  });

  it('a loop that comes back near its first dot still finds the dots in order', () => {
    // A circle of 40 points, dots at points 0, 10, 20 and 30.
    const at = (i: number) => [Math.cos((i / 40) * 2 * Math.PI) * 20, Math.sin((i / 40) * 2 * Math.PI) * 20, 0];
    const line = Float32Array.from(Array.from({ length: 40 }, (_, i) => at(i)).flat()), dots = Float32Array.from([0, 10, 20, 30].flatMap(at));
    expect([0, 9, 10, 25, 39].map((p) => gapOf(line, dots, p))).toEqual([0, 0, 1, 2, 3]);
  });
});
