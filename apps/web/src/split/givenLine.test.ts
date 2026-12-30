import type { Vec3 } from '@charm-studio/mesh';
import { expect, it } from 'vitest';
import { givenOf } from './givenLine';

/** A line drawn round a waist: a circle of 30 mm that goes up and down, a point every quarter of a degree. */
const drawn: Vec3[] = Array.from({ length: 1440 }, (_, i) => { const a = (2 * Math.PI * i) / 1440; return [30 * Math.cos(a), 30 * Math.sin(a), 3 * Math.sin(4 * a)]; });
const toLine = (q: Vec3, points: readonly Vec3[], closed: boolean): number => points.reduce((best, a, i) => {
  if (!closed && i === points.length - 1) return best;
  const b = points[(i + 1) % points.length]!, d = b.map((v, k) => v - a[k]!), f = Math.max(0, Math.min(1, q.reduce((s, v, k) => s + (v - a[k]!) * d[k]!, 0) / d.reduce((s, v) => s + v * v, 0)));
  return Math.min(best, Math.hypot(...q.map((v, k) => v - a[k]! - f * d[k]!)));
}, Infinity);

it('keeps a line that lies on the skin all the way round as one closed line, with far fewer points and still where it was drawn', () => {
  const [line, ...more] = givenOf(drawn);
  expect(more).toEqual([]);
  expect(line!.closed).toBe(true);
  expect(line!.points.length).toBeLessThan(drawn.length / 4);
  expect(line!.points.length).toBeGreaterThan(60);
  // Within the hundredth of a millimetre it may lose, and the thousandth it is rounded to.
  expect(Math.max(...drawn.map((q) => toLine(q, line!.points, true)))).toBeLessThan(0.012);
  expect(line!.points.every((q) => q.every((v) => Math.abs(1000 * v - Math.round(1000 * v)) < 1e-6))).toBe(true);
  // A coarser line is asked for with a size of its own.
  expect(givenOf(drawn, null, 0.2)[0]!.points.length).toBeLessThan(line!.points.length / 2);
});

it('leaves out what goes behind something: the stretches on the skin are lines with two ends', () => {
  // From point 100 to point 140 the line goes behind a braid, and from 700 to 760 behind a hand.
  const behind = drawn.map((_, i) => (i >= 100 && i < 140) || (i >= 700 && i < 760)), lines = givenOf(drawn, behind);
  expect(lines.map((l) => l.closed)).toEqual([false, false]);
  const ends = lines.map((l) => [l.points[0]!, l.points.at(-1)!]), near = (q: Vec3, i: number): void => expect(Math.hypot(...q.map((v, k) => v - drawn[i]![k]!))).toBeLessThan(0.002);
  near(ends[0]![0]!, 140);
  near(ends[0]![1]!, 700);
  near(ends[1]![0]!, 760);
  near(ends[1]![1]!, 100);
  // Every point on the skin is still on a line, and none of what went behind: the middle of each hidden stretch is far from all of them.
  drawn.forEach((q, i) => { if (!behind[i] && !behind[(i + drawn.length - 1) % drawn.length]) expect(Math.min(...lines.map((l) => toLine(q, l.points, false)))).toBeLessThan(0.012); });
  for (const i of [120, 730]) expect(Math.min(...lines.map((l) => toLine(drawn[i]!, l.points, false)))).toBeGreaterThan(2);
  // All of it behind something, or no line at all: nothing is given.
  expect(givenOf(drawn, drawn.map(() => true))).toEqual([]);
  expect(givenOf(drawn.slice(0, 2))).toEqual([]);
});
