import { expect, it } from 'vitest';
import type { Vec3 } from '@charm-studio/core';
import { bentLine, followedLine, goesAlong, liveLine, seamMoved, splicedLine } from './seamMove';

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
it('takes the line beside a moved point to the edge near it, from the seam as it was without a step, and leaves the rest', () => {
  // An edge 2 mm above the seam all round; `snapped` finds it wherever it is asked for.
  const even = Array.from({ length: 360 }, (_, d) => at(d)), asked: number[] = [];
  const snapped = (through: Vec3[]): Vec3[] => { asked.push(through.length); return Array.from({ length: 121 }, (_, i) => at(60 + i, 20, 2)); };
  const moved = dots.map((_, i) => (i === 2 ? 'yes' as const : 'no' as const)), out = followedLine(even, dragged, moved, snapped, (p) => p, 4);
  expect(asked).toEqual([3]);
  for (let d = 90; d < 150; d += 5) expect(off(at(d, 20, 2), out), `${d}`).toBeLessThan(0.01);
  for (let d = 185; d < 415; d += 5) expect(off(at(d), out), `${d}`).toBeLessThan(0.01);
  expect(off(dots[1]!, out)).toBeLessThan(0.01);
  out.forEach((p, i) => { const q = out[(i + 1) % out.length]!; expect(Math.hypot(...p.map((v, k) => v - q[k]!)), `${i}`).toBeLessThan(0.8); });
  // Put there with Alt held: the even line.
  expect(followedLine(even, dragged, dots.map((_, i) => (i === 2 ? 'free' as const : 'no' as const)), snapped, (p) => p, 4)).toEqual(even);
  expect(asked).toEqual([3]);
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
