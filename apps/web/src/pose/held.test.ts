import { expect, it } from 'vitest';
import { heldWords } from './held';

const by = { at: [0, 0, 0] as [number, number, number], halfMm: 3, limb: false, hex: null };
it('names what holds a limb by its color, and says when it is another limb or not known', () => {
  expect(heldWords({ ...by, hex: '#f2c230' })).toBe('What you clicked has grown to the yellow part beside it, so it cannot move alone. The orange ring shows where.');
  expect(heldWords(by)).toContain('has grown to what is beside it');
  expect(heldWords({ ...by, limb: true, hex: '#f2c230' })).toContain('joined to another arm or leg');
  // Nothing in the picture without a place.
  expect(heldWords(null)).not.toContain('ring');
});
