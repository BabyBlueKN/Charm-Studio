import { expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine } from '@charm-studio/mesh';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, said: [] as string[], kept: null as unknown }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: 'pegs' | 'model' }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: (text: string) => run.said.push(text) }));

vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: 'pegs' | 'model'; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
const { cutWith, modelLibrary, openKeptModel, quiet, redoModel, undoModel, useModel } = await import('./model');
const { readRecipe } = await import('./recipe');

it('keeps a shared joint through Undo, Redo and reopening, and explains a lost peg once', async () => {
  const engine = await loadEngine(), box = engine.Manifold.cube([90, 60, 40], true), g = box.getMesh();
  const data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  box.delete();
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
  const state = useModel.getState;
  const open = async (recipe: unknown): Promise<void> => {
    vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Block' }, fileName: 'block.stl', data, recipe } as never);
    await openKeptModel('kept');
    await quiet();
    expect([state().problem, state().pegProblem, state().rest]).toEqual([null, null, []]);
  };
  await open({ version: 2, checked: 1, tallMm: 40, turns: 0, names: { '0.1': 'Top block' },
    cuts: [{ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 20] }, at: null }],
    pegs: { on: true, layout: 11, gapMm: 0.15, joints: { '0.1|0.2': { mode: 'on', count: 3, widthMm: 5 } } } });
  const centers = () => [...state().joined!.positions!.values()].flat().map((p) => p.at.join()).sort();
  const original = centers();
  expect(original).toHaveLength(3);
  const cut = async (x: number): Promise<void> => {
    await cutWith({ part: '0.1', plane: { normal: [1, 0, 0], point: [x, 0, 10] }, at: null }, 1, () => ({ mode: 'off' }));
    await quiet();
    expect(state().problem).toBeNull();
    expect(state().now.parts).toHaveLength(3);
  };
  await cut(0);
  expect(centers()).toEqual(original);
  undoModel();
  await quiet();
  expect(centers()).toEqual(original);
  redoModel();
  await quiet();
  expect(centers()).toEqual(original);
  undoModel();
  await quiet();
  const x = Number(original[0]!.split(',')[0]);
  await cut(x);
  const kept = centers();
  expect(kept.length).toBeLessThan(3);
  expect(kept.length).toBeGreaterThan(0);
  const warnings = () => run.said.filter((s) => s.includes('left out of both parts'));
  expect(warnings()).toHaveLength(1);
  expect(warnings()[0]).toContain('Top block');
  await vi.waitFor(() => expect(readRecipe(run.kept)?.cuts).toHaveLength(2), { timeout: 5000 });
  await open(readRecipe(run.kept));
  expect(centers()).toEqual(kept);
  expect(warnings()).toHaveLength(1);
}, 60_000);
