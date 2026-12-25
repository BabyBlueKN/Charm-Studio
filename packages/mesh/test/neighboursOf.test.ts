import { describe, expect, it } from 'vitest';
import { neighboursOf } from '../src/regions';

/** What it has to say, in the plainest way: each side meets the last one that waits the other way round. */
function plainly(x: Uint32Array): Int32Array {
  const out = new Int32Array(x.length).fill(-1), open = new Map<string, number>();
  for (let i = 0; i < x.length; i++) {
    const t = i - (i % 3), a = x[i]!, b = x[t + ((i + 1) % 3)]!, other = open.get(`${b},${a}`);
    if (other === undefined) open.set(`${a},${b}`, i);
    else {
      out[i] = Math.floor(other / 3);
      out[other] = t / 3;
      open.delete(`${b},${a}`);
    }
  }
  return out;
}

describe('the triangle beyond each side', () => {
  it('is the same as looked up plainly, also where a side is there twice or a triangle has no width', () => {
    let seed = 7;
    const any = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 2000; round++) {
      const points = 3 + any(6), x = Uint32Array.from({ length: 3 * (1 + any(20)) }, () => any(points));
      expect(neighboursOf(x, points)).toEqual(plainly(x));
    }
  });
});
