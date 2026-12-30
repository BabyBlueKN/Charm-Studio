import { expect, it } from 'vitest';
import { partTo, platesOfHand, putPlates } from './handPlaces';
import { bringChoices, choicesNow, mixedChoices, readSplitPrint, type PrintChoices } from './splitPrint';

it('reads what was stored for each split and leaves out what is not that', () => {
  const good = { own: { '0.1': { wall_loops: '4' } }, done: ['0.2'] };
  expect(readSplitPrint(JSON.parse(JSON.stringify([['a', good], ['b', { own: 3 }], 7, [1, good], ['c', { done: ['0.1', 4] }]])))).toEqual([['a', { ...good, pieces: {}, plates: null }], ['c', { own: {}, done: ['0.1'], pieces: {}, plates: null }]]);
  expect(readSplitPrint(null)).toEqual([]);
});

it('one piece from another split brings its choices along, and the rest keeps its own', () => {
  const mine: PrintChoices = { own: { '0.1': { wall_loops: '4' }, '0.2': { wall_loops: '5' } }, done: ['0.1', '0.2'], pieces: {}, plates: null }, theirs: PrintChoices = { own: { '0.2.1': { wall_loops: '6' }, '0.1': { wall_loops: '9' } }, done: ['0.2.2'], pieces: {}, plates: null };
  expect(mixedChoices(mine, theirs, (k) => k === '0.2' || k.startsWith('0.2.'))).toEqual({ own: { '0.1': { wall_loops: '4' }, '0.2.1': { wall_loops: '6' } }, done: ['0.1', '0.2.2'], pieces: {}, plates: null });
});

it('the plates that parts were put on belong to their split', () => {
  const now = { '0.1': { file: 0, plate: 0, at: { x: 40, y: 40, spin: 0 } }, '0.2': { file: 0, plate: 0, at: { x: 90, y: 40, spin: 0 } } } as const, by = partTo(null, now, new Set(), '0.2', { file: 0, plate: 1 });
  putPlates('model x', by);
  const first = choicesNow('model x');
  putPlates('model x', null);
  const second = choicesNow('model x');
  bringChoices('model x', first);
  expect(platesOfHand('model x')?.parts['0.2']).toMatchObject({ plate: 1, by: 'plate' });
  bringChoices('model x', second);
  expect(platesOfHand('model x')).toBeNull();
  // The part that was moved is cut another way now: what is left is where the app put it.
  expect(mixedChoices(first, second, (k) => k === '0.2').plates?.parts).toEqual({ '0.1': { ...now['0.1'], by: 'app' } });
});
