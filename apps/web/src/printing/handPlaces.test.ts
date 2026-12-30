import { beforeEach, describe, expect, it } from 'vitest';
import { PEGS, forgetPlaces, holdThese, partBy, partTo, platesOfHand, putPlates, staysIn, type PartsNow } from './handPlaces';

const at = (x: number) => ({ x, y: 0, spin: 0 }), now: PartsNow = { a: { file: 0, plate: 0, at: at(1) }, b: { file: 0, plate: 0, at: at(2) }, c: { file: 0, plate: 1, at: at(3) }, eye: { file: 1, plate: 0, at: at(4) }, [PEGS]: { file: 0, plate: 1, at: at(5) } }, none = new Set<string>();
beforeEach(() => putPlates('model 1', null));

describe('plates by hand', () => {
  it('keeps the moved part on its plate, and the others where they were as long as there is room', () => {
    const one = partTo(null, now, none, 'a', { file: 0, plate: 1 });
    expect(staysIn(one, 0)).toEqual({ a: { plate: 1, by: 'plate' }, b: { plate: 0, at: at(2), by: 'app' }, c: { plate: 1, at: at(3), by: 'app' }, [PEGS]: { plate: 1, at: at(5), by: 'app' } });
    // The file for the small parts has plates of its own.
    expect(staysIn(one, 1)).toEqual({ eye: { plate: 0, at: at(4), by: 'app' } });
    expect(staysIn(null, 0)).toBeUndefined();
    // The next move keeps what was moved before; one that had no room there is the app's again.
    const later: PartsNow = { ...now, a: { file: 0, plate: 1, at: at(9) } };
    expect(partTo(one, later, none, 'b', { file: 0, plate: 2 }).parts.a).toEqual({ file: 0, plate: 1, at: at(9), by: 'plate' });
    expect(partTo(one, later, new Set(['a']), 'b', { file: 0, plate: 2 }).parts.a!.by).toBe('app');
  });
  it('leaves a part at the very spot it was dragged to', () => {
    expect(staysIn(partBy(null, now, none, 'a', [10, -5]), 0)!.a).toEqual({ plate: 0, at: { x: 11, y: -5, spin: 0 } });
  });
  it('holds a plate as it is, whatever is moved after that, until a part is taken off it', () => {
    const held = holdThese(null, now, none, ['a', 'b'], true), moved = partTo(held, now, none, 'c', { file: 0, plate: 2 });
    expect(staysIn(moved, 0)).toMatchObject({ a: { plate: 0, at: at(1), full: true }, b: { full: true }, c: { plate: 2, by: 'plate' } });
    expect(partTo(moved, now, none, 'a', { file: 0, plate: 1 }).held).toEqual(['b']);
    // Let go, a part that was moved there before is still kept on it.
    expect(staysIn(holdThese(holdThese(moved, now, none, ['c'], true), now, none, ['c'], false), 0)!.c).toEqual({ plate: 1, at: at(3), by: 'plate' });
  });
  it('is the app’s again when nothing is held or moved any more', () => {
    putPlates('model 1', holdThese(null, now, none, ['a'], true));
    expect(platesOfHand('model 1')).not.toBeNull();
    putPlates('model 1', holdThese(platesOfHand('model 1'), now, none, ['a'], false));
    expect(platesOfHand('model 1')).toBeNull();
  });
  it('keeps the place of a part that is left out for a while, held or moved, until it is put somewhere else', () => {
    const { a, ...without } = now, held = holdThese(null, now, none, ['a'], true), later = partTo(held, without, none, 'b', { file: 0, plate: 1 });
    expect(later.held).toEqual(['a']);
    expect(later.parts.a).toEqual({ ...a, by: 'app' });
    expect(partBy(partTo(null, now, none, 'a', { file: 0, plate: 1 }), without, none, 'b', [1, 1]).parts.a).toEqual({ file: 0, plate: 1, by: 'plate' });
    // One the app put there finds its place by itself when it is back.
    expect(partTo(partTo(null, now, none, 'c', { file: 0, plate: 0 }), without, none, 'b', { file: 0, plate: 1 }).parts).not.toHaveProperty('a');
  });
  it('forgets parts of another cut, and what was put for them', () => {
    putPlates('model 1', partTo(partTo(null, now, none, 'a', { file: 0, plate: 1 }), now, none, 'c', { file: 0, plate: 0 }));
    forgetPlaces('model 1', (k) => k === 'a');
    expect(Object.keys(platesOfHand('model 1')!.parts)).toEqual(['b', 'c', 'eye']);
    forgetPlaces('model 1', (k) => k === 'c');
    expect(platesOfHand('model 1')).toBeNull();
  });
});
