/** Supports chosen on the Print page (W-65): each choice is one step to undo. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: vi.fn() }));

import { chooseHold, noSupportNow, redoModel, setGoal, undoModel, useModel, workerForTest, type ModelPart } from './model';

const now = () => useModel.getState(), lay = { turn: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], move: [0, 0, 0], size: [10, 10, 10] };
const part = (key: string): ModelPart => ({ key, shape: {} as ModelPart['shape'], volumeMm3: 1000, min: [0, 0, 0], max: [10, 10, 10], way: [0, 0, 0], number: Number(key.slice(2)) });
/** What the worker is asked, answered by the test: the ways up, and whether a part stands. */
let ways: () => void, stands: Record<string, () => void>, domes: Record<string, () => void>;

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.useFakeTimers();
  stands = {};
  domes = {};
  const dome = (what: string) => (key: string) => new Promise((r) => { domes[`${key} ${what}`] = () => r({ dome: true, worth: true, words: '', down: [0, 0, -1], lay, shows: { levelMm2: 0, marksMm2: 0 }, usual: { levelMm2: 0, marksMm2: 0 } }); });
  workerForTest({
    ways: (keys: string[]) => new Promise((r) => { ways = () => r(keys.map(() => ({ now: { down: [0, 0, -1] }, best: { down: [0, 0, -1] }, stands: lay, turned: lay }))); }),
    steady: (key: string) => new Promise((r) => { stands[key] = () => r({ what: 'nothing', now: { verdict: 'stands', why: null, atMm: null }, props: 0, seen: 0, grams: 0, brimMm: 0 }); }),
    tilt: dome('tilt'),
    brace: dome('brace'),
    twins: async () => [],
    noHolding: async () => undefined,
    links: async () => [],
    painted: async () => [],
  } as never);
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, splitting: null, problem: null, name: 'Pebble', health: { ready: true, issues: [] } as never, now: { parts: [part('0.1'), part('0.2')], cuts: [{ part: '0' }] as never }, past: [], future: [], rest: [], joined: null, ways: null, holds: null, holding: [], pegs: { ...now().pegs, on: false }, hollow: {}, lay: { on: true, stay: [], props: true } });
});
const later = (ms = 250) => vi.advanceTimersByTimeAsync(ms);
// Ways are looked for one after another: none is left waiting for the next test.
afterEach(async () => { useModel.setState({ phase: 'none' }); ways(); await later(); vi.useRealTimers(); vi.unstubAllGlobals(); });


const choice = () => { const { props, tilt, goal } = now().lay; return { props, tilt, goal, steps: now().past.length }; };
const start = async (more: object = {}) => { useModel.setState({ past: [], lay: { on: true, stay: [], props: true, tilt: { '0.1': true, '0.2': 'brace' }, ...more } }); await later(1000); ways(); await later(1000); };

it('taking supports of our own away on the Print page is one step, and one Undo gives them all back', async () => {
  await start();
  // As SplitPrint does for "From Bambu Studio" and for "None".
  chooseHold({ props: false, tilt: { '0.1': false, '0.2': false } });
  expect(choice()).toEqual({ props: false, tilt: { '0.1': false, '0.2': false }, steps: 1 });
  undoModel();
  expect(choice()).toEqual({ props: true, tilt: { '0.1': true, '0.2': 'brace' }, steps: 0 });
  redoModel();
  expect(choice()).toMatchObject({ props: false, tilt: { '0.1': false, '0.2': false }, steps: 1 });
});
it('asking for them is one step too, also when the parts were not laid; and nothing is a step that changes nothing', async () => {
  await start({ on: false, props: false, tilt: {} });
  chooseHold({ on: true, props: true, tilt: { '0.1': 'brace' } });
  expect([now().lay.on, choice()]).toMatchObject([true, { props: true, tilt: { '0.1': 'brace' }, steps: 1 }]);
  chooseHold({ on: true, props: true, tilt: { '0.1': 'brace' } });
  expect(choice().steps).toBe(1);
  undoModel();
  expect([now().lay.on, choice()]).toMatchObject([false, { props: false, tilt: {}, steps: 0 }]);
});
it('a purpose for all parts is one step', async () => {
  await start({ props: false });
  setGoal('looks');
  expect(choice()).toMatchObject({ goal: 'looks', steps: 1 });
  undoModel();
  expect(choice()).toEqual({ props: false, tilt: { '0.1': true, '0.2': 'brace' }, goal: undefined, steps: 0 });
});
it('"None" gives way to ours once these are back by Undo, so that the page and the file say the same', () => {
  const lay = { on: true, stay: [] };
  expect(noSupportNow(true, { ...lay, props: false })).toBe(true);
  expect(noSupportNow(true, { ...lay, props: true })).toBe(false);
  // A brim or another side is no support of ours.
  expect(noSupportNow(true, { ...lay, props: 'steady' })).toBe(true);
  expect(noSupportNow(true, { ...lay, props: false, tilt: { '0.1': 'brace' } })).toBe(false);
  expect(noSupportNow(true, { ...lay, props: false, goal: 'looks', tilt: { '0.1': 'brace' } })).toBe(true);
  expect(noSupportNow(false, { ...lay, props: false })).toBe(false);
});
