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

it('looks along the skin and the faces of cuts each on its own, so a wide one does not thin out a narrow crossing', () => {
  // A narrow upright (its skin) on a wide base (faces of cuts): 25 places along the wide base alone would miss the upright.
  const skin = { x0: 513, y0: 100, x1: 526, y1: 600 }, cut = { x0: 195, y0: 300, x1: 822, y1: 400 }, line: [number, number][] = Array.from({ length: 185 }, (_, i) => [40 + 5 * i, 350]);
  const on = (r: typeof skin) => (q: [number, number]): boolean => q[0] >= r.x0 && q[0] <= r.x1 && q[1] >= r.y0 && q[1] <= r.y1;
  expect(lookAlong(line, cut).filter(on(skin)).length).toBeLessThan(2);
  const looked = lookAlong(line, skin, cut);
  expect(looked.filter(on(skin)).length).toBeGreaterThanOrEqual(25);
  expect(looked.length).toBe(75);
});

it('still looks across the skin and the faces of cuts together, as before, so a crossing seen that way is not lost', () => {
  // Where a real divided part lies on the screen: its skin and the faces of its cuts overlap, and the upright lies near the right of
  // the skin. Looked along each alone, the places miss the upright; looked along both together, they reach it.
  const skin = { x0: 90.132, y0: 300, x1: 522.201, y1: 400 }, cut = { x0: 357.685, y0: 300, x1: 642.315, y1: 400 };
  const both = { x0: 90.132, y0: 300, x1: 642.315, y1: 400 }, upright = (q: [number, number]): boolean => q[0] >= 516.79 && q[0] <= 522.2;
  for (const line of [[[40, 350], [960, 350]], Array.from({ length: 185 }, (_, i) => [40 + 5 * i, 350])] as [number, number][][]) {
    expect(lookAlong(line, skin, cut).filter(upright).length).toBe(0);
    expect(lookAlong(line, skin, cut, both).filter(upright).length).toBeGreaterThan(0);
  }
});

it('looks at each place once when rectangles are the same, so no part gets more votes than it was seen', () => {
  const r = { x0: 200, y0: 300, x1: 800, y1: 400 }, line: [number, number][] = [[40, 350], [960, 350]];
  const once = lookAlong(line, r), thrice = lookAlong(line, r, r, r);
  expect(thrice.length).toBe(once.length);
  expect(new Set(thrice.slice(1, -1).map((q) => q.join(','))).size).toBe(thrice.length - 2);
});
