/** A part that is locked stays as it is, whatever is done next to it: the app's own code with both its workers, run here, from the cut to the files that are saved. */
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
const { chooseJoints, cutWith, deletePart, jointKey, lockAsked, lockPart, modelLibrary, openKeptModel, quiet, redoModel, renamePart, resizeSplit, saveParts, setAllJoints, setHollow, setPegs, undoModel, unlockParts, useModel } = await import('./model');
const { setOneColour } = await import('./cleanParts');
const { readRecipe } = await import('./recipe');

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
async function open(recipe: object = fresh): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never);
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
/** The shape of a part with its connectors, for the printer. */
const printed = async (key: string): Promise<string> => { await quiet(); return (run.model.prints!([key]) as Record<string, string>)[key]!; };
const cut = async (part: string, z: number): Promise<void> => { await cutWith(flat(part, z), 1, null); await quiet(); };

it('stays the very same file when the part beside it is cut, and comes back with the design', async () => {
  await open();
  const was = await printed(head), all = s().past.length;
  // Without a lock the connector between the two is laid out anew.
  await cut(body, 44);
  expect(s().problem).toBeNull();
  expect(await printed(head)).not.toBe(was);
  undoModel();
  expect(await printed(head)).toBe(was);

  await lockPart(head, true);
  expect(Object.keys(s().locks)).toEqual([head]);
  expect(s().past).toHaveLength(all + 1);
  await cut(body, 44);
  expect(s()).toMatchObject({ problem: null });
  expect(keys()).toHaveLength(3);
  expect(await printed(head)).toBe(was);
  // What it was joined to is a smaller part now, and that has the other half.
  const joint = s().joined!.joints.find((j) => j.between.includes(head))!, near = joint.between.find((k) => k !== head)!;
  expect(joint.built).toMatchObject({ kind: 'peg' });
  expect(near.startsWith(`${body}.`)).toBe(true);
  // A row of other choices for all parts: the locked one does not go along.
  for (const change of [() => setPegs({ gapMm: 0.3 }), () => setAllJoints('pin'), () => setAllJoints('taper')]) { change(); expect(await printed(head)).toBe(was); }

  const saved = await files();
  await vi.waitFor(() => expect(s().keeping).toBe(false));
  const recipe = run.kept as { version: number };
  expect(recipe.version).toBe(4);
  await open(recipe);
  expect(Object.keys(s().locks)).toEqual([head]);
  expect(await printed(head)).toBe(was);
  expect(await files()).toEqual(saved);
  // Opened again its lock is no step any more, but Undo does not take the part away under it.
  undoModel();
  expect(keys()).toEqual([body, head]);
  expect(await printed(head)).toBe(was);
  undoModel();
  expect(keys()).toEqual([body, head]);
  expect(s().problem).toBe('This would take “Head” away, and it is locked.');
  expect(lockAsked(s())).toEqual([head]);
}, 120_000);

it('refuses a cut through its connector, says so, and offers to unlock', async () => {
  await open();
  await lockPart(head, true);
  const was = await printed(head), now = s().now;
  await cutWith({ part: body, plane: { normal: [1, 0, 0], point: [0, 0, 0] }, at: null }, 1, null);
  expect(s().now).toBe(now);
  expect(s().problem).toBe('This cut goes through a connector of “Head”, or too close to it, and that part is locked. Cut somewhere else, or unlock.');
  expect(await printed(head)).toBe(was);
  expect(run.model.partKeys!()).toEqual(expect.arrayContaining([body, head]));
  expect((run.model.partKeys!() as string[]).some((k) => k.startsWith(`${body}.`))).toBe(false);
  unlockParts(lockAsked(s())!);
  expect(s()).toMatchObject({ problem: null, locks: {} });
  await cutWith({ part: body, plane: { normal: [1, 0, 0], point: [0, 0, 0] }, at: null }, 1, null);
  expect(s().problem).toBeNull();
  expect(keys()).toHaveLength(3);
}, 60_000);

it('is not cut, deleted, made hollow, joined otherwise or made another size', async () => {
  await open();
  await lockPart(head, true);
  const was = await printed(head), now = s().now, chosen = s().pegs, tidyColours = s().tidyColours, line = '“Head” is locked, so nothing was changed.';
  const asks: [() => unknown, string][] = [
    [() => cutWith(flat(head, 75), 1, null), line], [() => deletePart(head, 'Head'), line], [() => setHollow(head, { on: true }), line], [() => setOneColour(head, true), line], [() => chooseJoints({ [jointKey(body, head)]: { mode: 'off' } }), line],
    [() => setAllJoints('none'), '“Head” is locked with connectors, so they stay on.'], [() => setPegs({ on: false }), '“Head” is locked with connectors, so they stay on.'], [() => resizeSplit(120), 'Parts are locked, so the size stays as it is.'],
  ];
  for (const [ask, says] of asks) {
    useModel.setState({ problem: null });
    await ask();
    expect(s().problem).toBe(says);
    expect(lockAsked(s())).toEqual([head]);
    expect(s()).toMatchObject({ now, pegs: chosen, tidyColours, busy: null });
  }
  // A name is no part of it, and the part beside it can go.
  renamePart(head, 'Top');
  expect(s().names[head]).toBe('Top');
  await deletePart(body, 'Body');
  expect(keys()).toEqual([head]);
  expect(await printed(head)).toBe(was);
  undoModel();
  expect(await printed(head)).toBe(was);
}, 60_000);

it('locking is one step to undo and to redo', async () => {
  await open();
  await lockPart(head, true);
  const { locks } = s();
  undoModel();
  expect(s().locks).toEqual({});
  expect(keys()).toEqual([body, head]);
  redoModel();
  expect(s().locks).toEqual(locks);
  await lockPart(head, false);
  expect(s().locks).toEqual({});
}, 60_000);

it('reads designs from before as they are, and leaves out a lock that is damaged', async () => {
  const old = JSON.parse(JSON.stringify(fresh)) as object;
  expect(readRecipe(old)).toEqual(old);
  expect(readRecipe({ ...old, version: 4 })).toEqual({ ...old, version: 4 });
  await open();
  await lockPart(head, true);
  await vi.waitFor(() => expect(s().keeping).toBe(false));
  const kept = run.kept as { locks: Record<string, { joints: { posts: { widthMm: number }[] }[] }> };
  expect(readRecipe(kept)).toEqual(kept);
  kept.locks[head]!.joints[0]!.posts[0]!.widthMm = null as never;
  expect(readRecipe(kept)).not.toHaveProperty('locks');
  expect(readRecipe(kept)).toMatchObject({ cuts: [{}], names: { [head]: 'Head' } });
}, 60_000);
