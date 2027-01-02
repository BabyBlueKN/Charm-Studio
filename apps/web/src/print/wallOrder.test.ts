import { expect, it } from 'vitest';
import { wallOrderWords } from './wallWords';

it('says how the walls print, without a reason that may be wrong', () => {
  expect([[true, true], [true, false, false], [false, false], []].map(wallOrderWords)).toEqual(['Inner/outer/inner', 'Inner/outer/inner for 1 of 3 parts', 'Inner/outer', 'Inner/outer']);
});
