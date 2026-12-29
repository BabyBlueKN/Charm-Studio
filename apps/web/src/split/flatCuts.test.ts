import { expect, it } from 'vitest';
import { flatBetween, partedAt } from './recipe';

it('knows which cut parted two parts, whatever was cut from them later', () => {
  expect(partedAt('0.1', '0.2')).toBe('0');
  expect(partedAt('0.1.1', '0.1.2.4')).toBe('0.1');
  // By whole names, not by their letters.
  expect(partedAt('0.12', '0.1.3')).toBe('0');
});

it('a flat face stays one between what is cut from both sides later, and is none between those pieces', () => {
  // Hair 0.1 came off the body 0.2 with a flat face, then a bow came off the hair with a peg.
  const flats = [{ cut: '0', way: null }], parts = ['0.1.1', '0.1.2', '0.2'].map((key) => ({ key, flats }));
  expect(flatBetween(parts, ['0.1.1', '0.2'])).toBe(true);
  expect(flatBetween(parts, ['0.1.2', '0.2'])).toBe(true);
  expect(flatBetween(parts, ['0.1.1', '0.1.2'])).toBe(false);
  expect(flatBetween(parts.map(({ key }) => ({ key })), ['0.1.1', '0.2'])).toBe(false);
});
