/**
 * The splitting tools without a screen (CX-56): the app's own code with its three workers, run here, on a figure made here. What is checked is
 * what is cut, what is kept is made again byte for byte, and one Undo takes back one step.
 */
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine, type TriMesh, type Vec3 } from '@charm-studio/mesh';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
type Of = 'pegs' | 'model' | 'pick';
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, pick: {} as Jobs, saved: [] as { name: string; bytes: Uint8Array }[], kept: null as unknown }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : jobs['under'] ? 'pick' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: Of }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: (bytes: Uint8Array, name: string) => run.saved.push({ name, bytes }) }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: Of; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : String(url).includes('pick.worker') ? 'pick' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
await import('./pick.worker');
const { modelLibrary, openKeptModel, closeModel, quiet, saveParts, useModel, askModel, undoModel, redoModel, cancelModel, aim, putDots, WAYS } = await import('./model');
const { changeJoin, closeTool, goOn, openTool, toolSpot, useCutTool, canGoOn, toolSteps, slidePlug, setAct, setBrush, sizeArea, sizeDone, takeBackOut, toolStroke, openInPlan } = await import('./cutTool');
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
    expect(tool().picked!.areas).toMatchObject([{ loops: 1 }]);
    expect(model().now.parts).toHaveLength(1);
    const { plug, join } = tool();
    expect(join!.kind).toBe('taper');
    expect(plug!.plugMm).toBeCloseTo(splitterDefaults.loopPlug.heightMm, 0);
    goOn();
    await until(() => tool().step === 'done');
    const { piece, body } = tool().made!, [a, b] = [piece, body].map((k) => model().now.parts.find((p) => p.key === k)!), whole = model().past[0]!.parts[0]!.volumeMm3;
    // Every corner of the plug and of its hole, as they were shown, is one of the two parts; what is missing of the whole is the room round the plug.
    const [has, other] = plug!.on === 'part' ? [a!, b!] : [b!, a!];
    const cutOf = (p: typeof has): Float32Array => p.shape.cut.positions;
    expect(join!.on).toBe(plug!.on);
    expect(farthest(plug!.plug!, cutOf(has))).toBeLessThan(0.02);
    expect(farthest(plug!.hole!, cutOf(other))).toBeLessThan(0.02);
    expect(farthest(plug!.hole!, cutOf(has))).toBeGreaterThan(0.1);
    expect(whole - a!.volumeMm3 - b!.volumeMm3).toBeGreaterThan(0);
    expect(whole - a!.volumeMm3 - b!.volumeMm3).toBeLessThan(0.02 * whole);
    expect(model().past).toHaveLength(1);
    undoModel();
    expect([tool().step, model().now.parts.length]).toEqual(['check', 1]);
    await still();
    expect(tool().plug!.plugMm).toBe(plug!.plugMm);
    redoModel();
    expect([tool().step, model().now.parts.length]).toEqual(['done', 2]);
  }, 120_000);

  it('is made again byte for byte when it is opened, whatever the sizes are by then', async () => {
    await checkArm();
    changeJoin({ shape: { ...tool().join!.shape, heightMm: 5 }, on: 'body' });
    await still();
    goOn();
    await until(() => tool().step === 'done');
    closeTool();
    const made = await files();
    expect(Object.keys(made)).toHaveLength(2);
    await vi.waitFor(() => expect((run.kept as { cuts: unknown[] }).cuts).toHaveLength(1));
    const kept = run.kept as object, sizes = splitterDefaults.loopPlug as { endGapMm: number; wallMm: number; mostPoints: number };
    expect(kept).toMatchObject({ cuts: [{ part: '0', seams: 18, outline: { on: 'body', shape: { heightMm: 5 } } }] });
    const was = { ...sizes };
    try {
      Object.assign(sizes, { endGapMm: 1, wallMm: 2, mostPoints: 100 });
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
    await slidePlug({ heightMm: 6 });
    // Only seen while it is dragged.
    expect(tool().join!.shape.heightMm).toBe(4);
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
  it('gets its connector with the cut, on the side that was chosen, and None stays none', async () => {
    for (const kind of ['pin', 'none'] as const) {
      openTool('straight');
      aim(WAYS.flat, 0.6);
      await still();
      goOn();
      await until(() => tool().step === 'check');
      await still();
      expect(tool().cut!.flat).toBe(true);
      expect(tool().join!.kind).toBe('peg');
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

it('says that a connector of the joint has no room on a small flat cut, in place of showing the bare face', async () => {
  // A rod 2.6 mm thick, cut level across its middle.
  const { Manifold: M } = await loadEngine(), g = M.cylinder(30, 1.3, 1.3, 48, true).refineToLength(1).getMesh();
  await open({ ...plain, tallMm: 30 }, writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer);
  const z = 15 + model().now.parts[0]!.min[2];
  openTool('draw');
  putDots('0', Array.from({ length: 8 }, (_, i): Vec3 => [1.3 * Math.cos((Math.PI * i) / 4), 1.3 * Math.sin((Math.PI * i) / 4), z]));
  await until(() => tool().step === 'check' && !!tool().cut && !tool().working);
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
