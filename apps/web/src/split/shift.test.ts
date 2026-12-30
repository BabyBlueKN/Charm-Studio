/** Move a part, the steps of the tool: choosing, moving, one step back at a time, and keeping. */
import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('../state/app', () => ({ toast: () => undefined }));
import { splitterDefaults } from '@charm-studio/defaults';
import { endTouch, overModel, useModel, workerForTest, type ModelPart } from './model';
import { chooseAgain, isMoved, keepShift, openShift, shiftBy, shiftDrag, shiftSpot, shiftStroke, shiftView, setShift, startShift, useShift } from './shift';

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms)), shape = { positions: new Float32Array(), indices: new Uint32Array([0, 1, 2]), edge: new Float32Array() }, get = useShift.getState;
let asked: object[], steps: object[], refuses: boolean;
beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  [asked, steps, refuses] = [[], [], false];
  shiftView.move = null;
  workerForTest({
    readyLook: async () => null, pickReady: async () => undefined, shiftClose: async () => undefined, pickTouch: async () => ({ triangle: 5, at: [0, 0, 0] }), pickParts: async () => ({ text: 'arm' }),
    shiftAdd: async (_: string, had: string | null, more: string) => ({ text: had ? `${had}+${more}` : more, shape }), shiftBrush: async (_: string, had: string | null) => ({ text: `${had ?? ''}*`, shape }),
    shiftOpen: async () => ({ picture: { ...shape, normals: new Float32Array(), cut: { positions: new Float32Array(), indices: new Uint32Array() } }, middle: [0, 0, 10], furthestMm: 30 }),
    shiftTo: async (s: object) => { asked.push(s); return { at: new Uint32Array(), positions: new Float32Array(), normals: new Float32Array() }; },
    shift: async (_: string, s: object) => { steps.push(s); if (refuses) throw new Error('It would run into the rest of the model there.'); return { part: { key: '0.1', volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], picture: { ...shape, normals: new Float32Array(), cut: { positions: new Float32Array(), indices: new Uint32Array() } } }, movedMm: 2 }; },
    links: async () => [], places: async () => [], pieces: async () => [1], forget: async () => undefined,
  } as never);
  const whole = { key: '0', shape: { cut: { indices: [] } }, volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 } as unknown as ModelPart;
  endTouch.now?.();
  useModel.setState({ phase: 'open', inView: true, busy: null, problem: null, plan: null, dots: null, info: { coloured: true } as never, health: { ready: true, bodies: 1, issues: [] } as never, now: { parts: [whole], cuts: [] } as never, past: [], future: [] });
});
const moving = async (): Promise<void> => { openShift(); shiftSpot([0, 0, 50], [0, 0, -1]); await tick(); startShift(); await tick(); };

it('chooses with clicks and with the brush, and Undo takes back one at a time', async () => {
  openShift();
  setShift({ way: 'click' });
  shiftSpot([0, 0, 50], [0, 0, -1]);
  await tick();
  expect(get().area.text).toBe('arm');
  setShift({ way: 'brush' });
  shiftStroke([0, 0, 50], [[0, 0, -1]]);
  await tick();
  expect(get().area.text).toBe('arm*');
  expect(useModel.getState().handSteps).toEqual({ back: true, forth: false });
  overModel.undo!();
  expect(get().area.text).toBe('arm');
  overModel.undo!();
  expect(get().area.text).toBeNull();
  // Nothing left: the steps of the model are not touched while this is open.
  expect(overModel.undo!()).toBe(true);
  setShift({ way: 'click' });
});
it('follows the pointer at the distance of what is held, and is one step back for each drag', async () => {
  await moving();
  expect(get()).toMatchObject({ moving: true, softMm: splitterDefaults.shift.softMm, mostSoftMm: 30 });
  // Seen from above, 40 mm over its middle: a tenth to the side is 4 mm there.
  shiftDrag([0, 0, 50], [[0, 0, -1]], 'down');
  shiftDrag([0, 0, 50], [[0.05, 0, -1]], 'move');
  shiftDrag([0, 0, 50], [[0.1, 0, -1]], 'move');
  shiftDrag([0, 0, 50], [], 'up');
  await tick();
  expect(get().offset).toEqual([4, 0, 0]);
  expect(asked.at(-1)).toEqual({ softMm: 12, offset: [4, 0, 0] });
  shiftDrag([0, 0, 50], [[0, 0, -1]], 'down');
  shiftDrag([0, 0, 50], [[0, 0.1, -1]], 'move');
  // A second finger: it was meant to turn the view.
  shiftDrag([0, 0, 50], [], 'drop');
  expect(get().offset).toEqual([4, 0, 0]);
  overModel.undo!();
  expect(isMoved(get())).toBe(false);
});
it('goes no further than its range, and a slider is one step back', async () => {
  await moving();
  for (const v of [1, 5, 500]) shiftBy({ offset: [v, 0, 0] }, 'x', false);
  shiftBy({ offset: [500, 0, 0] }, 'x', true);
  expect(get().offset[0]).toBe(splitterDefaults.shift.rangeMm);
  shiftBy({ softMm: 3 }, 'soft', true);
  overModel.undo!();
  expect(get()).toMatchObject({ softMm: 12, offset: [splitterDefaults.shift.rangeMm, 0, 0] });
  overModel.undo!();
  expect(get().offset).toEqual([0, 0, 0]);
  chooseAgain();
  expect(get()).toMatchObject({ moving: false, area: { text: 'arm' } });
});
it('is kept as one step, and stays open with the reason when it is refused', async () => {
  await moving();
  await keepShift();
  expect(steps).toEqual([]);
  shiftBy({ offset: [2, 0, 0] }, 'x', true);
  refuses = true;
  await keepShift();
  expect(get()).toMatchObject({ open: true, moving: true, offset: [2, 0, 0] });
  expect(useModel.getState().problem).toMatch(/run into/);
  refuses = false;
  await keepShift();
  expect(steps.at(-1)).toEqual({ object: 'arm', softMm: 12, offset: [2, 0, 0] });
  expect(get().open).toBe(false);
  expect(useModel.getState().now.cuts).toMatchObject([{ part: '0', shift: { offset: [2, 0, 0] } }]);
});
it('leaves a plan in progress alone', () => {
  const plan = { part: '0', items: [], back: [[]], forth: [] };
  useModel.setState({ plan } as never);
  openShift();
  expect(get().open).toBe(false);
  expect(useModel.getState().plan).toBe(plan);
  expect(useModel.getState().problem).toMatch(/plan/);
});
