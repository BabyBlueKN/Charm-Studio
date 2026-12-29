import { expect, it } from 'vitest';
import type { CutStep } from './recipe';
import { readRecipe } from './recipe';
import { freeSplitName, mixed, mixedCuts, mixedJoints, sameSplit, swapsBetween, type SplitRecipe } from './splitsKept';

const flat = (part: string, z: number, more: object = {}): CutStep => ({ part, plane: { normal: [0, 0, 1], point: [0, 0, z] }, at: null, ...more });
const all = (): boolean => true;
// The head off, then the body in two; the other way the body is cut lower, and its leg once more.
const mine = { keys: ['0.1.1', '0.1.2', '0.2'], cuts: [flat('0', 60), flat('0.1', 30)] }, theirs = { keys: ['0.1.1.1', '0.1.1.2', '0.1.2', '0.2'], cuts: [flat('0', 60), flat('0.1', 20), flat('0.1.1', 10)] };
it('finds the piece that was cut otherwise from there on', () => {
  expect(swapsBetween(mine, theirs, all)).toEqual([{ node: '0.1', gives: ['0.1.1.1', '0.1.1.2', '0.1.2'], takes: ['0.1.1', '0.1.2'] }]);
  expect(swapsBetween(mine, mine, all)).toEqual([]);
  // Cut on both sides of the first cut: each can be taken alone.
  const a = { keys: ['0.1.1', '0.1.2', '0.2'], cuts: [flat('0', 60), flat('0.1', 30)] }, b = { keys: ['0.1', '0.2.1', '0.2.2'], cuts: [flat('0', 60), flat('0.2', 70)] };
  expect(swapsBetween(a, b, all).map((s) => [s.node, s.gives, s.takes])).toEqual([['0.1', ['0.1'], ['0.1.1', '0.1.2']], ['0.2', ['0.2.1', '0.2.2'], ['0.2']]]);
});
it('offers nothing alone where the seams differ from the first cut on, or a step reaches further', () => {
  expect(swapsBetween(mine, { keys: ['0.1', '0.2'], cuts: [flat('0', 50)] }, all)).toEqual([]);
  // The same steps, but a piece that came out otherwise: only a larger one round it would do, and that is all of it.
  expect(swapsBetween(mine, theirs, (k) => k !== '0.1')).toEqual([]);
  const fits = { part: '0.2', repair: { places: [], aroundMm: 1, fit: true } } as unknown as CutStep;
  expect(swapsBetween({ ...mine, cuts: [...mine.cuts, fits] }, theirs, all)).toEqual([]);
});
it('mixes steps, names and joints by the piece', () => {
  expect(mixedCuts(mine.cuts, theirs.cuts.map((c) => ({ ...c, withLast: true as const })), '0.1')).toEqual([flat('0', 60), flat('0.1', 20), flat('0.1.1', 10, { withLast: true })]);
  expect(mixed({ '0.1.1': 'Leg', '0.2': 'Head', '0.10': 'Tail' }, { '0.1.2': 'Body', '0.2': 'Top' }, '0.1')).toEqual({ '0.2': 'Head', '0.10': 'Tail', '0.1.2': 'Body' });
  expect(mixedJoints({ '0.1.2|0.2': { mode: 'off' }, '0.2|0.3': { mode: 'off' } }, { '0.1.2|0.2': { mode: 'on' }, '0.1.1|0.9': { mode: 'on' } }, '0.1', ['0.1.1', '0.1.2', '0.2', '0.3'])).toEqual({ '0.2|0.3': { mode: 'off' }, '0.1.2|0.2': { mode: 'on' } });
});
it('knows a split again, whatever its parts are called, and keeps those that can be read', () => {
  const r: SplitRecipe = { version: 1, tallMm: 80, turns: 0, cuts: [flat('0', 60, { made: [1, 2] })], names: {} };
  expect(sameSplit(r, { ...r, cuts: [flat('0', 60)], names: { '0.1': 'Body' } })).toBe(true);
  expect(sameSplit(r, { ...r, cuts: [flat('0', 61)] })).toBe(false);
  expect(freeSplitName(['Split 1', 'Mine', 'Split 3'])).toBe('Split 2');
  const good = { id: 'a', name: 'Split 1', recipe: r }, whole = { ...r, splits: [good] };
  expect(readRecipe(whole)).toEqual(whole);
  expect(readRecipe({ ...r, splits: [good, { id: 'b', name: 'Bad', recipe: { ...r, cuts: 3 } }, 7, null] })).toEqual(whole);
  // None within another, and nothing is left where none can be read.
  expect(readRecipe({ ...r, splits: [{ ...good, recipe: whole }] })).toEqual(whole);
  expect(readRecipe({ ...r, splits: [null] })).toEqual(r);
});
