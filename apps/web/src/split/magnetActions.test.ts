import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ toast: vi.fn() }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { chooseMagnet, fitsNow, magnetsEverywhere, measureFits, pegsEverywhere, saidNow, useMagnets } from './magnetActions';
import { PEG_LAYOUT } from './recipe';
import type { JointMagnets } from './magnets';
import { cutModel, jointKey, redoModel, setAllJoints, setPegJoint, setPegs, smoothModel, undoModel, useModel, workerForTest, type ModelPart } from './model';

const part = (key: string, more: Partial<ModelPart> = {}): ModelPart => ({ key, shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: +key.at(-1)!, ...more });
const small = { diameterMm: 5, thickMm: 2 }, large = { diameterMm: 10, thickMm: 3 };
const seat = { filled: true, connectors: [{ kind: 'seat' as const, areaMm2: 9, depthMm: 2, holeMm: 2.4, share: 0.5 }], why: null, supportMm3: null };
const ab = jointKey('0.1', '0.2'), bc = jointKey('0.2', '0.3'), cd = jointKey('0.3', '0.4');

/** Four parts in a row, the last an eye in its seat, with their joints worked out. `tries`: what fits. */
function figure(tries: Record<string, unknown> = {}) {
  const asked: unknown[][] = [], forgot: string[][] = [];
  workerForTest({
    magnetTries: async (...a: unknown[]) => { asked.push(a); return tries; }, magnetFits: async (...a: unknown[]) => { asked.push(a); return [{ magnet: small, fit: 2 }]; },
    forget: async (keys: string[]) => { forgot.push(keys); }, holdParts: async () => undefined, letParts: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined, noLighten: async () => undefined, noCheck: async () => undefined,
  } as never);
  const now = { parts: [part('0.1'), part('0.2'), part('0.3'), part('0.4', { clean: seat })], cuts: [] };
  const joints = [{ between: ['0.1', '0.2'], pegs: 1, why: null }, { between: ['0.2', '0.3'], pegs: 1, why: null }, { between: ['0.3', '0.4'], pegs: 0, why: 'seated' }].map((j) => ({ ...j, at: [0, 0, 0], loose: [] }));
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, problem: null, now, past: [], future: [], names: {}, pegs: { on: true, gapMm: 0.15 }, pegProblem: null });
  // Only now: another set of parts lets go of what was worked out.
  useModel.setState({ joined: { now, joints, magnets: [], discs: [], pegs: [], shapes: {}, roomsMm3: {} } as never });
  return { asked, forgot, now };
}
const chosen = () => useModel.getState().pegs.joints;
/** The pockets are made: these joints got magnets, or none with the reason. */
const pocketsMade = (made: Record<string, string | null>) => useModel.setState((s) => ({ joined: { now: s.now, joints: [], discs: [], pegs: [], shapes: {}, roomsMm3: {}, magnets: Object.entries(made).map(([key, refused]) => ({ between: key.split('|'), magnet: (s.pegs.joints![key] as { magnet: JointMagnets['magnet'] }).magnet, hold: refused ? null : 'two', pairs: refused ? [] : [{}, {}], text: refused ?? '' })) } as never }));
const saidLines = () => saidNow(useModel.getState(), useMagnets.getState().said);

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
  it('every change of a joint is one step: a number, a magnet, and one taken away', () => {
    figure();
    setPegJoint(ab, { widthMm: 6 });
    expect(useModel.getState().past).toHaveLength(1);
    // The same again is none.
    setPegJoint(ab, { widthMm: 6 });
    expect(useModel.getState().past).toHaveLength(1);
    chooseMagnet(ab, small);
    setPegJoint(ab, { mode: 'off' });
    expect(chosen()).toEqual({ [ab]: { mode: 'off' } });
    expect(useModel.getState().past).toHaveLength(3);
    undoModel();
    undoModel();
    // The peg by hand is there again.
    expect(chosen()).toEqual({ [ab]: { widthMm: 6 } });
    undoModel();
    expect(chosen()).toBeUndefined();
  });
  it('for all joints: what fits, else the largest that does, and what is left out is said', async () => {
    const { asked } = figure({ [ab]: { hold: 'two', text: '' }, [bc]: { hold: null, text: 'The face is too small.', largest: { diameterMm: 3, thickMm: 1 } } });
    await magnetsEverywhere(small, { smaller: true, seats: false });
    expect(asked[0]!.slice(0, 2)).toEqual([['0.1', '0.2', '0.3', '0.4'], { [ab]: { magnet: small }, [bc]: { magnet: small } }]);
    expect(chosen()).toEqual({ [ab]: { mode: 'magnet', magnet: small }, [bc]: { mode: 'magnet', magnet: { diameterMm: 3, thickMm: 1 } } });
    // What it did is told from the pockets, once they are made.
    expect(saidLines()).toBeNull();
    pocketsMade({ [ab]: null, [bc]: null });
    expect(saidLines()).toEqual(['Magnets in 2 joints: 1 with 5 × 2 mm and 1 with 3 × 1 mm.', '1 joint keeps its own taper.']);
    expect(useModel.getState()).toMatchObject({ busy: null, past: { length: 1 } });
    // Back to pegs in one step, and that is taken back in one as well.
    pegsEverywhere();
    expect(chosen()).toBeUndefined();
    undoModel();
    expect(Object.keys(chosen()!)).toEqual([ab, bc]);
  });
  it('for all joints: where only one fits, the parts could turn, so two of a smaller size go in if they hold as hard', async () => {
    const four = { diameterMm: 4, thickMm: 2 }, tiny = { diameterMm: 3, thickMm: 1 };
    figure({ [ab]: { hold: 'one', text: '', largest: four }, [bc]: { hold: 'peg', text: '', largest: four } });
    await magnetsEverywhere(small, { smaller: true, seats: false });
    // With a peg beside it nothing turns: that one stays.
    expect(chosen()).toEqual({ [ab]: { mode: 'magnet', magnet: four }, [bc]: { mode: 'magnet', magnet: small } });
    // Two far weaker ones are no gain, and neither is anything smaller when only this size was asked for: then the turning is told.
    for (const [magnet, largest, smaller] of [[large, tiny, true], [small, four, false]] as const) {
      figure({ [ab]: { hold: 'one', text: '', largest }, [bc]: { hold: 'two', text: '' } });
      await magnetsEverywhere(magnet, { smaller, seats: false });
      expect(chosen()![ab]).toEqual({ mode: 'magnet', magnet });
      pocketsMade({ [ab]: null, [bc]: null });
      useModel.setState((s) => ({ joined: { ...s.joined!, magnets: s.joined!.magnets.map((m) => (jointKey(...m.between) === ab ? { ...m, hold: 'one' as const, text: 'A single magnet lets the parts turn.' } : m)) } }));
      expect(saidLines()).toContain('Part 1 and Part 2: A single magnet lets the parts turn.');
    }
  });
  it('for all joints, the size asked for only: a joint that has no room keeps its peg, and says so', async () => {
    figure({ [ab]: { hold: 'two', text: '' }, [bc]: { hold: null, text: 'The face is too small.', largest: { diameterMm: 3, thickMm: 1 } } });
    await magnetsEverywhere(small, { smaller: false, seats: false });
    expect(Object.keys(chosen()!)).toEqual([ab]);
    pocketsMade({ [ab]: null });
    expect(saidLines()).toEqual(['Magnets in 1 joint: 5 × 2 mm.', 'Part 2 and Part 3: The face is too small.', '1 joint keeps its own taper.']);
    // And what it has instead, as soon as that is known.
    useModel.setState((s) => ({ joined: { ...s.joined!, joints: [{ between: ['0.2', '0.3'], pegs: 1, why: null, at: [0, 0, 0], loose: [] }] } }));
    expect(saidLines()![1]).toBe('Part 2 and Part 3: The face is too small. So this joint has a glued peg instead.');
  });
  it('a joint that has no room after all, once the pockets are made, is told as that, and nothing is told any more after another choice', async () => {
    figure({ [ab]: { hold: 'two', text: '' }, [bc]: { hold: 'two', text: '' } });
    await magnetsEverywhere(small, { smaller: true, seats: false });
    pocketsMade({ [ab]: null, [bc]: 'A hole is in the way.' });
    expect(saidLines()).toEqual(['Magnets in 1 joint: 5 × 2 mm.', 'Part 2 and Part 3: A hole is in the way.', '1 joint keeps its own taper.']);
    setPegJoint(bc, { mode: 'off' });
    pocketsMade({ [ab]: null });
    expect(saidLines()).toBeNull();
  });
  it('the same magnets chosen again are no step', () => {
    figure();
    chooseMagnet(ab, small);
    const { past } = useModel.getState();
    chooseMagnet(ab, small);
    expect(useModel.getState().past).toBe(past);
    chooseMagnet(ab, small, 'one');
    expect(useModel.getState().past).toHaveLength(2);
  });
  it('undoes the global gap separately from a three-hole choice', () => {
    figure();
    setPegJoint(ab, { mode: 'on', count: 3 });
    const before = useModel.getState().pegs;
    setPegs({ gapMm: 0.3 });
    setPegs({ gapMm: 0.3 });
    undoModel();
    expect(useModel.getState().pegs).toBe(before);
    redoModel();
    expect(useModel.getState().pegs).toMatchObject({ gapMm: 0.3, joints: { [ab]: { count: 3 } } });
  });
  it('taken back, all pegs are laid out as they were kept, also by a version from before', () => {
    figure();
    const old = { on: true, gapMm: 0.15, layout: 1 };
    useModel.setState({ pegs: old });
    chooseMagnet(ab, small);
    expect(useModel.getState().pegs.layout).toBe(PEG_LAYOUT);
    undoModel();
    expect(useModel.getState().pegs).toBe(old);
    redoModel();
    expect(chosen()).toEqual({ [ab]: { mode: 'magnet', magnet: small } });
    // Undo the room first, then the magnet and its layout upgrade.
    setPegs({ gapMm: 0.2 });
    undoModel();
    expect(useModel.getState().pegs).toMatchObject({ gapMm: 0.15, layout: PEG_LAYOUT, joints: { [ab]: { mode: 'magnet' } } });
    undoModel();
    expect(useModel.getState().pegs).toBe(old);
    expect(chosen()).toBeUndefined();
  });
  it('one connector for all joints, where magnets are one of them, takes those out too, as one step', () => {
    figure();
    const pegs = { on: true, gapMm: 0.15, layout: PEG_LAYOUT, joints: { [ab]: { mode: 'on' as const }, 'a|z': { mode: 'magnet' as const, magnet: small } } };
    for (const kind of ['peg', 'pin', 'none'] as const) {
      useModel.setState({ pegs, past: [], future: [] });
      setAllJoints(kind, true);
      expect(chosen()?.['a|z']).toBeUndefined();
      expect(useModel.getState().pegs.on).toBe(kind !== 'none');
      expect(useModel.getState().past).toHaveLength(1);
      undoModel();
      expect(useModel.getState().pegs).toBe(pegs);
      redoModel();
      expect(chosen()?.['a|z']).toBeUndefined();
    }
  });
  it('one connector for all joints is a step, also when the room was changed since, and leaves joints with magnets (CX-57)', () => {
    figure();
    useModel.setState({ pegs: { on: true, gapMm: 0.15, layout: PEG_LAYOUT, joints: { [ab]: { mode: 'off' }, 'a|z': { mode: 'magnet', magnet: small } } } });
    setAllJoints('pin');
    expect(useModel.getState().pegs).toMatchObject({ on: true, all: 'pin', joints: { 'a|z': { mode: 'magnet' } } });
    expect(chosen()![ab]).toBeUndefined();
    setPegs({ gapMm: 0.2 });
    undoModel();
    expect(useModel.getState().pegs).toMatchObject({ gapMm: 0.15, all: 'pin' });
    undoModel();
    expect(useModel.getState().pegs).toMatchObject({ gapMm: 0.15, joints: { [ab]: { mode: 'off' } } });
    expect(useModel.getState().pegs.all).toBeUndefined();
    redoModel();
    expect(useModel.getState().pegs).toMatchObject({ all: 'pin' });
    // Filament for all, and back.
    setAllJoints('filament');
    expect(useModel.getState().pegs).toMatchObject({ on: true, all: 'filament' });
    undoModel();
    expect(useModel.getState().pegs.all).toBe('pin');
    redoModel();
    expect(useModel.getState().pegs.all).toBe('filament');
    undoModel();
    setAllJoints('none');
    expect(useModel.getState().pegs).toMatchObject({ on: false, all: 'pin' });
    undoModel();
    expect(useModel.getState().pegs).toMatchObject({ on: true, all: 'pin' });
  });
  it('stay in the joint when one of its parts is made smooth or cut again, there and back', async () => {
    const { now } = figure(), part = (key: string) => ({ key, volumeMm3: 1000, min: [0, 0, 0], max: [9, 9, 9], picture: {} });
    workerForTest({
      keptOn: async () => null,
      smooth: async (key: string) => ({ part: part(`${key}.1`), addedMm3: 1 }), cut: async (key: string) => ({ parts: [part(`${key}.1`), part(`${key}.2`)].map((p, i) => ({ ...p, side: i ? 1 : -1 })), places: [], at: null, movedMm: 0 }),
      forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined, noLighten: async () => undefined, noCheck: async () => undefined,
    } as never);
    const magnet = { mode: 'magnet', magnet: small };
    chooseMagnet(bc, small);
    const before = useModel.getState().pegs;
    useModel.setState({ selected: '0.2', spots: [{ triangle: 1, radiusMm: 2 }] as never });
    await smoothModel(true);
    expect(useModel.getState().now.parts.map((p) => p.key)).toEqual(['0.1', '0.2.1', '0.3', '0.4']);
    expect(chosen()).toEqual({ [bc]: magnet, [jointKey('0.2.1', '0.3')]: magnet });
    useModel.setState({ selected: '0.2.1', plane: { normal: [0, 0, 1], point: [0, 0, 0] }, places: [{ id: 0, centre: [0, 0, 0], areaMm2: 9, reachMm: 3 }] as never, kept: [] });
    await cutModel();
    expect(chosen()).toMatchObject({ [jointKey('0.2.1.1', '0.3')]: magnet, [jointKey('0.2.1.2', '0.3')]: magnet });
    const cut = useModel.getState();
    for (let i = 0; i < 2; i++) undoModel();
    // The parts and what is chosen for them are the very same again.
    expect(useModel.getState().pegs).toBe(before);
    expect(useModel.getState().now).toBe(now);
    undoModel();
    expect(chosen()).toBeUndefined();
    for (let i = 0; i < 3; i++) redoModel();
    expect(useModel.getState().pegs).toEqual(cut.pegs);
    expect(useModel.getState().now).toBe(cut.now);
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
