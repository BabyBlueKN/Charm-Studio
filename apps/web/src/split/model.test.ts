import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../state/app', () => ({ toast }));
// A stage callback goes to the worker as it is here.
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { joinColours, leaveColour, splitOff, useModel, workerForTest, type ModelPart } from './model';
import type { ObjectCutData, PartData } from './worker';

const data = (key: string): PartData => ({ key, volumeMm3: 1000, min: [0, 0, 0], max: [10, 10, 10], picture: {} as PartData['picture'] });
// Blue is the body; then red, green, black, and the eyes (shown white).
const groups = [{ rgb: [40, 90, 220], object: 'blue' }, { rgb: [220, 40, 40], object: 'red' }, { rgb: [40, 200, 60], object: 'green' }, { rgb: [10, 10, 10], object: 'black' }, { rgb: [250, 250, 250], object: 'eyes', whole: true as const }];

/** A worker that joins masks by name and cuts all but the masks at `fails`. */
function worker(fails: number[]) {
  const asked: (string | string[])[] = [];
  workerForTest({
    joinMasks: (_key: string, masks: string[]) => masks.join('+'),
    cutOut: async (key: string, object: string | string[]): Promise<ObjectCutData> => {
      asked.push(object);
      const made = (object as string[]).filter((_, i) => !fails.includes(i));
      return { parts: [{ ...data(`${key}.0`), chosen: false, out: null }, ...made.map((_, i) => ({ ...data(`${key}.${i + 1}`), chosen: true, out: null }))], blocked: false, skipped: fails.map((index) => ({ index, why: 'It is too thin.' })) };
    },
    forget: async () => undefined,
    prepare: async () => undefined,
  } as never);
  return asked;
}

describe('a split by colour, as reviewed, when a colour cannot be cut out', () => {
  beforeEach(() => {
    // What the app puts off for later (keeping the model, placing pegs) is not what is tested: its timers never run.
    vi.stubGlobal('window', globalThis);
    vi.useFakeTimers();
    toast.mockClear();
    const whole: ModelPart = { key: '0', shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 };
    useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, now: { parts: [whole], cuts: [] }, past: [], future: [], selected: '0', choice: { groups, picks: [], part: '0' } as never });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('names a joined part that fails by all its colours, as the list showed them', async () => {
    const asked = worker([0]);
    joinColours([1, 3]);
    await splitOff();
    expect(useModel.getState().problem).toBeNull();
    expect(asked).toEqual([['red+black', 'green', 'eyes']]);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('The joined part (red and black) could not be cut out, so it stays with the rest: It is too thin.'), 'warning', undefined);
    expect(useModel.getState().now.parts).toHaveLength(3);
  });

  it('names a colour that fails after another was left on the body, and the eyes as that', async () => {
    const asked = worker([0, 2]);
    leaveColour(1, true);
    await splitOff();
    expect(asked).toEqual([['green', 'black', 'eyes']]);
    const said = toast.mock.calls.at(-1)![0] as string;
    expect(said).toContain('The green part could not be cut out');
    expect(said).toContain('The part of small things of several colours could not be cut out');
    expect(said).not.toContain('One colour');
  });
});
