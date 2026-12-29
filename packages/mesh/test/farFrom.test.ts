/** How far points of a grid are from the nearest empty one (`farFrom` in `pull.ts`): the quick way gives every number as the plain way does. */
import { expect, it } from 'vitest';
import { farFrom } from '../src/pull';

type Grid = [number, number, number];
/** The same, written plainly: what it was until 2026-12-29, when it took most of the time of a flat cut. */
function plainly([X, Y, Z]: Grid, far: Float32Array): void {
  const ways: [number, number, number, number][] = [];
  for (let c = -1; c <= 0; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (c < 0 || b < 0 || (b === 0 && a < 0)) ways.push([a, b, c, Math.hypot(a, b, c)]);
  for (const q of [1, -1]) for (let kk = 0; kk < Z; kk++) for (let jj = 0; jj < Y; jj++) for (let hh = 0; hh < X; hh++) {
    const h = q > 0 ? hh : X - 1 - hh, j = q > 0 ? jj : Y - 1 - jj, k = q > 0 ? kk : Z - 1 - kk, i = (k * Y + j) * X + h;
    if (!far[i]) continue;
    for (const [a, b, c, d] of ways) {
      const x = h + a * q, y = j + b * q, z = k + c * q;
      if (x < 0 || x >= X || y < 0 || y >= Y || z < 0 || z >= Z) continue;
      const o = far[(z * Y + y) * X + x]! + d;
      if (o < far[i]!) far[i] = o;
    }
  }
}

it.each<Grid>([[1, 1, 1], [1, 9, 1], [7, 1, 3], [30, 20, 1], [2, 2, 2], [40, 30, 20]])('a grid of %i by %i by %i', (...n) => {
  let r = 7;
  const next = (): number => (r = (r * 48271) % 2147483647) / 2147483647;
  for (const share of [0, 0.001, 0.02, 0.4]) {
    const slow = Float32Array.from({ length: n[0] * n[1] * n[2] }, () => (next() < share ? 0 : 1e6)), quick = slow.slice();
    plainly(n, slow);
    farFrom(n, quick);
    expect(quick).toEqual(slow);
  }
});

it('leaves what is no number, and what lies behind the grid, as the plain way does', () => {
  const odd = [0, NaN, Infinity, 1e6, 0.3, -1], n: Grid = [9, 7, 5];
  const slow = Float32Array.from({ length: 9 * 7 * 5 + 20 }, (_, i) => odd[(i * i + 3 * i) % 11 % odd.length]!), quick = slow.slice(), was = slow.slice();
  plainly(n, slow);
  farFrom(n, quick);
  expect(quick).toEqual(slow);
  expect(quick).not.toEqual(was);
  expect(quick.slice(9 * 7 * 5)).toEqual(was.slice(9 * 7 * 5));
});
