/** Even out wide surfaces in the app (CX-82), by the app's own code with its worker run here: the slider, what is kept, and the same again when the design is opened. */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { sphere } from '../../../../packages/mesh/test/shapes';
import type { Recipe } from './recipe';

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
const { evenView, keepEven, openEven, setShare, showEvenBefore, useEven } = await import('./even');
const { modelLibrary, openKeptModel, quiet, undoModel, useModel } = await import('./model'), { overModel } = await import('./model');

const settle = async (): Promise<void> => { for (let i = 0; i < 4000; i++) { await new Promise((r) => setTimeout(r, 5)); if (!useModel.getState().busy && !useEven.getState().opening && i > 6) break; } await quiet(); };
const R = 30, wavy = sphere(R, 70);
{ const p = wavy.positions; for (let v = 0; v < p.length; v += 3) { const z = p[v + 2]!, s = 1 + (Math.abs(z) < 12 ? (0.08 * Math.sin((2 * Math.PI * z) / 8)) / R : 0); for (let k = 0; k < 3; k++) p[v + k]! *= s; } }
const open = async (recipe: unknown): Promise<void> => {
  const data = writeBinaryStl([wavy]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Ball' }, fileName: 'ball.stl', data, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never);
  await openKeptModel('kept');
  await settle();
};
const positions = (): Float32Array => useModel.getState().now.parts[0]!.shape.positions;
beforeAll(() => { vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; }); });
beforeEach(async () => { run.kept = null; evenView.move = null; await open({ version: 1, checked: 1, tallMm: 60, turns: 0, cuts: [], names: {} }); });

it('shows any share at once, keeps what is shown, and makes it again the same when the design is opened', async () => {
  const was = positions().slice(), moves: number[] = [];
  openEven();
  await settle();
  const shape = useEven.getState().shape!;
  expect(shape.positions).not.toEqual(was);
  evenView.move = (p) => moves.push(p.at.length);
  setShare(0);
  expect(shape.positions).toEqual(was);
  setShare(0.5);
  expect(moves).toHaveLength(2);
  // While the model before is looked at, its points do not move.
  showEvenBefore(true);
  setShare(0.6);
  expect([moves.length, useEven.getState().was]).toEqual([2, false]);
  const shown = shape.positions.slice();
  await keepEven();
  await settle();
  expect(useEven.getState().open).toBe(false);
  expect(useModel.getState().problem).toBeNull();
  const kept = positions().slice(), far = (a: Float32Array, b: Float32Array): number => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);
  expect(kept).toHaveLength(shown.length);
  expect(far(kept, shown)).toBeLessThan(1e-4);
  const saved = run.kept as Recipe;
  expect(saved.cuts).toMatchObject([{ part: '0', even: { share: 0.6 } }]);
  await open(saved);
  expect(useModel.getState().problem).toBeNull();
  expect(positions()).toEqual(kept);
  undoModel();
  await settle();
  expect(positions()).toEqual(was);
}, 120_000);
it('leaves the model as it was when it is not kept', async () => {
  const was = positions().slice();
  openEven();
  await settle();
  setShare(0.8);
  expect(overModel.undo!()).toBe(true);
  expect([useEven.getState().open, useModel.getState().now.cuts.length]).toEqual([false, 0]);
  expect(positions()).toEqual(was);
}, 120_000);
