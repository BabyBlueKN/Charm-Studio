import { expect, it } from 'vitest';
import { lookAlong, thinOut } from '../src/partsView';

it('keeps at most so many points of a drawn line, both ends among them', () => {
  for (const n of [2, 1999, 2000, 2001, 3999, 4000]) {
    const line = Array.from({ length: n }, (_, i) => i), kept = thinOut(line, 2000);
    expect(kept.length).toBe(Math.min(n, 2000));
    expect(kept[0]).toBe(0);
    expect(kept.at(-1)).toBe(n - 1);
    expect(kept.every((v, i) => !i || v > kept[i - 1]!)).toBe(true);
  }
});

it('looks closely along a line where it crosses a narrow part, not only at places evenly along it', () => {
  // A line across the screen and a part 30 pixels wide off its middle: 25 places evenly along the line are 46 pixels apart.
  const rect = { x0: 580, y0: 300, x1: 610, y1: 500 }, line: [number, number][] = [[25, 400], [1129, 400]];
  const hit = (q: [number, number]): boolean => q[0] >= rect.x0 && q[0] <= rect.x1 && q[1] >= rect.y0 && q[1] <= rect.y1;
  expect(lookAlong(line, null).some(hit)).toBe(false);
  const looked = lookAlong(line, rect);
  expect(looked.filter(hit).length).toBeGreaterThanOrEqual(25);
  expect(looked[0]).toEqual([25, 400]);
  expect(looked.at(-1)).toEqual([1129, 400]);
  expect(looked.length).toBe(50);
  // A line that misses the part looks only along itself.
  expect(lookAlong([[25, 100], [1129, 100]], rect).length).toBe(25);
});
