import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { chooseMagnet, fitsNow, magnetsEverywhere, measureFits, pegsEverywhere, useMagnets } from './magnetActions';
import { jointKey, redoModel, setPegJoint, setPegs, undoModel, useModel, workerForTest, type ModelPart } from './model';

const part = (key: string, more: Partial<ModelPart> = {}): ModelPart => ({ key, shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: +key.at(-1)!, ...more });
const small = { diameterMm: 5, thickMm: 2 }, large = { diameterMm: 10, thickMm: 3 };
const seat = { filled: true, connectors: [{ kind: 'seat' as const, areaMm2: 9, depthMm: 2, holeMm: 2.4, share: 0.5 }], why: null, supportMm3: null };
const ab = jointKey('0.1', '0.2'), bc = jointKey('0.2', '0.3'), cd = jointKey('0.3', '0.4');

/** Four parts in a row, the last an eye in its seat, with their joints worked out. `tries`: what fits. */
function figure(tries: Record<string, unknown> = {}) {
  const asked: unknown[][] = [], forgot: string[][] = [];
  workerForTest({
    magnetTries: async (...a: unknown[]) => { asked.push(a); return tries; }, magnetFits: async (...a: unknown[]) => { asked.push(a); return [{ magnet: small, fit: 2 }]; },
    forget: async (keys: string[]) => { forgot.push(keys); }, pegs: () => new Promise(() => undefined), noPegs: async () => undefined, noLighten: async () => undefined, noCheck: async () => undefined,
  } as never);
  const now = { parts: [part('0.1'), part('0.2'), part('0.3'), part('0.4', { clean: seat })], cuts: [] };
  const joints = [{ between: ['0.1', '0.2'], pegs: 1, why: null }, { between: ['0.2', '0.3'], pegs: 1, why: null }, { between: ['0.3', '0.4'], pegs: 0, why: 'seated' }].map((j) => ({ ...j, at: [0, 0, 0], loose: [] }));
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, problem: null, now, past: [], future: [], names: {}, pegs: { on: true, gapMm: 0.15 }, pegProblem: null });
  // Only now: another set of parts lets go of what was worked out.
  useModel.setState({ joined: { now, joints, magnets: [], discs: [], pegs: [], shapes: {}, roomsMm3: {} } as never });
  return { asked, forgot, now };
}
const chosen = () => useModel.getState().pegs.joints;

describe('magnets chosen for the joints of a model', () => {
  beforeEach(() => { vi.stubGlobal('window', globalThis); vi.useFakeTimers(); useMagnets.setState({ size: small, fits: {}, said: null, last: null }); });
  afterEach(() => { useModel.setState({ phase: 'none' }); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('for one joint is a step that undo takes back and redo makes again, with no part changed', () => {
    const { now } = figure();
    chooseMagnet(ab, large);
    expect(chosen()).toEqual({ [ab]: { mode: 'magnet', magnet: large } });
    expect(useModel.getState().past).toHaveLength(1);
    // An eye in its seat gets one: the seat keeps it from turning.
    chooseMagnet(cd, small);
    expect(chosen()![cd]).toEqual({ mode: 'magnet', magnet: small, hold: 'one' });
    undoModel();
    expect(chosen()).toEqual({ [ab]: { mode: 'magnet', magnet: large } });
    undoModel();
    expect(chosen()).toBeUndefined();
    expect(useModel.getState()).toMatchObject({ now: { parts: now.parts }, past: [] });
    redoModel();
    redoModel();
    expect(Object.keys(chosen()!)).toEqual([ab, cd]);
  });
  it('pegs alone are no step, but a magnet taken away is', () => {
    figure();
    setPegJoint(ab, { widthMm: 6 });
    expect(useModel.getState().past).toHaveLength(0);
    chooseMagnet(ab, small);
    setPegJoint(ab, { mode: 'off' });
    expect(chosen()).toEqual({ [ab]: { mode: 'off' } });
    expect(useModel.getState().past).toHaveLength(2);
    undoModel();
    undoModel();
    // The peg by hand is there again.
    expect(chosen()).toEqual({ [ab]: { widthMm: 6 } });
  });
  it('for all joints: what fits, else the largest that does, and what is left out is said', async () => {
    const { asked } = figure({ [ab]: { hold: 'two', text: '' }, [bc]: { hold: null, text: 'The face is too small.', largest: { diameterMm: 3, thickMm: 1 } } });
    await magnetsEverywhere(small, { smaller: true, seats: false });
    expect(asked[0]!.slice(0, 2)).toEqual([['0.1', '0.2', '0.3', '0.4'], { [ab]: { magnet: small }, [bc]: { magnet: small } }]);
    expect(chosen()).toEqual({ [ab]: { mode: 'magnet', magnet: small }, [bc]: { mode: 'magnet', magnet: { diameterMm: 3, thickMm: 1 } } });
    expect(useMagnets.getState().said!.lines).toEqual(['Magnets in 2 joints: 1 with 5 × 2 mm and 1 with 3 × 1 mm.', '1 joint keeps its own seat or plug.']);
    expect(useModel.getState()).toMatchObject({ busy: null, past: { length: 1 } });
    // Back to pegs in one step, and that is taken back in one as well.
    pegsEverywhere();
    expect(chosen()).toBeUndefined();
    undoModel();
    expect(Object.keys(chosen()!)).toEqual([ab, bc]);
  });
  it('for all joints, the size asked for only: a joint that has no room keeps its peg, and says so', async () => {
    figure({ [ab]: { hold: 'two', text: '' }, [bc]: { hold: null, text: 'The face is too small.', largest: { diameterMm: 3, thickMm: 1 } } });
    await magnetsEverywhere(small, { smaller: false, seats: false });
    expect(Object.keys(chosen()!)).toEqual([ab]);
    expect(useMagnets.getState().said!.lines).toContain('Part 2 and Part 3: The face is too small.');
  });
  it('what fits is measured once for the parts as they are, and again for another room', async () => {
    const { asked } = figure();
    await Promise.all([measureFits(ab), measureFits(ab)]);
    await measureFits(ab);
    expect(asked).toHaveLength(1);
    expect(fitsNow(useModel.getState(), useMagnets.getState(), ab)).toEqual([{ magnet: small, fit: 2 }]);
    setPegs({ gapMm: 0.2 });
    expect(fitsNow(useModel.getState(), useMagnets.getState(), ab)).toBeUndefined();
    await measureFits(ab);
    expect(asked).toHaveLength(2);
  });
  it('says so when the measuring fails, and changes nothing', async () => {
    figure();
    workerForTest({ magnetTries: async () => { throw new Error('This part is no longer there.'); }, noPegs: async () => undefined, noLighten: async () => undefined } as never);
    await magnetsEverywhere(small, { smaller: true, seats: true });
    expect(useModel.getState()).toMatchObject({ busy: null, problem: 'This part is no longer there.', past: [] });
    expect(chosen()).toBeUndefined();
  });
});
