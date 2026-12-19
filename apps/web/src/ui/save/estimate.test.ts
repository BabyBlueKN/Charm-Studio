import { expect, it } from 'vitest';
import { cost, grams, paperSize } from './estimate';

it('weighs a 20 mm solid cube in PETG and prices only when requested', () => {
  const weight = grams(20 ** 3, 1.27);
  expect(weight).toBeCloseTo(10.16);
  expect(cost(weight, '')).toBeNull();
  expect(cost(weight, '-1')).toBeNull();
  expect(cost(weight, '25')).toBeCloseTo(0.254);
});

it('prints one SVG unit per mm of cutting outline', () => {
  expect(paperSize(71.25, 52)).toEqual({ width: '71.25mm', height: '52mm', viewBox: '0 0 71.25 52' });
});
