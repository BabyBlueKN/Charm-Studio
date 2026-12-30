/** What was chosen for printing the parts of a split that was kept beside others: the app's own code with both its workers, run here. */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine, type Vec3 } from '@charm-studio/mesh';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, kept: null as unknown }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: 'pegs' | 'model' }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: 'pegs' | 'model'; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
const { cutWith, keepSplit, modelLibrary, openKeptModel, quiet, redoModel, takeSplit, undoModel, useModel } = await import('./model');
const { changeOwn, ownOf, setOwn, splitSubject } = await import('../printing/ownPrint');
const { leaveOut, leftOutOf } = await import('../printing/printedAlready');
const { dropChoices } = await import('../printing/splitPrint');

const s = useModel.getState, head = '0.2', subject = splitSubject('kept');
let data: ArrayBuffer;
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), g = M.union([M.cube([30, 24, 60], true), M.sphere(17, 48).translate([0, 0, 40])]).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);
const flat = (z: number) => ({ part: '0', plane: { normal: [0, 0, 1] as Vec3, point: [0, 0, z] as Vec3 }, at: null });
async function open(): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data, recipe: { version: 2, checked: 1, tallMm: 87, turns: 0, cuts: [flat(60)], names: { [head]: 'Head' }, pegs: { on: true, gapMm: 0.15, layout: 8 } } } as never);
  await openKeptModel('kept');
  await quiet();
  expect([s().problem, s().id]).toEqual([null, 'kept']);
}
const chosen = (): unknown => [ownOf(subject).parts, leftOutOf(subject).done];
const step = async (does: () => unknown): Promise<void> => { await does(); await quiet(); expect(s().problem).toBeNull(); };
const first = [{ [head]: { wall_loops: '4' } }, [head]], second = [{ [head]: { wall_loops: '6' } }, []];
beforeEach(async () => {
  setOwn(subject, { all: {}, parts: {} });
  leaveOut(subject, { done: [] }, splitSubject(null));
  await open();
  changeOwn(subject, head, 'wall_loops', '4');
  leaveOut(subject, { done: [head] }, splitSubject(null));
  await step(keepSplit);
  expect(s().splits).toHaveLength(1);
}, 60_000);

it('each split has its own settings and its own printed parts, also through Undo and Redo', async () => {
  await step(undoModel);
  await step(() => cutWith(flat(40), 1, null));
  expect(chosen()).toEqual([{}, []]);
  changeOwn(subject, head, 'wall_loops', '6');
  await step(() => takeSplit(s().splits[0]!.id));
  expect(chosen()).toEqual(first);
  await step(undoModel);
  expect(chosen()).toEqual(second);
  await step(redoModel);
  expect(chosen()).toEqual(first);
  await step(() => takeSplit(s().splits[1]!.id));
  expect(chosen()).toEqual(second);
}, 120_000);

it('what is changed while a kept split is in view goes with it', async () => {
  changeOwn(subject, head, 'wall_loops', '5');
  await step(undoModel);
  await step(() => cutWith(flat(40), 1, null));
  await step(() => takeSplit(s().splits[0]!.id));
  expect(chosen()).toEqual([{ [head]: { wall_loops: '5' } }, [head]]);
}, 120_000);

it('one that was kept before its choices were loses nothing when another cut is made', async () => {
  dropChoices(s().splits[0]!.id);
  await step(undoModel);
  await step(() => cutWith(flat(40), 1, null));
  expect(chosen()).toEqual([{}, []]);
  await step(() => takeSplit(s().splits[0]!.id));
  expect(chosen()).toEqual(first);
}, 120_000);

it('the same cut again has its choices back, and settings for all parts are the same in every split', async () => {
  await step(undoModel);
  await step(() => cutWith(flat(40), 1, null));
  changeOwn(subject, null, 'wall_loops', '3');
  await step(undoModel);
  await step(() => takeSplit(s().splits[0]!.id));
  expect(chosen()).toEqual(first);
  expect(ownOf(subject).all).toEqual({ wall_loops: '3' });
}, 120_000);
