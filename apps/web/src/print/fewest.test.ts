import { describe, expect, it, vi } from 'vitest';
import type { Spool } from '@charm-studio/catalog';
import type { PrintCost } from '../export/shownPart';
import type { InkPlan } from '../printing/spools';

vi.mock('../export/client', () => ({}));
const { isFewer, joinShades, lowestFirst } = await import('./fewest'), { NO_SHEET, rearrange, setHow, smallApart, takeFewest, undoArrange, useSheet } = await import('./sheet');
const RED = '#C12E1F', DARK = '#B52A1C', BLUE = '#0A2989';
const spool = (colour: string, hex: string, type = 'PLA'): Spool => ({ productId: 'GFA00', vendor: 'Bambu Lab', product: 'Bambu PLA Basic', type, finish: 'basic', colour, code: '', hex });
const ink = (hex: string, s: Spool, has = false): InkPlan => ({ hex, own: has ? { spool: s, distance: 0 } : null, has, buy: has ? [] : [{ spool: s, distance: 0 }], others: [] });
const part = (id: string, hexes: string[], size = 20) => ({ id, name: id, hexes, painted: hexes.length > 1, sizeMm: [size, size, size] as [number, number, number], flat: true });
const file = (id: string, parts: ReturnType<typeof part>[]) => ({ id, name: `${id}.obj`, heightMm: 20, guess: false, ignored: false, parts });
const cost = (plates: number, changes: number): PrintCost => ({ seconds: 3600, grams: 10, binGrams: 0, changes, plates, about: true, uses: [] });

describe('fewest plates and filament changes', () => {
  const red = spool('Red', RED), dark = spool('Dark Red', DARK), blue = spool('Blue', BLUE), plan = [ink(RED, red), ink(BLUE, blue), ink(DARK, dark)], to = { spools: [red, blue, dark], to: [1, 2, 3] };
  it('prints alike shades of two files in one filament: the one at hand, else the one there is more of', () => {
    const files = [file('a', [part('a 0', [RED]), part('a 1', [BLUE])]), file('b', [part('b 0', [DARK], 40)])];
    expect(joinShades({ files, choices: {} }, plan, to)).toEqual({ chosen: { [RED]: { productId: 'GFA00', colour: 'Dark Red' } }, words: ['Red prints in Dark Red too.'] });
    const home = [ink(RED, red, true), plan[1]!, plan[2]!];
    expect(joinShades({ files, choices: {} }, home, to).chosen).toEqual({ [DARK]: { productId: 'GFA00', colour: 'Red' } });
  });
  it('keeps two shades of one file apart, two kinds of filament, and colors that differ', () => {
    const one = [file('a', [part('a 0', [RED]), part('a 1', [DARK])])];
    expect(joinShades({ files: one, choices: {} }, [plan[0]!, plan[2]!], { spools: [red, dark], to: [1, 2] }).words).toEqual([]);
    const two = [file('a', [part('a 0', [RED])]), file('b', [part('b 0', [DARK])])], tough = spool('Dark Red', DARK, 'PETG');
    expect(joinShades({ files: two, choices: {} }, [plan[0]!, ink(DARK, tough)], { spools: [red, tough], to: [1, 2] }).words).toEqual([]);
    expect(joinShades({ files: two, choices: {} }, [plan[0]!, plan[2]!], { spools: [red, dark], to: [1, 0] }).words).toEqual([]);
    // Brown is offered for red elsewhere, but one press does not take it.
    const brown = spool('Brown', '#9D432C'), silk = { ...dark, product: 'Bambu PLA Silk' };
    for (const other of [brown, silk]) expect(joinShades({ files: two, choices: {} }, [plan[0]!, ink(DARK, other)], { spools: [red, other], to: [1, 2] }).words).toEqual([]);
  });
  it('is worth a press for fewer plates, or as many with fewer changes', () => {
    expect([isFewer(cost(1, 3), cost(2, 0)), isFewer(cost(2, 1), cost(2, 2)), isFewer(cost(2, 2), cost(2, 2)), isFewer(cost(2, 0), cost(1, 4))]).toEqual([true, true, false, false]);
    expect([isFewer(undefined, cost(1, 1)), isFewer({ problem: 'x' }, cost(1, 1)), isFewer(cost(1, 1), { problem: 'x' })]).toEqual([null, false, true]);
  });
  it('takes the order back to lowest first, and leaves all else as it was chosen', () => {
    expect(lowestFirst({ all: { follow_layers: '1', print_turn: '2' }, hows: { a: { walls: 4, own: { print_turn: '1' } }, b: { own: { print_turn: '3' } }, c: { own: { fill_places: 'strong' } } } })).toEqual({ all: { follow_layers: '1' }, hows: { a: { walls: 4 }, c: { own: { fill_places: 'strong' } } } });
  });
  it('has one Undo for all of it, until something else is chosen', () => {
    const was = { ...NO_SHEET, arrange: 'colour' as const, hows: { a: { own: { print_turn: '1' } } }, stays: { 'a 1': { plate: 1 }, 'b 1': { plate: 0 } }, held: new Set(['b 1']) };
    useSheet.setState(was, true);
    takeFewest(was.held, { all: {}, hows: {}, chosen: { [RED]: { productId: 'GFA00', colour: 'Dark Red' } } }, ['Red prints in Dark Red too.'], cost(3, 0));
    const s = useSheet.getState();
    expect([s.arrange, s.hows, s.stays, s.before?.fewest?.cost]).toEqual(['plates', {}, { 'b 1': { plate: 0 } }, cost(3, 0)]);
    smallApart();
    expect(useSheet.getState().arrange).toBe('small');
    undoArrange();
    expect(useSheet.getState()).toEqual(was);
    takeFewest(was.held, { all: {}, hows: {}, chosen: {} }, [], null);
    setHow('a', { walls: 3 });
    expect(useSheet.getState().before).toBeNull();
    // What only arranges has its own Undo as before.
    rearrange({ arrange: 'height' }, new Set());
    setHow('a', { walls: 4 });
    undoArrange();
    expect([useSheet.getState().arrange, useSheet.getState().hows]).toEqual(['plates', { a: { walls: 4 } }]);
    useSheet.setState(NO_SHEET, true);
  });
});
