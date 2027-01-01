import { expect, it } from 'vitest';
import { roundTop } from './roundTop';

/** Turned about the upright: how wide it is at each height. */
function turned(line: readonly (readonly [number, number])[], n = 64) {
  const positions: number[] = [], indices: number[] = [];
  for (const [r, z] of line) for (let k = 0; k < n; k++) positions.push(r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n), z);
  for (let j = 0; j + 1 < line.length; j++) for (let k = 0; k < n; k++) { const a = j * n + k, b = j * n + ((k + 1) % n); indices.push(a, b, b + n, a, b + n, a + n); }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
const dome = (r: number, upTo: number): [number, number][] => Array.from({ length: 31 }, (_, i) => { const a = (i * Math.PI) / 60; return [r * Math.cos(a), upTo + r * Math.sin(a)]; });

it('begins where a dome gets so gentle that steps show', () => {
  const head = turned([[20, 0], ...dome(20, 30)]), at = roundTop(head)!;
  // 25 degrees from level on a ball of 20 mm is 18 mm above its middle.
  expect(at).toBeGreaterThanOrEqual(46.5);
  expect(at).toBeLessThanOrEqual(48.5);
  // Not where nobody sees it.
  expect(roundTop({ ...head, hidden: new Uint8Array(head.indices.length / 3).fill(1) })).toBeNull();
});
it('leaves out flat and steep tops, small ones, and a ledge further down', () => {
  expect(roundTop(turned([[20, 0], [20, 30], [0, 30]]))).toBeNull();
  expect(roundTop(turned([[20, 0], [0, 40]]))).toBeNull();
  expect(roundTop(turned([[3, 0], ...dome(3, 5)]))).toBeNull();
  expect(roundTop(turned([[30, 0], [30, 10], [10, 14], [10, 60], [0, 60]]))).toBeNull();
});
