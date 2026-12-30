/**
 * What the repair tools leave with the design, by the app's own code with its worker run here: protected places are there again when it is opened,
 * and a rebuilt place is saved only once it is kept.
 */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import type { Vec3 } from '@charm-studio/mesh';
import { box } from '../../../../packages/mesh/test/shapes';
import type { Recipe } from './recipe';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, saved: [] as { name: string; bytes: Uint8Array }[], said: [] as string[], kept: null as unknown }));
// Each worker's code runs here. What goes to it and comes back is copied, as between the page and a worker.
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: 'pegs' | 'model' }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: (text: string) => run.said.push(text) }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: (bytes: Uint8Array, name: string) => run.saved.push({ name, bytes }) }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: 'pegs' | 'model'; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
await import('./sculpt');
const { leaveSculpt, openSculpt, sculptStroke, useSculpt } = await import('./sculpt'), { letGo, useKept } = await import('./kept'), { goRebuild, keepRebuilt, useRebuilt } = await import('./rebuilt');
const { renamePart, setHollow, setPegs, setLay, layForPrint, setStay, keep, modelLibrary, openKeptModel, loopAround, quiet, redoModel, resizeModel, closeModel, openModelFile, saveParts, startRebuild, undoModel, useModel } = await import('./model');


const stored = (): Recipe => run.kept as Recipe, settle = async (): Promise<void> => { for (let i = 0; i < 400; i++) { await new Promise((r) => setTimeout(r, 5)); if (!useModel.getState().busy && !useSculpt.getState().opening && i > 6) break; } await quiet(); await new Promise((r) => setTimeout(r, 90)); };
const open = async (recipe: unknown): Promise<void> => {
  run.said.length = 0;
  const data = writeBinaryStl([box(40, 40, 10)]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Block' }, fileName: 'block.stl', data, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never);
  await openKeptModel('kept');
  await settle();
};
const plain = { version: 1, checked: 1, tallMm: 10, turns: 0, cuts: [], names: {} }, eye: Vec3 = [0, 0, 60], down = (x: number, y = 0): Vec3 => { const l = Math.hypot(x, y, 50); return [x / l, y / l, -50 / l]; };
const top = (): number[] => { const { positions } = useModel.getState().now.parts[0]!.shape; return Array.from(positions).filter((_, i) => i % 3 === 2 && positions[i]! > 10.0005); };
const stroke = (xs: number[]): void => { sculptStroke(eye, [down(xs[0]!)], 'down'); for (const x of xs.slice(1)) sculptStroke(eye, [down(x)], 'move'); sculptStroke(eye, [down(xs.at(-1)!)], 'up'); };
const brushed = async (kind: 'protect' | 'puff', xs: number[]): Promise<void> => { openSculpt(); await settle(); useSculpt.setState({ kind, wideMm: 8, strength: 1, stops: false }); stroke(xs); await settle(); leaveSculpt(); await settle(); };
beforeAll(() => { vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; }); });
beforeEach(async () => { run.kept = null; await open(plain); });

it('protected places are there again when the design is opened, on a model of a few large triangles too', async () => {
  await brushed('protect', [-1, 0, 1]);
  expect(useKept.getState().some).toBe(true);
  const saved = stored();
  expect(saved.kept).toMatchObject({ cuts: 0 });
  await open(saved);
  expect(useKept.getState().some).toBe(true);
  // A brush over all of it leaves them as they are, now and in what is made again of the step.
  await brushed('puff', [-9, -6, -3, 0, 3, 6, 9]);
  expect(top().length).toBeGreaterThan(10);
  const { positions } = useModel.getState().now.parts[0]!.shape, middle = (): number => Math.max(...Array.from({ length: positions.length / 3 }, (_, v) => (Math.hypot(positions[3 * v]!, positions[3 * v + 1]!) < 2 && positions[3 * v + 2]! > 9 ? positions[3 * v + 2]! : 0)));
  expect(middle()).toBe(10);
  const after = stored();
  expect(after.cuts).toHaveLength(1);
  expect(after.kept).toMatchObject({ cuts: 1 });
  await open(after);
  expect([useModel.getState().problem, useKept.getState().some, run.said]).toEqual([null, true, []]);
  expect(useModel.getState().now.parts[0]!.shape.positions).toEqual(positions);
  // Taken back they go with the model before, and let go they are gone for good.
  undoModel();
  await settle();
  expect(useKept.getState().some).toBe(true);
  await letGo();
  await settle();
  expect(stored().kept).toBeUndefined();
}, 60_000);
it('says so when what was saved of them does not fit, or the model gets another size', async () => {
  await open({ ...plain, kept: { cuts: 0, faces: [4000, 3] } });
  expect(useKept.getState().some).toBe(false);
  expect(run.said.join()).toContain('protected');
  await open({ ...plain, kept: 'broken' });
  expect(useModel.getState().phase).toBe('open');
  expect(run.said.join()).toContain('protected');
  await open(plain);
  await brushed('protect', [0]);
  run.said.length = 0;
  await resizeModel(20, 0);
  await settle();
  expect(useKept.getState().some).toBe(false);
  expect(run.said.join()).toContain('protected');
  expect(stored().kept).toBeUndefined();
}, 60_000);
it('a rebuilt place is saved once it is kept, and not before', async () => {
  const rebuilt = async (): Promise<void> => {
    startRebuild();
    loopAround('0', eye, Array.from({ length: 24 }, (_, i) => down(5 * Math.cos((i * Math.PI) / 12), 5 * Math.sin((i * Math.PI) / 12))));
    await settle();
    await goRebuild();
    await settle();
    expect(useRebuilt.getState().review).not.toBeNull();
    expect(useModel.getState().now.cuts).toHaveLength(1);
  };
  await rebuilt();
  expect(stored()?.cuts ?? []).toEqual([]);
  undoModel();
  await settle();
  expect(stored()?.cuts ?? []).toEqual([]);
  // What was not wanted does not come back by Redo either, where nobody would be asked again.
  expect(useModel.getState().future).toEqual([]);
  redoModel();
  await settle();
  expect(useModel.getState().now.cuts).toEqual([]);
  await rebuilt();
  // Until that is answered nothing else is done to it, and no files are made of it.
  await resizeModel(20, 0);
  await saveParts();
  expect(run.saved).toEqual([]);
  expect(useModel.getState().problem).toContain('rebuilt place');
  keepRebuilt();
  await settle();
  expect(stored().cuts).toHaveLength(1);
  // Once it is kept it is a step like any other.
  undoModel();
  await settle();
  redoModel();
  await settle();
  expect(stored().cuts).toHaveLength(1);
}, 60_000);
it('what is protected is saved as it was while a rebuilt place is only looked at', async () => {
  await brushed('protect', [-1, 0, 1]);
  const before = stored().kept;
  expect(before).toMatchObject({ cuts: 0 });
  startRebuild();
  loopAround('0', eye, Array.from({ length: 24 }, (_, i) => down(12 + 5 * Math.cos((i * Math.PI) / 12), 5 * Math.sin((i * Math.PI) / 12))));
  await settle();
  await goRebuild();
  await settle();
  expect(useModel.getState().problem).toBeNull();
  expect(useRebuilt.getState().review).not.toBeNull();
  keep();
  await settle();
  // Its triangles have other numbers once the place is rebuilt: those of the model that is saved count.
  expect(stored().cuts).toEqual([]);
  expect(stored().kept).toEqual(before);
  await open(stored());
  expect([useKept.getState().some, run.said]).toEqual([true, []]);
}, 60_000);
it('Undo works again when the brushes were open, another model was begun and that was given up', async () => {
  await brushed('puff', [-6, 0, 6]);
  expect(useModel.getState().past.length).toBeGreaterThan(0);
  openSculpt();
  await settle();
  expect(useModel.getState().handSteps).toEqual({ back: false, forth: false });
  // A file that is not read yet: it is given up before it comes.
  let come: (v: ArrayBuffer) => void = () => undefined;
  const other = openModelFile({ name: 'other.stl', arrayBuffer: () => new Promise((r) => { come = r; }) } as unknown as File);
  await vi.waitFor(() => expect(useModel.getState().phase).toBe('opening'));
  closeModel();
  come(new ArrayBuffer(8));
  await other;
  await settle();
  expect(useModel.getState().phase).toBe('open');
  expect(useSculpt.getState().open).toBe(false);
  expect(useModel.getState().past.length).toBeGreaterThan(0);
  // While this is set the buttons of the app go by the brushes, not by the steps of the model.
  expect(useModel.getState().handSteps).toBeNull();
  undoModel();
  await settle();
  expect(top()).toEqual([]);
}, 60_000);
it('while the parts of a plan are gone over no brush opens and what is protected stays', async () => {
  await brushed('protect', [-1, 0, 1]);
  const before = stored().kept, plan = { cut: true, part: '0', items: [] } as unknown as NonNullable<ReturnType<typeof useModel.getState>['plan']>;
  expect(before).toMatchObject({ cuts: 0 });
  useModel.setState({ plan });
  openSculpt();
  await letGo();
  await settle();
  expect(useSculpt.getState().open).toBe(false);
  expect(useModel.getState().plan).toBe(plan);
  expect(useModel.getState().problem).toContain('gone over');
  expect(useKept.getState().some).toBe(true);
  expect(stored().kept).toEqual(before);
  useModel.setState({ plan: null });
  openSculpt();
  expect(useSculpt.getState().open).toBe(true);
}, 60_000);

it.each([
  ['hollow', () => setHollow('0.1', { on: true })],
  ['wall', () => setHollow('0.1', { wallMm: 2.8 })],
  ['solid bottom', () => setHollow('0.1', { solidMm: 2 })],
  ['holes', () => setPegs({ on: true })],
  ['name', () => renamePart('0.1', '  West  ')],
  ['orientation', () => setLay(true)],
  ['one standing part', () => setStay('0.1', true)],
] as const)('records %s once and leaves the cut in place', async (what, choose) => {
  await open({ ...plain, cuts: [{ part: '0', plane: { normal: [1, 0, 0], point: [0, 0, 0] }, at: null }] });
  const state = useModel.getState, { now, past } = state();
  expect(now.parts).toHaveLength(2);
  const choices = () => { const { hollow, names, lay, pegs } = state(); return { hollow, names, lay, pegs }; };
  const before = choices();
  choose();
  const after = choices();
  expect(after).not.toEqual(before);
  choose();
  expect(state().past).toHaveLength(past.length + 1);
  undoModel();
  expect(choices()).toEqual(before);
  expect(state().now).toBe(now);
  setHollow('0.1', { on: false });
  setStay('0.1', false);
  setLay(false);
  setPegs({ on: false });
  renamePart('0.1', '');
  expect(state().future).toHaveLength(1);
  redoModel();
  // "Leave them as they stand", said in between, stays said: Redo brings back its own choice and leaves that word.
  expect(choices()).toEqual(what === 'orientation' ? after : { ...after, lay: { ...after.lay, auto: false } });
  expect(state().now).toBe(now);
  undoModel();
  await settle();
}, 60_000);

it('takes a word about turning the parts as said, also when nothing turns, without a step', async () => {
  await open({ ...plain, cuts: [{ part: '0', plane: { normal: [1, 0, 0], point: [0, 0, 0] }, at: null }] });
  const state = useModel.getState, steps = state().past.length;
  setLay(false);
  expect(state().past).toHaveLength(steps);
  const leave = layForPrint();
  expect(state().lay.on).toBe(false);
  leave?.();
  await open({ ...plain, cuts: [{ part: '0', plane: { normal: [1, 0, 0], point: [0, 0, 0] }, at: null }] });
  layForPrint();
  expect(state().lay).toMatchObject({ on: true, auto: true });
  setLay(true);
  await quiet();
  expect(state().lay.auto).toBeUndefined();
  expect((stored() as { lay?: { on: boolean } }).lay?.on).toBe(true);
}, 60_000);

it('undoes and redoes Clear in the worker and saved design together', async () => {
  await brushed('protect', [-9, -8]);
  await brushed('protect', [8, 9]);
  const before = stored().kept, state = useModel.getState, count = state().past.length;
  const guard = () => run.model.keptOn!('0');
  expect(before).toBeDefined();
  await letGo();
  await letGo();
  await settle();
  expect(guard()).toBeNull();
  expect(state().past).toHaveLength(count + 1);
  undoModel();
  await settle();
  expect(guard()).toMatchObject({ faces: before!.faces });
  expect(stored().kept).toEqual(before);
  expect(useKept.getState().some).toBe(true);
  redoModel();
  await settle();
  expect(guard()).toBeNull();
  expect(stored().kept).toBeUndefined();
  expect(useKept.getState().some).toBe(false);
}, 60_000);

it('reopens saved hollow and name choices without adding history', async () => {
  const hollow = { '0': { on: false, wallMm: 2.8, solidMm: 2 } }, names = { '0': 'Block' };
  await open({ ...plain, hollow, names });
  const state = useModel.getState;
  expect(state()).toMatchObject({ names, hollow, past: [], future: [] });
  setHollow('0', { wallMm: 3.2 });
  setHollow('0', { wallMm: 3.6 });
  undoModel();
  expect(state().hollow['0']!.wallMm).toBe(3.2);
  undoModel();
  expect(state().hollow).toEqual(hollow);
  redoModel();
  redoModel();
  expect(state().hollow['0']!.wallMm).toBe(3.6);
  await settle();
  await open(stored());
  expect(state().hollow['0']!.wallMm).toBe(3.6);
  expect(state().past).toHaveLength(0);
}, 60_000);
