import { describe, expect, it } from 'vitest';
import type { LoosePeg } from './assembly';
import { cutLine, cutList, noFilamentWords, printedOf } from './filamentPins';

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
    expect(noFilamentWords({ why: 'around', taper: true }, '1.2 mm')).toBe('Filament does not fit: one part lies around the other. A taper fits.');
  });
  it('are not among the pegs to print', () => {
    expect(printedOf([pin(7.5), peg])).toEqual([peg]);
  });
});
