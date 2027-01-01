import { expect, it } from 'vitest';
import { heldWords, leftWords } from './held';

const by = { at: [0, 0, 0] as [number, number, number], halfMm: 3, limb: false, hex: null };
it('names what holds a limb by its color, and says when it is another limb or not known', () => {
  expect(heldWords({ ...by, hex: '#f2c230' })).toBe('What you clicked has grown to the yellow part beside it, so it cannot move alone. The orange ring shows where.');
  expect(heldWords(by)).toContain('has grown to what is beside it');
  expect(heldWords({ ...by, limb: true, hex: '#f2c230' })).toContain('joined to another arm or leg');
  // It moves all the same, with the skin there.
  expect(heldWords({ ...by, hex: '#f2c230' }, true)).toBe('This has grown to the yellow part beside it, so the skin there is pulled along. Small turns look best.');
  // Nothing in the picture without a place.
  expect(heldWords(null)).not.toContain('ring');
});

it('names a loose piece that stays by its color, and counts more of them', () => {
  expect(leftWords({ count: 1, hex: '#d03040' })).toBe('A loose red piece beside it stays where it is.');
  expect(leftWords({ count: 1, hex: null })).toBe('A loose piece beside it stays where it is.');
  expect(leftWords({ count: 3, hex: '#d03040' })).toBe('3 loose pieces beside it stay where they are.');
  expect(leftWords({ count: 2063, hex: '#d03040' })).toBe('Some loose pieces beside it stay where they are.');
});
