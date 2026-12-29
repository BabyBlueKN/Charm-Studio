import { expect, it } from 'vitest';
import { mixedChoices, readSplitPrint, type PrintChoices } from './splitPrint';

it('reads what was stored for each split and leaves out what is not that', () => {
  const good = { own: { '0.1': { wall_loops: '4' } }, done: ['0.2'] };
  expect(readSplitPrint(JSON.parse(JSON.stringify([['a', good], ['b', { own: 3 }], 7, [1, good], ['c', { done: ['0.1', 4] }]])))).toEqual([['a', { ...good, pieces: {} }], ['c', { own: {}, done: ['0.1'], pieces: {} }]]);
  expect(readSplitPrint(null)).toEqual([]);
});

it('one piece from another split brings its choices along, and the rest keeps its own', () => {
  const mine: PrintChoices = { own: { '0.1': { wall_loops: '4' }, '0.2': { wall_loops: '5' } }, done: ['0.1', '0.2'], pieces: {} }, theirs: PrintChoices = { own: { '0.2.1': { wall_loops: '6' }, '0.1': { wall_loops: '9' } }, done: ['0.2.2'], pieces: {} };
  expect(mixedChoices(mine, theirs, (k) => k === '0.2' || k.startsWith('0.2.'))).toEqual({ own: { '0.1': { wall_loops: '4' }, '0.2.1': { wall_loops: '6' } }, done: ['0.1', '0.2.2'], pieces: {} });
});
