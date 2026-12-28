import { describe, expect, it } from 'vitest';
import { coatWhole } from '@charm-studio/mesh';
import { chosenWith, handFrom, handInks, handNow, hasHand, isHandInk, readPaint, settledPaint, startAgain, tidyPaint, type FilamentCoat, type Paint } from './handPaint';
import { readRecipe, type CutStep } from './recipe';

const red: FilamentCoat = { productId: 'p', colour: 'Red', hex: '#cc0000' }, rose: FilamentCoat = { productId: 'q', colour: 'Rose', hex: '#cc0000' };
const full: Paint = { way: { from: 'mine', bambu: false, auto: true }, most: 4, finish: 'Matte', left: ['#111111'], chosen: { '#222222': { productId: 'p', colour: 'Red' } }, painted: true, hand: { '0.1': coatWhole(8, red) }, on: true };
const cut = { part: '0' } as CutStep;

describe('what is kept about filaments', () => {
  it('comes back the same from a file, and with the recipe', () => {
    expect(readPaint(JSON.parse(JSON.stringify(full)))).toEqual(full);
    const recipe = { version: 1, tallMm: 50, turns: 0, cuts: [], names: {} };
    expect(readRecipe({ ...recipe, paint: JSON.parse(JSON.stringify(full)) })?.paint).toEqual(full);
    // One from before, and one with damaged paint: the model opens, without it.
    expect(readRecipe(recipe)).toEqual(recipe);
    expect(readRecipe({ ...recipe, paint: 'spoiled' })).toEqual(recipe);
  });
  it('leaves out what cannot be read', () => {
    expect(readPaint({ way: { from: 'shop' }, most: 1000, finish: 'Glass', left: [3], chosen: { x: 1, '#222222': { productId: 'p' } }, hand: { '0': { triangles: -1, coats: [] }, '../x': coatWhole(8, red) }, on: 'yes' })).toEqual({});
  });
  it('says nothing where nothing was chosen', () => expect(tidyPaint({ chosen: {}, left: [], hand: {} })).toEqual({}));
  it('starts again without what was chosen by hand, and keeps how filaments are found', () => {
    expect(hasHand(full)).toBe(true);
    expect(startAgain(full)).toEqual({ way: full.way, most: 4, finish: 'Matte', painted: true, on: true });
    expect(hasHand(startAgain(full))).toBe(false);
  });
});
describe('paint on parts', () => {
  it('is looked for on the part, then on what it was cut from', () => {
    const hand = { '0': coatWhole(8, red), '0.1': coatWhole(4, rose) };
    expect(handFrom(hand, '0.1.2', [cut]).map((h) => h.key)).toEqual(['0.1', '0']);
    expect(handFrom(hand, '0.2', [cut]).map((h) => h.key)).toEqual(['0']);
    expect(handNow({ paint: {}, parts: [{ key: '0' }], cuts: [] })).toEqual({});
  });
  it('goes on from the touch before, not from another part of the same number', () => {
    const touch = { part: '0', touch: { marks: [{}, {}, {}] } } as unknown as CutStep, hand = { '0': coatWhole(8, red), '0.2': coatWhole(4, rose) };
    expect(handFrom(hand, '0.3', [touch]).map((h) => h.key)).toEqual(['0.2', '0']);
    expect(handFrom(hand, '0.3', [cut]).map((h) => h.key)).toEqual(['0']);
  });
  it('gives each filament a name of its own that is no colour of the model, also two that look the same', () => {
    const now = handNow({ paint: { hand: { '0.1': coatWhole(4, red), '0.2': coatWhole(4, rose) } }, parts: [{ key: '0.1' }, { key: '0.2' }], cuts: [cut] }), inks = handInks(now);
    expect(inks.map((i) => i.spool.colour)).toEqual(['Red', 'Rose']);
    expect(new Set(inks.map((i) => i.id)).size).toBe(2);
    expect(inks.every((i) => isHandInk(i.id) && i.id.startsWith('#cc0000'))).toBe(true);
    expect(handInks({ '0.2': now['0.2']!, '0.1': now['0.1']! })).toEqual(inks);
    expect(chosenWith({ [inks[0]!.id]: rose }, inks)[inks[0]!.id]).toBe(rose);
  });
  it('has names enough for any number of filaments that look the same, and keeps what is chosen for them', () => {
    const coats = Array.from({ length: 254 }, (_, i) => ({ ...red, colour: `Red ${i}`, on: '' })), of = (key: string, from: number) => readPaint({ hand: { [key]: { triangles: 8, coats: coats.map((c) => ({ ...c, colour: `${c.colour} ${from}` })) } } }).hand![key]!;
    const inks = handInks({ '0.1': [{ key: '0.1', paint: of('0.1', 1) }], '0.2': [{ key: '0.2', paint: of('0.2', 2) }] });
    expect(new Set(inks.map((i) => i.id)).size).toBe(508);
    expect(inks.every((i) => isHandInk(i.id) && i.id.startsWith('#cc0000'))).toBe(true);
    const chosen = Object.fromEntries(inks.map((i) => [i.id, { productId: 'n', colour: 'Navy' }]));
    expect(readPaint({ chosen }).chosen).toEqual(chosen);
  });
  it('puts a filament that was changed in the list on the parts for good before more is painted', () => {
    const paint: Paint = { hand: { '0': coatWhole(4, red) } }, inks = handInks(handNow({ paint, parts: [{ key: '0' }], cuts: [] })), next = settledPaint({ ...paint, chosen: { [inks[0]!.id]: { productId: 'n', colour: 'Navy' }, '#222222': red } }, inks, () => '#000080');
    expect(next.hand!['0']!.coats).toEqual([{ productId: 'n', colour: 'Navy', hex: '#000080' }]);
    expect(Object.keys(next.chosen!)).toEqual(['#222222']);
  });
});
