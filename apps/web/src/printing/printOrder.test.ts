import { beforeEach, describe, expect, it } from 'vitest';
import type { Project } from '@charm-studio/document';
import { splitterDefaults } from '@charm-studio/defaults';
import { choosePrintOrder, offersOrder, orderFor, orderSaid } from './printOrder';

const painted = { kind: 'mesh', visible: true, role: 'solid', paint: { of: '', colours: [{ filamentId: 'a' }, { filamentId: 'b' }] } }, plain = { kind: 'primitive', visible: true, role: 'solid' };
const design = (nodes: object[], printing: object = {}): Project => ({ rootIds: nodes.map((_, i) => String(i)), nodes: Object.fromEntries(nodes.map((n, i) => [String(i), n])), printing: { filaments: [], plates: [], ...printing } }) as unknown as Project;

describe('the print order in the 3D Editor', () => {
  beforeEach(() => choosePrintOrder('normal'));
  it('is offered for several parts with a painted one among them', () => {
    expect(offersOrder(design([painted, plain]))).toBe(true);
    expect(offersOrder(design([painted]))).toBe(false);
    expect(offersOrder(design([plain, plain]))).toBe(false);
    expect(offersOrder(design([painted, { ...plain, visible: false }]))).toBe(false);
    expect(offersOrder(design([{ ...painted, paint: { of: '', colours: [{ filamentId: 'a' }, { filamentId: 'a' }] } }, plain]))).toBe(false);
  });
  it('never touches cookie parts, or a file with settings of its own', () => {
    for (const kind of ['stamp', 'cutter', 'handle', 'lockPart']) expect(orderFor(design([painted, painted, { ...plain, kind, settings: {} }]))).toBeUndefined();
    expect(orderFor(design([painted, painted], { fromFile: { use: true } }))).toBeUndefined();
    expect(orderFor(design([painted, painted], { apart: true }))).toBeUndefined();
  });
  it('is made with the size that was chosen', () => {
    const p = design([painted, painted]);
    expect(orderFor(p)).toEqual({ inTurn: true, purgeMm3: splitterDefaults.purge.sizes.normal });
    // What the pieces are goes into the file only when it is not the block; without a piece there is nothing to shape.
    expect(orderFor(p, 'small', 'pot')).toEqual({ inTurn: true, purgeMm3: splitterDefaults.purge.sizes.small, shape: 'pot' });
    expect(orderFor(p, 'normal', 'block')).toEqual(orderFor(p));
    expect(orderFor(p, 'bare', 'pot')).toEqual({ inTurn: true, noPiece: true });
    choosePrintOrder('plates');
    expect(orderFor(p)).toEqual({ alone: true });
    choosePrintOrder('layers');
    expect(orderFor(p)).toBeUndefined();
  });
  it('tells the grams to throw away', () => {
    expect(orderSaid({ plates: [[1, 2], [1]], turns: { plates: 1, pieces: 2, purgeMm3: 10_000 } })).toBe('Saved on 2 plates. One plate prints its parts one after another, with 2 purge pieces of about 12 g in all to throw away.');
    expect(orderSaid({ plates: [[1, 2]], turns: { plates: 1, pieces: 2, purgeMm3: 10_000, shaped: 1 } })).toMatch(/2 purge pieces of about 12 g in all\.$/);
    expect(orderSaid({ plates: [[1, 2]], turns: { plates: 0, pieces: 0, purgeMm3: 0 } })).toBe('Saved on 1 plate.');
  });
});
