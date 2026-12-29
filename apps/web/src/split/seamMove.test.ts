import { expect, it } from 'vitest';
import type { Vec3 } from '@charm-studio/core';
import { movedSeamWords, bentLine, followedLine, goesAlong, liveLine, seamMoved, splicedLine } from './seamMove';

const at = (deg: number, r = 20, z = 0): Vec3 => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180), z];
/** A round seam cut a little off the smooth line through its points, as a real one is. */
const dots = [0, 60, 120, 180, 240, 300].map((d) => at(d)), cut = Array.from({ length: 360 }, (_, d) => at(d, 20 + (d % 60 ? 0.3 : 0)));
const dragged = dots.map((p, i) => (i === 2 ? at(120, 20, 4) : p)), line = Array.from({ length: 360 }, (_, d) => at(d, 20, d > 60 && d < 180 ? 4 * Math.sin(((d - 60) * Math.PI) / 120) : 0));
const off = (p: Vec3, l: Vec3[]): number => Math.min(...l.map((q) => Math.hypot(...p.map((v, k) => v - q[k]!))));

it('takes only the two stretches beside the dragged point from the new line, and the rest from the seam as it was cut', () => {
  const out = splicedLine(cut, dots, dragged, line);
  for (let d = 185; d < 415; d += 5) expect(off(cut[d % 360]!, out), `${d % 360}`).toBeLessThan(1e-9);
  for (let d = 65; d < 180; d += 5) expect(off(line[d]!, out), `${d}`).toBeLessThan(1e-9);
  // Once round, without a jump.
  expect(Math.max(...out.map((p, i) => Math.hypot(...p.map((v, k) => v - out[(i + 1) % out.length]![k]!))))).toBeLessThan(0.6);
});
it('tells skin beside the moved stretch, also between where it was and where it is, from skin beside the rest', () => {
  const m = seamMoved(dots, dragged, line)!;
  for (const d of [80, 120, 160]) for (const z of [0, 2, 5]) expect(goesAlong(at(d, 20, z), m), `${d} ${z}`).toBe(true);
  for (const d of [0, 30, 200, 270, 330]) for (const z of [-2, 0, 2]) expect(goesAlong(at(d, 20, z), m), `${d} ${z}`).toBe(false);
});
it('knows a point put in, and one taken away', () => {
  const put = [...dots.slice(0, 3), at(150, 20, 1), ...dots.slice(3)], less = dots.filter((_, i) => i !== 4);
  expect(goesAlong(at(150), seamMoved(dots, put, line)!)).toBe(true);
  expect(goesAlong(at(90), seamMoved(dots, put, line)!)).toBe(false);
  expect(goesAlong(at(240), seamMoved(dots, less, line)!)).toBe(true);
  expect(goesAlong(at(30), seamMoved(dots, less, line)!)).toBe(false);
});
it('has nothing that stayed when every point is a new one: the whole new line counts', () => {
  const all = dots.map((p) => [...p] as Vec3);
  expect(seamMoved(dots, all, line)).toBeNull();
  expect(splicedLine(cut, dots, all, line)).toEqual(line);
});
it('shows the line through the dragged point at once, and the rest as it was', () => {
  const now = liveLine(cut, dots, dragged);
  expect(off(dragged[2]!, now)).toBeLessThan(1e-9);
  expect(off(at(90, 20, 2), now)).toBeLessThan(1.5);
  for (let d = 185; d < 415; d += 5) expect(off(cut[d % 360]!, now)).toBeLessThan(1e-9);
});
it('goes along the edge a moved point lies on as far as that goes on, and leaves the rest', () => {
  // The point was moved up by 2 mm, onto an edge that runs level from 90 to 150 degrees; towards 60 degrees a faint groove lies 3 mm lower.
  const rise = (d: number): number => (d > 60 && d < 180 ? 2 * Math.sin(((d - 60) * Math.PI) / 120) ** 4 : 0), even = Array.from({ length: 360 }, (_, d) => at(d, 20, rise(d))), put = dots.map((p, i) => (i === 2 ? at(120, 20, 2) : p)), asked: number[] = [];
  const legs = (level: (d: number) => number, on: (d: number) => boolean) => (from: Vec3, to: Vec3): { points: Vec3[]; on: boolean[] } => { const deg = (p: Vec3): number => Math.round((Math.atan2(p[1], p[0]) * 180) / Math.PI + 360) % 360, a = deg(from), b = deg(to), all = Array.from({ length: b - a + 1 }, (_, k) => a + k); asked.push(a); return { points: all.map((d) => at(d, 20, level(d))), on: all.map(on) }; };
  const edge = legs((d) => (d < 90 ? -1 + (d - 60) / 10 : 2), (d) => (d >= 90 && d <= 150) || d < 75), moved = put.map((_, i) => (i === 2 ? 'yes' as const : 'no' as const)), out = followedLine(even, put, moved, edge, (p) => p, 4, 2.5);
  expect(asked).toEqual([60, 120]);
  for (let d = 103; d < 138; d += 5) expect(off(at(d, 20, 2), out), `${d}`).toBeLessThan(0.01);
  for (const d of [62, 66, 70, 80, 86, 155, 165, 175]) expect(off(even[d]!, out), `${d}`).toBeLessThan(0.2);
  for (let d = 185; d < 415; d += 5) expect(off(at(d), out), `${d}`).toBeLessThan(0.01);
  for (const p of put) expect(off(p, out)).toBeLessThan(1e-9);
  out.forEach((p, i) => { const q = out[(i + 1) % out.length]!; expect(Math.hypot(...p.map((v, k) => v - q[k]!)), `${i}`).toBeLessThan(0.8); });
  // Put a little beside the edge, or where no edge is: through the point as it was put.
  const beside = put.map((p, i) => (i === 2 ? at(120, 20, 1.5) : p)), low = even.map((p): Vec3 => [p[0], p[1], 0.75 * p[2]]);
  expect(off(beside[2]!, followedLine(low, beside, moved, edge, (p) => p, 4, 2.5))).toBeLessThan(1e-9);
  expect(followedLine(even, put, moved, legs(() => 5, () => false), (p) => p, 4, 2.5).every((p) => off(p, even) < 0.05)).toBe(true);
  // Put there with Alt held: the even line, and nothing is looked for.
  asked.length = 0;
  expect(followedLine(even, put, put.map((_, i) => (i === 2 ? 'free' as const : 'no' as const)), edge, (p) => p, 4, 2.5)).toEqual(even);
  expect(asked).toEqual([]);
});
it('keeps a straight cut on its plane but beside the moved point, and a second move keeps the first', () => {
  // The even line strays 0.3 mm from the plane; the moved stretch rises to 4 mm.
  const plane = { normal: [0, 0, 2] as Vec3, point: [0, 0, 0] as Vec3 }, stray = line.map((p, d): Vec3 => [p[0], p[1], p[2] + 0.3 * Math.sin((d * Math.PI) / 30)]);
  const bent = bentLine(null, dots, dragged, stray, plane, 4)!, high = (l: Vec3[], d: number): number => l.reduce((b, q) => (Math.hypot(...q.map((v, k) => (k < 2 ? v - at(d)[k]! : 0))) < Math.hypot(...b.map((v, k) => (k < 2 ? v - at(d)[k]! : 0))) ? q : b))[2];
  for (let d = 185; d < 415; d += 5) expect(Math.abs(high(bent, d % 360)), `${d}`).toBeLessThan(1e-9);
  expect(Math.abs(high(bent, 60))).toBeLessThan(0.05);
  expect(high(bent, 120)).toBeCloseTo(4, 1);
  bent.forEach((p, i) => expect(Math.abs(p[2] - bent[(i + 1) % bent.length]![2])).toBeLessThan(0.5));
  const twice = dragged.map((p, i) => (i === 5 ? at(300, 20, -2) : p)), then = stray.map((p, d): Vec3 => [p[0], p[1], d > 240 ? -2 * Math.sin(((d - 240) * Math.PI) / 120) : p[2]]), again = bentLine(bent, dragged, twice, then, plane, 4)!;
  for (let d = 65; d < 235; d += 5) expect(high(again, d), `${d}`).toBeCloseTo(high(bent, d), 6);
  expect(high(again, 300)).toBeCloseTo(-2, 1);
  expect(bentLine(null, dots, dots.map((p) => [...p] as Vec3), line, plane, 4)).toBeNull();
});

it('says which parts were cut again with a seam, and which come off for the first time', () => {
  expect(movedSeamWords('Arm', [], [])).toBe('The seam of “Arm” is moved. Undo brings both parts back.');
  expect(movedSeamWords('Face', ['Eye', 'Nose'], [])).toBe('The seam of “Face” is moved. Cut again with it: Eye, Nose. Undo takes all of it back.');
  expect(movedSeamWords('Arm', [], ['Hand'])).toBe('The seam of “Arm” is moved. Now cut off too: Hand. Undo takes all of it back.');
  expect(movedSeamWords('Arm', [], [], 1)).toBe('The seam of “Arm” is moved. A crumb too small to print is joined to the part beside it. Undo takes all of it back.');
});
