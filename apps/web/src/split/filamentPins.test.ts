import { describe, expect, it } from 'vitest';
import type { LoosePeg } from './assembly';
import { bitWords, cutLine, cutList, drillLine, noFilamentWords, pocketWords, printedOf } from './filamentPins';

const pin = (lengthMm: number): LoosePeg => ({ shape: 'round', widthMm: 1.75, lengthMm, filament: true }), peg: LoosePeg = { shape: 'square', widthMm: 5, lengthMm: 10, sized: true };
describe('pieces of filament', () => {
  it('says in one line what to cut', () => {
    expect(cutLine([pin(7.5), peg, pin(7.5)])).toBe('Cut 2 pieces of 1.75 mm filament, 7.5 mm long.');
    expect(cutLine([pin(5.5)])).toBe('Cut 1 piece of 1.75 mm filament, 5.5 mm long.');
    expect(cutLine([pin(5.5), pin(7.5), pin(7.5)])).toBe('Cut 2 pieces of 1.75 mm filament, 7.5 mm long, and 1 of 5.5 mm.');
    expect(cutLine([peg])).toBeNull();
  });
  it('are listed joint by joint and summed up for the file that is printed, only for the parts in it', () => {
    const joints = [{ between: ['a', 'b'], loose: [pin(7.5), pin(7.5)] }, { between: ['b', 'c'], loose: [peg] }, { between: ['a', 'd'], loose: [pin(5.5)] }] as const, name = (k: string): string => `Part ${k}`;
    expect(cutList(joints, ['a', 'b', 'c', 'd'], name)?.split('\n')).toEqual(['Cut 2 pieces of 1.75 mm filament, 7.5 mm long, and 1 of 5.5 mm.', 'Part a and Part b: 2 pieces, 7.5 mm long.', 'Part a and Part d: 1 piece, 5.5 mm long.']);
    expect(cutList(joints, ['d'], name)).toMatch(/^Cut 1 piece /);
    expect(cutList(joints, ['c'], name)).toBeNull();
  });
  it('say why they do not fit, and what does', () => {
    expect(noFilamentWords({ why: null, taper: false }, '1.2 mm')).toBeNull();
    expect(noFilamentWords({ why: 'no-room', taper: false }, '1.2 mm')).toBe('Filament does not fit: a part is too thin here to keep 1.2 mm of wall around its hole. Flat and glued is best here.');
    expect(noFilamentWords({ why: 'around', taper: true }, '1.2 mm')).toBe('Filament does not fit: one part lies around the other. “Slides in” fits.');
  });
  it('are not among the pegs to print', () => {
    expect(printedOf([pin(7.5), peg])).toEqual([peg]);
  });
});
describe('round pins in holes of drill sizes', () => {
  const round = (widthMm: number): LoosePeg => ({ shape: 'round', widthMm, lengthMm: 12, sized: true, drill: true });
  it('say how many to print, and which bit cleans the holes', () => {
    expect(drillLine([round(3), peg, round(3)])).toBe('2 round pins of 3 mm, each in two halves. Clean with a 3 mm drill bit.');
    expect(drillLine([round(2.5), round(4), round(4)])).toBe('2 round pins of 4 mm, 1 round pin of 2.5 mm, each in two halves. Clean each hole with the drill bit of its size: 4 mm, 2.5 mm.');
    expect(drillLine([pin(7.5), peg])).toBeNull();
    expect(bitWords(3)).toBe('Clean the holes with a 3 mm drill bit (nearest inch bit: 1/8 inch, 0.18 mm wider).');
    expect(bitWords(5)).toContain('3/16 inch, 0.24 mm narrower');
    expect(printedOf([round(3)])).toHaveLength(1);
  });
  it('say of one that a part turns on that it is glued into that part only', () => {
    expect(drillLine([round(3), { ...round(2), pivot: true, turns: true, into: 'b' }])).toBe('1 round pin of 3 mm, 1 round pin of 2 mm, each in two halves. One of them lets its part turn: glue it into that part only. Clean each hole with the drill bit of its size: 3 mm, 2 mm.');
  });
  it('have words for the bit of a pocket for a magnet too', () => {
    expect(pocketWords({ diameterMm: 5, thickMm: 2 }, 0.1)).toBe('Hole: 5.2 mm across, 2.3 mm deep. Clean it only by hand, with a 5.2 mm drill or Forstner bit, and no deeper: the bottom stays flat.');
    expect(pocketWords({ diameterMm: 9.5, thickMm: 3 }, 0.25)).toMatch(/^Hole: 10 mm across, 3.3 mm deep\. .* with a 10 mm drill/);
  });
});
