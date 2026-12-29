/** What the page says of parts that got a brim by themselves. */
import { expect, it } from 'vitest';
import { fixWords, smallOf, smallWords, type HeldPart } from './HoldCheck';

const part = (name: string, small?: 'outside', foot = false): HeldPart => ({ key: name, part: name, name, feet: true, hold: { areaMm2: 20, heightMm: 10, places: 1, lever: 2, need: 'ok', has: { brimMm: small ? 3 : 0, foot, ...(small && { small }) }, fine: true } });
it('names the parts with a brim of their own accord in one line, but not one with a joined foot', () => {
  const small = smallOf([part('Button', 'outside'), part('Body'), part('Post', 'outside', true)]);
  expect(small.map((p) => p.name)).toEqual(['Button']);
  expect(smallWords(small)).toBe('Button stands on little: it gets a brim that touches it.');
  // The button does not offer the brim again, and one part is spoken of in one line.
  const tall = (p: HeldPart): HeldPart => ({ ...p, hold: { ...p.hold, need: 'foot', fine: false } });
  expect(smallOf([tall(part('Post', 'outside'))])).toEqual([]);
  expect([fixWords([tall(part('Post', 'outside'))]), fixWords([tall(part('Post'))])]).toEqual(['Add a joined foot', 'Add a brim and a joined foot']);
  expect(smallWords([part('Button'), part('Eye')])).toBe('Button and Eye stand on little: each gets a brim that touches it.');
});
