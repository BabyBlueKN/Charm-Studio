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
const { oneColour } = await import('./evenDesk');
const { evenView, keepEven, openEven, setShare, showEvenBefore, useEven } = await import('./even');
const { closeModel, modelLibrary, openKeptModel, quiet, undoModel, useModel } = await import('./model'), { overModel } = await import('./model');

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
beforeEach(async () => { run.kept = null; evenView.show = null; await open({ version: 1, checked: 1, tallMm: 60, turns: 0, cuts: [], names: {} }); });

it('shows any share at once, keeps what is shown, and makes it again the same when the design is opened', async () => {
  const was = positions().slice(), seen: number[] = [];
  openEven();
  await settle();
  const shape = useEven.getState().shape!, { by, share } = shape.goes!;
  // A model without colours: the page says that hair and face may move too.
  expect(useEven.getState().oneColour).toBe(true);
  expect(by.some((v) => v !== 0)).toBe(true);
  expect(share.value).toBe(1);
  evenView.show = (s, v) => { expect(s).toBe(shape); s.goes!.share.value = v; seen.push(v); };
  setShare(0);
  setShare(0.5);
  showEvenBefore(true);
  setShare(0.6);
  // One number for each step, 0 while the model before is looked at. No point is moved on the page, however many there are.
  expect([seen, useEven.getState().was]).toEqual([[0, 0.5, 0, 0.6], false]);
  expect(shape.positions).toEqual(was);
  expect(useEven.getState().shape).toBe(shape);
  const shown = shape.positions.map((v, i) => v + share.value * by[i]!);
  await keepEven();
  await settle();
  expect(useEven.getState()).toMatchObject({ open: false, shape: null });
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

it.each([['ends without a result', false], ['never ends', true]])('keeps nothing of a model that is closed while Keep runs and %s', async (_, never) => {
  openEven();
  await settle();
  expect(useEven.getState().shape).not.toBeNull();
  let started!: () => void, end!: () => void;
  const working = new Promise<void>((resolve) => { started = resolve; });
  const result = new Promise((resolve) => { end = () => resolve({ part: null }); });
  const worker = vi.spyOn(run.model, 'evenOut').mockImplementation(() => { started(); return result; });
  try {
    const keeps = keepEven();
    await working;
    expect(useEven.getState().open).toBe(true);
    closeModel();
    expect(useEven.getState()).toMatchObject({ open: false, shape: null });
    if (!never) {
      end();
      await keeps.catch(() => undefined);
      expect(useEven.getState()).toMatchObject({ open: false, shape: null });
    }
  } finally { worker.mockRestore(); }
  // The next model can be evened out as ever.
  await open({ version: 1, checked: 1, tallMm: 60, turns: 0, cuts: [], names: {} });
  openEven();
  await settle();
  await keepEven();
  await settle();
  expect([useEven.getState().open, useModel.getState().now.cuts.length]).toEqual([false, 1]);
}, 120_000);

it('tells a model of one color, where hair and face cannot be found, from one with more', () => {
  expect([null, [], [-1, -1], [2, -1, 2]].map((k) => oneColour(k))).toEqual([true, true, true, true]);
  expect(oneColour([-1, 2, 2, 0])).toBe(false);
});
