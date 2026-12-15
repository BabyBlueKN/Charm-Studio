import { expect, it } from 'vitest';
import { intersection, rect, totalArea, touching } from '../src/clip';
import { edt } from '../src/medial';
import type { Ring } from '../src/types';

it('agrees with full clipping inside, outside and across a nested boundary', () => {
  const circle = (radius: number): Ring => Array.from({ length: 128 }, (_, i) => {
    const a = i * Math.PI / 64;
    return [radius * Math.cos(a), radius * Math.sin(a)];
  });
  const mask = [{ outer: circle(10), holes: [circle(5).reverse()] }];
  const parts = [rect(-1, -1, 1, 1), rect(6, 0, 7, 1), rect(4, -1, 6, 1), rect(9.9999, -1, 11, 1), rect(8, 8, 9, 9)];
  for (const area of [1e-9, 1e-5, 0.8, 2]) {
    expect(touching(parts, mask, area)).toEqual(parts.filter(p => totalArea(intersection([p], mask)) >= area));
  }
});

it('preserves nearest-site indices including ties and runs of adjacent sites', () => {
  const nx = 9, ny = 5;
  const sites = [0, 1, 2, 3, 4, 5, 6, 7, 8, 18, 26, 36, 40, 44];
  const mask = new Uint8Array(nx * ny);
  for (const i of sites) mask[i] = 1;
  const { d2, near } = edt(mask, nx, ny);
  for (let i = 0; i < mask.length; i++) {
    const distance = (s: number) => (i % nx - s % nx) ** 2 + (Math.floor(i / nx) - Math.floor(s / nx)) ** 2;
    const best = [...sites].sort((a, b) => distance(a) - distance(b) || a % nx - b % nx || a - b)[0]!;
    expect(d2[i]).toBe(distance(best));
    expect(near[i]).toBe(best);
  }
});
