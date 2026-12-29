/** An eye made as a ball, and a lock on it or on its head: the app's own code with both its workers, run here. */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadEngine, packChoice, type Vec3 } from '@charm-studio/mesh';
import { modelOf, pickOn } from '../../../../packages/mesh/test/mouth';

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
const { chooseJoints, cutWith, deletePart, jointKey, lockPart, modelLibrary, openKeptModel, quiet, setAllJoints, setPegs, undoModel, unlockParts, useModel } = await import('./model');

const s = useModel.getState;
let data: ArrayBuffer, object: string;
/** A head of 60 mm with a neck below it, and a round eye in front. */
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), m = modelOf(M.sphere(30, 96).add(M.cube([30, 30, 80], true).translate([0, 0, -50])).refineToLength(1.5)), lines: string[] = [];
  object = packChoice(m, pickOn(m, (c: Vec3) => c[1] < 0 && Math.hypot(c[0], c[2]) < 5));
  for (let i = 0; i < m.positions.length; i += 3) lines.push(`v ${m.positions[i]} ${m.positions[i + 1]} ${m.positions[i + 2]}`);
  for (let i = 0; i < m.indices.length; i += 3) lines.push(`f ${m.indices[i]! + 1} ${m.indices[i + 1]! + 1} ${m.indices[i + 2]! + 1}`);
  data = new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);
async function open(recipe: object): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.obj', data: data.slice(0), recipe } as never);
  await openKeptModel('kept');
  await quiet();
  expect([s().problem, s().pegProblem]).toEqual([null, null]);
}
/** A part with its connectors, as it is printed. */
const printed = async (key: string): Promise<string> => { await quiet(); return (run.model.prints!([key]) as Record<string, string>)[key]!; };
const cutAt = async (part: string, z: number): Promise<void> => { await cutWith({ part, plane: { normal: [0, 0, 1], point: [0, 0, z] }, at: null } as never, 1, null); await quiet(); };
const eyes = () => s().joined!.joints.flatMap((j) => (j.eye ? [j.eye.made] : []));
let eye: string, head: string, flat: string, ball: string, socket: string;
beforeEach(async () => {
  await open({ version: 2, checked: 1, tallMm: 120, turns: 0, cuts: [{ part: '0', object, fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: 9 }], names: {}, pegs: { on: true, gapMm: 0.15, layout: 8 } });
  [eye, head] = [...s().now.parts].sort((a, b) => a.volumeMm3 - b.volumeMm3).map((p) => p.key) as [string, string];
  flat = await printed(eye);
  chooseJoints({ [jointKey(eye, head)]: { mode: 'eye', eye: 'turn' } });
  [ball, socket] = [await printed(eye), await printed(head)];
  expect(eyes()).toEqual([true]);
  expect(ball).not.toBe(flat);
}, 180_000);

it.each([['eye', () => eye], ['head', () => head]] as const)('a locked %s keeps its ball when the connectors of all joints are taken off', async (_, which) => {
  await lockPart(which(), true);
  for (const off of [() => setAllJoints('none'), () => setPegs({ on: false })]) {
    off();
    expect(s().pegs.on).toBe(true);
    expect(s().problem).toMatch(/locked with connectors, so they stay on/);
    expect([await printed(eye), await printed(head)]).toEqual([ball, socket]);
  }
  // Unlocked they can be taken off.
  unlockParts([which()]);
  setAllJoints('none');
  expect(await printed(eye)).toBe(flat);
}, 180_000);
it('a cut through the socket of a locked eye is refused, one elsewhere is not, and has no line for the half without the eye', async () => {
  await lockPart(eye, true);
  await cutAt(head, 90);
  expect(s().problem).toMatch(/^This cut goes through a connector of .+, or too close to it, and that part is locked\./);
  expect(s().now.parts.map((p) => p.key).sort()).toEqual([eye, head].sort());
  expect([await printed(eye), await printed(head)]).toEqual([ball, socket]);
  await cutAt(head, 50);
  expect([s().problem, s().now.parts.length]).toEqual([null, 3]);
  expect(eyes()).toEqual([true]);
  expect(await printed(eye)).toBe(ball);
  // Kept with the design, and there again with it.
  const kept = JSON.parse(JSON.stringify(run.kept)) as { locks: Record<string, { balls: unknown[] }> };
  await quiet();
  expect(s().locks[eye]!.balls).toHaveLength(1);
  await open(run.kept as object);
  expect(kept).toBeTruthy();
  expect(s().locks[eye]!.balls).toHaveLength(1);
  expect(await printed(eye)).toBe(ball);
}, 180_000);
it('a cut through the eye of a locked head is refused', async () => {
  await lockPart(head, true);
  await cutAt(eye, 90);
  expect(s().problem).toMatch(/goes through a connector of/);
  expect(s().now.parts).toHaveLength(2);
  expect(await printed(head)).toBe(socket);
}, 180_000);
it('an eye that is a ball cannot be deleted while its head is locked', async () => {
  await lockPart(head, true);
  await deletePart(eye, 'Eye');
  await quiet();
  expect(s().problem).toMatch(/locked, and a ball in it belongs to this part/);
  expect(s().now.parts).toHaveLength(2);
  expect(await printed(head)).toBe(socket);
  unlockParts([head]);
  await deletePart(eye, 'Eye');
  await quiet();
  expect(s().now.parts).toHaveLength(1);
}, 180_000);
it('locked as it was cut, it stays that way: Undo of the ball first', async () => {
  undoModel();
  expect(await printed(eye)).toBe(flat);
  await lockPart(head, true);
  chooseJoints({ [jointKey(eye, head)]: { mode: 'eye', eye: 'turn' } });
  expect(await printed(eye)).toBe(flat);
}, 180_000);
