/**
 * The splitting tools without a screen (CX-56): the app's own code with its three workers, run here, on a figure made here. What is checked is
 * what is cut, what is kept is made again byte for byte, and one Undo takes back one step.
 */
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine, type TriMesh, type Vec3 } from '@charm-studio/mesh';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
type Of = 'pegs' | 'model' | 'pick';
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, pick: {} as Jobs, saved: [] as { name: string; bytes: Uint8Array }[], kept: null as unknown }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : jobs['under'] ? 'pick' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: Of }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: (bytes: Uint8Array, name: string) => run.saved.push({ name, bytes }) }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: Of; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : String(url).includes('pick.worker') ? 'pick' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
await import('./pick.worker');
const { modelLibrary, openKeptModel, quiet, saveParts, useModel, askModel, undoModel, redoModel, cancelModel, aim, WAYS } = await import('./model');
const { changeJoin, closeTool, goOn, openTool, toolSpot, useCutTool, canGoOn, toolSteps, slidePlug } = await import('./cutTool');
const tool = useCutTool.getState, model = useModel.getState;

let data: ArrayBuffer;
/** A round body with a head on top and an arm on each side. */
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), ball = (at: Vec3, r: number) => M.sphere(r, 48).translate(at);
  const arm = (s: number) => M.hull([ball([20 * s, 0, 5], 8), ball([52 * s, 0, 14], 8)]);
  const g = M.union([ball([0, 0, 0], 28), ball([0, 0, 36], 20), arm(1), arm(-1)]).refineToLength(2).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);
const plain = { version: 1, checked: 1, tallMm: 84, turns: 0, cuts: [], names: {}, pegs: { on: false, gapMm: 0.15 } };
async function open(recipe: object = plain): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never);
  await openKeptModel('kept');
  await quiet();
  await vi.waitFor(() => expect([model().phase, model().problem, model().rest, model().now.parts.length > 0, model().health?.ready]).toEqual(['open', null, [], true, true]), { timeout: 30_000 });
}
async function files(): Promise<Record<string, string>> {
  await quiet();
  run.saved.length = 0;
  await saveParts();
  return Object.fromEntries(Object.entries(unzipSync(run.saved[0]!.bytes)).map(([name, b]) => [name, createHash('sha256').update(b).digest('hex').slice(0, 16)]));
}
const until = (what: () => boolean) => vi.waitFor(() => { if (!what()) throw new Error(`Not yet: ${JSON.stringify({ step: tool().step, working: tool().working, problem: tool().problem, chosen: tool().picked?.areas })}`); }, { timeout: 60_000, interval: 20 });
const still = () => until(() => canGoOn(tool(), model()));
/** A click on the arm to the right of the picture, from the front. */
const clickArm = () => toolSpot('0', [42, -200, 11 + model().now.parts[0]!.min[2] + 28], [0, 1, 0]);
async function checkArm(): Promise<void> {
  openTool('click');
  clickArm();
  await still();
  goOn();
  await until(() => tool().step === 'check');
  await still();
}
/** How far the corner of a shown surface that lies farthest from any corner of a part is from it, mm. */
function farthest({ positions: p }: TriMesh, part: Float32Array): number {
  let far = 0;
  for (let i = 0; i < p.length; i += 3) {
    let near = Infinity;
    for (let j = 0; j < part.length && near > 1e-6; j += 3) near = Math.min(near, (p[i]! - part[j]!) ** 2 + (p[i + 1]! - part[j + 1]!) ** 2 + (p[i + 2]! - part[j + 2]!) ** 2);
    far = Math.max(far, near);
  }
  return Math.sqrt(far);
}
beforeEach(async () => { closeTool(); await open(); }, 60_000);

describe('Click a part', () => {
  it('shows the cut before anything is cut, and cuts just that, in one step to undo', async () => {
    await checkArm();
    expect(tool().picked!.areas).toMatchObject([{ loops: 1 }]);
    expect(model().now.parts).toHaveLength(1);
    const { plug, join } = tool();
    expect(join!.kind).toBe('taper');
    expect(plug!.plugMm).toBeCloseTo(splitterDefaults.loopPlug.heightMm, 0);
    goOn();
    await until(() => tool().step === 'done');
    const { piece, body } = tool().made!, [a, b] = [piece, body].map((k) => model().now.parts.find((p) => p.key === k)!), whole = model().past[0]!.parts[0]!.volumeMm3;
    // Every corner of the plug and of its hole, as they were shown, is one of the two parts; what is missing of the whole is the room round the plug.
    const [has, other] = plug!.on === 'part' ? [a!, b!] : [b!, a!];
    const cutOf = (p: typeof has): Float32Array => p.shape.cut.positions;
    expect(join!.on).toBe(plug!.on);
    expect(farthest(plug!.plug!, cutOf(has))).toBeLessThan(0.02);
    expect(farthest(plug!.hole!, cutOf(other))).toBeLessThan(0.02);
    expect(farthest(plug!.hole!, cutOf(has))).toBeGreaterThan(0.1);
    expect(whole - a!.volumeMm3 - b!.volumeMm3).toBeGreaterThan(0);
    expect(whole - a!.volumeMm3 - b!.volumeMm3).toBeLessThan(0.02 * whole);
    expect(model().past).toHaveLength(1);
    undoModel();
    expect([tool().step, model().now.parts.length]).toEqual(['check', 1]);
    await still();
    expect(tool().plug!.plugMm).toBe(plug!.plugMm);
    redoModel();
    expect([tool().step, model().now.parts.length]).toEqual(['done', 2]);
  }, 120_000);

  it('is made again byte for byte when it is opened, whatever the sizes are by then', async () => {
    await checkArm();
    changeJoin({ shape: { ...tool().join!.shape, heightMm: 5 }, on: 'body' });
    await still();
    goOn();
    await until(() => tool().step === 'done');
    closeTool();
    const made = await files();
    expect(Object.keys(made)).toHaveLength(2);
    await vi.waitFor(() => expect((run.kept as { cuts: unknown[] }).cuts).toHaveLength(1));
    const kept = run.kept as object, sizes = splitterDefaults.loopPlug as { endGapMm: number; wallMm: number; mostPoints: number };
    expect(kept).toMatchObject({ cuts: [{ part: '0', seams: true, outline: { on: 'body', shape: { heightMm: 5 } } }] });
    const was = { ...sizes };
    try {
      Object.assign(sizes, { endGapMm: 1, wallMm: 2, mostPoints: 100 });
      await open(kept);
      expect(await files()).toEqual(made);
    } finally { Object.assign(sizes, was); }
  }, 180_000);

  it('takes clicks, the connector and the line back one by one, and Escape goes one step back', async () => {
    openTool('click');
    clickArm();
    await still();
    undoModel();
    await until(() => !tool().points.length);
    expect(toolSteps(tool(), model())).toEqual({ back: false, forth: true });
    redoModel();
    await still();
    goOn();
    await until(() => tool().step === 'check');
    await still();
    changeJoin({ kind: 'none' });
    await until(() => tool().plug?.plug === null);
    changeJoin({ kind: 'taper' });
    await still();
    await slidePlug({ heightMm: 6 });
    // Only seen while it is dragged.
    expect(tool().join!.shape.heightMm).toBe(4);
    undoModel();
    expect(tool().join!.kind).toBe('none');
    undoModel();
    expect(tool().join!.kind).toBe('taper');
    redoModel();
    expect(tool().join!.kind).toBe('none');
    await still();
    cancelModel();
    expect([tool().step, tool().points.length, model().dots]).toEqual(['choose', 1, null]);
    cancelModel();
    expect([tool().kind, model().now.parts.length]).toEqual([null, 1]);
  }, 120_000);

  it('says why a click gave nothing, and keeps what was chosen', async () => {
    openTool('click');
    toolSpot('0', [0, -200, 28], [0, 1, 0]);
    await until(() => !!tool().problem);
    expect(tool().problem!.text).toContain('body itself');
    expect([tool().points.length, canGoOn(tool(), model())]).toEqual([0, false]);
    clickArm();
    await still();
    expect(tool().problem).toBeNull();
  }, 120_000);
});

describe('Straight cut', () => {
  it('gets its connector with the cut, on the side that was chosen, and None stays none', async () => {
    for (const kind of ['pin', 'none'] as const) {
      openTool('straight');
      aim(WAYS.flat, 0.6);
      await still();
      goOn();
      await until(() => tool().step === 'check');
      await still();
      expect(tool().cut!.flat).toBe(true);
      expect(tool().join!.kind).toBe('peg');
      changeJoin({ kind, on: 'part' });
      await still();
      goOn();
      await until(() => tool().step === 'done');
      const { piece, body } = tool().made!;
      expect(Object.values(model().pegs.joints!)).toEqual([kind === 'pin' ? { mode: 'pin', on: piece } : { mode: 'off' }]);
      await quiet();
      expect(model().joined!.joints.map((j) => [j.built?.kind ?? null, j.built?.on ?? null])).toEqual([kind === 'pin' ? ['pin', piece] : [null, null]]);
      expect(piece).not.toBe(body);
      closeTool();
      undoModel();
      expect([model().now.parts.length, model().pegs.joints ?? {}]).toEqual([1, {}]);
    }
  }, 180_000);
});

it('shows a peg behind an uneven line about where the cut then has its flat face', async () => {
  await checkArm();
  expect(tool().cut!.flat).toBe(false);
  changeJoin({ kind: 'peg', on: 'body' });
  await still();
  const { cut } = tool(), face = cut!.on.body.face;
  goOn();
  await until(() => tool().step === 'done');
  await quiet();
  const joint = model().joined!.joints[0]!, off = joint.at.map((v, k) => v - face.middle[k]!) as Vec3;
  expect(joint.why).toBeNull();
  expect(Math.hypot(...off)).toBeLessThan(1.5);
  await askModel((a) => a.noPegs());
}, 120_000);
