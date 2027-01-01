/** Splits kept beside the one in view, looked at, taken and mixed: the app's own code with both its workers, run here, from the cut to the files that are saved. */
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine, type Vec3 } from '@charm-studio/mesh';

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
const { cutWith, factOf, isNow, keepSplit, liveOf, lockPart, lookOfNow, modelLibrary, openKeptModel, quiet, redoModel, renamePart, reshape, resizeModel, saveParts, splitAway, stepsNow, swapsWith, takeSplit, takeSwap, undoModel, useModel, wakeSplit } = await import('./model');

const s = useModel.getState, keys = (): string[] => s().now.parts.map((p) => p.key);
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
async function open(recipe: object = fresh, bytes = data): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data: bytes, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never);
  await openKeptModel('kept');
  await quiet();
  expect([s().problem, s().pegProblem, s().rest]).toEqual([null, null, []]);
}
beforeEach(() => { run.saved.length = run.said.length = 0; run.kept = null; });
/** Each file as it is saved, by its name. */
async function files(): Promise<Record<string, string>> {
  await quiet();
  run.saved.length = 0;
  await saveParts();
  return Object.fromEntries(Object.entries(unzipSync(run.saved[0]!.bytes)).map(([name, b]) => [name.replace('.stl', ''), createHash('sha256').update(b).digest('hex').slice(0, 16)]));
}
const cut = async (part: string, z: number): Promise<void> => { await cutWith(flat(part, z), 1, null); await quiet(); };

it.each([5, 6])('restores the tilted foot from a version %i kept split without browser choices', async (version) => {
  const { ownOf, setOwn, splitSubject } = await import('../printing/ownPrint');
  const subject = splitSubject('kept'), id = 'tilted' + version;
  setOwn(subject, { all: {}, parts: {} });
  const down = { [head]: [0, 0.6, -0.8] };
  const recipe = { ...fresh, version, lay: { on: true, stay: [], down }, tiltFeet: [head] };
  await open({ ...fresh, cuts: [], splits: [{ id, name: 'Tilt', recipe }] });
  expect(await wakeSplit(id)).toBe(true);
  expect(ownOf(subject).parts[head]?.tilt_foot).toBeUndefined();
  expect(await takeSplit(id)).toBe(true);
  expect(s().lay.down).toEqual(down);
  expect(ownOf(subject).parts[head]?.tilt_foot).toBe('1');
  setOwn(subject, { all: {}, parts: {} });
});

const saved = async (): Promise<void> => { await vi.waitFor(() => expect(s().keeping).toBe(false)); };
/** The body cut low, kept, and then cut high. */
async function two(): Promise<{ low: Record<string, string>; high: Record<string, string> }> {
  await open();
  await cut(body, 20);
  const low = await files();
  await keepSplit();
  expect(s().splits.map((k) => k.name)).toEqual(['Split 1']);
  undoModel();
  await cut(body, 44);
  return { low, high: await files() };
}

it('excludes a seam along a color change from plain skin', async () => {
  const { Manifold } = await loadEngine();
  const g = Manifold.cube([20, 20, 40]).refine(2).getMesh();
  const bytes = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  const view = new DataView(bytes);
  // The midpoint of each side is an edge between blue and red triangles.
  for (let i = 84; i < bytes.byteLength; i += 50) {
    const top = [20, 32, 44].some((offset) => view.getFloat32(i + offset, true) > 20);
    view.setUint16(i + 48, top ? 0xfc00 : 0x801f, true);
  }
  const split = (z: number) => open({ ...fresh, tallMm: 40, cuts: [flat('0', z)], pegs: { ...fresh.pegs, on: false } }, bytes);
  await split(10);
  expect(await factOf(null, 'plain')).toBeCloseTo(80);
  await split(20);
  expect(await factOf(null, 'plain')).toBe(0);
});

it('keeps a split, shows both, and takes the other one with one step of Undo', async () => {
  const { low, high } = await two(), [one] = s().splits, before = s().now;
  expect(high).not.toEqual(low);
  expect(isNow(one!)).toBe(false);
  // Looked at: nothing changes, and each has its own parts.
  expect(liveOf(one)!.look.parts).toHaveLength(3);
  expect(liveOf(one)!.look.parts.map((p) => p.shape.positions.length)).not.toEqual(lookOfNow().parts.map((p) => p.shape.positions.length));
  for (const what of ['support', 'plain', 'thin'] as const) for (const id of [null, one!.id]) expect(await factOf(id, what)).toEqual(expect.any(Number));
  // One color, straight through: both seams of the kept split run in plain skin, the neck is an edge.
  expect(await factOf(one!.id, 'plain')).toBeGreaterThan(100);
  expect(s().now).toBe(before);
  expect(await files()).toEqual(high);

  expect(await takeSplit(one!.id)).toBe(true);
  expect(await files()).toEqual(low);
  // The one that was in view is kept as well.
  expect(s().splits.map((k) => k.name)).toEqual(['Split 1', 'Split 2']);
  undoModel();
  expect(s().now).toBe(before);
  expect(await files()).toEqual(high);
  // All steps from before are there too, and Redo goes to the other one again.
  redoModel();
  expect(await files()).toEqual(low);
  undoModel(); undoModel();
  expect(keys()).toEqual([body, head]);
  redoModel(); redoModel();
  expect(await files()).toEqual(low);
}, 180_000);

it('takes kept splits along to a new height, also when the design is opened again', async () => {
  await open();
  await cut(body, 20);
  await keepSplit();
  undoModel();
  undoModel();
  await quiet();
  expect(s().now.cuts).toHaveLength(0);
  await resizeModel(100, 0);
  await quiet();
  const [k] = s().splits, id = k!.id;
  expect([k!.live, k!.recipe.tallMm, splitAway(k!), s().problem]).toEqual([undefined, 100, null, null]);
  await saved();
  await vi.waitFor(() => expect(run.kept).toMatchObject({ tallMm: 100, splits: [{ recipe: { tallMm: 100 } }] }));
  const kept = run.kept as object;
  // "Use Split 1", with nothing pressed before it.
  expect(await takeSplit(id)).toBe(true);
  expect(s().problem).toBeNull();
  // The cuts are where they were on the figure: at 20 and 60 of 87 mm.
  const cuts = (): number[] => [...new Set(s().now.parts.flatMap((p) => [p.min[2], p.max[2]]).map((z) => Math.round(z)))].sort((a, b) => a - b);
  expect(cuts()).toEqual([0, 23, 69, 100]);
  await open(kept);
  expect(await wakeSplit(id)).toBe(true);
  expect(await takeSplit(id)).toBe(true);
  expect(cuts()).toEqual([0, 23, 69, 100]);
}, 120_000);
it('keeps a split as it is when the model is turned, says so, and can use it once the model stands like that again', async () => {
  await open();
  await cut(body, 20);
  await keepSplit();
  undoModel();
  undoModel();
  await quiet();
  await resizeModel(87, 1);
  await quiet();
  const [k] = s().splits;
  expect(k!.recipe).toMatchObject({ tallMm: 87, turns: 0 });
  expect(splitAway(k!)).toContain('turned or stretched another way');
  expect(run.said.join()).toContain('“Split 1” was cut from the model as it was before. It stays kept');
  expect(await wakeSplit(k!.id)).toBe(false);
  expect(s().problem).toContain('Put the model back like that');
  await resizeModel(100, 0);
  expect(splitAway(s().splits[0]!)).toContain('Set the height to 87 mm in Prepare');
  await resizeModel(87, 0);
  await quiet();
  expect(await wakeSplit(k!.id)).toBe(true);
  // Stretched in the 3D Editor is another model too.
  expect(await reshape([1.2, 0, 0, 0, 1, 0, 0, 0, 1])).toBe(true);
  expect(splitAway(s().splits[0]!)).toContain('turned or stretched');
}, 120_000);
it('takes one piece alone, and the design opens again as it was', async () => {
  const { low, high } = await two(), [one] = s().splits;
  // The head is cut in this one only: it stays when the body is taken from the other.
  await cut(head, 74);
  renamePart(`${head}.2`, 'Top');
  const swaps = await swapsWith(one!.id);
  expect(swaps.map((w) => w.node)).toEqual([body, head]);
  expect(await takeSwap(one!.id, swaps[0]!)).toBe(true);
  await quiet();
  expect(keys()).toHaveLength(4);
  const mix = await files();
  expect(s().problem).toBeNull();
  expect(Object.keys(mix)).toContain('Top');
  expect(run.model.prints!([`${body}.1`])).toBeTruthy();
  expect(stepsNow().steps.cuts.map((c) => c.part)).toEqual(['0', head, body]);
  await saved();
  const recipe = JSON.parse(JSON.stringify(run.kept)) as { splits: { name: string }[] };
  expect(recipe.splits.map((k) => k.name)).toEqual(['Split 1', 'Split 2']);
  await open(recipe);
  expect(await files()).toEqual(mix);
  // The others are only steps now. Made again they are what they were, and the one in view is untouched.
  await saved();
  const now = s().now, design = JSON.stringify(run.kept);
  expect(liveOf(s().splits[0])).toBeUndefined();
  expect(await wakeSplit(s().splits[0]!.id)).toBe(true);
  expect(s()).toMatchObject({ busy: null, problem: null });
  expect(s().now).toBe(now);
  expect(await files()).toEqual(mix);
  await saved();
  expect(JSON.stringify(run.kept)).toBe(design);
  expect(await takeSplit(s().splits[0]!.id)).toBe(true);
  expect(await files()).toEqual(low);
  expect(high).not.toEqual(mix);
}, 240_000);

it('does not take a locked part away', async () => {
  await two();
  const [one] = s().splits, now = s().now;
  await lockPart(`${body}.1`, true);
  expect(await takeSplit(one!.id)).toBe(false);
  expect(s().problem).toContain('locked');
  expect(await takeSwap(one!.id, (await swapsWith(one!.id))[0]!)).toBe(false);
  expect(s()).toMatchObject({ now, busy: null });
}, 120_000);
