import { expect, it } from 'vitest';
import type { Vec3 } from '@charm-studio/core';
import { goesAlong, liveLine, seamMoved, splicedLine } from './seamMove';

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
