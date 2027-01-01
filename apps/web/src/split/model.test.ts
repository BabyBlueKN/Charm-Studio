import { useSplitPrinter } from './plates';
import { BARE, HELD, ROUND, STAYS, WAITS } from './recipe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../state/app', () => ({ toast }));
// A stage callback goes to the worker as it is here.
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { cutFindings, waysApart, pegWayOf, inksFrom, HEIGHT_FIRST, sayHeight, lyingJoint, cutModel, cutPlan, undoModel, redoModel, markFindings, movedWords, dropPlan, joinColours, leaveColour, planDrawn, planJoin, joinKnown, setPlanGaps, planParts, plannedWays, planWhy, resizeModel, selectPart, showFault, setProps, splitOff, stopStep, togglePlace, triedNow, tryParts, useModel, setPlanItem, workerForTest, type ModelPart, type PlanItem } from './model';
import { ownOf, setOwn, splitSubject } from '../printing/ownPrint';
import { leaveOut, leftOutOf } from '../printing/printedAlready';
import { piecesOf, putPiece } from '../printing/purgePlaces';
import { seamHint, seamOf, seamOptions, type ShellSeam } from './shellSeam';
import type { ObjectCutData, PartData, PartsFault } from './worker';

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
    forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined,
    prepare: async () => undefined,
  } as never);
  return asked;
}

it('keeps a clean cut quiet and shows the worst three cut findings at their parts', () => {
  const at = { part: 0, look: [0, 0, 1] as [number, number, number], centre: [1, 2, 3] as [number, number, number], face: { positions: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), indices: Uint32Array.of(0, 1, 2) } };
  const cutCheck: NonNullable<PartData['cutCheck']> = { keys: ['a', 'b'], groups: [0, 1], smoothed: false, fallbacks: [], max: { ...at, mm: 0.3 }, p95: null, off: null, patches: [], missingMm2: 0, missing: null, slivers: [], holes: [], scraps: [] };
  const parts = cutCheck.keys.map((key, i): ModelPart => ({ ...data(key), number: i, cutCheck, way: [0, 0, 0], shape: data(key).picture }));
  const state = { names: { a: 'Face', b: 'Hair' }, now: { parts, cuts: [] } };
  expect(cutFindings(state)).toEqual([]);
  // One far place, short stretches, and how the cut was made are nothing anybody can act on.
  cutCheck.max!.mm = 3;
  cutCheck.p95 = { ...at, mm: 0.4 };
  cutCheck.off = { ...at, mm: 3, lengthMm: 1 };
  cutCheck.fallbacks.push('The edge kept its steps.');
  expect(cutFindings(state)).toEqual([]);
  cutCheck.holes.push({ ...at, aroundMm: 1.2 });
  expect(cutFindings(state)).toMatchObject([{ message: 'The joint broke a small hole through the skin here.', part: 'a', place: { centre: at.centre } }]);
  cutCheck.holes.length = 0;
  cutCheck.scraps.push({ ...at, aroundMm: 1 });
  expect(cutFindings(state)).toMatchObject([{ message: 'A scrap of skin is stuck on the cut face here.', part: 'a' }]);
  cutCheck.scraps.length = 0;
  cutCheck.p95.mm = 0.8;
  expect(cutFindings(state).map((f) => f.message)).toEqual(['The cut strayed 0.8 mm from the line in several places on Face.']);
  cutCheck.off.lengthMm = 4;
  cutCheck.patches.push({ ...at, from: 1, to: 0, widthMm: 1, mm2: 12 });
  cutCheck.missingMm2 = 5;
  cutCheck.missing = at;
  const faults = cutFindings(state, 2);
  expect(faults.map((f) => f.place.id)).toEqual([2, 3, 4]);
  expect(faults[0]?.message).toBe('The cut strayed 3 mm from the line, over 4 mm of the seam on Face.');
  expect(faults[1]).toMatchObject({ message: 'A bit of Hair stayed on Face, 12 mm².', part: 'a', place: { centre: at.centre } });
  expect(faults[2]?.message).toContain('5 mm²');
});

it('says how far a step moved the surface, from a hundredth of a mm on', () => {
  expect(movedWords(0.96)).toBe(', and the surface moved by up to 0.96 mm there');
  expect(movedWords(0.004)).toBe('');
  expect(movedWords(0)).toBe('');
});

describe('a split by color, as reviewed, when a color cannot be cut out', () => {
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

  it('names a joined part that fails by all its colors, as the list showed them', async () => {
    const asked = worker([0]);
    joinColours([1, 3]);
    await splitOff();
    expect(useModel.getState().problem).toBeNull();
    expect(asked).toEqual([['red+black', 'green', 'eyes']]);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('The joined part (red and black) could not be cut out, so it stays with the rest: It is too thin.'), 'warning', undefined);
    expect(useModel.getState().now.parts).toHaveLength(3);
  });

  it('gives nothing that was chosen for the parts of an undone cut to those of another one, but Redo has it again', async () => {
    const store = splitSubject(useModel.getState().id), keys = () => useModel.getState().now.parts.map((p) => p.key), kept = { all: { wall_loops: '3' }, parts: { '0': { top_shell_layers: '6' }, '0.1': { wall_loops: '5', print_turn: '2' }, '0.2': { fill_range: '2-8:60%' } } };
    worker([]);
    await splitOff();
    expect(keys()).toEqual(expect.arrayContaining(['0.1', '0.2']));
    setOwn(store, kept);
    leaveOut(store, { done: ['0.2'] }, store);
    putPiece(store, '0.1', [4, 5]);
    undoModel();
    redoModel();
    expect([ownOf(store), leftOutOf(store).done, piecesOf(store)]).toEqual([kept, ['0.2'], { '0.1': [4, 5] }]);
    undoModel();
    useModel.setState({ selected: '0', choice: { groups, picks: [], part: '0' } as never });
    joinColours([1, 3]);
    await splitOff();
    expect(keys()).toEqual(expect.arrayContaining(['0.1', '0.2']));
    expect([ownOf(store), leftOutOf(store).done, piecesOf(store)]).toEqual([{ all: { wall_loops: '3' }, parts: { '0': { top_shell_layers: '6' } } }, [], {}]);
    setOwn(store, { all: {}, parts: {} });
  });

  it('names a color that fails after another was left on the body, and the eyes as that', async () => {
    const asked = worker([0, 2]);
    leaveColour(1, true);
    await splitOff();
    expect(asked).toEqual([['green', 'black', 'eyes']]);
    const said = toast.mock.calls.at(-1)![0] as string;
    expect(said).toContain('The green part could not be cut out');
    expect(said).toContain('The part of small things of several colors could not be cut out');
    expect(said).not.toContain('One color');
  });
});

describe('where the seam of a shell lies (CX-42)', () => {
  type Line = [number, number, number][];
  const flat = { normal: [0, 0, -1] as [number, number, number], point: [0, 0, 0] as [number, number, number] }, widest: Line = [[1, 0, 0]], groove: Line = [[2, 0, 0]];
  const item = { name: 'Shell', kind: 'colour', chosen: true, on: true, connector: 'auto', object: 'shell', plane: flat, seam: 'edge', edge: { loop: groove, way: [0, 0, 1], offMm: 1, flat, rim: true, shell: true }, widest: { loop: widest, way: [0, 0, 1], offMm: 0, object: 'shell on the rim', marksMm2: [264, 88], bodyColours: [3, 4] }, why: 'natural', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, rgb: [0, 0, 0], suggested: 'peg' } as unknown as PlanItem;
  const head = { ...item, name: 'Head', object: 'head', widest: undefined } as PlanItem;
  const now = () => useModel.getState();
  /** A plan of that shell and a head, with a worker that refuses these lines; what was drawn and tried is kept. */
  function open(refused: Line[] = [], jobs = {}) {
    const tried: string[] = [], drawn: string[][] = [], two = (key: string) => [data(`${key}.1`), data(`${key}.2`)].map((p, i) => ({ ...p, side: i ? 1 : -1 }));
    workerForTest({
      planShow: async (_: string, objects: string[]) => { drawn.push(objects); return {}; },
      locate: async (_: string, keys: string[]) => keys.at(-1)!,
      loopCut: async (key: string, points: Line) => {
        tried.push(points === widest ? 'rim' : 'groove');
        if (refused.includes(points)) throw new Error('The cut cannot follow this loop.');
        return { parts: two(key), places: [], at: null, movedMm: 0, piece: `${key}.2`, plane: flat, down: [0, 0, -1], floorMm2: 100, depthMm: 5, seamOffMm: 0 };
      },
      bandCut: async (key: string) => { tried.push('band'); return { parts: two(key), places: [], at: null, movedMm: 0, piece: `${key}.2`, plane: flat, down: [0, 0, -1], floorMm2: 0, depthMm: 0, seamOffMm: 0 }; },
      limbPlace: async () => ({ at: { centre: [0, 0, 0], areaMm2: 1, reachMm: 1 }, of: 1 }),
      cut: async (key: string) => { tried.push('flat'); return { parts: two(key), places: [], at: null, movedMm: 0 }; },
      rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }),
      forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined,
      prepare: async () => undefined,
      pegs: () => new Promise(() => undefined),
      noPegs: async () => undefined,
      ...jobs,
    } as never);
    const whole: ModelPart = { key: '0', shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 };
    useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, choice: null, names: {}, hidden: [], now: { parts: [whole], cuts: [] }, past: [], future: [], selected: '0', plan: { part: '0', items: [item, { ...head, on: false }], shown: {}, edit: null, straight: false, smoothed: 0, after: null, most: 8, plate: { widthMm: 256, depthMm: 256, heightMm: 256 }, pegs: false } as never });
    return { tried, drawn };
  }
  /** Cuts that plan with the seam chosen: what was tried, the line the kept cut has, and what was said. */
  async function cut(seam: ShellSeam | null, refused: Line[] = []) {
    const { tried } = open(refused);
    if (seam) setPlanItem(0, { shellSeam: seam });
    await cutPlan();
    const steps = now().now.cuts as unknown as { loop?: { points: unknown } }[];
    return { tried, points: steps[0]?.loop?.points, said: toast.mock.calls.at(-1)![0] as string };
  }
  beforeEach(() => { vi.stubGlobal('window', globalThis); vi.useFakeTimers(); toast.mockClear(); });
  afterEach(() => { useModel.setState({ plan: null }); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it.each([
    ['keeps the other line of the plan when the seam lies better along it', { mm: 2.5, lengthMm: 11 }, { mm: 1, lengthMm: 2 }, 2, 'back'],
    ['keeps the one that strays less far, though a little longer', { mm: 1.14, lengthMm: 4.3 }, { mm: 0.48, lengthMm: 5.2 }, 2, 'back'],
    ['goes back to the planned line when that is no better', { mm: 2.5, lengthMm: 11 }, { mm: 3, lengthMm: 14 }, 3, 'planned'],
    ['goes back to the planned line when the other cannot be cut', { mm: 2.5, lengthMm: 11 }, null, 3, 'planned'],
    ['goes back to the planned line when the other could not be measured', { mm: 2, lengthMm: 10 }, 'unmeasured', 3, 'planned'],
    ['cuts once when the seam strays over a short stretch only, as the check tells it', { mm: 2.5, lengthMm: 2.9 }, null, 1, 'planned'],
    ['cuts once when the first could not be measured: there is nothing to hold another against', 'unmeasured', { mm: 1, lengthMm: 2 }, 1, 'planned'],
    ['cuts along the other line when the planned one cannot be cut', null, { mm: 1, lengthMm: 2 }, 2, 'back'],
  ] as const)('%s', async (_, first, second, times, kept) => {
    const back: Line = [[2.5, 0, 0]], lines: Line[] = [], shells: unknown[] = [], off = (at: { mm: number; lengthMm: number }) => ({ off: { ...at, part: 0, centre: [0, 0, 0], look: [0, 0, 1], face: { positions: new Float32Array(9), indices: Uint32Array.of(0, 1, 2) } }, max: null, p95: null, patches: [], missingMm2: 0, missing: null, slivers: [], smoothed: false, fallbacks: [], keys: ['0.1', '0.2'], groups: [-1, 1] });
    open([], {
      loopCut: async (key: string, points: Line, ...[, , , , , own]: unknown[]) => {
        lines.push(points);
        shells.push(own);
        const said = points === back ? second : first;
        if (!said) throw new Error('The cut cannot follow this loop.');
        return { parts: [data(`${key}.1`), data(`${key}.2`)].map((p, i) => ({ ...p, side: i ? 1 : -1, ...(said !== 'unmeasured' && { cutCheck: off(said) }) })), seams: { even: false, fixedMm2: points === back ? 0 : 0.6 }, places: [], at: null, movedMm: 0, piece: `${key}.2`, plane: flat, down: [0, 0, -1], floorMm2: 100, depthMm: 5, seamOffMm: 0 };
      },
    });
    const { plan } = now();
    useModel.setState({ plan: { ...plan!, items: [{ ...item, edge: { ...item.edge!, others: [back] } }, plan!.items[1]!] } });
    await cutPlan();
    expect(lines).toEqual([groove, back, groove].slice(0, times));
    // Each of them as the line of a shell, whose rim is left thicker, and kept so.
    expect(shells).toEqual(lines.map(() => true));
    expect((now().now.cuts[0] as unknown as { loop: { shell?: boolean } }).loop.shell).toBe(true);
    const { cuts, parts } = now().now as unknown as { cuts: { loop?: { points: Line } }[]; parts: unknown[] };
    expect(cuts.map((c) => c.loop?.points)).toEqual([kept === 'back' ? back : groove]);
    expect(parts).toHaveLength(2);
    // Only what was done to the seam of the cut that was kept is told.
    expect((toast.mock.calls.at(-1)![0] as string).includes('Color fixed along the seam.')).toBe(kept === 'planned');
  });

  function plannedCheck(checkParts: () => Promise<PartsFault[]>) {
    const noCheck = vi.fn(async () => undefined);
    open([], { checkParts, noCheck, links: async () => [], pegs: async () => ({ parts: [], shapes: [], built: [], holes: [], magnets: [], discs: [], joints: [] }) });
    const health = { ready: true, bodies: 1, issues: [] };
    useModel.setState({ health, now: { ...now().now, health }, pegs: { ...now().pegs, on: true } });
    return noCheck;
  }

  it('checks the two pieces of a plan without locking the model or marking it', async () => {
    const faults = [{ kind: 'stuck', part: '0.1', place: { id: 0 } }] as PartsFault[];
    const checkParts = vi.fn(async () => faults);
    plannedCheck(checkParts);
    await cutPlan();
    expect(now().now.parts).toHaveLength(2);
    const messages = toast.mock.calls.length;
    expect(checkParts).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(checkParts).toHaveBeenCalledTimes(1);
    expect(checkParts).toHaveBeenCalledWith(expect.any(Array), true);
    expect(now()).toMatchObject({ busy: null, marking: null, places: null, tried: { faults } });
    expect(toast).toHaveBeenCalledTimes(messages);
    markFindings();
    expect(now().marking).toBe('parts');
    undoModel();
    expect(triedNow(now())).toBeNull();
    redoModel();
    expect(triedNow(now())).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(triedNow(now())?.faults).toBe(faults);
    expect(now().marking).toBeNull();
    useModel.setState({ plane: flat, places: [{ id: 0 }] as PartsFault['place'][] });
    await cutModel();
    expect(now().now.parts).toHaveLength(3);
    expect(triedNow(now())).toBeNull();
    undoModel();
    await vi.advanceTimersByTimeAsync(500);
    expect(triedNow(now())?.faults).toBe(faults);
    expect(checkParts).toHaveBeenCalledTimes(1);
  });

  it('goes on while a part is chosen, and ignores a late answer after undo, even on return', async () => {
    let finish!: (faults: PartsFault[]) => void;
    const checkParts = vi.fn(() => new Promise<PartsFault[]>((resolve) => { finish = resolve; })), stopped = plannedCheck(checkParts);
    await cutPlan();
    await vi.advanceTimersByTimeAsync(500);
    expect(now().busy).toBeNull();
    selectPart(now().now.parts.find((p) => p.key !== now().selected)!.key);
    expect(stopped).not.toHaveBeenCalled();
    undoModel();
    redoModel();
    expect(stopped).toHaveBeenCalledTimes(1);
    finish([]);
    await vi.advanceTimersByTimeAsync(500);
    expect(now()).toMatchObject({ tried: null, problem: null, busy: null });
  });

  it('waits for another step, then starts again and uses only the new answer', async () => {
    const answers: ((faults: PartsFault[] | null) => void)[] = [], faults = [{ kind: 'stuck', part: '0.1', place: { id: 0 } }] as PartsFault[];
    const checkParts = vi.fn(() => new Promise<PartsFault[]>((resolve) => { answers.push(resolve as never); })), stopped = plannedCheck(checkParts);
    await cutPlan();
    await vi.advanceTimersByTimeAsync(500);
    useModel.setState({ busy: 'Writing the file…' });
    expect(stopped).toHaveBeenCalledTimes(1);
    answers[0]!([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(now().tried).toBeNull();
    useModel.setState({ busy: null });
    expect(checkParts).toHaveBeenCalledTimes(2);
    answers[1]!(faults);
    await vi.advanceTimersByTimeAsync(0);
    expect(triedNow(now())?.faults).toBe(faults);
    expect(now()).toMatchObject({ problem: null, busy: null });
  });

  it('does not check a single cut by hand', async () => {
    const checkParts = vi.fn(async () => []);
    plannedCheck(checkParts);
    useModel.setState({ plan: null, plane: flat, places: [{ id: 0 }] as PartsFault['place'][] });
    await cutModel();
    expect(now().now.parts).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(500);
    expect(checkParts).not.toHaveBeenCalled();
  });

  it('stays quiet when the worker refuses the automatic check', async () => {
    const checkParts = vi.fn(async () => { throw new Error('Refused'); });
    plannedCheck(checkParts);
    await cutPlan();
    await vi.advanceTimersByTimeAsync(500);
    expect(checkParts).toHaveBeenCalledTimes(1);
    expect(now()).toMatchObject({ busy: null, problem: null, tried: null });
  });

  it('does not start after leaving before the pegs arrive', async () => {
    const checkParts = vi.fn(async () => []);
    plannedCheck(checkParts);
    await cutPlan();
    const split = now().now;
    undoModel();
    useModel.setState({ phase: 'opening' });
    useModel.setState({ phase: 'open', now: { ...split } });
    await vi.advanceTimersByTimeAsync(500);
    expect(now().joined?.now).toBe(now().now);
    expect(checkParts).not.toHaveBeenCalled();
  });

  it('lies in the groove unless chosen otherwise, and says what each of the two means', () => {
    expect([seamOf(item), seamOf({ ...item, shellSeam: 'rim' }), seamOf(head), seamOptions(head)]).toEqual(['groove', 'rim', null, []]);
    expect(seamOptions(item).map((o) => [o.seam, o.name, seamHint(o)])).toEqual([
      ['groove', 'Seam in the groove (hardest to see)', 'Support touches about 2.6 cm² that shows. The body has 3 main colors.'],
      ['rim', 'Seam on the rim (fewest support marks)', 'Support touches about 0.9 cm² that shows. The body has 4 main colors.'],
    ]);
    // Colours are only spoken of where they differ.
    expect(seamOptions({ ...item, widest: { ...item.widest!, bodyColours: [3, 3] } }).map((o) => seamHint(o))[1]).toBe('Support touches about 0.9 cm² that shows.');
    expect(seamHint({ seam: 'rim', name: '', marksMm2: 3, bodyColours: 0 })).toBe('Support hardly touches what shows.');
    // The reason beside the part says where the seam lies now, and what is done when it cannot be cut there.
    expect(planWhy(item)).toBe(planWhy(head));
    expect(planWhy(item)).toMatch(/the seam in the groove where it meets the body;.+Cut flat instead if it does not come free there$/);
    expect(planWhy({ ...item, shellSeam: 'rim' })).toMatch(/the seam where the rim is widest;.+Cut in the groove instead if it does not come free there, or else flat$/);
  });
  it('offers the band round it as a ring of its own, not ticked, and cuts it off the shell (CX-64)', async () => {
    const ring: Line = Array.from({ length: 8 }, (_, i) => [Math.cos(i), Math.sin(i), 0]), band = { ...head, name: 'Shell rim', object: 'rim', why: 'band', chosen: false, on: false, suggested: 'seat', band: { loop: ring, way: [0, 0, 1], round: 'shell' } } as PlanItem;
    const { tried } = open(), on = () => now().plan!.items.map((i) => i.on);
    useModel.setState({ plan: { ...now().plan!, items: [item, { ...head, on: false }, band] } });
    expect(planWhy(band)).toMatch(/^A band of another color round it/);
    // It comes off the shell: ticked, the shell is taken too; the shell left on, it goes as well.
    setPlanItem(0, { on: false }); setPlanItem(2, { on: true });
    expect(on()).toEqual([true, false, true]);
    setPlanItem(0, { on: false });
    expect(on()).toEqual([false, false, false]);
    setPlanItem(2, { on: true });
    await cutPlan();
    expect(tried).toEqual(['groove', 'band']);
    const steps = now().now.cuts as unknown as { part: string; band?: { points: Line; way: number[] } }[];
    expect(steps.at(-1)).toMatchObject({ part: '0.2', band: { points: ring, way: [0, 0, 1] } });
    // The shell keeps its name and the ring gets its own; the ring gets no pegs.
    const names = now().names, last = now().now.parts.map((p) => p.key);
    expect([names['0.2.1'], names['0.2.2']]).toEqual(['Shell', 'Shell rim']);
    expect(last.filter((k) => k !== '0.2.2').every((k) => (now().pegs.joints ?? {})[[k, '0.2.2'].sort().join('|')]?.mode === 'off')).toBe(true);
  });
  it.each([false, true])('cuts all that was planned within the most parts, also where small pieces come loose beside the cuts (CX-68); a number set on the plan counts instead (%s)', async (set) => {
    open();
    const sized = (key: string, volumeMm3: number, chosen: boolean) => ({ ...data(key), volumeMm3, chosen });
    workerForTest({
      planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys.reduce((a, b) => (now().now.parts.find((p) => p.key === b)!.volumeMm3 > now().now.parts.find((p) => p.key === a)!.volumeMm3 ? b : a)),
      joints: async () => ({ joints: [], on: [], things: { small: [], mm2: [] } }), isAll: async () => false, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
      cutOut: async (key: string) => ({ parts: [sized(`${key}.1`, 50, true), sized(`${key}.2`, 3000, false), sized(`${key}.3`, 9, false)], blocked: false }),
    } as never);
    const one = (name: string): PlanItem => ({ ...head, name, object: name, plane: undefined, edge: undefined }) as PlanItem;
    useModel.setState({ plan: { ...now().plan!, most: 4, items: ['Arms', 'Face', 'Hair', 'Hat'].map(one), ...(set && { levels: { least: 3, most: 9, off: 0 } }) } });
    await cutPlan();
    if (set) return expect(Object.values(now().names).sort()).toEqual(['Arms', 'Body', 'Face', 'Hair', 'Hat']);
    // Three and the body are four; the three loose ones take no place, and the fourth that was planned is one too many.
    expect(Object.values(now().names).sort()).toEqual(['Arms', 'Body', 'Face', 'Hair']);
    expect(now().now.parts).toHaveLength(7);
    expect(toast.mock.calls.at(-1)![0]).toContain('Hat');
  });
  it('cuts the last thing off a piece of which nothing else is left, and goes on', async () => {
    open();
    const sized = (key: string, volumeMm3: number, chosen: boolean) => ({ ...data(key), volumeMm3, chosen });
    workerForTest({
      planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys[0]!, isAll: async () => false, home: async () => null, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
      cutOut: async (key: string) => ({ parts: [sized(`${key}.1`, 50, true)], blocked: false }),
    } as never);
    useModel.setState({ plan: { ...now().plan!, items: [{ ...head, name: 'Hair', object: 'Hair', plane: undefined, edge: undefined } as PlanItem] } });
    await cutPlan();
    expect(now().now.parts.map((p) => p.key)).toEqual(['0.1']);
    expect(now().now.parts[0]!.way).toEqual([0, 0, 0]);
    expect(now().names).toEqual({ '0.1': 'Hair' });
  });
  it('a part of a plan that would be locked in waits until the others are off, and is cut then', async () => {
    open();
    const asked: string[] = [], sized = (key: string, volumeMm3: number, chosen: boolean) => ({ ...data(key), volumeMm3, chosen });
    workerForTest({
      planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys.at(-1)!, isAll: async () => false, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
      cutOut: async (key: string, object: string, ...more: unknown[]) => {
        const [mayWait, , whole] = more.slice(6), free = asked.includes('Hair true');
        asked.push(`${object} ${mayWait ? 'waits' : String(whole)}`);
        // Each is held by the other. Cut all the same while the hair is on, the face would be locked in.
        if (mayWait && !free) throw new Error(HELD);
        if (object === 'Face' && whole === 'apart' && !free) throw new Error(ROUND);
        return { parts: [sized(`${key}.1`, 50, true), sized(`${key}.2`, 3000, false)], blocked: false };
      },
    } as never);
    useModel.setState({ plan: { ...now().plan!, items: ['Face', 'Hair'].map((name) => ({ ...head, name, object: name, connector: 'auto', plane: undefined, edge: undefined }) as PlanItem) } });
    await cutPlan();
    // All three ways are tried for the face first, then the hair comes off, and then the face is cut as well as can be.
    expect(asked).toEqual(['Face waits', 'Hair waits', 'Face apart', 'Face apart', 'Face apart', 'Hair true', 'Face true']);
    expect(Object.values(now().names).sort()).toEqual(['Body', 'Face', 'Hair']);
  });
  it('leaves a part of a plan on, and says so, when every way of cutting it off would leave a bare place', async () => {
    open();
    const asked: unknown[][] = [], plan = now().plan!;
    workerForTest({
      planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys[0]!, isAll: async () => false, home: async () => null, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
      cutOut: async (...given: unknown[]) => { asked.push(given); throw new Error(BARE); },
    } as never);
    useModel.setState({ plan: { ...now().plan!, items: [{ ...head, name: 'Hair band', object: 'Hair band', connector: 'auto', plane: undefined, edge: undefined } as PlanItem] } });
    await cutPlan();
    // Each way is tried, and the worker is told that it is a part of a plan.
    expect(asked).toHaveLength(3);
    expect(asked.map((a) => a[10])).toEqual([true, true, true]);
    expect(now().now.parts).toHaveLength(1);
    expect(toast.mock.calls.at(-1)![0]).toContain('Left on, as cutting it off would leave a bare or torn place on the figure: Hair band.');
    // With a pin chosen by hand it is cut as asked.
    asked.length = 0;
    useModel.setState({ plan: { ...plan, items: [{ ...head, name: 'Hair band', object: 'Hair band', connector: 'pin', plane: undefined, edge: undefined } as PlanItem] } });
    await cutPlan();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.some((a) => a[10] === true)).toBe(false);
  });
  it('reports the same fill warning once per plan', async () => {
    open([], {
      isAll: async () => false,
      cutOut: async (key: string) => ({
        parts: [{ ...data(`${key}.1`), chosen: true }, { ...data(`${key}.2`), chosen: false }],
        failed: 'The wall is thin.',
      }),
    });
    useModel.setState({ plan: { ...now().plan!, items: ['Top', 'Base'].map((name) => ({ ...head, id: name, name, object: name, plane: undefined, edge: undefined }) as PlanItem) } });
    await cutPlan();
    expect(now().now.parts).toHaveLength(3);
    expect(toast.mock.calls.flatMap(([text]) => String(text).match(/The wall is thin/g) ?? [])).toHaveLength(1);
  });
  it('omits a failed flat attempt from the list of finished cuts', async () => {
    open([groove], { limbPlace: async () => null });
    await cutPlan();
    const message = toast.mock.calls.at(-1)![0];
    expect(message).toContain('Could not cut');
    expect(message).not.toContain('Cut flat');
  });
  it('asks no try twice that was refused while nothing else came off', async () => {
    open();
    const asked: unknown[][] = [];
    workerForTest({
      planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys[0]!, isAll: async () => false, home: async () => null, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
      // As the worker does: refused for good only when nothing is left to wait for.
      cutOut: async (...given: unknown[]) => { asked.push(given); throw new Error(given[8] ? HELD : BARE); },
    } as never);
    const item = (name: string): PlanItem => ({ ...head, id: name, name, object: name, connector: 'auto', plane: undefined, edge: undefined }) as PlanItem;
    useModel.setState({ plan: { ...now().plan!, items: [item('Hair'), item('Collar')] } });
    await cutPlan();
    const tries = asked.map((a) => JSON.stringify([a[1], (a[4] as { kind: string } | null)?.kind ?? null, a[8] ?? false]));
    expect(tries.length).toBeGreaterThan(3);
    expect(new Set(tries).size).toBe(tries.length);
    expect(toast.mock.calls.at(-1)![0]).toContain('Hair');
    expect(toast.mock.calls.at(-1)![0]).toContain('Collar');
  });
  it('names a part whose seam left a patch on the wrong part', async () => {
    open();
    const sized = (key: string, volumeMm3: number, chosen: boolean) => ({ ...data(key), volumeMm3, chosen });
    workerForTest({
      planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys[0]!, isAll: async () => false, home: async () => null, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
      cutOut: async (key: string) => ({ parts: [{ ...sized(`${key}.1`, 50, true), clean: { filled: false, connectors: [], why: null, supportMm3: null, torn: true } }, sized(`${key}.2`, 3000, false)], blocked: false }),
    } as never);
    useModel.setState({ plan: { ...now().plan!, items: [{ ...head, name: 'Hair', object: 'Hair', plane: undefined, edge: undefined } as PlanItem] } });
    await cutPlan();
    expect(toast.mock.calls.at(-1)![0]).toContain('Look at the seam of Hair: a patch there ended on the wrong part.');
    expect(toast.mock.calls.at(-1)![1]).toBe('warning');
  });
  it('cuts a sleeve off the body also when the bare arm on it came off before, and leaves the arm its name (CX-68)', async () => {
    open();
    const cutOff: string[] = [], sized = (key: string, volumeMm3: number, chosen: boolean) => ({ ...data(key), volumeMm3, chosen });
    workerForTest({
      // The arm, in many small triangles, looks like all of the sleeve; most of the skin of the sleeve is on the body.
      planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys[0]!, isAll: async (object: string, key: string) => object === 'Sleeve' && key === '0.1', home: async () => '0.2',
      rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
      cutOut: async (key: string) => { cutOff.push(key); return { parts: [sized(`${key}.1`, 50, true), sized(`${key}.2`, 3000, false)], blocked: false }; },
    } as never);
    const one = (name: string): PlanItem => ({ ...head, name, object: name, plane: undefined, edge: undefined }) as PlanItem;
    useModel.setState({ plan: { ...now().plan!, items: ['Arm', 'Sleeve'].map(one) } });
    await cutPlan();
    expect(cutOff).toEqual(['0', '0.2']);
    expect(now().names).toEqual({ '0.1': 'Arm', '0.2.1': 'Sleeve', '0.2.2': 'Body' });
  });
  it('names the connector that Automatic gives: a taper to an eye, a peg to a natural part (CX-68)', () => {
    const item = { ...head, connector: 'auto', plane: undefined, edge: undefined, kind: 'colour' } as PlanItem;
    expect(planJoin({ ...item, suggested: 'seat' })).toBe('taper');
    expect(planJoin({ ...item, suggested: 'plug' })).toBe('peg');
    expect(planJoin({ ...item, suggested: 'plug', connector: 'taper' })).toBe('taper');
    // What Automatic gives a natural part is known once it is cut.
    expect([joinKnown({ ...item, suggested: 'seat' }), joinKnown({ ...item, suggested: 'plug' }), joinKnown({ ...item, suggested: 'plug', connector: 'taper' })]).toEqual([true, false, true]);
  });
  it('gives pegs to parts that got no connector with their cut, but not where none was chosen or each has its own (CX-68)', async () => {
    const asked: { kind: string; gapMm: number; plug?: unknown }[] = [];
    const pegsAfter = async (connectors: unknown[], connector: PlanItem['connector'] = 'auto', more: Partial<PlanItem> = {}): Promise<boolean> => {
      open();
      const sized = (key: string, volumeMm3: number, chosen: boolean) => ({ ...data(key), volumeMm3, chosen, ...(chosen && { clean: { filled: true, connectors, why: connectors.length ? null : 'no-room', supportMm3: null } }) });
      workerForTest({
        planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys.at(-1)!, isAll: async () => false, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
        cutOut: async (key: string, _: string, __: null, ___: undefined, clean: typeof asked[number]) => (asked.push(clean), { parts: [sized(`${key}.1`, 50, true), sized(`${key}.2`, 3000, false)], blocked: false }),
      } as never);
      useModel.setState({ pegs: { on: false, gapMm: 0.15 }, plan: { ...now().plan!, items: [{ ...head, name: 'Hair', object: 'Hair', connector, plane: undefined, edge: undefined, ...more } as PlanItem] } });
      await cutPlan();
      expect(Object.values(now().names)).toContain('Hair');
      return now().pegs.on;
    };
    expect([await pegsAfter([]), await pegsAfter([{ kind: 'bars' }]), await pegsAfter([], 'none')]).toEqual([true, false, false]);
    expect([await pegsAfter([], 'peg'), await pegsAfter([], 'taper')]).toEqual([true, false]);
    // Each is cut with the gap of its own kind, and a taper asked for is asked for as one, also behind an eye.
    const gaps = { gapMm: 0.18, taper: { gapMm: 0.25 } };
    asked.length = 0;
    for (const [connector, suggested] of [['auto', 'plug'], ['peg', 'plug'], ['taper', 'plug'], ['auto', 'seat'], ['taper', 'seat']] as const) await pegsAfter([{ kind: 'seat' }], connector, { suggested, tune: gaps });
    expect(asked.map((c) => [c.kind, c.gapMm])).toEqual([['auto', 0.18], ['peg', 0.18], ['plug', 0.25], ['auto', 0.25], ['plug', 0.25]]);
  });
  it('knows that a part still has its own peg after another was cut out of it', async () => {
    open();
    const sized = (key: string, volumeMm3: number, chosen: boolean, connectors: unknown[] = []) => ({ ...data(key), volumeMm3, chosen, ...(chosen && { clean: { filled: true, connectors, why: connectors.length ? null : 'no-room', supportMm3: null } }) });
    workerForTest({
      planShow: async () => ({}), locate: async (object: string) => (object === 'Hair' ? '0' : '0.1'), isAll: async () => false, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
      cutOut: async (key: string) => ({ parts: [sized(`${key}.1`, 50, true, key === '0' ? [{ kind: 'peg', placed: 1 }] : []), sized(`${key}.2`, 3000, false)], blocked: false }),
    } as never);
    useModel.setState({ plan: { ...now().plan!, items: ['Hair', 'Ribbon'].map((name) => ({ ...head, id: name, name, object: name, connector: 'auto', plane: undefined, edge: undefined }) as PlanItem) } });
    await cutPlan();
    expect(now().now.parts.map((p) => [p.key, p.sits])).toEqual([['0.1.1', undefined], ['0.1.2', { as: '0.1', from: '0' }], ['0.2', undefined]]);
  });
  it('leaves what came loose on the part it hung on, but as a part of its own where the two would hook behind the others', async () => {
    const run = async (locks: boolean): Promise<unknown> => {
      open();
      const asked: unknown[] = [], looked: string[][] = [], forgotten: string[][] = [];
      workerForTest({
        planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys.at(-1)!, isAll: async () => false, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async (keys: string[]) => { if (keys.length) forgotten.push(keys); }, prepare: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined,
        cutOut: async (key: string, ...rest: unknown[]) => { const { apart } = rest[3] as { apart?: true }; asked.push(apart); return { parts: [{ ...data(`${key}.1`), chosen: true, out: [0, 0, 1] }, { ...data(`${key}.2`), volumeMm3: 3000, chosen: false }, ...(apart ? [{ ...data(`${key}.3`), chosen: false }] : [])], blocked: false, ...(!apart && { joined: true }) }; },
        noPegs: async () => undefined, locked: async (list: { key: string }[]) => { looked.push(list.map((p) => p.key)); return locks; },
      } as never);
      useModel.setState({ plan: { ...now().plan!, items: [{ ...head, name: 'Neck', object: 'Neck', connector: 'auto', plane: undefined, edge: undefined } as PlanItem] } });
      await cutPlan();
      return { asked, looked, forgotten, parts: now().now.parts.length, kept: (now().now.cuts.at(-1) as { apart?: true }).apart };
    };
    expect(await run(false)).toEqual({ asked: [undefined], looked: [['0.1', '0.2']], forgotten: [], parts: 2, kept: undefined });
    expect(await run(true)).toEqual({ asked: [undefined, true], looked: [['0.1', '0.2']], forgotten: [], parts: 3, kept: true });
  });
  it('moves a part apart along the way it really comes off, where it catches along that of the cut', async () => {
    const run = async (aside?: [number, number, number]): Promise<readonly number[]> => {
      open();
      const clean = { filled: false, connectors: [], why: 'apart', supportMm3: null, way: [0, 0, 1], ...(aside && { aside }) };
      workerForTest({
        planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys.at(-1)!, isAll: async () => false, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, prepare: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined,
        cutOut: async (key: string) => ({ parts: [{ ...data(`${key}.1`), chosen: true, out: [0, 0, 1], clean }, { ...data(`${key}.2`), volumeMm3: 3000, chosen: false }], blocked: false }), noPegs: async () => undefined, locked: async () => false,
      } as never);
      useModel.setState({ plan: { ...now().plan!, items: [{ ...head, name: 'Neck', object: 'Neck', connector: 'auto', plane: undefined, edge: undefined } as PlanItem] } });
      await cutPlan();
      const { way } = now().now.parts.find((p) => p.key === '0.1')!, l = Math.hypot(...way);
      return way.map((v) => +(v / l).toFixed(6));
    };
    expect(await run()).toEqual([0, 0, 1]);
    expect(await run([0.6, 0, 0.8])).toEqual([0.6, 0, 0.8]);
  });
  it('leaves a tiny part on that nothing can free, and does not cut it another way', async () => {
    const run = async (more: Partial<PlanItem>): Promise<unknown[]> => {
      open();
      const asked: unknown[] = [];
      workerForTest({
        planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys.at(-1)!, isAll: async () => false, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
        cutOut: async (...given: unknown[]) => { asked.push(given[8]); throw new Error(STAYS); },
      } as never);
      useModel.setState({ plan: { ...now().plan!, items: [{ ...head, name: 'Dot', object: 'Dot', connector: 'auto', plane: undefined, edge: undefined, ...more } as PlanItem] } });
      await cutPlan();
      expect(now().now.parts).toHaveLength(1);
      return asked;
    };
    expect(await run({ why: 'colours' })).toEqual(['last']);
    expect(toast.mock.calls.at(-1)![0]).toContain('Left on, as it cannot come off cleanly: Dot.');
    // What is a part of its own in its own right, or has its connector chosen, is cut as before.
    expect((await run({ why: 'natural' }))[0]).toBeUndefined();
    expect((await run({ why: 'colours', connector: 'peg' }))[0]).toBeUndefined();
  });
  it('leaves a tiny part on only once nothing else is left that may free it, and ends when several are stuck', async () => {
    const run = async (names: readonly string[], frees: string | null): Promise<string[]> => {
      open();
      const asked: string[] = [], sized = (key: string, volumeMm3: number, chosen: boolean) => ({ ...data(key), volumeMm3, chosen });
      let free = false;
      workerForTest({
        planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys.at(-1)!, isAll: async () => false, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
        cutOut: async (key: string, object: string, ...more: unknown[]) => {
          if (object !== frees && !free) throw new Error(more[6] === 'last' ? STAYS : HELD);
          if (more[6] === true) throw new Error(HELD);
          if (object === frees) free = true;
          asked.push(object);
          return { parts: [sized(`${key}.1`, 50, true), sized(`${key}.2`, 3000, false)], blocked: false };
        },
      } as never);
      useModel.setState({ plan: { ...now().plan!, items: names.map((name) => ({ ...head, name, object: name, why: name === 'Hair' ? 'natural' : 'colours', connector: 'auto', plane: undefined, edge: undefined }) as PlanItem) } });
      await cutPlan();
      return asked;
    };
    expect(await run(['Dot', 'Hair'], 'Hair')).toEqual(['Hair', 'Dot']);
    expect(await run(['Hair', 'Dot'], 'Hair')).toEqual(['Hair', 'Dot']);
    expect(await run(['Dot', 'Spot', 'Mark'], null)).toEqual([]);
  });
  it('chooses gaps separately for upright and sideways holes, including after changing kind', () => {
    open();
    const side: PlanItem = { ...item, edge: { ...item.edge!, way: [1, 0, 0] } };
    useModel.setState({ plan: { ...now().plan!, items: [item, side] } });
    setPlanGaps({ pin: 0.1, peg: 0.16, lying: { pin: 0.25 } });
    expect(now().plan!.items.map((p) => p.tune?.gapMm)).toEqual([0.1, 0.1]);
    setPlanItem(1, { connector: 'peg', tune: {} });
    expect(now().plan!.items[1]!.tune?.gapMm).toBe(0.16);
    setPlanGaps(null);
    expect(now().plan!.items[1]!.tune?.gapMm).toBeUndefined();
  });
  it('uses the manual cut preview before a joint exists', () => {
    open();
    const of = 'tool cut';
    const joinShown = { of, live: true, near: ['a'], on: { face: { way: [1, 0, 0] } }, ask: { kind: 'peg' } } as never;
    expect(lyingJoint({ ...now(), joinShown }, of)).toBe(true);
  });
  it('uses the tilted plan axis for both the offer and the applied gap', () => {
    open();
    const tilted: PlanItem = { ...item, connector: 'peg', plane: { ...item.plane!, normal: [0.5, 0, Math.sqrt(3) / 2] }, edge: { ...item.edge!, way: [0.5, 0, Math.sqrt(3) / 2] }, tune: { tiltDeg: 30, towardDeg: 90 } };
    useModel.setState({ plan: { ...now().plan!, items: [tilted] } });
    setPlanGaps({ peg: 0.1, lying: { peg: 0.2 } });
    expect(lyingJoint(now(), 0)).toBe(true);
    expect(now().plan!.items[0]!.tune?.gapMm).toBe(0.2);
  });
  it('drops the selected test when switching printers before a connector change', () => {
    open();
    const before = useSplitPrinter.getState();
    try {
      useSplitPrinter.setState({ id: 'A' });
      setPlanGaps({ peg: 0.18, pin: 0.2 });
      useSplitPrinter.setState({ id: 'B' });
      setPlanItem(0, { connector: 'peg', tune: {} });
      expect(now().plan!.items[0]!.tune?.gapMm).toBeUndefined();
      expect(now().plan!.gaps).toBeUndefined();
    } finally { useSplitPrinter.setState(before); }
  });
  it('uses the receiving part print direction and the actual tilted axis', () => {
    const s = now(), made = { into: 'b', on: 'a', way: [0, 0, 1], axis: [1, 0, 0] };
    const joined = { now: s.now, joints: [{ between: ['a', 'b'], made, loose: [] }] };
    const state = { ...s, joined, lay: { on: false, stay: [] } } as unknown as typeof s;
    expect(lyingJoint(state, 'a|b')).toBe(true);
    made.axis = [0, 0, 1];
    expect(lyingJoint(state, 'a|b')).toBe(false);
    state.lay.on = true;
    state.ways = { now: s.now, joined, flat: false, parts: { b: { best: { down: [1, 0, 0] }, now: { down: [1, 0, 0] } } } } as never;
    expect(lyingJoint(state, 'a|b')).toBe(true);
  });
  it('keeps a planned loose peg gap on the flat joint after cutting', async () => {
    open([], {
      isAll: async () => false,
      cutOut: async (key: string) => ({ parts: [
        { ...data(`${key}.1`), chosen: true, clean: { filled: false, connectors: [], why: 'apart', supportMm3: null } },
        { ...data(`${key}.2`), volumeMm3: 3000, chosen: false },
      ], blocked: false }),
    });
    useModel.setState({ pegs: { on: false, gapMm: 0.15 }, plan: { ...now().plan!, items: [{ ...head, connector: 'peg', plane: undefined, edge: undefined } as PlanItem] } });
    setPlanGaps({ peg: 0.3 });
    await cutPlan();
    expect(now().pegs).toMatchObject({ on: true, gapMm: 0.15, joints: { '0.1|0.2': { mode: 'on', count: 1, gapMm: 0.3 } } });
  });
  it('gives a connector chosen for a part of the plan the gap of the test for that kind', () => {
    open();
    useModel.setState({ plan: { ...now().plan!, items: [{ ...head, connector: 'auto', suggested: 'plug', plane: undefined, edge: undefined } as PlanItem] } });
    setPlanGaps({ peg: 0.18, taper: 0.25 });
    const tune = () => now().plan!.items[0]!.tune;
    expect(tune()).toEqual({ gapMm: 0.18 });
    setPlanItem(0, { connector: 'peg', tune: {} });
    expect(tune()).toEqual({ gapMm: 0.18 });
    setPlanItem(0, { connector: 'taper', tune: {} });
    expect(tune()).toEqual({ taper: { gapMm: 0.25 } });
  });
  it('cuts a part on which another still hangs after that one, and as before when nothing else is left to come off (CX-68)', async () => {
    const run = async (hangsOn: Record<string, string>, held: readonly string[] = [], names = ['Band', 'Bun', 'Hair'], large: readonly string[] = []): Promise<string[]> => {
      open();
      const asked: string[] = [], off = new Set<string>(), sized = (key: string, volumeMm3: number, chosen: boolean) => ({ ...data(key), volumeMm3, chosen });
      workerForTest({
        planShow: async () => ({}), locate: async (_: string, keys: string[]) => keys.at(-1)!, isAll: async () => false, rough: async () => ({ places: [], triangles: [], roughMm: [] }), even: async () => ({ triangles: [], places: 0, stayed: 0 }), forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, pegs: () => new Promise(() => undefined), noPegs: async () => undefined,
        cutOut: async (key: string, object: string, ...more: unknown[]) => {
          const along = more[6] === 'along', mayWait = more[6] === true || (along && large.includes(object));
          asked.push(`${object}${along ? ' along' : mayWait ? '' : ' at last'}`);
          if (mayWait && hangsOn[object] && !off.has(hangsOn[object]!)) throw new Error(held.includes(object) ? HELD : WAITS);
          off.add(object);
          return { parts: [sized(`${key}.1`, 50, true), sized(`${key}.2`, 3000, false)], blocked: false };
        },
      } as never);
      useModel.setState({ plan: { ...now().plan!, items: names.map((name) => ({ ...head, name, object: name, connector: 'auto', plane: undefined, edge: undefined }) as PlanItem) } });
      await cutPlan();
      expect(Object.values(now().names).sort()).toEqual([...names, 'Body'].sort());
      return asked;
    };
    expect(await run({ Band: 'Bun' })).toEqual(['Band', 'Bun', 'Hair', 'Band at last']);
    // A face between the hair and the body: something large hangs on it. It is not cut as before while the hair can still come off.
    expect(await run({ Face: 'Hair', Hair: 'Face' }, [], ['Face', 'Hair', 'Eye'], ['Face'])).toEqual(['Face', 'Hair', 'Eye', 'Face', 'Hair', 'Face along', 'Hair along', 'Face at last']);
    // Where each has something large on it, the first is cut as before, so that it ends.
    expect(await run({ Face: 'Hair', Hair: 'Face' }, [], ['Face', 'Hair'], ['Face', 'Hair'])).toEqual(['Face', 'Hair', 'Face along', 'Hair along', 'Face at last', 'Hair at last']);
    // Two that wait: the first is asked again once the other parts are off, not over and over.
    expect(await run({ Band: 'Bun', Bun: 'Hair' })).toEqual(['Band', 'Bun', 'Hair', 'Band', 'Bun', 'Band at last']);
    // Two that wait for each other: the one that is left last is cut as before, and then the other comes off.
    expect(await run({ Band: 'Bun', Bun: 'Band' })).toEqual(['Band', 'Bun', 'Hair', 'Band', 'Bun', 'Band along', 'Bun at last']);
    // One with something in front of it is not forced while another could still go with what hangs on it: that one goes first.
    expect(await run({ Band: 'Hair', Hair: 'Hair' }, ['Band'], ['Band', 'Hair'])).toEqual(['Band', 'Hair', 'Band', 'Hair along', 'Band at last']);
    // Two that are both held: the first is cut as before, so that it ends.
    expect(await run({ Band: 'Hair', Hair: 'Band' }, ['Band', 'Hair'], ['Band', 'Hair'])).toEqual(['Band', 'Hair', 'Band at last', 'Hair at last']);
  });
  it('draws the plan again with what then comes off', async () => {
    const { drawn } = open();
    setPlanItem(0, { shellSeam: 'rim' });
    await planDrawn;
    setPlanItem(0, { shellSeam: 'groove' });
    await planDrawn;
    expect(drawn).toEqual([['shell on the rim', ''], ['shell', '']]);
    expect(() => setPlanItem(1, { shellSeam: 'rim' })).toThrow('one place only');
  });
  it('is cut there, or else in the groove, or else flat, and the kept cut has the line it was made along', async () => {
    expect(await cut(null)).toMatchObject({ tried: ['groove'], points: groove });
    const rim = await cut('rim');
    expect([rim.tried, rim.points]).toEqual([['rim'], widest]);
    expect(rim.said).not.toContain('groove');
    const second = await cut('rim', [widest]);
    expect([second.tried, second.points]).toEqual([['rim', 'groove'], groove]);
    expect(second.said).toContain('Cut in the groove, as it does not come free on its widest line: Shell.');
    const third = await cut('rim', [widest, groove]);
    expect([third.tried, third.points]).toEqual([['rim', 'groove', 'flat'], undefined]);
    expect(third.said).toContain('Cut flat, as it does not come free along its own edge: Shell.');
    // In the groove, the rim is not tried behind the user's back.
    expect((await cut('groove', [groove])).tried).toEqual(['groove', 'flat']);
  });
});

describe('check before printing', () => {
  const part = (key: string, way: [number, number, number] = [0, 0, 0]): ModelPart => ({ key, shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way, number: 1 });
  const fault = (id: number, on: string): PartsFault => ({ kind: 'thin', part: on, on, mm: 0.3, look: [0, -1, 0], place: { id, centre: [0, 0, 0], areaMm2: 9, reachMm: 3, positions: new Float32Array(9), indices: new Uint32Array(3) } });
  /** A worker whose check gives what `answer` does; what it was asked is kept. */
  const checker = (answer: (stage?: (s: unknown) => void) => Promise<PartsFault[] | null>) => {
    const asked: { list: unknown; pegs: boolean }[] = [], said = { stopped: 0 };
    workerForTest({ checkParts: (list: unknown, pegs: boolean, stage: (s: unknown) => void) => { asked.push({ list, pegs }); return answer(stage); }, noReady: async () => undefined, noCheck: async () => { said.stopped++; }, noLighten: async () => undefined, noPegs: async () => undefined } as never);
    return { asked, said };
  };
  beforeEach(() => {
    vi.stubGlobal('window', globalThis);
    vi.useFakeTimers();
    // The eye went off first, then the head off the body: that moved the head, not the eye.
    const first = { parts: [part('0')], cuts: [] }, second = { parts: [part('0.1'), part('0.2', [0, -10, 0])], cuts: [] };
    useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, problem: null, now: { parts: [part('0.1.1'), part('0.1.2', [0, 0, 8]), part('0.2', [0, -10, 0])], cuts: [] }, past: [first, second], future: [], selected: null, hidden: ['0.1.2'], choice: null, tried: null, joined: null, pegs: { ...useModel.getState().pegs, on: false }, health: { ready: true, bodies: 1, issues: [] } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('knows the ways out as each cut planned them, not where the parts end up when they are moved apart', () => {
    const at = { past: [{ parts: [part('0')], cuts: [] }, { parts: [part('0.1', [3, 0, 0]), part('0.2', [0, -10, 0])], cuts: [] }], now: { parts: [part('0.1', [3, 0, 0]), part('0.2.1', [0, -10, 0]), part('0.2.2', [0, -10, 6])], cuts: [] } };
    expect(plannedWays(at, '0.2.2')).toEqual([[0, 0, 6], [0, -10, 0]]);
    expect(plannedWays(at, '0.2.1')).toEqual([[0, -10, 0]]);
    expect(plannedWays(at, '0.1')).toEqual([[3, 0, 0]]);
  });
  it('a part that catches straight off is shown apart along the way beside it, or along its loose pegs where these go another way', () => {
    const aside: [number, number, number] = [0.8, 0, 0.6], flats = [{ cut: '0', way: [1, 0, 0] as [number, number, number], aside }];
    const off = { ...part('0.1', [8, 0, 6]), flats }, now = { parts: [off, { ...part('0.2'), flats }], cuts: [] };
    const held = (way: [number, number, number]) => ({ now, joints: [{ between: ['0.1', '0.2'], pegs: 1, made: { way } }] }) as unknown as Parameters<typeof waysApart>[1];
    expect(waysApart(now, null).get('0.1')).toEqual([8, 0, 6]);
    expect(waysApart(now, held([-0.8, 0, -0.6])).get('0.1')).toEqual([8, 0, 6]);
    expect([pegWayOf(now, held([1, 0, 0]), off), pegWayOf(now, null, off)]).toEqual([[1, 0, 0], null]);
    // As far apart as before, along the peg.
    const led = waysApart(now, held([-1, 0, 0])), [x, y, z] = led.get('0.1')!.map((v, k) => v - led.get('0.2')![k]!) as [number, number, number];
    expect(x).toBeCloseTo(12.5);
    expect([y, z].every((v) => Math.abs(v) < 1e-9)).toBe(true);
  });
  it('asks for all parts with those ways, marks what was found, and turns to one on a click', async () => {
    const { asked } = checker(async () => [fault(0, '0.1.2'), fault(1, '0.2')]);
    await tryParts();
    expect(asked).toEqual([{ list: [{ key: '0.1.1', ways: [] }, { key: '0.1.2', ways: [[0, 0, 8]] }, { key: '0.2', ways: [[0, -10, 0]] }], pegs: false }]);
    expect(useModel.getState()).toMatchObject({ busy: null, stoppable: false, marking: 'parts', kept: [], tried: { shown: null } });
    expect(useModel.getState().places).toHaveLength(2);
    // Its part is chosen and in view again; the other place stands back.
    showFault(0);
    expect(useModel.getState()).toMatchObject({ selected: '0.1.2', hidden: [], marking: 'parts', kept: [1], tried: { shown: 0 } });
    // Also by a click on its place.
    togglePlace(1);
    expect(useModel.getState()).toMatchObject({ selected: '0.2', kept: [0], tried: { shown: 1 } });
    showFault(null);
    expect(useModel.getState()).toMatchObject({ marking: null, places: null });
    expect(triedNow(useModel.getState())?.faults).toHaveLength(2);
  });
  it('looks again for pieces of another color when the filaments change, and keeps what was found in the shape', async () => {
    const { paint } = useModel.getState(), other = { ...paint, painted: true };
    try {
      checker(async () => [{ ...fault(0, '0.2'), kind: 'leftover' }]);
      await tryParts();
      useModel.setState({ paint: other });
      expect(triedNow(useModel.getState())).toBeNull();
      expect(useModel.getState()).toMatchObject({ marking: null, places: null });
      // Back to the filaments it was looked at with.
      useModel.setState({ paint });
      expect(triedNow(useModel.getState())?.faults).toHaveLength(1);
      checker(async () => [fault(0, '0.2')]);
      await tryParts();
      useModel.setState({ paint: other });
      expect(triedNow(useModel.getState())).toMatchObject({ faults: [{ kind: 'thin' }], colors: false });
      expect(useModel.getState().marking).toBe('parts');
    } finally {
      useModel.setState({ paint });
    }
  });
  it('tells the worker what the parts are printed in, and remembers whether colors were looked at', async () => {
    const { info, paint, tidyColours } = useModel.getState(), print = { most: 6, to: [1], colours: ['#ff0000'], painted: true, hand: {}, hexes: ['#ff0000'] }, sent: unknown[][] = [];
    workerForTest({ checkParts: async (...a: unknown[]) => { sent.push(a.slice(6)); return []; } } as never);
    const run = async (state: object): Promise<[unknown[], boolean | undefined]> => {
      useModel.setState({ tidyColours: { on: false, one: [] }, ...state });
      await tryParts();
      return [sent.at(-1)!, triedNow(useModel.getState())?.colors];
    };
    const colored = { info: { coloured: true, pictureMissing: false } as never };
    try {
      // A file without colors, or whose picture cannot be read: nothing is said of colors.
      expect(await run({ info: { coloured: false } })).toEqual([[], false]);
      expect(await run({ info: { coloured: true, pictureMissing: true } })).toEqual([[], false]);
      expect(await run(colored)).toEqual([[{ clean: null, print: null }], true]);
      // Filaments were chosen: one for each part, then on the surface.
      expect(await run({ paint: { chosen: { '#ff0000': { productId: 'p', colour: 'Red' } } } })).toEqual([[null], false]);
      inksFrom(async () => print);
      expect(await run({ paint: { painted: true } })).toEqual([[{ clean: null, print }], true]);
      inksFrom(async () => { throw new Error('No list.'); });
      expect(await run({ paint: { painted: true, on: true } })).toEqual([[null], false]);
    } finally {
      inksFrom(null);
      useModel.setState({ info, paint, tidyColours });
    }
  });
  it('keeps the answer while the parts are the same, and lets it go when they are not', async () => {
    checker(async () => []);
    await tryParts();
    expect(triedNow(useModel.getState())).toMatchObject({ faults: [], shown: null });
    expect(useModel.getState().marking).toBeNull();
    selectPart('0.2');
    expect(triedNow(useModel.getState())).not.toBeNull();
    useModel.setState((s) => ({ now: { ...s.now } }));
    expect(triedNow(useModel.getState())).toBeNull();
  });
  it('says how far it is, and leaves everything as it was when it is stopped', async () => {
    let end!: (v: null) => void, tell!: (s: unknown) => void;
    const { said } = checker((stage) => { tell = stage!; return new Promise((go) => { end = go; }); });
    const done = tryParts();
    await vi.advanceTimersByTimeAsync(0);
    expect(useModel.getState()).toMatchObject({ stoppable: true });
    tell({ what: 'thin', done: 0.5, of: 1 });
    expect(useModel.getState().busy).toBe('Looking for thin walls… 50 %');
    stopStep();
    expect(said.stopped).toBe(1);
    tell({ what: 'thin', done: 0.6, of: 1 });
    expect(useModel.getState().busy).toBe('Stopping…');
    end(null);
    await done;
    expect(useModel.getState()).toMatchObject({ busy: null, stoppable: false, problem: null, tried: null, marking: null });
  });
  it('does not wait for the pegs any longer once it is stopped', async () => {
    const { asked } = checker(async () => []);
    // Pegs that never get ready.
    workerForTest({ pegs: () => new Promise(() => undefined), noReady: async () => undefined, noCheck: async () => undefined, noLighten: async () => undefined, noPegs: async () => undefined } as never);
    useModel.setState((s) => ({ pegs: { ...s.pegs, on: true } }));
    const done = tryParts();
    await vi.advanceTimersByTimeAsync(0);
    expect(useModel.getState()).toMatchObject({ busy: 'Working out the pegs and hollow parts first…', stoppable: true });
    stopStep();
    await done;
    expect(useModel.getState()).toMatchObject({ busy: null, stoppable: false, problem: null, tried: null });
    expect(asked).toEqual([]);
  });
  it('says so when the check fails, and checks nothing before there are two parts', async () => {
    const { asked } = checker(async () => { throw new Error('This part is no longer there.'); });
    await tryParts();
    expect(useModel.getState()).toMatchObject({ busy: null, stoppable: false, problem: 'This part is no longer there.', tried: null });
    useModel.setState({ now: { parts: [part('0')], cuts: [] } });
    await tryParts();
    expect(asked).toHaveLength(1);
  });
});

describe('a plan asked for before the rough places are found (CX-63)', () => {
  /** A place with this triangle would lose its shape when made smooth. */
  const STAYS = 99, opened = data('0'), health = { ready: true, bodies: 1, issues: [] };
  /** What the worker is asked for from the opening of a model to its plan. The rough places come `late`: after the plan was asked for. */
  async function asks(late: boolean, found: () => Promise<number[][]>): Promise<string[]> {
    const said: string[] = [];
    let tell!: () => void;
    const told = new Promise<void>((r) => { tell = r; });
    useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, plan: null, problem: null, health: null, rough: null, tallMm: 10, turns: 0, info: { size: [10, 10, 10] } as never, now: { parts: [], cuts: [] }, past: [], future: [], rest: [], hidden: [], names: {}, selected: null });
    workerForTest({
      settle: async () => opened, check: async () => health,
      rough: async () => { await told; return { places: [], triangles: await found(), roughMm: [] }; },
      even: async () => { const list = await found(), kept = list.filter((l) => !l.includes(STAYS)); return { triangles: kept.flat().sort((a, b) => a - b), places: list.length, stayed: list.length - kept.length }; },
      smooth: async (key: string, _s: unknown, _k: boolean, _a: unknown, triangles: number[]) => { said.push(`smooth ${key} ${triangles.join()}`); return { part: data(`${key}.1`), addedMm3: 0 }; },
      plan: async (key: string) => { said.push(`plan ${key}`); return { items: [{ chosen: true, kind: 'colour', name: 'Eye', object: 'eye' }], straight: false }; },
      forget: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined, keptOn: async () => null,
    } as never);
    await resizeModel(10, 0);
    const settled = async (): Promise<void> => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
    if (!late) { tell(); await settled(); }
    const planned = planParts(8, { widthMm: 200, depthMm: 200, heightMm: 200 } as never);
    await settled();
    if (late) { expect(said).toEqual([]); tell(); }
    await planned;
    expect(useModel.getState()).toMatchObject({ busy: null, problem: null });
    return said;
  }

  beforeEach(() => { vi.stubGlobal('window', globalThis); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('takes the places that were left along to another size before the first cut, and lets them go when the model is turned', async () => {
    useModel.setState({ leftAlone: [{ at: [1, -2, 5], hex: '#ffcc00' }] });
    await asks(false, async () => []);
    expect(useModel.getState().leftAlone).toEqual([{ at: [1, -2, 5], hex: '#ffcc00' }]);
    await resizeModel(20, 0);
    expect(useModel.getState().leftAlone).toEqual([{ at: [2, -4, 10], hex: '#ffcc00' }]);
    await resizeModel(20, 1);
    expect(useModel.getState().leftAlone).toEqual([]);
  });
  it('is the same plan as one asked for after: the rough places are made smooth first', async () => {
    const found = async (): Promise<number[][]> => [[7, 8], [3]];
    expect(await asks(false, found)).toEqual(['smooth 0 3,7,8', 'plan 0.1']);
    expect(await asks(true, found)).toEqual(['smooth 0 3,7,8', 'plan 0.1']);
  });

  it('leaves places as they are that would lose their shape, and says how many', async () => {
    expect(await asks(false, async () => [[7, 8], [STAYS]])).toEqual(['smooth 0 7,8', 'plan 0.1']);
    expect(useModel.getState().plan).toMatchObject({ smoothed: 1, stayed: 1 });
    // With none left to make smooth there is no step for it.
    expect(await asks(false, async () => [[STAYS]])).toEqual(['plan 0']);
    expect(useModel.getState().plan).toMatchObject({ smoothed: 0, stayed: 1 });
  });

  it('takes that smoothing back when it is canceled, and never what was chosen meanwhile, such as the support on the Print page', async () => {
    const found = async (): Promise<number[][]> => [[3]], steps = (): number[] => [useModel.getState().now.cuts.length, useModel.getState().past.length];
    await asks(false, found);
    dropPlan();
    expect(steps()).toEqual([0, 0]);
    await asks(false, found);
    useModel.setState({ lay: { on: true, stay: [] } });
    setProps(true);
    dropPlan();
    expect(useModel.getState().lay.props).toBe(true);
    expect(steps()).toEqual([1, 2]); // both can be undone
  });

  it('goes on without them when there are none, or when they could not be looked for', async () => {
    expect(await asks(true, async () => [])).toEqual(['plan 0']);
    expect(await asks(true, async () => { throw new Error('No room.'); })).toEqual(['plan 0']);
  });
});

describe('the height that connectors go by', () => {
  const said: string[] = [];
  beforeEach(() => {
    vi.stubGlobal('window', globalThis);
    vi.useFakeTimers();
    said.length = 0;
    workerForTest({
      noPegs: async () => undefined,
      settle: async (k: number) => { said.push(`settle ${k}`); return data('0'); },
      cut: async () => ({ parts: null, places: [{ id: 0 }], at: null, movedMm: 0 }),
      check: async () => ({ ready: true }), rough: async () => ({ places: [], triangles: [], roughMm: [] }),
      cutOut: async (key: string, object: string, ...more: unknown[]) => { said.push(`cut ${object} ${(more[2] as { cleanup: number }).cleanup}`); if (object === 'fails') throw new Error('It is too thin.'); return { parts: [{ ...data(`${key}.1`), chosen: true, out: null }, { ...data(`${key}.2`), chosen: false, out: null }], blocked: false }; },
      plan: async () => { said.push('plan'); return { items: [{ chosen: true, kind: 'colour', name: 'Eye', object: 'eye' }], straight: false }; },
      forget: async () => undefined, prepare: async () => undefined,
    } as never);
    useModel.setState({ phase: 'open', inView: true, busy: null, problem: null, health: { ready: true } as never, plan: null, tallMm: 150, turns: 0, info: { size: [50, 50, 100], up: 'z', unitMm: 1 } as never, now: { parts: [{ ...(data('0') as never as ModelPart), way: [0, 0, 0], number: 1 }], cuts: [] }, past: [], future: [], rest: [], names: {}, heightSure: false, heightAsked: false });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); useModel.setState({ heightSure: true }); });

  it('is asked for before parts are planned, and the plan goes on once it is known', async () => {
    const plate = { widthMm: 200, depthMm: 200, heightMm: 200 } as never;
    await planParts(8, plate);
    expect(useModel.getState()).toMatchObject({ heightAsked: true, problem: HEIGHT_FIRST });
    expect(said).toEqual([]);
    await sayHeight(150);
    expect(useModel.getState()).toMatchObject({ heightSure: true, heightAsked: false, problem: null });
    await planParts(8, plate);
    expect(said).toContain('plan');
  });
});
