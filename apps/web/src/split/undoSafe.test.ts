/** What Undo, Redo, closing and kept splits must never lose (W-82): the app's own code with its workers, run here. */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine, packCoats, type Vec3 } from '@charm-studio/mesh';
import type { PlanItem, PlanState } from './model';
import type { FilamentCoat } from './handPaint';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, saved: [] as { name: string; bytes: Uint8Array }[], said: [] as string[], kept: null as unknown }));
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
const { closeModel, cutWith, handOf, keepSplit, modelLibrary, openKeptModel, quiet, redoModel, setPaint, setPlanItem, takeSplit, undoModel, useModel } = await import('./model');
const { flushes, outstanding } = await import('../state/outstanding');

const s = useModel.getState;
let data: ArrayBuffer;
/** A block with a head on top and an arm on each side. */
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), box = (x: number, y: number, z: number, at: Vec3) => M.cube([x, y, z], true).translate(at);
  const g = M.union([box(30, 24, 60, [0, 0, 0]), M.sphere(17, 48).translate([0, 0, 40]), box(26, 14, 14, [24, 0, 8]), box(26, 14, 14, [-24, 0, 8])]).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);
/** From z = 0 to 87: the neck is at 60, and the body goes 60 down from there. */
const flat = (part: string, z: number) => ({ part, plane: { normal: [0, 0, 1] as Vec3, point: [0, 0, z] as Vec3 }, at: null });
const [body, head] = ['0.1', '0.2'] as const, fresh = { version: 2, checked: 1, tallMm: 87, turns: 0, cuts: [flat('0', 60)], names: { [head]: 'Head' }, pegs: { on: true, gapMm: 0.15, layout: 8 } };
async function load(recipe: object): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never);
  await openKeptModel('kept');
  await quiet();
}
async function open(): Promise<void> {
  await load(fresh);
  expect([s().problem, s().pegProblem, s().rest]).toEqual([null, null, []]);
}
beforeEach(() => { run.saved.length = run.said.length = 0; run.kept = null; });
const cut = async (part: string, z: number): Promise<void> => { await cutWith(flat(part, z), 1, null); await quiet(); };
const saved = async (): Promise<void> => { await vi.waitFor(() => expect(s().keeping).toBe(false)); };
type Text = { cuts: { part: string; made?: number[] }[]; plan?: { items: { name: string }[] }; splits?: { name: string }[] };
const text = (): Text => JSON.parse(JSON.stringify(run.kept)) as Text;

it('cuts that wait behind one that came out otherwise go with Undo and come back with Redo, on the page and in what is stored', async () => {
  await open();
  await cut(body, 20);
  await cut(`${body}.1`, 40);
  await saved();
  const design = text();
  expect(design.cuts).toHaveLength(3);
  // The first one was made a little otherwise when it was kept, as in a version from before.
  const [a, b] = design.cuts[0]!.made!;
  design.cuts[0]!.made = [a! + 40, b! - 40];
  await load(design);
  expect([s().now.cuts.length, s().rest.length, s().problem]).toEqual([1, 2, expect.stringContaining('came out differently')]);
  undoModel();
  expect(s().now.cuts).toHaveLength(0);
  redoModel();
  await quiet();
  expect([s().now.cuts.length, s().rest.length]).toEqual([1, 2]);
  await vi.waitFor(() => expect(text().cuts).toEqual(design.cuts));
  await saved();
  // A cut of its own ends them, as is said.
  await cut(body, 30);
  expect(s().rest).toHaveLength(0);
}, 120_000);

const items = ['AAAA', 'BBBB'].map((object, i): PlanItem => ({ name: `Part ${i + 1}`, kind: 'colour', chosen: true, why: 'natural', object, rgb: [1, 2, 3], suggested: 'peg', supportSavedMm3: 0, changesSaved: 0, on: true, connector: 'auto', given: `Part ${i + 1}`, id: `p10${i}` }) as unknown as PlanItem);
const planned = (): void => useModel.setState({ plan: { part: '0.1', most: 6, plate: { name: 'a', widthMm: 200, depthMm: 200, heightMm: 200 }, items, shown: {} as PlanState['shown'], edit: null, straight: false, smoothed: 0, after: null, levels: { least: 2, most: 30, off: 0 } } });
it('a plan that was just put right is not lost when the page closes: it is known to wait, and is written at once', async () => {
  await open();
  planned();
  await vi.waitFor(() => expect(text().plan?.items.map((i) => i.name)).toEqual(['Part 1', 'Part 2']), { timeout: 5000 });
  await saved();
  expect(outstanding.some((f) => f())).toBe(false);
  setPlanItem(0, { name: 'Sleeve' });
  expect(outstanding.some((f) => f())).toBe(true);
  for (const f of flushes) f();
  expect(outstanding.some((f) => f())).toBe(true); // it is being written
  await saved();
  expect(text().plan!.items[0]!.name).toBe('Sleeve');
  expect(outstanding.some((f) => f())).toBe(false);
}, 60_000);
it('a plan that was just put right is kept too when the model is closed', async () => {
  await open();
  planned();
  await vi.waitFor(() => expect(text().plan).toBeDefined(), { timeout: 5000 });
  await saved();
  setPlanItem(0, { name: 'Sleeve' });
  closeModel();
  await vi.waitFor(() => expect(text().plan!.items[0]!.name).toBe('Sleeve'), { timeout: 5000 });
}, 60_000);

it('a kept split that is made again has its own paint, not that of the split in view', async () => {
  const paint = async (hex: string): Promise<void> => {
    const key = `${body}.1`, { triangles } = (await run.model.paintPut!(key, { tool: 'part' }, { productId: 'p', colour: hex, hex }, {})) as { triangles: number };
    setPaint({ hand: { [key]: packCoats<FilamentCoat>(new Uint8Array(triangles).fill(1), [{ productId: 'p', colour: hex, hex }]) } });
    await quiet();
  };
  await open();
  await cut(body, 20);
  await paint('#cc0000');
  const red = JSON.stringify(handOf());
  await keepSplit();
  undoModel();
  undoModel();
  await cut(body, 44);
  await paint('#0000cc');
  const blue = JSON.stringify(handOf());
  expect([red, blue].every((t) => t.length > 10) && red !== blue).toBe(true);
  await saved();
  const design = text();
  await load(design);
  expect(JSON.stringify(handOf())).toBe(blue);
  expect(await takeSplit(s().splits[0]!.id)).toBe(true);
  await quiet();
  expect(JSON.stringify(handOf())).toBe(red);
  undoModel();
  await quiet();
  expect(JSON.stringify(handOf())).toBe(blue);
}, 120_000);
