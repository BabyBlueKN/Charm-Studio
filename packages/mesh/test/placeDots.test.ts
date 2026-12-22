/** Dots for a line that is there already (CX-45b). */
import { expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { placeDots, SEAM_SIZES, seamSkin, type TriMesh, type Vec3 } from '../src';

/** A flat plate of square cells. */
function plate(): TriMesh {
  const N = 90, s = 0.7, p: number[] = [], x: number[] = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) p.push(i * s, j * s, 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; x.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
  return { positions: Float32Array.from(p), indices: Uint32Array.from(x) };
}
const sizes = splitterDefaults.placeDots, skin = seamSkin(plate(), { ...SEAM_SIZES, groove: 0 });
const round = (r: (a: number) => number): Vec3[] => Array.from({ length: 180 }, (_, i) => { const a = (i * Math.PI) / 90; return [31 + r(a) * Math.cos(a), 31 + r(a) * Math.sin(a), 0.2]; });

it('draws a circle with few dots, and a wavy line with more, both closely', () => {
  const circle = placeDots(skin, round(() => 20), sizes, SEAM_SIZES), wavy = placeDots(skin, round((a) => 20 + 4 * Math.cos(5 * a)), sizes, SEAM_SIZES);
  expect(circle.offMm).toBeLessThan(sizes.nearMm + 0.21);
  expect(wavy.offMm).toBeLessThan(sizes.nearMm + 0.21);
  expect(circle.dots.length).toBeLessThanOrEqual(12);
  expect(wavy.dots.length).toBeGreaterThan(circle.dots.length);
  // On the skin, also where the line given lies a little above it.
  expect(circle.dots.every((d) => Math.abs(d[2]) < 1e-6)).toBe(true);
});

it('puts at least three dots on a tiny line, and never more than allowed', () => {
  expect(placeDots(skin, round(() => 1), sizes, SEAM_SIZES).dots.length).toBeGreaterThanOrEqual(3);
  expect(placeDots(skin, round((a) => 20 + 4 * Math.cos(9 * a)), { ...sizes, most: 10 }, SEAM_SIZES).dots.length).toBeLessThanOrEqual(10);
  expect(() => placeDots(skin, [[0, 0, 0]], sizes, SEAM_SIZES)).toThrow('no line');
});
