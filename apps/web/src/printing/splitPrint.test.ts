import { expect, it, vi } from 'vitest';
import type { PrintChoices } from './splitPrint';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
const { partTo, platesOfHand, putPlates } = await import('./handPlaces'), { putPiece } = await import('./purgePlaces'), { bringChoices, choicesNow, keepChoices, mixedChoices, readSplitPrint } = await import('./splitPrint');

it('reads what was stored for each split and leaves out what is not that', () => {
  const good = { own: { '0.1': { wall_loops: '4' } }, done: ['0.2'] };
  expect(readSplitPrint(JSON.parse(JSON.stringify([['a', good], ['b', { own: 3 }], 7, [1, good], ['c', { done: ['0.1', 4] }]])))).toEqual([['a', { ...good, pieces: {}, plates: null }], ['c', { own: {}, done: ['0.1'], pieces: {}, plates: null }]]);
  expect(readSplitPrint(null)).toEqual([]);
});

it('one piece from another split brings its choices along, and the rest keeps its own', () => {
  const mine: PrintChoices = { own: { '0.1': { wall_loops: '4' }, '0.2': { wall_loops: '5' } }, done: ['0.1', '0.2'], pieces: {}, plates: null }, theirs: PrintChoices = { own: { '0.2.1': { wall_loops: '6' }, '0.1': { wall_loops: '9' } }, done: ['0.2.2'], pieces: {}, plates: null };
  expect(mixedChoices(mine, theirs, (k) => k === '0.2' || k.startsWith('0.2.'))).toEqual({ own: { '0.1': { wall_loops: '4' }, '0.2.1': { wall_loops: '6' } }, done: ['0.1', '0.2.2'], pieces: {}, plates: null });
});

it('keeps where parts, held plates and purge pieces stand when the page is opened again, and leaves out what is not a place', () => {
  const plates = { parts: { '0.1': { file: 0, plate: 1, at: { x: 1, y: 2, spin: 90 }, by: 'spot' }, '0.2': { file: 1, plate: 0, by: 'plate' } }, held: ['0.1'] } as const, kept: PrintChoices = { own: {}, done: [], pieces: { '0.1': [10, 15] }, plates };
  keepChoices('one', kept);
  expect(new Map(readSplitPrint(JSON.parse(localStorage.getItem('charm-studio:split-print:v1')!))).get('one')).toEqual(kept);
  const bad = { parts: { a: { file: 2, plate: 0, by: 'app' }, b: { file: 0, plate: -1, by: 'app' }, c: { file: 0, plate: 0.5, by: 'app' }, d: { file: 0, plate: 0, by: 'me' }, e: { file: 0, plate: 0, at: { x: null, y: 0, spin: 0 }, by: 'spot' }, f: { file: 0, plate: 2, by: 'plate' }, g: 3 }, held: ['a', 'f', 4] };
  expect(readSplitPrint([['x', { own: {}, done: [], pieces: { a: [1], b: [1, 'x'], c: [3, 4] }, plates: bad }]])).toEqual([['x', { own: {}, done: [], pieces: { c: [3, 4] }, plates: { parts: { f: { file: 0, plate: 2, by: 'plate' } }, held: ['f'] } }]]);
});
it('a model that is opened again without another split finds its places too, one without a name does not', async () => {
  const by = { parts: { '0.1': { file: 0, plate: 1, by: 'plate' } }, held: [] } as const;
  putPlates('model again', by);
  putPiece('model again', '0.1', [10, 15]);
  putPlates('model null', by);
  vi.resetModules();
  const plates = await import('./handPlaces'), pieces = await import('./purgePlaces');
  expect(plates.platesOfHand('model again')).toEqual(by);
  expect(pieces.piecesOf('model again')).toEqual({ '0.1': [10, 15] });
  expect(plates.platesOfHand('model null')).toBeNull();
  // Another window with another model takes nothing of it away.
  plates.putPlates('model other', by);
  putPlates('model third', by);
  vi.resetModules();
  const later = await import('./handPlaces');
  for (const m of ['again', 'other', 'third']) expect(later.platesOfHand(`model ${m}`)).toEqual(by);
  putPlates('model third', null);
  expect(localStorage.getItem('charm-studio:hand-plates:v1')).not.toContain('third');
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
