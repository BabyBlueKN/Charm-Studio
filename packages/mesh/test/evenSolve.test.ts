import { expect, it } from 'vitest';
import { evenSolve } from '../src/evenSolve';

it('finds the values that fit best, in a few dozen rounds however many points there are', () => {
  for (const side of [20, 120]) {
    const n = side * side, k = 3, link: number[] = [], weight: number[] = [], whole = new Float64Array(n), right = new Float64Array(k * n), true_ = Float64Array.from({ length: k * n }, (_, i) => Math.sin(0.37 * i) + 0.01 * (i % 97));
    let seed = 5;
    // Weights from weak to strong; what the rim hangs on is known, here 0.
    const next = (): number => 0.05 + 3 * ((seed = (seed * 16807) % 2147483647) / 2147483647) ** 3;
    for (let i = 0; i < n; i++) for (const j of [(i + 1) % side ? i + 1 : -1, i + side < n ? i + side : -1]) {
      const w = next();
      whole[i]! += w;
      if (j < 0) continue;
      whole[j]! += w; link.push(i, j); weight.push(w);
    }
    for (let i = 0; i < n; i++) for (let d = 0; d < k; d++) right[k * i + d] = whole[i]! * true_[k * i + d]!;
    weight.forEach((w, e) => { for (let d = 0; d < k; d++) { const a = k * link[2 * e]! + d, b = k * link[2 * e + 1]! + d; right[a]! -= w * true_[b]!; right[b]! -= w * true_[a]!; } });
    const x = new Float64Array(k * n), rounds = evenSolve(whole, link, weight, right, x, k, 1e-14);
    expect(rounds).toBeLessThan(40);
    expect(Math.max(...x.map((v, i) => Math.abs(v - true_[i]!)))).toBeLessThan(1e-3);
  }
});
it('leaves alone what fits already, and a single point', () => {
  const x = Float64Array.of(2, 2);
  expect(evenSolve(Float64Array.of(1, 1), [0, 1], [1], Float64Array.of(0, 0), x, 1)).toBe(0);
  expect([...x]).toEqual([2, 2]);
  const one = Float64Array.of(0);
  evenSolve(Float64Array.of(4), [], [], Float64Array.of(8), one, 1);
  expect(one[0]).toBeCloseTo(2, 9);
});
