import { expect, it } from 'vitest';
import { wallOrderWords } from './wallWords';

it('says how the walls print, and why no part has the finer order', () => {
  expect(wallOrderWords([true, true], true)).toBe('Inner/outer/inner');
  expect(wallOrderWords([true, false, false], true)).toBe('Inner/outer/inner for 1 of 3 parts');
  expect([wallOrderWords([false, false], true), wallOrderWords([false], true), wallOrderWords([], true)]).toEqual(['Inner/outer, as every part has overhangs', 'Inner/outer, as it has overhangs', 'Inner/outer']);
  expect(wallOrderWords([false, false], false)).toBe('Inner/outer');
});
