import { expect, it } from 'vitest';
import { onMoreLines } from './moreLines';

it('breaks the longest line where the lines get shortest, as often as needed', () => {
  expect(onMoreLines('Happy Birthday Emma', 0.75)).toBe('Happy\nBirthday Emma');
  expect(onMoreLines('Happy Birthday Emma', 0.5)).toBe('Happy\nBirthday\nEmma');
  expect(onMoreLines('Chúc mừng năm mới', 0.6)).toBe('Chúc mừng\nnăm mới');
});

it('keeps the breaks that are there, and says when there is nothing to break', () => {
  expect(onMoreLines('Mia\nHappy Birthday', 0.7)).toBe('Mia\nHappy\nBirthday');
  expect(onMoreLines('Elizabethanna', 0.5)).toBeNull();
  // One long word stays whole, also after a break.
  expect(onMoreLines('For Elizabethanna', 0.3)).toBe('For\nElizabethanna');
});
