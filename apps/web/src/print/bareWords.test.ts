import { expect, it } from 'vitest';
import { bareWhy, bareWords } from './bareWords';

it('names the parts that get no support where they show, the first few of them', () => {
  expect(bareWords(['Hat'])).toBe('One part has an overhang that shows and gets no support: Hat.');
  expect(bareWords(['A', 'B', 'C', 'D', 'E'])).toBe('5 parts have an overhang that shows and gets no support: A, B, C and 2 more.');
  expect(bareWhy({ mm2: 0, tips: 1 })).toContain('begins in the air');
  expect(bareWhy({ mm2: 90, tips: 0 })).toContain('come out rough');
});
