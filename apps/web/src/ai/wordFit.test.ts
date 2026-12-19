import { expect, it } from 'vitest';
import { cookieShape, cookieShapeBox } from '@charm-studio/contours';
import { fitWords, wordArea } from './wordFit';

const heart = cookieShape('heart', ...cookieShapeBox('heart', 60))[0]!.outer;
const inHeart = ([x, y]: readonly [number, number]) => {
  let hit = false;
  for (let i = 0, j = heart.length - 1; i < heart.length; j = i++) {
    const [xi, yi] = heart[i]!, [xj, yj] = heart[j]!;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

it('fits a wide word inside a heart with a margin on every side', () => {
  const word: [number, number] = [38, 9]; // "Emma" in a script font at a 10 mm capital height
  const fit = fitWords(heart, word, 1.5)!;
  expect(fit.capMm).toBeGreaterThanOrEqual(3);
  const hw = (word[0] * fit.capMm) / 20 + 1.5, hh = (word[1] * fit.capMm) / 20 + 1.5;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) expect(inHeart([fit.centre[0] + sx * hw, fit.centre[1] + sy * hh])).toBe(true);
});

it('refuses words that cannot fit, and finds the inside of a border ring', () => {
  expect(fitWords(heart, [400, 10], 1.5)).toBeNull();
  const ring = { outer: [[0, 0], [40, 0], [40, 40], [0, 40]] as [number, number][], holes: [[[2, 2], [2, 38], [38, 38], [38, 2]] as [number, number][]] };
  expect(wordArea([ring], [])).toEqual({ ring: ring.holes[0], marginMm: 1.5 });
  expect(wordArea([], [{ outer: ring.outer, holes: [] }])).toEqual({ ring: ring.outer, marginMm: 6 });
});
