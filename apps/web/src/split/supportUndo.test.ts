/** Supports chosen on the Print page (W-65): each choice is one step to undo. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('../printing/printing', () => ({ usePrinting: () => null }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: vi.fn() }));

import { setInks, useInks, withoutOurs } from './inkChoice';
import { layKept, readRecipe } from './recipe';
import { chooseHold, laidNow, noSlicerNow, oursChosen, oursFor, redoModel, setGoal, smallWithOurs, steadyNow, stillOurs, tiltNow, undoModel, useModel, workerForTest, type ModelPart } from './model';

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
it('small necks instead of touching are kept with the model, one step to undo, and there again when it is opened', async () => {
  await start({ props: 'large' });
  expect([useInks.getState().touch, now().lay.necks]).toEqual([true, undefined]);
  setInks({ touch: false });
  expect([useInks.getState().touch, now().lay.necks, now().past.length]).toEqual([false, true, 1]);
  const kept = readRecipe(JSON.parse(JSON.stringify({ version: 1, tallMm: 10, turns: 0, cuts: [], names: {}, lay: now().lay })))!;
  expect(kept.lay).toMatchObject({ on: true, props: 'large', necks: true });
  undoModel();
  expect([useInks.getState().touch, !!now().lay.necks, now().lay.props]).toEqual([true, false, 'large']);
  redoModel();
  expect(useInks.getState().touch).toBe(false);
  // Where the Print page laid the parts by itself, only the necks are kept: the page lays them again.
  expect(layKept({ on: true, stay: [], flat: true, auto: true, necks: true })).toEqual({ on: false, stay: [], necks: true });
  expect(layKept({ on: true, stay: [], flat: true, auto: true })).toBeNull();
  expect(layKept({ on: true, stay: [], flat: true, auto: true, props: 'steady' })).toEqual({ on: true, stay: [], flat: true, props: 'steady' });
  // Closed, and opened again: it is as it was kept. A model without the choice only touches.
  useModel.setState({ phase: 'none' });
  expect(useInks.getState().touch).toBe(true);
  useModel.setState({ lay: kept.lay!, past: [], future: [] });
  useModel.setState({ phase: 'open' });
  expect(useInks.getState().touch).toBe(false);
  useModel.setState({ phase: 'none' });
  useModel.setState({ phase: 'open', lay: { on: true, stay: [] } });
  expect(useInks.getState().touch).toBe(true);
});
it('ours instead of the support of Bambu Studio is one step, and Undo gives that support back too', async () => {
  await start({ props: false, tilt: {} });
  const both = () => [useInks.getState().noSupport, now().lay.props, now().past.length];
  withoutOurs(false);
  expect(both()).toEqual([false, false, 1]);
  // As SplitPrint does for "Ours".
  chooseHold({ on: true, props: 'large', slicer: false, tilt: {} });
  setInks({ noSupport: true });
  expect(both()).toEqual([true, 'large', 2]);
  undoModel();
  expect(both()).toEqual([false, false, 1]);
  redoModel();
  expect(both()).toEqual([true, 'large', 2]);
  undoModel();
  // None: a step too.
  withoutOurs(true);
  expect(both()).toEqual([true, false, 2]);
  undoModel();
  undoModel();
  expect(both()).toEqual([true, false, 0]);
  // Never saved: opened again, Bambu Studio makes none.
  setInks({ noSupport: false });
  expect(layKept(now().lay)).not.toHaveProperty('slicer');
});
it('ours is told by the design alone, and support of the slicer is never on by itself', () => {
  const lay = { on: true, stay: [] };
  expect(useInks.getInitialState().noSupport).toBe(true);
  expect(oursChosen({ ...lay, props: false })).toBe(false);
  expect(oursChosen({ ...lay, props: true })).toBe(true);
  expect(oursChosen({ ...lay, on: false, props: true })).toBe(false);
  // A brim or another side is no support of ours.
  expect(oursChosen({ ...lay, props: 'steady' })).toBe(false);
  expect(oursChosen({ ...lay, props: false, tilt: { '0.1': 'brace' } })).toBe(true);
  expect(oursChosen({ ...lay, props: false, goal: 'looks', tilt: { '0.1': 'brace' } })).toBe(false);
  // Where ours was chosen the slicer does not fill in, also when ours is back by Undo: the page and the file say the same.
  expect([noSlicerNow(false, { ...lay, props: false }), noSlicerNow(false, { ...lay, props: true }), noSlicerNow(true, { ...lay, props: false })]).toEqual([false, true, true]);
});

describe('ours for all parts, and small ones', () => {
  const big: [number, number, number] = [40, 40, 40], held = { positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) };
  const steady = (what: string) => ({ what, now: { verdict: 'falls', why: 'weight', atMm: 3 }, props: 2, seen: 0, grams: 1, brimMm: 0, down: [0, 0, -1], lay, way: {}, support: held });
  const dome = { dome: true, worth: true, words: '', down: [0, 0, -1], lay, support: held, shows: { levelMm2: 0, marksMm2: 0 }, usual: { levelMm2: 0, marksMm2: 0 } };
  /** 0.1 is 10 mm on all sides, 0.2 is 40 mm; what was worked out for them is given. */
  const known = (more: object, found: object): void => {
    const parts = [part('0.1'), { ...part('0.2'), max: big }], of = { ...now().now, parts }, up = { now: of, joined: null, flat: false, parts: {}, twins: [] };
    useModel.setState({ now: of, past: [], lay: { on: true, stay: [], ...more }, ways: up as never, holds: { ways: up, parts: { '0.1': found, '0.2': found } } as never });
  };
  const got = () => ['0.1', '0.2'].map((k) => !!(tiltNow(now(), k) ?? steadyNow(now(), k)));

  it('puts no prop under a small part, but one under a larger one', () => {
    known({ props: 'large' }, { stays: steady('prop'), turned: steady('prop') });
    expect(got()).toEqual([false, true]);
    expect(smallWithOurs(now())).toEqual([]);
    // Another side or a brim is no support of ours: a small part gets it.
    known({ props: 'large' }, { stays: steady('brim'), turned: steady('brim') });
    expect(got()).toEqual([true, true]);
  });
  it('nor a dome laid for a purpose, nor the support a part leans on', () => {
    const own = steady('own'), goals = { laid: { looks: own }, bare: { looks: null }, dome: false };
    known({ props: 'large', goal: 'looks' }, { goals });
    expect(['0.1', '0.2'].map((k) => laidNow(now(), k)?.what ?? null)).toEqual([null, 'own']);
    known({ props: 'steady', goal: 'looks' }, { goals });
    expect(['0.1', '0.2'].map((k) => laidNow(now(), k)?.what ?? null)).toEqual([null, null]);
    expect(['0.1', '0.2'].map((k) => oursFor(now(), k))).toEqual([false, false]);
    known({ props: 'large', goal: 'looks' }, { goals });
    expect(['0.1', '0.2'].map((k) => oursFor(now(), k))).toEqual([false, true]);
  });
  it('leaves it where it was chosen for that part alone, or came with an older design, and names the part', () => {
    known({ props: 'large', tilt: { '0.1': 'brace' } }, { brace: dome, stays: steady('prop'), turned: steady('prop') });
    expect(got()).toEqual([true, true]);
    expect(smallWithOurs(now())).toEqual(['0.1']);
    known({ props: true }, { stays: steady('prop'), turned: steady('prop') });
    expect(got()).toEqual([true, true]);
    expect(smallWithOurs(now())).toEqual(['0.1']);
  });
  it('says that an older design still has ours, and one step takes them all away', () => {
    known({ props: true, tilt: { '0.2': 'brace' } }, { brace: dome, stays: steady('prop'), turned: steady('prop') });
    expect(stillOurs(now())).toBe(false);
    useModel.setState({ cameWithOurs: true });
    expect(stillOurs(now())).toBe(true);
    withoutOurs(false);
    expect([stillOurs(now()), got(), choice()]).toEqual([false, [false, false], { props: 'steady', tilt: { '0.2': false }, goal: undefined, steps: 1 }]);
    undoModel();
    expect([now().lay.props, now().lay.tilt]).toEqual([true, { '0.2': 'brace' }]);
  });
  it('takes them from a part that is laid by hand too, where the others are laid for a purpose', () => {
    known({ props: true, goal: 'simple', hand: { '0.2': 'own' }, tilt: { '0.1': true, '0.2': 'brace' } }, { brace: dome });
    withoutOurs(false);
    // The tilt of 0.1 did not count, so it is left alone and the part stays laid for the purpose.
    expect(now().lay).toMatchObject({ props: 'steady', goal: 'simple', hand: { '0.2': 'own' }, tilt: { '0.1': true, '0.2': false } });
  });
});
