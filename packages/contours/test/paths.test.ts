import { describe, expect, it } from 'vitest';
import { arcLengthAt, closePath, joinPaths, nearestOnPath, pathLength, posAtLength, removeSpan, spanBetween, splitAt, type Path } from '../src/paths';
import type { Vec2 } from '../src/types';

// A 30 × 10 mm open polyline (an L-shaped "pouch line") and a 20 mm square ring.
const line: Path = { points: [[0, 0], [30, 0], [30, 10]], closed: false };
const square: Path = { points: [[0, 0], [20, 0], [20, 20], [0, 20]], closed: true };

const close = (a: Vec2, b: Vec2, eps = 1e-9) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(eps);
const total = (ps: Path[]) => ps.reduce((s, p) => s + pathLength(p), 0);

describe('path positions', () => {
  it('measures and inverts arc length, including mid-segment', () => {
    expect(pathLength(line)).toBeCloseTo(40, 12);
    expect(pathLength(square)).toBeCloseTo(80, 12);
    const pos = posAtLength(line, 12.34);
    expect(pos.seg).toBe(0);
    expect(arcLengthAt(line, pos)).toBeCloseTo(12.34, 12);
    expect(arcLengthAt(square, posAtLength(square, 85))).toBeCloseTo(5, 12); // closed paths wrap
  });

  it('picks the nearest point anywhere along the path, not only vertices', () => {
    const hit = nearestOnPath(line, [7.25, 1.5]);
    close(hit.point, [7.25, 0]);
    expect(hit.distance).toBeCloseTo(1.5, 12);
  });
});

describe('removeSpan on an open path', () => {
  it('deletes only the section between two arbitrary picks and keeps both remainders exactly', () => {
    const a = nearestOnPath(line, [5.5, 0]).pos, b = nearestOnPath(line, [30, 4.25]).pos;
    const rest = removeSpan(line, a, b);
    expect(rest).toHaveLength(2);
    expect(rest[0]!.points).toEqual([[0, 0], [5.5, 0]]);
    close(rest[1]!.points[0]!, [30, 4.25]);
    close(rest[1]!.points[1]!, [30, 10]);
    // Removed length = 24.5 + 4.25; what remains is everything else, to float precision.
    expect(total(rest)).toBeCloseTo(40 - 28.75, 12);
    // The preview shows exactly the removed section, with the corner vertex kept.
    const span = spanBetween(line, a, b);
    expect(span).toHaveLength(3);
    close(span[1]!, [30, 0]);
  });

  it('is independent of pick order and drops an empty remainder at an end', () => {
    const a = posAtLength(line, 0), b = posAtLength(line, 15);
    expect(removeSpan(line, b, a)).toEqual(removeSpan(line, a, b));
    const rest = removeSpan(line, a, b);
    expect(rest).toHaveLength(1);
    expect(pathLength(rest[0]!)).toBeCloseTo(25, 12);
  });

  it('does not create duplicate points when a pick lands on a vertex', () => {
    const rest = removeSpan(line, posAtLength(line, 30), posAtLength(line, 35));
    for (const p of rest) for (let i = 1; i < p.points.length; i++) expect(p.points[i]).not.toEqual(p.points[i - 1]);
  });

  it('leaves the input untouched', () => {
    const copy = JSON.parse(JSON.stringify(line));
    removeSpan(line, posAtLength(line, 3), posAtLength(line, 9));
    expect(line).toEqual(copy);
  });
});

describe('removeSpan on a closed path', () => {
  const a = nearestOnPath(square, [5, -1]).pos; // on the bottom edge, x = 5
  const b = nearestOnPath(square, [21, 15]).pos; // on the right edge, y = 15

  it('lets the user choose which of the two sections goes', () => {
    const fwd = removeSpan(square, a, b, 'forward'); // removes 15 + 15 = 30 mm along bottom then right
    const back = removeSpan(square, a, b, 'backward'); // removes the other 50 mm
    expect(fwd).toHaveLength(1);
    expect(back).toHaveLength(1);
    expect(pathLength(fwd[0]!)).toBeCloseTo(50, 12);
    expect(pathLength(back[0]!)).toBeCloseTo(30, 12);
    expect(fwd[0]!.closed).toBe(false);
    // The forward removal keeps b → a through the top-left corners.
    close(fwd[0]!.points[0]!, [20, 15]);
    close(fwd[0]!.points[fwd[0]!.points.length - 1]!, [5, 0]);
    expect(fwd[0]!.points.slice(1, -1)).toEqual([[20, 20], [0, 20], [0, 0]]);
  });

  it('previews the same section it deletes', () => {
    for (const side of ['forward', 'backward'] as const) {
      const span = spanBetween(square, a, b, side);
      let L = 0;
      for (let i = 1; i < span.length; i++) L += Math.hypot(span[i]![0] - span[i - 1]![0], span[i]![1] - span[i - 1]![1]);
      expect(L + pathLength(removeSpan(square, a, b, side)[0]!)).toBeCloseTo(80, 12);
    }
  });
});

describe('split, join, close', () => {
  it('splits an open path mid-segment and joins it back', () => {
    const parts = splitAt(line, posAtLength(line, 12.5));
    expect(parts).toHaveLength(2);
    expect(total(parts)).toBeCloseTo(40, 12);
    const joined = joinPaths(parts[1]!, parts[0]!, 0.01)!;
    expect(joined.points).toEqual([[0, 0], [12.5, 0], [30, 0], [30, 10]]);
  });

  it('opens a closed path at a pick and closes it again', () => {
    const [open] = splitAt(square, posAtLength(square, 30));
    expect(open!.closed).toBe(false);
    expect(pathLength(open!)).toBeCloseTo(80, 12);
    close(open!.points[0]!, [20, 10]);
    close(open!.points[open!.points.length - 1]!, [20, 10]);
    const again = closePath(open!, 0.01);
    expect(again.closed).toBe(true);
    expect(pathLength(again)).toBeCloseTo(80, 12);
  });

  it('refuses to join ends farther apart than the tolerance', () => {
    expect(joinPaths(line, { points: [[40, 10], [50, 10]], closed: false }, 0.5)).toBeNull();
  });
});
