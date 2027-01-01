import { expect, it, vi } from 'vitest';
import { lineOf } from './JointsSection';

vi.mock('../state/app', () => ({}));
vi.mock('../printing/printing', () => ({}));

const line = (changes: Partial<Parameters<typeof lineOf>[0]>) => lineOf({
  between: ['a', 'b'], at: [0, 0, 0], pegs: 0, why: null, loose: [], ...changes,
}, (v) => `${v} mm`, (k) => k, []);

it('says to glue a joint when the connector did not fit', () => {
  expect(line({ why: 'no-room' })).toBe('The connector did not fit, so glue this joint.');
});

it('shows the fitted size of a smaller connector', () => {
  expect(line({ smaller: { widthMm: 6, depthMm: 5 }, pegs: 1, peg: { shape: 'square', widthMm: 4, depthMm: 3 } }))
    .toBe('One loose square peg, 4 mm wide, made smaller to fit, 3 mm deep');
  expect(line({ smaller: { depthMm: 5 }, built: { kind: 'pin', count: 1, on: 'a', widthMm: 3, lengthMm: 4 } }))
    .toBe('On a: one round pin, 3 mm wide, made smaller to fit, 4 mm long');
  expect(line({ smaller: { coverShare: 0.8 }, built: { kind: 'taper', count: 1, on: 'a', widthMm: 8, lengthMm: 2, shape: { heightMm: 2, taperDeg: 5, gapMm: 0.2, coverShare: 0.6 } } }))
    .toBe('The taper was reduced to 60% of the face to fit.');
});
