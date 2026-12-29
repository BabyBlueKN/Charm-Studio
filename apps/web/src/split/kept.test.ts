/**
 * Splits kept before there were magnets (CX-47), opened again and saved the way a person does it: the app's own code with both its workers,
 * run here, from the text that was kept to the files that are saved. The text is what the code before (97f51a7f) stored for a figure made
 * here, and each number stands for every byte of a file which that code saved from it. This same test passes there.
 */
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine, type Vec3 } from '@charm-studio/mesh';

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
const { dropPlan, keep, modelLibrary, openKeptModel, quiet, redoModel, renamePart, reshape, saveParts, stepsNow, undoModel, useModel } = await import('./model');

let data: ArrayBuffer;
/** A block with a head on top, an arm on each side and a foot below. */
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), box = (x: number, y: number, z: number, at: Vec3) => M.cube([x, y, z], true).translate(at);
  const g = M.union([box(30, 24, 40, [0, 0, 0]), M.sphere(17, 48).translate([0, 0, 30]), box(26, 14, 14, [24, 0, 8]), box(26, 14, 14, [-24, 0, 8]), box(20, 20, 16, [0, 0, -26])]).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);

/** An eye in its seat, then the head, both arms and the foot cut off flat, each with what it was made as. */
const cuts = [
  { part: '0', object: 'FwIGBwUCLQ0BAQMSAgEBAQEBrwMHBQQoHwEBAwEBAQIB', fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: 8, made: [1077.8124, 60038.1327] },
  { part: '0.2', plane: { normal: [0, 0, 1], point: [0, 0, 53] }, at: null, made: [42308.5178, 17729.6149] },
  { part: '0.2.1', plane: { normal: [1, 0, 0], point: [14.5, 0, 0] }, at: null, made: [37528.5178, 4780] },
  { part: '0.2.1.1', plane: { normal: [1, 0, 0], point: [-14.5, 0, 0] }, at: null, made: [32748.5178, 4780] },
  { part: '0.2.1.1.1', plane: { normal: [0, 0, 1], point: [0, 0, 15] }, at: null, made: [26452.5178, 6296] },
];
const [body, foot, left, right, head, eye] = ['0.2.1.1.1.1', '0.2.1.1.1.2', '0.2.1.1.2', '0.2.1.2', '0.2.2', '0.1'] as const;
const kept = (version: 1 | 2, more: object) => ({ version, checked: 1, tallMm: 81, turns: 0, cuts, names: { [body]: 'Body', [foot]: 'Foot', [left]: 'Left arm', [right]: 'Right arm', [head]: 'Head', [eye]: 'Eye' }, ...more });

/** Opens what was kept and saves the parts: each file by its name, as its length and a number made of all of it. */
async function files(recipe: object): Promise<Record<string, string>> {
  run.saved.length = run.said.length = 0;
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never);
  await openKeptModel('kept');
  await quiet();
  expect([useModel.getState().problem, useModel.getState().pegProblem, useModel.getState().rest, run.said]).toEqual([null, null, [], []]);
  await saveParts();
  const zip = unzipSync(run.saved[0]!.bytes);
  return Object.fromEntries(Object.entries(zip).map(([name, b]) => [name.replace('.stl', ''), `${b.length} ${createHash('sha256').update(b).digest('hex').slice(0, 12)}`]));
}

describe('a split kept before there were magnets', () => {
  it.each([
    { was: 'pegs as they were first laid out', recipe: kept(1, { pegs: { on: true, gapMm: 0.15, layout: 1 } }), gave: { Eye: '64084 62a7eff7dcf7', Body: '31084 cd5f42356b7e', Foot: '11584 760cb752a3d4', Head: '174784 0f921192f397', 'Left arm': '7884 390bf65e3d81', 'Right arm': '7784 3a3d852342fb', 'Pegs (6)': '18084 6e3234d49c4a' } },
    { was: 'pegs of the newest layout, in a hollow body', recipe: kept(2, { pegs: { on: true, gapMm: 0.15, layout: 4 }, hollow: { [body]: { on: true, wallMm: 3, solidMm: 1.6 } } }), gave: { Eye: '64084 62a7eff7dcf7', Body: '578884 68d923be5a03', Foot: '8984 58648eaea139', Head: '172584 34c0e7c4d087', 'Left arm': '8684 be974566eada', 'Right arm': '8584 c043be22e18b', 'Pegs (4)': '11484 8a8410d0facf' } },
    { was: 'pegs chosen by hand, and one joint without', recipe: kept(2, { pegs: { on: true, gapMm: 0.2, shape: 'round', joints: { [`${body}|${head}`]: { mode: 'on', shape: 'hex', widthMm: 8 }, [`${body}|${right}`]: { mode: 'off' }, [`${left}|${head}`]: { mode: 'on' } }, layout: 4 } }), gave: { Eye: '64084 62a7eff7dcf7', Body: '47084 9f6f60078667', Foot: '21784 43b759175ef1', Head: '171584 c2579a2169da', 'Left arm': '20684 8bac7e0b79ea', 'Right arm': '4384 01fe5972e0c9', 'Pegs (3)': '28284 f73cada5e8a0' } },
    { was: 'no pegs', recipe: kept(1, {}), gave: { Eye: '64084 62a7eff7dcf7', Body: '11484 bf7bebe33f13', Foot: '4784 eadaffecbf22', Head: '168384 c1d056ac9630', 'Left arm': '4484 aea5fd5de087', 'Right arm': '4384 01fe5972e0c9' } },
  ])('gives the very same files: $was', async ({ recipe, gave }) => {
    expect(await files(recipe)).toEqual(gave);
    // Kept again it is the same text: nothing of the new choice gets into it.
    run.kept = null;
    keep();
    await vi.waitFor(() => expect(run.kept).not.toBeNull());
    expect(run.kept).toEqual(recipe);
  }, 120_000);
});

describe('changes that come faster than they can be written', () => {
  it('the last one does not wait for those before it, and the page says when it is there', async () => {
    await files(kept(1, {}));
    await vi.waitFor(() => expect(useModel.getState().keeping).toBe(false));
    const written: (string | undefined)[] = [];
    let go = (): void => {};
    const slow = new Promise<void>((ok) => { go = ok; }), store = vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { await slow; written.push((recipe as { names?: Record<string, string> }).names?.[body]); return true; });
    for (const name of ['One', 'Two', 'Three', 'Four']) {
      renamePart(body, name);
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(useModel.getState().keeping).toBe(true);
    go();
    await vi.waitFor(() => expect(useModel.getState().keeping).toBe(false));
    // The one that was being written, then at once the newest.
    expect(written).toEqual(['One', 'Four']);
    expect(store).toHaveBeenCalledTimes(2);
  }, 60_000);
});

describe('a model that was changed in another window meanwhile', () => {
  it('goes on as a copy with a name of its own, and what it was is not written over', async () => {
    await files(kept(1, {}));
    const to: string[] = [], store = vi.spyOn(modelLibrary, 'keep').mockImplementation(async (id) => { to.push(id); return id === 'kept' ? 'changed' : true; });
    const copy = vi.spyOn(modelLibrary, 'copy').mockResolvedValue({ id: 'copy', name: 'Figure (2)' });
    run.said.length = 0;
    renamePart(body, 'Trunk');
    await vi.waitFor(() => expect(useModel.getState()).toMatchObject({ id: 'copy', name: 'Figure (2)', keeping: false, unsaved: false }));
    expect(copy).toHaveBeenCalledTimes(1);
    expect(copy.mock.calls[0]![1]).toMatchObject({ names: { [body]: 'Trunk' }, cuts: { length: 5 } });
    expect(run.said).toEqual(['“Figure” was also changed in another window. What you did here is kept as “Figure (2)”.']);
    renamePart(body, 'Body');
    await vi.waitFor(() => expect(to.at(-1)).toBe('copy'));
    expect(to.filter((id) => id === 'kept')).toHaveLength(1);
    store.mockRestore();
    copy.mockRestore();
  }, 60_000);
});

describe('a plan of parts that was not cut yet', () => {
  const plan = (at: number, part: string, more: object = {}) => ({ at, part, items: [{ id: 'p1', name: 'My hat', kind: 'colour', chosen: true, on: true, connector: 'auto', why: 'natural', object: 'BQo=', rgb: [1, 2, 3], suggested: 'peg', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0 }], straight: false, smoothed: 0, most: 8, plate: { name: 'a', widthMm: 200, depthMm: 200, heightMm: 200 }, ...more });
  const opened = async (recipe: object): Promise<void> => { vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never); await openKeptModel('kept'); await quiet(); };
  const stored = async (): Promise<unknown> => { let is: unknown = null; const store = vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { is = JSON.parse(JSON.stringify(recipe)); return true; }); keep(); await vi.waitFor(() => expect(is).not.toBeNull()); store.mockResolvedValue(true); return is; };
  it('stays stored, and that is said, while a cut before it cannot be made or came out otherwise', async () => {
    const waits = plan(5, body);
    // The second cut came out otherwise once, so the three after it wait.
    await opened(kept(1, { checked: undefined, cuts: cuts.map((c, i) => (i === 1 ? { ...c, made: [1, 2] } : c)), plan: waits }));
    expect(useModel.getState()).toMatchObject({ plan: null, problem: expect.stringMatching(/came out differently.*The list of parts that was not cut yet waits with them/) });
    expect(await stored()).toMatchObject({ plan: waits });
  }, 60_000);
  it('stays stored, and that is said, when it cannot be shown', async () => {
    const waits = plan(5, body), show = run.model['planShow']!;
    run.model['planShow'] = () => { throw new Error('No.'); };
    try { await opened(kept(1, { plan: waits })); } finally { run.model['planShow'] = show; }
    expect(useModel.getState()).toMatchObject({ plan: null, problem: expect.stringMatching(/list of parts kept with this model could not be shown/) });
    expect(await stored()).toMatchObject({ plan: waits });
    // With another last step it is not of these parts any more.
    undoModel();
    expect(await stored()).not.toHaveProperty('plan');
    redoModel();
    expect(await stored()).not.toHaveProperty('plan');
    await opened(kept(1, { plan: waits }));
    expect(useModel.getState().plan).toMatchObject({ part: body, reopened: true });
  }, 60_000);
  it('takes the smoothing made for it back when it is cancelled, also after it was opened again', async () => {
    const smooth = { part: '0', smooth: { spots: [], triangles: Array.from({ length: 200 }, (_, i) => 100 + i), keepColours: false } }, recipe = (more: object) => ({ version: 1, checked: 1, tallMm: 81, turns: 0, cuts: [smooth], names: {}, plan: plan(1, '0.1', { smoothed: 1, ...more }) });
    await opened(recipe({}));
    expect(useModel.getState()).toMatchObject({ problem: null, plan: { part: '0.1' } });
    dropPlan();
    expect(useModel.getState().now.cuts).toHaveLength(1);
    await opened(recipe({ undoes: true }));
    expect(await stored()).toMatchObject({ plan: { undoes: true } });
    dropPlan();
    expect(useModel.getState().now.cuts).toHaveLength(0);
    expect(useModel.getState().future).toHaveLength(0);
  }, 60_000);
});

describe('a kept cut that cannot be made again', () => {
  it('stays stored when the 3D Editor would turn the model', async () => {
    const lost = { part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 9999] }, at: null }, writes = vi.spyOn(modelLibrary, 'keep').mockResolvedValue(true);
    vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data, recipe: { version: 1, tallMm: 81, turns: 0, cuts: [lost], names: {} } } as never);
    await openKeptModel('kept');
    await quiet();
    expect(stepsNow()).toMatchObject({ waiting: 1, steps: { cuts: [] } });
    writes.mockClear();
    expect(await reshape([0, -1, 0, 1, 0, 0, 0, 0, 1])).toBe(false);
    expect(useModel.getState()).toMatchObject({ rest: [{ part: '0' }], pose: null });
    expect(writes).not.toHaveBeenCalled();
  }, 60_000);
});
