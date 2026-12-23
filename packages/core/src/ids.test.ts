import { expect, it } from 'vitest';
import { newId } from './ids';

it('every id is new, also after the bytes drawn ahead run out', () => {
  const ids = Array.from({ length: 5000 }, () => newId('s'));
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) expect(id).toMatch(/^s_[0-9a-z]{14}$/);
});
