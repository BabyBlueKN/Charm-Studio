/**
 * The splitting tools without a screen (CX-56): the app's own code with its three workers, run here, on a figure made here. What is checked is
 * what is cut, what is kept is made again byte for byte, and one Undo takes back one step.
 */
import { stopHandCut, useHandCut } from './handCut';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { CLEANUP, PEG_LAYOUT, readRecipe, type PegChoice, taperShape, taperSizes } from './recipe';
import { withJoints } from './magnets';
import { makeDoll } from '../../../../packages/mesh/test/doll';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
type Of = 'pegs' | 'model' | 'pick';
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, pick: {} as Jobs, saved: [] as { name: string; bytes: Uint8Array }[], kept: null as unknown, said: [] as string[] }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : jobs['under'] ? 'pick' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: Of }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: (text: string) => { run.said.push(text); } }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: (bytes: Uint8Array, name: string) => run.saved.push({ name, bytes }) }));
vi.stubGlobal('window', globalThis);
const terminated = vi.fn();
vi.stubGlobal('Worker', class { of: Of; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : String(url).includes('pick.worker') ? 'pick' : 'model'; } terminate(): void { terminated(this.of); } });
await import('./worker');
await import('./pegs.worker');
await import('./pick.worker');
const { choiceFor, modelLibrary, openKeptModel, closeModel, quiet, saveParts, useModel, askModel, renamePart, undoModel, redoModel, cancelModel, aim, putDots, WAYS, triedNow, tryParts } = await import('./model');
const { changeJoin, closeTool, goOn, holdArea, openTool, toolSpot, useCutTool, canGoOn, toolSteps, slidePlug, setAct, setBrush, sizeArea, sizeDone, takeBackOut, toolStroke, openInPlan, pickNamed, namesOfPart, otherParts, toolKnife, knifeMissed, knifeOn, setKnife, cancelTool, undoTool } = await import('./cutTool');
const tool = useCutTool.getState, model = useModel.getState;

let data: ArrayBuffer;
/** A round body with a head on top and an arm on each side. */
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), ball = (at: Vec3, r: number) => M.sphere(r, 48).translate(at);
  const arm = (s: number) => M.hull([ball([20 * s, 0, 5], 8), ball([52 * s, 0, 14], 8)]);
  const g = M.union([ball([0, 0, 0], 28), ball([0, 0, 36], 20), arm(1), arm(-1)]).refineToLength(2).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);
const plain = { version: 1, checked: 1, tallMm: 84, turns: 0, cuts: [], names: {}, pegs: { on: false, gapMm: 0.15 } };
async function open(recipe: object = plain, bytes: ArrayBuffer = data): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data: bytes, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never);
  await openKeptModel('kept');
  await quiet();
  await vi.waitFor(() => expect([model().phase, model().problem, model().rest, model().now.parts.length > 0, model().health?.ready]).toEqual(['open', null, [], true, true]), { timeout: 30_000 });
}
async function files(): Promise<Record<string, string>> {
  await quiet();
  run.saved.length = 0;
  await saveParts();
  return Object.fromEntries(Object.entries(unzipSync(run.saved[0]!.bytes)).map(([name, b]) => [name, createHash('sha256').update(b).digest('hex').slice(0, 16)]));
}
const until = (what: () => boolean) => vi.waitFor(() => { if (!what()) throw new Error(`Not yet: ${JSON.stringify({ step: tool().step, working: tool().working, problem: tool().problem, points: tool().points.map((p) => [p.out, p.size]), strokes: tool().strokes.length, chosen: tool().picked?.areas })}`); }, { timeout: 60_000, interval: 20 });
const still = () => until(() => canGoOn(tool(), model()));
/** A click on the arm to the right of the picture, from the front. */
const clickArm = () => toolSpot('0', [42, -200, 11 + model().now.parts[0]!.min[2] + 28], [0, 1, 0]);
async function checkArm(): Promise<void> {
  openTool('click');
  clickArm();
  await still();
  goOn();
  await until(() => tool().step === 'check');
  await still();
}
/** How far the corner of a shown surface that lies farthest from any corner of a part is from it, mm. */
function farthest({ positions: p }: TriMesh, part: Float32Array): number {
  let far = 0;
  for (let i = 0; i < p.length; i += 3) {
    let near = Infinity;
    for (let j = 0; j < part.length && near > 1e-6; j += 3) near = Math.min(near, (p[i]! - part[j]!) ** 2 + (p[i + 1]! - part[j + 1]!) ** 2 + (p[i + 2]! - part[j + 2]!) ** 2);
    far = Math.max(far, near);
  }
  return Math.sqrt(far);
}
beforeEach(async () => { closeTool(); await open(); }, 60_000);

describe('Click a part', () => {
  it('shows the cut before anything is cut, and cuts just that, in one step to undo', async () => {
    await checkArm();
    await until(() => tool().tried);
    expect(tool().picked!.areas).toMatchObject([{ loops: 1 }]);
    expect(model().now.parts).toHaveLength(1);
    const { plug, join, tried } = tool();
    expect(join!.kind).toBe('taper');
    // On the part that comes off, so that it stands on its flat face; the taper begins at the seam and needs no peg.
    expect([join!.on, plug!.on, plug!.plugMm]).toEqual(['part', 'part', splitterDefaults.taperCut.deepMm]);
    goOn();
    await until(() => tool().step === 'done');
    const { piece, body } = tool().made!, [a, b] = [piece, body].map((k) => model().now.parts.find((p) => p.key === k)!), whole = model().past[0]!.parts[0]!.volumeMm3;
    // Every corner of the face, as it was shown once it was tried, is one of the part; what is missing of the whole is the room beside it.
    expect(tried).toBe(true);
    const cutOf = (p: NonNullable<typeof a>): Float32Array => p.shape.cut.positions;
    expect(farthest(plug!.plug!, cutOf(a!))).toBeLessThan(0.02);
    expect(farthest(plug!.plug!, cutOf(b!))).toBeGreaterThan(0.09);
    // Nothing is built on the flat face: it is said to be one, for loose pegs if they are wanted.
    expect(a!.flats).toMatchObject([{ cut: '0' }]);
    expect(b!.flats).toEqual(a!.flats);
    expect(whole - a!.volumeMm3 - b!.volumeMm3).toBeGreaterThan(0);
    expect(whole - a!.volumeMm3 - b!.volumeMm3).toBeLessThan(0.02 * whole);
    expect(model().past).toHaveLength(1);
    const before = model().names[piece];
    renamePart(piece, 'West');
    undoModel();
    expect([tool().step, model().names[piece]]).toEqual(['done', before]);
    expect(toolSteps(tool(), model()).forth).toBe(true);
    redoModel();
    expect([tool().step, model().names[piece]]).toEqual(['done', 'West']);
    undoModel();
    undoModel();
    expect([tool().step, model().now.parts.length]).toEqual(['check', 1]);
    await still();
    expect(tool().plug!.plugMm).toBe(plug!.plugMm);
    redoModel();
    expect([tool().step, model().now.parts.length]).toEqual(['done', 2]);
  }, 120_000);

  it('is made again byte for byte when it is opened, whatever the sizes are by then', async () => {
    await checkArm();
    changeJoin({ shape: { ...tool().join!.shape, deepMm: 3 }, on: 'body' });
    await still();
    goOn();
    await until(() => tool().step === 'done');
    closeTool();
    const made = await files();
    expect(Object.keys(made)).toHaveLength(2);
    await vi.waitFor(() => expect((run.kept as { cuts: unknown[] }).cuts).toHaveLength(1));
    const kept = run.kept as object, sizes = splitterDefaults.taperCut as { flatGapMm: number; mostIn: number; leanDeg: number };
    expect(kept).toMatchObject({ cuts: [{ part: '0', seams: CLEANUP, taper: { on: 'body', shape: { deepMm: 3 } } }] });
    const was = { ...sizes };
    try {
      Object.assign(sizes, { flatGapMm: 1, mostIn: 0.6, leanDeg: 20 });
      await open(kept);
      expect(await files()).toEqual(made);
    } finally { Object.assign(sizes, was); }
  }, 180_000);

  it('the slider, the brush and what stays behind are each a step of their own, and are taken back one by one', async () => {
    openTool('click');
    clickArm();
    await still();
    const seen = (): number => tool().picked!.shape!.indices.length, sizes = [seen()], { of, at } = tool().picked!.size!;
    expect(of).toBeGreaterThan(1);
    // The slider is dragged over some places and let go: one step.
    for (const to of [at === 0 ? 1 : 0, at, at === 0 ? 1 : at - 1]) await sizeArea(to);
    sizeDone();
    await still();
    sizes.push(seen());
    expect(sizes[1]).not.toBe(sizes[0]);
    // Alt paints off as long as it is held; a stroke on the body beside the arm.
    setAct('brush');
    setBrush({ brushMm: 8, settle: false });
    const low = model().now.parts[0]!.min[2] + 28;
    expect(toolStroke('0', [12, -200, low], [[0, 1, 0]])).toBe(true);
    await until(() => tool().strokes.length === 1 && !tool().painting);
    await still();
    sizes.push(seen());
    expect(sizes[2]).toBeGreaterThan(sizes[1]!);
    setAct('out');
    // What was painted on cannot be clicked away.
    toolSpot('0', [12, -200, low], [0, 1, 0]);
    await until(() => !!tool().problem);
    expect(tool().problem!.text).toContain('painted that on yourself');
    toolSpot('0', [-10, -200, low], [0, 1, 0]);
    await until(() => tool().points.length === 2);
    await still();
    expect(takeBackOut()).toBe(true);
    await until(() => tool().points.length === 1);
    await still();
    expect(seen()).toBe(sizes[2]);
    expect(takeBackOut()).toBe(false);
    // Back: the right click, the click, the stroke, the slider, the first click.
    const steps = [2, 1, 1, 1, 0], strokes = [1, 1, 0, 0, 0];
    for (const [i, points] of steps.entries()) {
      undoModel();
      await until(() => tool().points.length === points && tool().strokes.length === strokes[i] && (points === 0 ? !tool().picked : !!tool().picked));
      await quiet();
    }
    expect(toolSteps(tool(), model()).back).toBe(false);
    for (const size of sizes) { redoModel(); await until(() => tool().picked?.shape?.indices.length === size); }
  }, 120_000);

  it('makes a part of the plan that waits, by its name, and leaves the plan as it was when it is given up', async () => {
    const state = { part: '0', groups: [], items: [], most: 12, shown: null, picks: [] } as unknown as NonNullable<ReturnType<typeof model>['plan']>;
    useModel.setState({ plan: state });
    openInPlan();
    expect([tool().kind, model().plan]).toEqual(['click', null]);
    closeTool();
    expect(model().plan).toBe(state);
    openInPlan();
    clickArm();
    await still();
    goOn();
    await until(() => tool().kind === null);
    expect(model().plan!.items).toMatchObject([{ on: true, own: true }]);
    expect(model().plan!.items[0]!.object.length).toBeGreaterThan(3);
    expect(model().plan!.back).toHaveLength(1);
    expect(model().now.parts).toHaveLength(1);
    useModel.setState({ plan: null });
  }, 120_000);

  it('takes clicks, the connector and the line back one by one, and Escape goes one step back', async () => {
    openTool('click');
    clickArm();
    await still();
    undoModel();
    await until(() => !tool().points.length);
    expect(toolSteps(tool(), model())).toEqual({ back: false, forth: true });
    redoModel();
    await still();
    goOn();
    await until(() => tool().step === 'check');
    await still();
    changeJoin({ kind: 'none' });
    await until(() => tool().plug?.plug === null);
    changeJoin({ kind: 'taper' });
    await still();
    await slidePlug({ deepMm: 6 });
    // Only seen while it is dragged.
    expect(tool().join!.shape.deepMm).toBe(splitterDefaults.taperCut.deepMm);
    undoModel();
    expect(tool().join!.kind).toBe('none');
    undoModel();
    expect(tool().join!.kind).toBe('taper');
    redoModel();
    expect(tool().join!.kind).toBe('none');
    await still();
    cancelModel();
    expect([tool().step, tool().points.length, model().dots]).toEqual(['choose', 1, null]);
    cancelModel();
    expect([tool().kind, model().now.parts.length]).toEqual([null, 1]);
  }, 120_000);

  it('says why a click gave nothing, and keeps what was chosen', async () => {
    openTool('click');
    toolSpot('0', [0, -200, 28], [0, 1, 0]);
    await until(() => !!tool().problem);
    expect(tool().problem!.text).toContain('body itself');
    expect([tool().points.length, canGoOn(tool(), model())]).toEqual([0, false]);
    clickArm();
    await still();
    expect(tool().problem).toBeNull();
  }, 120_000);
});

describe('Straight cut', () => {
  it('stops during the cut, keeps the marks and redo, then makes the same parts', async () => {
    openTool('straight');
    aim(WAYS.flat, 0.6);
    await still();
    goOn();
    await until(() => tool().step === 'check');
    await still();
    changeJoin({ kind: 'peg', on: 'body' });
    await still();
    goOn();
    await until(() => tool().step === 'done');
    const expected = model().now;
    undoModel();
    await until(() => tool().step === 'check');
    await still();
    const before = model(), marks = tool();
    expect(before.future.length).toBeGreaterThan(0);
    const cut = run.model['cut']!, calls = vi.fn(() => new Promise<never>(() => undefined));
    run.model['cut'] = calls;
    try {
      goOn();
      await until(() => calls.mock.calls.length === 1);
      expect(useHandCut.getState().active?.note).toBe('Cutting through the part');
      terminated.mockClear();
      cancelModel();
      expect(terminated).toHaveBeenCalledWith('model');
      await still();
      expect(useHandCut.getState().active).toBeNull();
      for (const key of ['now', 'past', 'future', 'plane', 'places', 'kept', 'paint', 'pegs', 'names'] as const) expect(model()[key]).toBe(before[key]);
      expect(tool().join).toBe(marks.join);
      expect(tool().line).toBe(marks.line);
      expect(tool().problem).toBeNull();
    } finally { run.model['cut'] = cut; }
    redoModel();
    await until(() => tool().step === 'done');
    expect(model().now.parts).toEqual(expected.parts);
    undoModel();
    await until(() => tool().step === 'check');
    await still();
    const start = performance.now();
    goOn();
    await until(() => tool().step === 'done');
    console.info('Straight cut after Stop in seconds', (performance.now() - start) / 1000);
    expect(model().now.parts).toEqual(expected.parts);
  }, 120_000);

  it('tapers in from its seam and then is flat, on either side, and the seam stays where the plane was', async () => {
    for (const on of ['part', 'body'] as const) {
      openTool('straight');
      aim(WAYS.flat, 0.7);
      await still();
      goOn();
      await until(() => tool().step === 'check');
      await still();
      changeJoin({ on });
      await until(() => tool().tried);
      const level = model().plane!.point[2], { deepMm, flatGapMm } = splitterDefaults.taperCut;
      goOn();
      await until(() => tool().step === 'done');
      const { piece, body } = tool().made!, parts = [piece, body].map((k) => model().now.parts.find((p) => p.key === k)!), raised = parts[on === 'part' ? 0 : 1]!, hollow = parts[on === 'part' ? 1 : 0]!;
      const ends = ({ shape: { cut: { positions: p } } }: typeof raised): number[] => { let lo = Infinity, hi = -Infinity; for (let i = 2; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); } return [Math.min(Math.abs(lo - level), Math.abs(hi - level)), Math.max(Math.abs(lo - level), Math.abs(hi - level))]; };
      expect(ends(raised)[0]).toBeLessThan(0.05);
      expect(ends(raised)[1]).toBeCloseTo(deepMm, 2);
      expect(ends(hollow)[1]).toBeCloseTo(deepMm + flatGapMm, 2);
      // Two flat faces, no peg on them, and holes for loose ones to choose.
      await quiet();
      expect(model().pegs.joints ?? {}).toEqual({});
      closeTool();
      undoModel();
      expect(model().now.parts).toHaveLength(1);
    }
  }, 180_000);

  it('says so when Cut was pressed before the taper was tried and it has no room: nothing is cut until Cut is pressed again', async () => {
    const was = run.model['cutTry']!;
    run.model['cutTry'] = (...args) => ('taper' in (args[1] as object) ? { ok: false, message: 'Not this way.', stretch: null } : was(...args));
    try {
      openTool('straight');
      aim(WAYS.flat, 0.7);
      await still();
      goOn();
      await until(() => tool().step === 'check');
      await still();
      expect([tool().join!.kind, tool().tried]).toEqual(['taper', false]);
      run.said.length = 0;
      goOn();
      await until(() => tool().join?.kind !== 'taper' && canGoOn(tool(), model()));
      expect([tool().step, model().now.parts.length]).toEqual(['check', 1]);
      expect(run.said.at(-1)).toMatch(/^A side that slides in has no room here, so nothing was cut yet\. .*press Cut again\.$/);
      goOn();
      await until(() => tool().step === 'done');
      expect(model().now.parts).toHaveLength(2);
    } finally { run.model['cutTry'] = was; closeTool(); }
  }, 120_000);

  it('gets its connector with the cut, on the side that was chosen, and None stays none', async () => {
    for (const kind of ['pin', 'none'] as const) {
      openTool('straight');
      aim(WAYS.flat, 0.6);
      await still();
      goOn();
      await until(() => tool().step === 'check');
      await still();
      expect(tool().cut!.flat).toBe(true);
      expect(tool().join!.kind).toBe('taper');
      changeJoin({ kind, on: 'part' });
      await still();
      goOn();
      await until(() => tool().step === 'done');
      const { piece, body } = tool().made!;
      expect(Object.values(model().pegs.joints!)).toEqual([kind === 'pin' ? { mode: 'pin', on: piece } : { mode: 'off' }]);
      await quiet();
      expect(model().joined!.joints.map((j) => [j.built?.kind ?? null, j.built?.on ?? null])).toEqual([kind === 'pin' ? ['pin', piece] : [null, null]]);
      expect(piece).not.toBe(body);
      closeTool();
      undoModel();
      expect([model().now.parts.length, model().pegs.joints ?? {}]).toEqual([1, {}]);
    }
  }, 180_000);
});

it('any connector after any other: the numbers of the one before are let go, and the design can be read again', async () => {
  const kinds = ['peg', 'pin', 'taper', 'filament', 'dowel', 'none'] as const, all = { gapMm: -0.05, count: 3, pivot: true, turnDeg: 10 } as const;
  openTool('straight');
  aim(WAYS.flat, 0.6);
  await still();
  goOn();
  await until(() => tool().step === 'check');
  await still();
  for (const from of kinds) for (const to of kinds) {
    changeJoin({ kind: from });
    changeJoin({ tune: from === 'dowel' ? all : { gapMm: 0.2, count: 2 } });
    changeJoin({ kind: to });
    expect(tool().join!.tune, `${from} to ${to}`).toEqual(from !== to ? {} : from === 'dowel' ? all : { gapMm: 0.2, count: 2 });
    // Also where the numbers of the other one come along all the same.
    for (const tune of [tool().join!.tune, all]) {
      const pegs = withJoints({ on: true, gapMm: 0.15, layout: PEG_LAYOUT }, { '0.1|0.2': choiceFor(to, '0.1', tune) }, { peg: PEG_LAYOUT, magnet: 1 }).pegs;
      expect(readRecipe({ ...plain, version: 2, pegs })?.pegs, `${from} to ${to}`).toEqual(pegs);
    }
  }
  // The way it was found: a round pin that turns, then a peg after all, cut, kept and opened again.
  changeJoin({ kind: 'dowel' });
  changeJoin({ tune: { pivot: true, gapMm: -0.05 } });
  changeJoin({ kind: 'peg' });
  await still();
  goOn();
  await until(() => tool().step === 'done');
  await quiet();
  const kept = run.kept as { pegs: PegChoice }, [key] = Object.keys(kept.pegs.joints!), made = kept.pegs.joints![key!];
  expect(Object.keys(made!).sort()).toEqual(['mode', 'on']);
  closeTool();
  await open(kept);
  expect(model().pegs.joints![key!]).toEqual(made);
  // Kept by a version that let them through: opened all the same, without them.
  await open({ ...kept, pegs: { ...kept.pegs, joints: { [key!]: { ...made, pivot: true, gapMm: -0.05 } } } });
  expect(model().pegs.joints![key!]).toEqual(made);
  expect(run.said.at(-1)).toContain('One connector was kept with settings of another kind.');
}, 180_000);

it('shows a peg behind an uneven line on the flat face as the cut makes it, on either side', async () => {
  for (const on of ['body', 'part'] as const) {
    await checkArm();
    expect([tool().cut!.flat, tool().cut!.exact]).toEqual([false, undefined]);
    const about = tool().cut!.on[on].face;
    // The cut takes seconds on a large model: at once the peg is shown about where it will be, said to be checked still, and Cut waits.
    const seen: string[] = [], stop = useModel.subscribe((m, was) => { if (m.joinShown !== was.joinShown && m.joinShown?.shapes.some((q) => q.kind === 'plug')) seen.push(`${tool().working} ${canGoOn(tool(), m)}`); });
    changeJoin({ kind: 'peg', on });
    await still();
    stop();
    expect(seen).toEqual(['Checking the cut… false']);
    // That one is gone again: its sliders show the peg anew, on the face as it is cut.
    expect(model().joinShown).toBeNull();
    // The cut was made to learn where its flat face lies: that face is shown, and Cut takes what was made.
    const { cut, tried } = tool(), face = cut!.on[on].face, way = cut!.way, high = (q: Vec3): number => q.reduce((s, v, k) => s + (v - face.at[k]!) * way[k]!, 0);
    expect([tried, cut!.exact]).toEqual([true, true]);
    // The floor of the recess in the body lies the end gap under the floor of the piece.
    expect(high(cut!.on.part.face.at) - high(cut!.on.body.face.at)).toBeCloseTo(splitterDefaults.curveCut.endGapMm, 6);
    // What was shown at first, about, was not that face: on the body it lay over the recess.
    if (on === 'body') expect(Math.hypot(...about.middle.map((v, k) => v - face.middle[k]!))).toBeGreaterThan(0.3);
    goOn();
    await until(() => tool().step === 'done');
    // The face that was shown is a face of the part that has the peg: each of its corners lies on that part's cut, and not on the other's.
    const { piece, body } = tool().made!, [mine, other] = (on === 'body' ? [body, piece] : [piece, body]).map((k) => model().now.parts.find((q) => q.key === k)!.shape.cut.positions);
    const side = face.side, up: Vec3 = [face.way[1] * side[2] - face.way[2] * side[1], face.way[2] * side[0] - face.way[0] * side[2], face.way[0] * side[1] - face.way[1] * side[0]];
    const ring = face.outline[0]!.map(([x, y]) => face.at.map((v, k) => v + x * side[k]! + y * up[k]!) as Vec3), shown = { positions: Float32Array.from(ring.flat()), indices: new Uint32Array() };
    expect(ring.length).toBeGreaterThan(20);
    expect(farthest(shown, mine!)).toBeLessThan(1e-3);
    expect(farthest(shown, other!)).toBeGreaterThan(0.1);
    await quiet();
    // And the peg that is made stands where it was shown: on that face, in its middle.
    const joint = model().joined!.joints[0]!;
    expect(joint.why).toBeNull();
    expect(joint.built).toMatchObject({ kind: 'peg', on: on === 'body' ? body : piece });
    const base = joint.made!.reach!.base, off = base.map((v, k) => v - face.middle[k]!) as Vec3;
    expect(Math.abs(high(base))).toBeLessThan(1e-3);
    expect(Math.hypot(...off)).toBeLessThan(MIDDLE_OFF_MM);
    await askModel((a) => a.noPegs());
    closeTool();
    await open();
  }
}, 240_000);
/** How far the foot of a made peg may lie from the middle of the face it was shown on, along that face, mm: the joint finds its own middle of the face (0.06 measured). */
const MIDDLE_OFF_MM = 0.1;

it('leaves nothing behind when the model is closed while a peg chosen by hand is still checked', async () => {
  // At once, and when the peg is shown about where it will be, with the cut still to be made.
  for (const when of ['at once', 'shown'] as const) {
    await checkArm();
    let closed = false;
    const close = (): void => { expect(tool().working).toBe('Checking the cut…'); closed = true; closeModel(); };
    const stop = useModel.subscribe((m, was) => { if (when === 'shown' && !closed && m.joinShown !== was.joinShown && m.joinShown?.shapes.some((q) => q.kind === 'plug')) queueMicrotask(close); });
    changeJoin({ kind: 'peg' });
    if (when === 'at once') close();
    await vi.waitFor(() => expect(closed).toBe(true), { timeout: 30_000 });
    stop();
    expect([model().phase, tool().kind]).toEqual(['none', null]);
    // What was asked of the worker ends without an answer, or with one that nobody waits for: nothing of it is said or shown.
    await new Promise((go) => setTimeout(go, 1500));
    expect([tool().kind, tool().problem, tool().working, tool().cut, tool().join, tool().tried, model().joinShown, model().problem]).toEqual([null, null, null, null, null, false, null, null]);
    await open();
  }
  // The tool works as before afterwards.
  await checkArm();
  await until(() => tool().tried);
  expect(tool().problem).toBeNull();
}, 180_000);

it('says that no connector has room in a thin disc, in place of showing the bare face', async () => {
  // A disc 1.4 mm thick and 2.6 mm wide, cut level through its middle: neither side is deep enough for the least taper.
  const { Manifold: M } = await loadEngine(), g = M.cylinder(1.4, 1.3, 1.3, 48, true).refineToLength(1).getMesh();
  await open({ ...plain, tallMm: 1.4 }, writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer);
  const z = 0.7 + model().now.parts[0]!.min[2];
  openTool('draw');
  putDots('0', Array.from({ length: 8 }, (_, i): Vec3 => [1.3 * Math.cos((Math.PI * i) / 4), 1.3 * Math.sin((Math.PI * i) / 4), z]));
  await until(() => tool().step === 'check' && !!tool().cut && !tool().working);
  await until(() => tool().join!.kind === 'none');
  await still();
  // By itself: none, which says that it is too small for a connector, and only the face is shown.
  expect([tool().cut!.flat, tool().join!.kind, tool().join!.by, tool().problem]).toEqual([true, 'none', false, null]);
  // Chosen by hand: it says so, and nothing can be cut until something else is chosen.
  changeJoin({ kind: 'taper' });
  await until(() => !tool().working && !!tool().problem);
  expect(tool().problem!.text).toContain('has no room here');
  expect(canGoOn(tool(), model())).toBe(false);
  changeJoin({ kind: 'none' });
  await still();
  expect(tool().problem).toBeNull();
  goOn();
  await until(() => tool().step === 'done');
  expect(model().now.parts).toHaveLength(2);
}, 120_000);

describe('The cut is tried before Cut is pressed', () => {
  it('and Cut takes what was tried: the same parts as when the cut is made anew', async () => {
    await checkArm();
    expect(tool().tried).toBe(false);
    await until(() => tool().tried);
    expect(tool().problem).toBeNull();
    goOn();
    await until(() => tool().step === 'done');
    closeTool();
    const made = await files();
    expect(Object.keys(made)).toHaveLength(2);
    await vi.waitFor(() => expect((run.kept as { cuts: unknown[] }).cuts).toHaveLength(1));
    // Opened again, nothing is tried first: the cut is worked out anew.
    await open(run.kept as object);
    expect(await files()).toEqual(made);
  }, 180_000);

  it('says what only the cut itself finds, before anything is cut: a ring cut once is still joined', async () => {
    // A frame; the line goes round one of its sides, which stays joined to the rest at both ends.
    const { Manifold: M } = await loadEngine(), g = M.cube([50, 16, 60], true).subtract(M.cube([26, 30, 36], true)).refineToLength(3).getMesh();
    await open({ ...plain, tallMm: 60 }, writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer);
    const z = 4.3 + 30 + model().now.parts[0]!.min[2];
    openTool('draw');
    putDots('0', ([[25, -4], [25, 4], [21, 8], [17, 8], [13, 4], [13, -4], [17, -8], [21, -8]] as const).map(([x, y]): Vec3 => [x, y, z]));
    await until(() => tool().step === 'check' && (!!tool().problem || tool().tried));
    expect(tool().tried).toBe(false);
    expect(tool().problem!.text).toContain('joined to the rest');
    expect(tool().problem!.at!.length).toBeGreaterThan(0);
    expect(canGoOn(tool(), model())).toBe(false);
    goOn();
    expect([tool().step, model().now.parts.length, model().past.length]).toEqual(['check', 1, 0]);
  }, 120_000);

  it('is dropped when the model is opened again in the middle, and the tool works as before afterwards', async () => {
    await checkArm();
    // Opened again while the cut waits to be tried, and once more while it is tried.
    await open();
    expect(tool().kind).toBeNull();
    await new Promise((go) => setTimeout(go, 900));
    expect([tool().kind, tool().problem, tool().tried, model().now.parts.length]).toEqual([null, null, false, 1]);
    await checkArm();
    await new Promise((go) => setTimeout(go, 720));
    await open();
    await quiet();
    expect([tool().kind, tool().problem, tool().tried, model().now.parts.length, model().problem]).toEqual([null, null, false, 1, null]);
    await checkArm();
    await until(() => tool().tried);
    goOn();
    await until(() => tool().step === 'done');
    expect(model().now.parts).toHaveLength(2);
    // Undo goes back to the check, where the cut is tried anew; Redo makes it again.
    undoModel();
    expect([tool().step, tool().tried, model().now.parts.length]).toEqual(['check', false, 1]);
    await until(() => tool().tried);
    redoModel();
    expect([tool().step, model().now.parts.length]).toEqual(['done', 2]);
  }, 180_000);

  it('refuses a piece that would be a film, also when Cut is pressed before the cut was tried', async () => {
    // A post; the line lies 0.3 mm under its end.
    const { Manifold: M } = await loadEngine(), g = M.cylinder(60, 12, 12, 96, true).refineToLength(2).getMesh();
    await open({ ...plain, tallMm: 60 }, writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer);
    const z = 30 - 0.3 + 30 + model().now.parts[0]!.min[2], dots = Array.from({ length: 12 }, (_, i): Vec3 => [12 * Math.cos((Math.PI * i) / 6), 12 * Math.sin((Math.PI * i) / 6), z]);
    for (const early of [false, true]) {
      openTool('draw');
      putDots('0', dots);
      await until(() => tool().step === 'check' && !!tool().cut && !tool().working);
      changeJoin({ kind: 'none' });
      await still();
      expect(tool().tried).toBe(false);
      if (early) goOn();
      await until(() => !!tool().problem);
      expect(tool().problem!.text).toContain('too thin to print');
      expect([tool().step, canGoOn(tool(), model()), model().now.parts.length, model().past.length]).toEqual(['check', false, 1, 0]);
      closeTool();
    }
  }, 120_000);
});

it('leaves the steps of an earlier check of a straight cut behind, so that what is shown is where the plane stands', async () => {
  await open();
  openTool('straight');
  aim(WAYS.flat, 0.6);
  await still();
  goOn();
  await until(() => tool().step === 'check');
  await still();
  changeJoin({ kind: 'none' });
  await still();
  cancelModel();
  aim(WAYS.flat, 0.3);
  await still();
  goOn();
  // Still being worked out: there is nothing to take back but the check itself.
  expect([tool().step, tool().line, tool().cut]).toEqual(['check', null, null]);
  undoModel();
  expect(tool().step).toBe('choose');
  await still();
  goOn();
  await until(() => tool().step === 'check' && !!tool().cut);
  await still();
  const { min, max } = model().now.parts[0]!, at = min[2] + 0.3 * (max[2] - min[2]);
  for (const [, , z] of tool().line!) expect(z).toBeCloseTo(at, 1);
  closeTool();
});

describe('The cut along a whole edge', () => {
  const place = (x: number) => toolSpot('0', [x, -200, 11 + model().now.parts[0]!.min[2] + 28], [0, 1, 0]);
  /** Answers `cutTry` with a refusal as long as `no` says so. */
  const refuse = (no: () => boolean): (() => void) => {
    const was = run.model['cutTry']!;
    run.model['cutTry'] = (...args) => (no() ? { ok: false, message: 'Not this way.', stretch: null } : was(...args));
    return () => { run.model['cutTry'] = was; };
  };

  it('stops while the taper of the second of two arms is tried, with both on again and both clicks kept', async () => {
    openTool('click');
    place(42);
    await still();
    place(-42);
    await until(() => tool().picked?.areas.length === 2 && canGoOn(tool(), model()));
    goOn();
    await until(() => tool().step === 'check' && canGoOn(tool(), model()));
    const before = tool(), state = model(), was = run.model['cutTry']!;
    let tries = 0;
    run.model['cutTry'] = (...args: unknown[]) => (++tries === 2 ? new Promise<never>(() => undefined) : was(...args));
    try {
      goOn();
      await until(() => tries === 2);
      expect(model().now.parts).toHaveLength(2);
      expect(stopHandCut()).toBe(true);
      await until(() => canGoOn(tool(), model()));
      expect([tries, tool().step, tool().points === before.points, tool().area === before.area, tool().problem]).toEqual([2, 'check', true, true, null]);
      expect([model().now.parts.map((p) => p.key), model().past.length, model().busy]).toEqual([['0'], state.past.length, null]);
    } finally { run.model['cutTry'] = was; }
    closeTool();
  }, 120_000);

  it('stops a whole edge cut without trying the next way or losing clicks', async () => {
    openTool('click');
    place(42);
    await still();
    place(-42);
    await until(() => tool().picked?.areas.length === 2 && canGoOn(tool(), model()));
    goOn();
    // Without a connector both come off along their whole edge; with one each is tried with a taper first (below).
    holdArea(false);
    const before = tool(), state = model(), cut = run.model['cutOut']!;
    const held = vi.fn((...args: unknown[]) => {
      (args[6] as (stage: string, n: number) => void)('shaping', 2);
      return new Promise<never>(() => undefined);
    });
    run.model['cutOut'] = held;
    try {
      goOn();
      await until(() => held.mock.calls.length > 0);
      expect(useHandCut.getState().active?.note).toContain('another');
      expect(stopHandCut()).toBe(true);
      await still();
      expect(held).toHaveBeenCalledTimes(1);
      expect(model().now).toBe(state.now);
      expect(tool().points).toBe(before.points);
      expect(tool().area).toBe(before.area);
      expect(tool().problem).toBeNull();
      holdArea(true);
      expect(tool().area?.hold).toBe(true);
    } finally { run.model['cutOut'] = cut; }
  }, 120_000);

  it('takes two arms off at once, each with its own name, and Undo and Redo keep both; the connector switch ends the Redo', async () => {
    await open();
    openTool('click');
    place(42);
    await still();
    place(-42);
    await until(() => tool().picked?.areas.length === 2 && canGoOn(tool(), model()));
    // This figure is too plain for names to be found, so they are given here.
    useCutTool.setState((t) => ({ picked: { ...t.picked!, areas: t.picked!.areas.map((q) => ({ ...q, name: q.at[0] > 0 ? 'Left arm' : 'Right arm' })) } }));
    goOn();
    expect([tool().step, !!tool().area, tool().cut]).toEqual(['check', true, null]);
    holdArea(false);
    goOn();
    await until(() => tool().step === 'done' && !model().busy);
    const names = () => model().now.parts.map((p) => model().names[p.key]).filter(Boolean).sort();
    expect([model().now.parts.length, tool().made!.others?.length, names()]).toEqual([3, 1, ['Left arm', 'Right arm']]);
    // The name goes to the piece that was clicked: the arm to the right of the picture is the figure's left one.
    const left = model().now.parts.find((p) => model().names[p.key] === 'Left arm')!;
    expect(left.min[0]).toBeGreaterThan(0);
    undoModel();
    await until(() => tool().step === 'check' && !!tool().area);
    expect(model().now.parts.length).toBe(1);
    redoModel();
    await until(() => tool().step === 'done');
    expect([model().now.parts.length, names()]).toEqual([3, ['Left arm', 'Right arm']]);
    // On to the next one and back: it still knows that two came off.
    const { made } = tool();
    goOn();
    expect(tool().step).toBe('choose');
    undoModel();
    expect([tool().step, tool().made]).toEqual(['done', made]);
    undoModel();
    await until(() => tool().step === 'check' && !!tool().area);
    expect(toolSteps(tool(), model()).forth).toBe(true);
    holdArea(true);
    expect(toolSteps(tool(), model()).forth).toBe(false);
    closeTool();
  // Two whole parts by hand, each weighed against other ways and cut once more with the exact edge (`weighed`), and both made again by Redo:
  // with the flat back of cleanup 26 each of those cuts is slower, 114 s on the test machine where the file's 60 s were enough before.
  }, 480_000);

  it('gives each of two arms that were clicked at once the joint it has alone: a taper from the seam and a flat face, in one step to undo', async () => {
    const jointOf = (key: string) => { const p = model().now.parts.find((q) => q.key === key)!, x = p.shape.cut.positions.filter((_, i) => i % 3 === 0).map(Math.abs); return { mm3: p.volumeMm3, deepMm: x.reduce((a, b) => Math.max(a, b)) - x.reduce((a, b) => Math.min(a, b)), flats: p.flats?.length ?? 0 }; };
    await open();
    await checkArm();
    await until(() => tool().tried);
    goOn();
    await until(() => tool().step === 'done' && !model().busy);
    const alone = jointOf(tool().made!.piece);
    closeTool();
    await open();
    openTool('click');
    place(42);
    await still();
    place(-42);
    await until(() => tool().picked?.areas.length === 2 && canGoOn(tool(), model()));
    goOn();
    await until(() => tool().step === 'check' && canGoOn(tool(), model()));
    goOn();
    await until(() => tool().step === 'done' && !model().busy);
    const { piece, body, others } = tool().made!, parts = model().now.parts.map((p) => [p.key, p.volumeMm3]);
    expect([parts.length, others?.length, model().past.length]).toEqual([3, 1, 1]);
    for (const key of [piece, others![0]!]) {
      const { mm3, deepMm, flats } = jointOf(key);
      expect(mm3 / alone.mm3).toBeCloseTo(1, 2);
      expect(Math.abs(deepMm - alone.deepMm)).toBeLessThan(0.1);
      expect(flats).toBeGreaterThan(0);
    }
    expect(model().now.parts.find((p) => p.key === body)!.volumeMm3).toBeGreaterThan(100_000);
    undoModel();
    await until(() => tool().step === 'check' && !!tool().area);
    expect(model().now.parts).toHaveLength(1);
    redoModel();
    await until(() => tool().step === 'done');
    expect(model().now.parts.map((p) => [p.key, p.volumeMm3])).toEqual(parts);
    closeTool();
    // Kept and opened again it is the same, and still one step.
    await quiet();
    const made = await files();
    await open(run.kept as object);
    expect([model().now.parts.length, model().past.length]).toEqual([3, 1]);
    expect(await files()).toEqual(made);
  }, 240_000);

  it('measures the wall behind a taper by one number: what a cut may leave the check lets pass, also with room behind the seams, and what was kept with less it tells', async () => {
    const { Manifold: M } = await loadEngine(), ring = Array.from({ length: 60 }, (_, i): Vec3 => [8 * Math.cos((Math.PI * i) / 30), 8 * Math.sin((Math.PI * i) / 30), 0]), { deepMm, flatGapMm, wallMm } = splitterDefaults.taperCut, taper = { way: [0, 0, 1] as Vec3, on: 'part' as const, shape: taperShape() };
    /** A post on a plate that keeps so much behind the joint of the post. */
    const faults = async (left: number, sizes: object) => {
      const high = left + deepMm + flatGapMm, g = M.union([M.cube([60, 60, high], true).translate([0, 0, -high / 2]), M.cylinder(20, 8, 8, 64)]).refineToLength(1.5).getMesh();
      const bytes = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer, whole = { ...plain, tallMm: 20 + high };
      await open(whole, bytes);
      const line = ring.map(([x, y]) => [x, y, model().now.parts[0]!.min[2] + high]);
      await open({ ...whole, version: 4, cuts: [{ part: '0', taper: { ...taper, line, sizes } }] }, bytes);
      expect(model().now.parts).toHaveLength(2);
      await tryParts();
      return triedNow(model())!.faults.filter((f) => f.kind === 'thin').map((f) => [f.joint, Math.round(10 * f.mm) / 10]);
    };
    const { wallMm: _, ...unmeasured } = taperSizes();
    expect(await faults(wallMm + 0.05, taperSizes())).toEqual([]);
    expect(await faults(0.8, unmeasured)).toEqual([[true, 0.8]]);
  }, 120_000);

  it('leaves the steps of an earlier check behind', async () => {
    await open();
    await checkArm();
    changeJoin({ kind: 'none' });
    await still();
    cancelModel();
    expect(tool().step).toBe('choose');
    place(-42);
    await until(() => tool().picked?.areas.length === 2 && canGoOn(tool(), model()));
    goOn();
    await until(() => !!tool().area);
    expect(toolSteps(tool(), model()).forth).toBe(false);
    undoModel();
    expect(tool().step).toBe('choose');
    closeTool();
  });

  it('is offered where the line cannot be cut, and Undo goes back to the connector before; not where only that connector was refused', async () => {
    await open();
    await checkArm();
    const kind = tool().join!.kind, other = kind === 'pin' ? 'peg' : 'pin';
    let on = true;
    const back = refuse(() => on);
    try {
      changeJoin({ kind: other });
      await until(() => !!tool().area);
      expect(tool().cut).toBeNull();
      on = false;
      undoModel();
      await until(() => !tool().area && !!tool().cut && !tool().working);
      expect(tool().join!.kind).toBe(kind);
      // It was tried and can be made: from here on a refusal is about the connector.
      await until(() => tool().tried);
      on = true;
      changeJoin({ kind: other });
      await until(() => !!tool().problem);
      expect([tool().area, tool().problem!.text]).toEqual([null, 'Not this way.']);
    } finally { back(); }
    closeTool();
  });
});

it('gives no area for a line that the triangles of the part cannot follow, also where their long edges cross it', async () => {
  const { Manifold: M } = await loadEngine(), g = M.cube([40, 40, 84], true).getMesh();
  await open(plain, writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer);
  const { min, max } = model().now.parts[0]!, corners = [[max[0], min[1]], [max[0], max[1]], [min[0], max[1]], [min[0], min[1]]] as const;
  for (const share of [0.2, 0.35, 0.5, 0.65, 0.8]) for (const wave of [0, 3]) {
    const belt = corners.flatMap(([x, y], i) => { const [u, v] = corners[(i + 1) % 4]!; return Array.from({ length: 10 }, (_, k): Vec3 => [x + (k / 10) * (u - x), y + (k / 10) * (v - y), min[2] + share * (max[2] - min[2]) + wave * Math.sin((k * Math.PI) / 5)]); });
    expect(await askModel((a) => a.areaInside('0', belt)), `${share} ${wave}`).toBeNull();
  }
});

describe('choose by name on every part there is', () => {
  it('works on a kept split opened again, on the other part, after a cut and after Undo, on a figure of one color', async () => {
    const { mesh } = makeDoll(await loadEngine(), 'tall', { edgeMm: 2.4 }), high = mesh.positions.filter((_, i) => i % 3 === 2), low = high.reduce((a, b) => Math.min(a, b)), tall = high.reduce((a, b) => Math.max(a, b)) - low;
    await open({ ...plain, tallMm: tall, cuts: [{ part: '0', at: null, plane: { normal: [0, 0, 1], point: [0, 0, tall / 2] } }] }, writeBinaryStl([mesh]).slice().buffer as ArrayBuffer);
    expect(model().now.parts).toHaveLength(2);
    /** Every name of the part the tool is on, chosen one after the other. */
    const all = async (): Promise<string[]> => {
      await until(() => tool().looked);
      const names = tool().names.map((n) => n.name);
      for (const one of tool().names) { pickNamed(one); await until(() => tool().problem !== null || [one.name, one.name.replace(/ \d+$/, '')].includes(tool().picked?.areas[0]?.name ?? '')); expect([one.name, tool().problem]).toEqual([one.name, null]); }
      return names;
    };
    openTool('click');
    const first = tool().part!, here = await all(), [other] = otherParts(tool(), model());
    // The list of the other part, without a click on it: it is the one that is worked on from then on.
    namesOfPart(other!);
    expect([tool().part, model().selected, tool().points]).toEqual([other, other, []]);
    const there = await all(), upper = model().now.parts.reduce((a, b) => (b.min[2]! > a.min[2]! ? b : a)).key;
    // In one colour there are no eyes to tell a head from the top of long hair, and the open end of a skirt is no leg: a place, and no wrong name.
    expect([here, there].map((l) => l.length > 0)).toEqual([true, true]);
    expect([...here, ...there].filter((n) => !/^Part, (top|bottom|left|right|front|back)( \d+)?$/.test(n))).toEqual([]);
    closeTool();
    // Cut once more, straight through the lower part, and taken back: the names are those of before.
    const lower = model().now.parts.find((p) => p.key !== upper)!;
    useModel.setState({ selected: lower.key });
    openTool('straight');
    await until(() => canGoOn(tool(), model()));
    goOn();
    await until(() => tool().step === 'check');
    await still();
    changeJoin({ kind: 'none' });
    await still();
    goOn();
    await until(() => tool().step === 'done' && !model().busy);
    closeTool();
    openTool('click');
    expect(otherParts(tool(), model())).toHaveLength(model().now.parts.length - 1);
    await all();
    closeTool();
    undoModel();
    await quiet();
    useModel.setState({ selected: lower.key });
    openTool('click');
    expect(await all()).toEqual(first === lower.key ? here : there);
    closeTool();
  }, 180_000);
});

describe('one stroke across a limb', () => {
  /** From the front, over the arm to the right of the picture, `to` mm above or below its middle. */
  const stroke = (from: number, to: number, x = 42) => { const mid = 11 + model().now.parts[0]!.min[2] + 28, eye: Vec3 = [x, -200, mid]; return toolKnife(eye, Array.from({ length: 9 }, (_, i): Vec3 => [0, 200, from + ((to - from) * i) / 8])); };
  it('gives the whole closed line, which is checked and cut as any other, in one step to undo', async () => {
    await open();
    openTool('draw');
    // Dots are still what it starts with, and a stroke is nothing then.
    expect([knifeOn(tool(), model()), stroke(20, -20), knifeMissed()]).toEqual([false, false, false]);
    setKnife(true);
    expect(knifeMissed()).toBe(true);
    expect(tool().problem?.text).toContain('all the way across');
    expect(stroke(20, 0)).toBe(true);
    await until(() => !tool().working && !!tool().problem);
    expect([tool().problem!.text, tool().step, model().dots!.points]).toEqual([expect.stringContaining('begin beside the part'), 'choose', []]);
    stroke(20, -20);
    await until(() => tool().step === 'check');
    await still();
    const { points, closed } = model().dots!, span = (k: number): number => Math.max(...points.map((p) => p[k]!)) - Math.min(...points.map((p) => p[k]!));
    expect(closed).toBe(true);
    // Straight in the way it is looked at, and all round the arm, which is 16 mm thick.
    expect(span(0)).toBeLessThan(0.6);
    expect(span(1)).toBeGreaterThan(14);
    cancelTool();
    await until(() => tool().step === 'choose');
    undoTool();
    await until(() => model().dots!.closed);
    undoTool();
    await until(() => !model().dots!.points.length);
    // The next one is a stroke again.
    await until(() => knifeOn(tool(), model()));
    stroke(20, -20);
    await until(() => tool().step === 'check');
    await still();
    goOn();
    await until(() => tool().step === 'done');
    expect(model().now.parts).toHaveLength(2);
    undoModel();
    await until(() => model().now.parts.length === 1);
    closeTool();
  }, 120_000);
  it('a stroke that was still looked for when the tool was closed puts nothing down', async () => {
    await open();
    openTool('draw');
    setKnife(true);
    stroke(20, -20);
    closeTool();
    await quiet();
    await new Promise((r) => setTimeout(r, 300));
    expect([model().dots, tool().kind]).toEqual([null, null]);
    setKnife(false);
  }, 60_000);
});
