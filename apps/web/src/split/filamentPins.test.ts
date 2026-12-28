import { describe, expect, it } from 'vitest';
import type { LoosePeg } from './assembly';
import { cutLine, printedOf } from './filamentPins';

const pin = (lengthMm: number): LoosePeg => ({ shape: 'round', widthMm: 1.75, lengthMm, filament: true }), peg: LoosePeg = { shape: 'square', widthMm: 5, lengthMm: 10, sized: true };
describe('pieces of filament', () => {
  it('says in one line what to cut', () => {
    expect(cutLine([pin(7.5), peg, pin(7.5)])).toBe('Cut 2 pieces of 1.75 mm filament, 7.5 mm long.');
    expect(cutLine([pin(5.5)])).toBe('Cut 1 piece of 1.75 mm filament, 5.5 mm long.');
    expect(cutLine([pin(5.5), pin(7.5), pin(7.5)])).toBe('Cut 2 pieces of 1.75 mm filament, 7.5 mm long, and 1 of 5.5 mm.');
    expect(cutLine([peg])).toBeNull();
  });
  it('are not among the pegs to print', () => {
    expect(printedOf([pin(7.5), peg])).toEqual([peg]);
  });
});
