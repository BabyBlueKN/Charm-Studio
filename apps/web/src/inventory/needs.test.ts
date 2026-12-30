import { describe, expect, it } from 'vitest';
import { NEW_FILAMENT, type Filament } from './filaments';
import { couldTake } from '@charm-studio/bambu3mf/needs';
import { lessGrams, levelOf, moreGrams, takeFrom } from './needs';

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
  });
});

describe('an estimate that can be too low', () => {
  it('has the margin of its kind of print, from what sliced files really took', () => {
    // Estimated and sliced, g, of docs/design/INVENTORY.md. Every one of them has to be inside.
    for (const [est, sliced] of [[54.6, 57.8], [56.2, 59.7], [23.5, 22.9]] as const) expect(couldTake(est, 'one')).toBeGreaterThan(sliced);
    for (const [est, sliced] of [[104.2, 133], [91.5, 118.3], [17.9, 29.4], [6.8, 14.3], [5.6, 13.3], [68.5, 85.9]] as const) expect(couldTake(est, 'several')).toBeGreaterThan(sliced);
    // Much support in one colour; the colour that the slicer flushes most; three filaments one part after another on two nozzles.
    for (const [est, sliced] of [[30.5, 35.2], [34.5, 38.8], [12.2, 14.7]] as const) expect(couldTake(est, 'one')).toBeGreaterThan(sliced);
    for (const [est, sliced] of [[6.1, 21.7], [22.7, 31.6], [199.3, 223.6]] as const) expect(couldTake(est, 'several')).toBeGreaterThan(sliced);
    expect(couldTake(0, 'several')).toBe(0);
  });
  it('is never enough by a hair', () => {
    const need = (g: number, rows: Filament[]) => levelOf(g, rows, 0, couldTake(g, 'several'));
    expect(need(23, [roll(1, 28)])).toMatchObject({ lasts: 'tight', hair: true });
    expect(need(23, [roll(1, 310)])).toMatchObject({ lasts: 'enough', hair: false });
    // The opened roll may not last, but there is a full one.
    expect(need(23, [roll(2, 1028)])).toMatchObject({ lasts: 'tight', hair: false, full: true, open: 28 });
    expect(need(1300, [roll(2, 1400)])).toMatchObject({ lasts: 'second', hair: true });
    expect(need(30, [roll(1, 28)])).toMatchObject({ lasts: 'short', short: 2 });
    // The slicer's own figures need no margin.
    expect(levelOf(23, [roll(1, 28)])).toMatchObject({ lasts: 'enough', hair: false });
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

it('limits purchases to usable stock without rewriting the entry', () => {
  const item = roll(1, 900, 250);
  expect(levelOf(200, [item])).toMatchObject({ lasts: 'enough', left: 250 });
  expect(levelOf(300, [item]).short).toBe(50);
  expect(item.left).toBe(900);
});
