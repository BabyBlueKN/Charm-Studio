/** Free what touches, the button and what it leaves alone (review of PR 322): a plan in progress, a guess nobody confirmed, what is saved, and the model in view. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const said = vi.hoisted(() => ({ files: 0 }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.mock('@charm-studio/io', async (real) => ({ ...(await real<object>()), downloadBytes: () => { said.files++; } }));

import { askedFor, closeFree, findTouching, freeNow, freeSpot, openFree, putBack, questionShown, sayYes, thinWords, tickFree, useFree } from './free';
import { splitterDefaults } from '@charm-studio/defaults';
import { beforeGoing, checkedNow, overModel, saveParts, showMarks, useModel, workerForTest, type ModelPart } from './model';
import { useReady } from './ready';

const D = splitterDefaults.free, tick = (ms = 20) => new Promise((r) => setTimeout(r, ms)), shape = { positions: new Float32Array(), indices: new Uint32Array(), edge: new Float32Array() };
const joint = (joined: string) => ({ joined, at: [1, 2, 3], shape }), thing = (name: string, sure: boolean) => ({ name, triangle: 0, object: name, joined: sure ? 'known' : null, sure, guess: sure ? null : joint('guessed'), touchMm: 20, shape });
let tried: { things: { name: string; joined: string | null }[] }[], saves: number;
const model = (more: object = {}) => {
  const whole = { key: '0', shape: { cut: { indices: [] } }, volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 } as unknown as ModelPart;
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, problem: null, plan: null, dots: null, info: { coloured: true } as never, health: { ready: true, bodies: 1, issues: [] } as never, now: { parts: [whole], cuts: [] }, past: [], future: [], selected: '0', ...more });
};
beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  [tried, saves] = [[], 0];
  workerForTest({
    readyLook: async () => null, pickReady: async () => undefined, noFree: async () => undefined, freeFind: async () => [thing('Arms', true), thing('Flower', false)], freeJoin: async () => joint('clicked'), freeAt: async () => thing('Braid', false), marks: async (_kind: string, _mm: number, key: string) => [{ id: 0, of: key }],
    freeTry: async (_: string, step: (typeof tried)[number]) => { tried.push(step); return { results: step.things.map(() => null), slits: step.things.map((_, i) => (i ? null : { leftMm: 0.4 })), part: { picture: shape }, older: false }; },
    save: async () => { saves++; return { bytes: new Uint8Array(), name: 'x.stl' }; }, links: async () => [], places: async () => [], pieces: async () => [1],
  } as never);
  closeFree();
  model();
});

/** What the panel does once a question is on the screen, and the time to read it. */
const read = async (): Promise<void> => { questionShown(askedFor()?.object ?? null); await tick(D.readMs + 20); };

describe('a plan in progress', () => {
  const plan = { part: '0', items: [{ id: 'a', on: false }], back: [[]], forth: [] };
  it('stays, with its corrections, and it is said what to finish first', () => {
    model({ plan });
    openFree();
    expect(useFree.getState().open).toBe(false);
    expect(useModel.getState().plan).toBe(plan);
    expect(useModel.getState().problem).toMatch(/plan.*Cancel/);
  });
  it('stays while its line is moved by dots, and so does any other line of dots', () => {
    for (const dots of [{ part: '0', points: [[0, 0, 0]], closed: false, groove: false, seam: null }, { part: '0', points: [], closed: true, groove: false, seam: null, plan: { state: plan } }]) {
      model({ dots });
      openFree();
      expect(useFree.getState().open).toBe(false);
      expect(useModel.getState().dots).toBe(dots);
      expect(useModel.getState().problem).toBeTruthy();
    }
  });
  it('keeps cut parts that are gone over', () => {
    const over = { ...plan, cut: true };
    model({ plan: over });
    openFree();
    expect(useModel.getState().plan).toBe(over);
    expect(useModel.getState().problem).toMatch(/gone over/);
  });
});

it('a gap that was only looked at does not go along to the 3D Editor', async () => {
  openFree();
  await findTouching();
  await freeNow();
  expect(useFree.getState().tried).not.toBeNull();
  for (const end of beforeGoing) expect(await end()).toBe(true);
  expect(useFree.getState().tried).toBeNull();
  expect(useModel.getState().now.cuts).toEqual([]);
});

describe('where a thing stays joined', () => {
  beforeEach(async () => { openFree(); await findTouching(); });
  it('is never taken from a guess that nobody confirmed', async () => {
    tickFree('Flower', true);
    await freeNow();
    expect(tried).toHaveLength(0);
    sayYes();
    await freeNow();
    expect(tried[0]!.things).toMatchObject([{ name: 'Arms', joined: 'known' }, { name: 'Flower', joined: 'guessed' }]);
  });
  it('is the place that is clicked when the guess is wrong', async () => {
    tickFree('Flower', true);
    await read();
    freeSpot([0, 0, 9], [0, 0, -1]);
    await tick();
    await freeNow();
    expect(tried[0]!.things[1]).toMatchObject({ name: 'Flower', joined: 'clicked' });
  });
  it('is not answered by a second click made before the question could be read', async () => {
    closeFree();
    openFree();
    freeSpot([0, 0, 9], [0, 0, -1]);
    // While the first thing is still looked for, just after it was found, and just as the question comes up.
    freeSpot([0, 0, 9], [0, 0, -1]);
    await tick();
    expect(useFree.getState().items).toMatchObject([{ name: 'Braid', sure: false }]);
    freeSpot([0, 0, 9], [0, 0, -1]);
    questionShown('Braid');
    freeSpot([0, 0, 9], [0, 0, -1]);
    await tick();
    expect(useFree.getState().items).toMatchObject([{ name: 'Braid', sure: false, joined: null }]);
    await tick(D.readMs);
    freeSpot([0, 0, 9], [0, 0, -1]);
    await tick();
    expect(useFree.getState().items).toMatchObject([{ name: 'Braid', sure: true, joined: 'clicked' }]);
  });
  it('is not asked where it is known', async () => {
    await freeNow();
    expect(tried[0]!.things).toMatchObject([{ name: 'Arms', joined: 'known' }]);
  });
});

it('says that it is too thin to print where less than one printed line is left, and how much is left above that', () => {
  const line = splitterDefaults.project.nozzleMm;
  expect(line).toBe(0.4);
  for (const mm of [0, 0.11, line - 0.01]) expect(thinWords({ name: 'Left arm', mm })).toBe('Left arm: too thin to print here. Try a smaller gap.');
  for (const [mm, says] of [[line, '0.4'], [0.62, '0.6']] as const) expect(thinWords({ name: 'Left arm', mm })).toBe(`Left arm: only ${says} mm of the figure is left beside the gap. It may break there.`);
});

it('nothing is saved while the model with the gap is only looked at, and it is said why', async () => {
  openFree();
  await findTouching();
  await freeNow();
  expect(useFree.getState().tried).not.toBeNull();
  await saveParts();
  expect(saves).toBe(0);
  expect(useModel.getState().problem).toMatch(/Keep it.*Put it back/);
  putBack();
  expect(overModel.wait?.()).toBeNull();
});

it('opens on the model as it is, not on the one of before that is looked at', () => {
  const s = useModel.getState(), old = { ...s.now.parts[0]!, key: '9' } as ModelPart;
  model({ past: [{ parts: [old], cuts: [] }], now: { parts: s.now.parts, cuts: [{ part: '9', made: [1], ready: { jobs: [] } }] } });
  useReady.setState({ was: true });
  openFree();
  expect(useFree.getState().open).toBe(true);
  expect(useReady.getState().was).toBe(false);
});

it('older faults can be shown on the model once it is kept, but not after another step', async () => {
  const part = { ...useModel.getState().now.parts[0]!, key: '0.1' };
  model({ now: { parts: [part], cuts: [{ part: '0', free: {} }] } });
  showMarks('self-intersecting');
  await tick();
  expect(useModel.getState()).toMatchObject({ marking: 'self-intersecting', places: [{ of: '0.1' }] });
  model({ marking: null, places: null, now: { parts: [part], cuts: [{ part: '0', smooth: {} }] } });
  expect(checkedNow(useModel.getState())).toBe(false);
  showMarks('self-intersecting');
  expect(useModel.getState().marking).toBeNull();
});
