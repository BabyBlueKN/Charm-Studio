import { describe, expect, it } from 'vitest';
import { NEW_FILAMENT, type Filament } from './filaments';
import { lessGrams, atMost, levelOf, moreGrams, takeFrom } from './needs';

const roll = (rolls: number, left: number | null = null, grams = 1000): Filament => ({ ...NEW_FILAMENT, product: 'PLA Test', colour: 'Blue', rolls, left, grams });

describe('whether it is enough', () => {
  it('says enough, a second roll, or how much is missing', () => {
    expect(levelOf(84, [roll(1, 310)])).toMatchObject({ lasts: 'enough', left: 310, open: 310, short: 0 });
    // One full, one with 400 g.
    expect(levelOf(400, [roll(2, 1400)]).lasts).toBe('enough');
    expect(levelOf(500, [roll(2, 1400)])).toMatchObject({ lasts: 'second', open: 400, full: true });
    expect(levelOf(1200, [roll(2, 1400)])).toMatchObject({ lasts: 'second', full: false });
    expect(levelOf(370, [roll(1, 310)])).toMatchObject({ lasts: 'short', short: 60 });
    expect(levelOf(1000, [roll(1)]).lasts).toBe('enough');
  });
  it('counts what saved prints still take', () => {
    expect(levelOf(84, [roll(1, 310)], 250)).toMatchObject({ lasts: 'short', planned: 250, short: 24, open: 60 });
    // More is planned than there is: that is missing too.
    expect(levelOf(50, [roll(1, 100)], 130)).toMatchObject({ lasts: 'short', short: 80, open: 0 });
    // The opened roll is gone by then, and the full one is next.
    expect(levelOf(500, [roll(2, 1200)], 200)).toMatchObject({ lasts: 'enough', open: 1000 });
  });
  it('takes two rows of the same filament together', () => {
    const two = [roll(1), roll(1, 120)];
    expect(levelOf(1100, two)).toMatchObject({ lasts: 'second', left: 1120 });
    expect(takeFrom(two, 300)).toEqual([180, 120]);
    expect(takeFrom(two, 5000)).toEqual([1000, 120]);
  });
  it('has nothing when the list has no such filament', () => {
    expect(levelOf(10, [])).toMatchObject({ lasts: 'short', short: 10, left: 0 });
    // An estimate can be too low: 75 g may be 100 g, and 6 g were 14 g in a sliced file.
    expect([atMost(75), atMost(6)]).toEqual([100, 16]);
  });
});

describe('taking off', () => {
  it('lets empty rolls go and keeps what is used up on the list', () => {
    expect(lessGrams(roll(2, 1310), 400)).toMatchObject({ rolls: 1, left: 910 });
    expect(lessGrams(roll(2), 1000)).toMatchObject({ rolls: 1, left: null });
    expect(lessGrams(roll(1, 40), 60)).toMatchObject({ rolls: 0, left: null });
  });
  it('can be taken back', () => {
    for (const f of [roll(2, 1310), roll(2), roll(1, 40)]) expect(moreGrams(lessGrams(f, 40), 40)).toEqual(f);
  });
});
