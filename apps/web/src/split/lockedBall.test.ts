/** A ball joint, and a lock on one of its parts: the app's own code with both its workers, run here. */
import 'fake-indexeddb/auto';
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
// What the assistant's link needs of the Print page, without the page.
vi.mock('../printing/printing', async () => ({ loadCatalog: async () => (await import('@charm-studio/catalog/bambu')).bambuCatalog, loadVendorCatalog: async () => null }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: 'pegs' | 'model'; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
const { chooseJoints, cutWith, deletePart, jointKey, lockPart, modelLibrary, openKeptModel, quiet, setAllJoints, useModel, viewOfModel } = await import('./model');
const { answer, useLink } = await import('./link');

const s = useModel.getState;
let data: ArrayBuffer;
/** A block with an arm of 14 mm on top. */
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), g = M.cube([40, 40, 30], true).translate([0, 0, -15]).add(M.cylinder(26, 7, 7, 64).translate([0, 0, -1])).add(M.sphere(7, 64).translate([0, 0, 25])).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);
async function open(recipe: object): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data: data.slice(0), recipe } as never);
  await openKeptModel('kept');
  await quiet();
  expect([s().problem, s().pegProblem]).toEqual([null, null]);
}
const flat = (part: string, z: number) => ({ part, plane: { normal: [0, 0, 1] as Vec3, point: [0, 0, z] as Vec3 }, at: null });
/** A part with its connectors, as it is printed. */
const printed = async (key: string): Promise<string> => { await quiet(); return (run.model.prints!([key]) as Record<string, string>)[key]!; };
const cutAt = async (part: string, z: number): Promise<void> => { await cutWith(flat(part, z), 1, null); await quiet(); };
const balls = () => s().joined!.joints.flatMap((j) => (j.ball ? [j.ball.made] : []));
const [body, arm] = ['0.1', '0.2'] as const;
let hole: string, socket: string;
beforeEach(async () => {
  await open({ version: 2, checked: 1, tallMm: 62, turns: 0, cuts: [flat('0', 30)], names: { [arm]: 'Arm' }, pegs: { on: true, gapMm: 0.15, layout: 8 } });
  chooseJoints({ [jointKey(body, arm)]: { mode: 'ball' } });
  [socket, hole] = [await printed(body), await printed(arm)];
  expect(balls()).toEqual([true]);
}, 120_000);

it.each([body, arm])('part %s locked keeps its half of the ball joint when the connectors of all joints are taken off', async (part) => {
  await lockPart(part, true);
  setAllJoints('none');
  expect([s().pegs.on, s().problem]).toEqual([true, expect.stringMatching(/locked with connectors, so they stay on/)]);
  expect([await printed(body), await printed(arm)]).toEqual([socket, hole]);
}, 120_000);
it('a cut through the socket of a locked arm is refused; one elsewhere leaves the arm as it is, with one line for the joint, and comes back with the design', async () => {
  await lockPart(arm, true);
  await cutAt(body, 26);
  expect(s().problem).toMatch(/^This cut goes through a connector of “Arm”, or too close to it, and that part is locked\./);
  expect(s().now.parts).toHaveLength(2);
  await cutAt(body, 8);
  expect([s().problem, s().now.parts.length]).toEqual([null, 3]);
  expect(balls()).toEqual([true]);
  expect(await printed(arm)).toBe(hole);
  await open(run.kept as object);
  expect(balls()).toEqual([true]);
  expect(await printed(arm)).toBe(hole);
}, 180_000);
it('the arm of a locked body cannot be deleted, nor a body be given a ball joint once it is locked', async () => {
  await lockPart(body, true);
  await deletePart(arm, 'Arm');
  await quiet();
  expect(s().problem).toMatch(/locked, and a ball in it belongs to this part/);
  expect(await printed(body)).toBe(socket);
  chooseJoints({ [jointKey(body, arm)]: null });
  expect(await printed(body)).toBe(socket);
}, 120_000);
it('an assistant chooses it for one joint, is told that it is not proven, and cannot change it once a part is locked', async () => {
  viewOfModel.view = {} as never;
  try {
    const join = (more: object) => answer('splitter_step', { step: 'join', part: body, to: arm, connector: 'ball', ...more }, 60_000);
    useModel.setState({ problem: null });
    expect(await join({ ballMm: 6, tight: 3 })).toMatchObject({ ok: true });
    expect(s().pegs.joints).toEqual({ [jointKey(body, arm)]: { mode: 'ball', ballMm: 6, tight: 2 } });
    expect(useLink.getState().done[0]!.text).toMatch(/a ball joint, 6 mm\. It tips .*Not proven yet/);
    // The state is words and numbers: no shapes in it.
    const { text } = await answer('splitter_state', {}, 60_000) as { text: string };
    expect(text).toMatch(/"ball":"a ball joint, 6 mm/);
    expect(text.length).toBeLessThan(16_000);
    expect(await join({ ballMm: 40 })).toMatchObject({ ok: false, text: expect.stringMatching(/ballMm must be from/) });
    expect(await answer('splitter_step', { step: 'join', connector: 'ball' }, 60_000)).toMatchObject({ ok: false, text: expect.stringMatching(/one joint at a time/) });
    await lockPart(arm, true);
    expect(await join({ ballMm: 7 })).toMatchObject({ ok: false, text: expect.stringMatching(/locked/) });
    expect(s().joined!.joints[0]!.ball!.ballMm).toBe(6);
  } finally {
    viewOfModel.view = null as never;
  }
}, 180_000);
