/** The choice for clean colours on the page: remembered, kept with the model, undone, and never put on a split from before. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: vi.fn() }));

import { redoModel, undoModel, useModel, workerForTest, type ModelPart } from './model';
import { cleanPlace, cleanShapes, placesLeft, setCleanColours, setOneColour, stopClean, useClean } from './cleanParts';
import { colourAsk, readTidy, usualTidy, type ColourAsk } from './colourAsk';
import { inOneColour, shownPart, withOneColour } from './partColour';
import { readRecipe } from './recipe';

const part = (key: string): ModelPart => ({ key, shape: { raw: key } as never, volumeMm3: 1, min: [0, 0, 0], max: [1, 1, 1], way: [0, 0, 0], number: 1 });
const now = () => useModel.getState(), shapes = () => cleanShapes(now(), useClean.getState().made), later = () => vi.advanceTimersByTimeAsync(300);
let asked: ColourAsk[] = [], store: Record<string, string> = {}, fail = false, stops = 0, answer: (() => void) | null = null, slow = false;
beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  store = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } });
  vi.useFakeTimers();
  asked = [];
  [fail, slow, stops, answer] = [false, false, 0, null];
  workerForTest({
    noClean: async () => { stops++; answer?.(); },
    cleanParts: async (a: ColourAsk) => { asked.push(a); if (fail) throw new Error('no'); if (slow) { await new Promise<void>((go) => { answer = go; }); if (stops) return null; } return { shapes: { '0.1': { clean: a } }, about: Object.fromEntries(a.keys.map((k) => [k, { colours: [], one: false, recolouredMm2: 0, left: [] }])) }; },
    links: async () => [],
  } as never);
  useModel.setState({ phase: 'open', inView: true, busy: null, splitting: null, info: { coloured: true, pictureMissing: false } as never, name: 'Pebble', now: { parts: [part('0.1'), part('0.2')], cuts: [{ part: '0' }] as never }, past: [], future: [], joined: null, tidyColours: { on: true, one: [] } });
});
afterEach(() => { useModel.setState({ phase: 'none' }); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('shows the clean pictures once they are there, takes them away at once with the box, and brings them back with Undo', async () => {
  await later();
  expect(shapes()).toHaveProperty('0.1');
  setCleanColours(false);
  expect(shapes()).toBeNull();
  await later();
  expect([shapes(), asked.length, usualTidy().on, now().past.length]).toEqual([{}, 1, false, 1]);
  undoModel();
  await later();
  expect([now().tidyColours.on, now().past.length, shapes()]).toMatchObject([true, 0, { '0.1': {} }]);
  redoModel();
  expect(now().tidyColours.on).toBe(false);
});
it('a part in one colour is one step, and Undo and Redo know it', async () => {
  setOneColour('0.2', true);
  setOneColour('0.2', true);
  await later();
  expect([now().past.length, asked.at(-1)]).toMatchObject([1, { on: true, one: ['0.2'] }]);
  undoModel();
  expect(now().tidyColours.one).toEqual([]);
  redoModel();
  expect(now().tidyColours.one).toEqual(['0.2']);
});
const spot = (x: number, areaMm2: number) => ({ at: [x, 0, 0] as [number, number, number], way: [0, 0, 1] as [number, number, number], hex: '#101010', areaMm2 });
it('one place cleaned by hand is one step, leaves the list at once, and Undo and Redo know it', async () => {
  const about = { '0.1': { colours: [], one: false, recolouredMm2: 0, left: [spot(1, 5), spot(2, 9)] }, '0.2': { colours: [], one: false, recolouredMm2: 0, left: [spot(3, 7)] } }, left = () => placesLeft(now(), about, now().now).map((q) => q.place.at[0]);
  expect(left()).toEqual([2, 3, 1]);
  cleanPlace(spot(3, 7));
  cleanPlace(spot(3, 7));
  expect([left(), now().past.length]).toEqual([[2, 1], 1]);
  await later();
  expect(asked.at(-1)).toMatchObject({ on: true, one: [], places: [{ at: [3, 0, 0], hex: '#101010', mm2: 7 }] });
  // Beside a part in one colour, which has no list of its own.
  setOneColour('0.1', true);
  expect([left(), now().tidyColours.places]).toMatchObject([[], [{ mm2: 7 }]]);
  undoModel();
  undoModel();
  expect([left(), now().tidyColours.places]).toEqual([[2, 3, 1], undefined]);
  redoModel();
  expect(left()).toEqual([2, 1]);
  // Off shows everything as it was cut; the choice waits for when it is on again.
  setCleanColours(false);
  expect([left(), colourAsk(now().tidyColours, ['0.1', '0.2']), now().tidyColours.places?.length]).toEqual([[], null, 1]);
});
it('says when it failed, and shows the parts as they were cut', async () => {
  fail = true;
  useModel.setState({ now: { ...now().now } });
  await later();
  expect([useClean.getState().failed, shapes()]).toEqual([true, null]);
});
it('says that it is working when it takes long, and Stop shows the parts as they were cut without changing the choice for the next model', async () => {
  slow = true;
  useModel.setState({ now: { ...now().now } });
  await later();
  expect(useClean.getState().working).toBe(false);
  await later();
  await later();
  expect([useClean.getState().working, stops]).toEqual([true, 0]);
  stopClean();
  await later();
  expect([useClean.getState().working, useClean.getState().failed, stops, now().tidyColours.on, shapes(), usualTidy().on, now().past.length]).toEqual([false, false, 1, false, {}, true, 1]);
  // Undo starts it again, and it is not left hanging.
  [stops, slow] = [0, false];
  undoModel();
  await later();
  expect([now().tidyColours.on, shapes()]).toMatchObject([true, { '0.1': {} }]);
});
it('stays stopped when a part was put in one colour, and Undo brings that back', async () => {
  setOneColour('0.1', true);
  await later();
  slow = true;
  useModel.setState({ now: { ...now().now } });
  await later();
  stopClean();
  const before = asked.length;
  await later();
  await later();
  expect([asked.length, useClean.getState().working, now().tidyColours.one, shapes()]).toEqual([before, false, [], {}]);
  undoModel();
  expect(now().tidyColours.one).toEqual(['0.1']);
});
it('lets go of parts that are no longer in view, and cleans the new ones', async () => {
  slow = true;
  useModel.setState({ now: { ...now().now } });
  await later();
  await later();
  slow = false;
  useModel.setState({ now: { ...now().now, parts: [part('0.1'), part('0.2.1'), part('0.2.2')] } });
  await later();
  expect([stops, useClean.getState().working, asked.at(-1)!.keys, shapes()]).toMatchObject([1, false, ['0.1', '0.2.1', '0.2.2'], { '0.1': {} }]);
});
it('while a plan is cut it lets the worker go, changes and undoes nothing, and starts again once that was stopped', async () => {
  slow = true;
  useModel.setState({ now: { ...now().now } });
  await later();
  const was = now(), before = asked.length;
  useModel.setState({ busy: 'Cutting…', splitting: 'on' });
  expect(stops).toBe(1);
  await later();
  setCleanColours(false);
  setOneColour('0.1', true);
  cleanPlace(spot(1, 5));
  // Some parts are cut already: they are not cleaned on the way.
  useModel.setState({ now: { ...was.now, parts: [part('0.1'), part('0.2.1'), part('0.2.2')] } });
  await later();
  expect([asked.length, now().tidyColours === was.tidyColours, now().past, usualTidy().on, useClean.getState().working]).toEqual([before, true, [], true, false]);
  [slow, stops] = [false, 0];
  useModel.setState({ now: was.now, busy: null, splitting: null });
  await later();
  expect([asked.length, shapes()]).toMatchObject([before + 1, { '0.1': {} }]);
});
it('gives the choice on to the pieces of a part, and takes it back from one of them alone', () => {
  const t = { on: true, one: ['0.1'] }, keys = ['0.1.1', '0.1.2', '0.10'];
  expect(keys.map((k) => inOneColour(t, k))).toEqual([true, true, false]);
  expect(withOneColour(t, '0.1.1', false, keys).one).toEqual(['0.1.2']);
  expect([colourAsk({ on: false, one: [] }, keys), colourAsk(t, ['0'])]).toEqual([null, null]);
});
it('a split from before has no such choice, a damaged one is left out, and the cuts stay', () => {
  const old = { version: 2, tallMm: 100, turns: 0, cuts: [], names: {} };
  expect(readRecipe(old)).not.toHaveProperty('clean');
  expect(readRecipe({ ...old, clean: { on: true, one: ['0.1'] } })).toMatchObject({ clean: { on: true, one: ['0.1'] } });
  // Places cleaned by hand come back as they were kept; a damaged one is left out alone.
  const place = { at: [1, 2, 3], hex: '#1e1d21', mm2: 41 };
  expect(readRecipe(JSON.parse(JSON.stringify({ ...old, clean: { on: true, one: [], places: [place, { at: [1, 2], hex: '#000000', mm2: 1 }, { ...place, hex: 'red' }, null] } })))!.clean).toEqual({ on: true, one: [], places: [place] });
  const bad = readRecipe({ ...old, clean: { on: 'yes' } });
  expect(bad).not.toBeNull();
  expect(bad).not.toHaveProperty('clean');
  expect(readTidy(null)).toBeUndefined();
  expect(usualTidy()).toEqual({ on: true, one: [] });
});

it('lets a color chosen by hand win over the cleaning, and leaves cut faces alone', () => {
  const mesh = { positions: new Float32Array(9), indices: Uint32Array.of(0, 1, 2, 0, 1, 2, 0, 1, 2), source: Int32Array.of(4, -1, 7) }, cleaned = { ...mesh, source: Int32Array.of(-6, -1, -6) };
  expect([...shownPart(mesh, -9, () => cleaned).source]).toEqual([-9, -1, -9]);
  expect(shownPart(mesh, null, () => cleaned)).toBe(cleaned);
  expect(shownPart(mesh, -1, () => cleaned)).toBe(mesh);
});

it('the one part that is left of a split keeps its clean colours, and what was deleted still counts as lying beside it', async () => {
  useModel.setState({ now: { parts: [part('0.1')], cuts: [{ part: '0' }, { part: '0.2', drop: true }] as never } });
  await later();
  expect(asked.at(-1)).toMatchObject({ keys: ['0.1'], gone: ['0.2'] });
  expect(shapes()).toHaveProperty('0.1');
  // Nothing deleted: one part is a model that was not cut.
  expect(colourAsk({ on: true, one: [] }, ['0'])).toBeNull();
});
