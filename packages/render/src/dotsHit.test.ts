import { describe, expect, it } from 'vitest';
import { behindFirst, DOT_REACH, dotMeant, dotsNear, dotsOnLine, gapOf, LINE_REACH, piecesNear } from './dotsHit';

describe('finding the dots of Draw dots under the pointer', () => {
  it('lists the dots in reach, nearest first, never one off the screen', () => {
    expect(dotsNear([[10, 10], [30, 10], null, [24, 12]], [27, 12], DOT_REACH.mouse)).toEqual([3, 1]);
    expect(dotsNear([[10, 10], null], [60, 60], DOT_REACH.mouse)).toEqual([]);
  });

  it('takes the dot nearest to the pointer, and only of dots at one place the one nearest to the viewer', () => {
    // Clicked right on the first; the second, 10 px off, is nearer to the viewer.
    expect(dotMeant([[100, 100, 50], [110, 100, 40]], [100, 100], 12)).toBe(0);
    // One behind the other, 3 px apart.
    expect(dotMeant([[100, 100, 90], [103, 100, 40]], [100, 100], 12)).toBe(1);
    expect(dotMeant([null, [200, 200, 5]], [100, 100], 12)).toBe(-1);
  });

  it('reaches farther for a finger than for a mouse', () => {
    expect(dotsNear([[0, 0]], [18, 0], DOT_REACH.mouse)).toEqual([]);
    expect(dotsNear([[0, 0]], [18, 0], DOT_REACH.touch)).toEqual([0]);
    expect(piecesNear([[0, 0], [100, 0]], false, [50, 14], LINE_REACH.mouse)).toEqual([]);
    expect(piecesNear([[0, 0], [100, 0]], false, [50, 14], LINE_REACH.touch)).toEqual([{ index: 0, along: 0.5, off: 14 }]);
  });

  it('lists every piece of the line in reach, so that one behind can be passed over, and the closing piece only on a loop', () => {
    const square = [[0, 0], [100, 0], [100, 100], [0, 100]] as const;
    expect(piecesNear(square, false, [100, 40], 8).map((q) => q.index)).toEqual([1]);
    expect(piecesNear(square, false, [0, 50], 8)).toEqual([]);
    expect(piecesNear(square, true, [0, 50], 8)).toEqual([{ index: 3, along: 0.5, off: 0 }]);
    expect(piecesNear([[0, 0], [100, 0], [100, 4], [0, 4]], false, [50, 3], 8).map((q) => q.index)).toEqual([2, 0]);
    expect(piecesNear([[0, 0], null, [100, 100]], false, [50, 50], 8)).toEqual([]);
  });

  const flat = (p: number[][]) => Float32Array.from(p.flat());
  const gaps = (line: Float32Array, dots: Float32Array, closed: boolean, pieces: number[]) => pieces.map((p) => gapOf(dotsOnLine(line, dots, closed), p));
  it('says which gap between two dots a piece of the line is in, also where a groove drew the line away from the dots', () => {
    const line = flat(Array.from({ length: 10 }, (_, i) => [i, 0.4, 0]));
    expect(gaps(line, flat([[0.2, 0, 0], [3.3, 0, 0], [7.1, 0, 0]]), true, [0, 2, 3, 6, 7, 9])).toEqual([0, 0, 1, 1, 2, 2]);
    // An open line ends at its last dot, wherever that is shown.
    expect(dotsOnLine(line, flat([[2, 0, 0], [3, 0, 0], [7, 0, 0]]), false)).toEqual([0, 3, 9]);
  });

  it('is right on a loop whose first dot is shown a little back along the side that closes it', () => {
    const n = 94, at = (i: number) => [15 * Math.cos((i / n) * 2 * Math.PI), 15 * Math.sin((i / n) * 2 * Math.PI), 0], line = flat(Array.from({ length: n }, (_, i) => at(i)));
    for (const back of [0, 1, 2, 2.5, 3, 8]) expect(gaps(line, flat([-back, 24, 47, 70].map(at)), true, [10, 35, 60, 80, 93]), `${back} back`).toEqual([0, 1, 2, 3, 3]);
  });

  it('has an answer for a line with fewer points than dots', () => {
    expect(dotsOnLine(flat([[0, 0, 0], [1, 0, 0]]), flat([[0, 0, 0], [1, 0, 0], [2, 0, 0]]), false)).toEqual([0, 1, 1]);
  });
});

describe('looking behind what is in the way', () => {
  it('looks from halfway between the end of the first thing and the start of the next', () => {
    expect(behindFirst([{ far: 30, into: 1 }, { far: 10, into: 1 }, { far: 20, into: -1 }, { far: 70, into: -1 }])).toBe(25);
  });
  it('takes things that lie in one another as one', () => {
    expect(behindFirst([{ far: 10, into: 1 }, { far: 12, into: 1 }, { far: 14, into: -1 }, { far: 20, into: -1 }, { far: 40, into: 1 }, { far: 50, into: -1 }])).toBe(30);
  });
  it('tells two parts that touch apart, in whichever order they are met', () => {
    const met = [{ far: 10, into: 1 }, { far: 20, into: -1 }, { far: 20, into: 1 }, { far: 30, into: -1 }];
    for (const list of [met, [...met].reverse(), met.map((m) => (m.far === 20 && m.into > 0 ? { ...m, far: 19.995 } : m))]) expect(behindFirst(list)).toBeCloseTo(20, 1);
  });
  it('finds nothing where the two are one piece, nor beside the model', () => {
    expect(behindFirst([{ far: 10, into: 1 }, { far: 60, into: -1 }])).toBeNull();
    expect(behindFirst([])).toBeNull();
  });
});
