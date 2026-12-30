/** All joints at once with a taper from the seam and then a flat face (W-75), on a made-up body with a head and two arms, with the real worker behind it. */
import { beforeAll, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine, type Vec3 } from '@charm-studio/mesh';
type Jobs = Record<string, (...args: unknown[]) => unknown>;
type Of = 'pegs' | 'model' | 'pick';
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, pick: {} as Jobs, kept: null as unknown, said: '' }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : jobs['under'] ? 'pick' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: Of }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: (text: string) => { run.said = text; } }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: string; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : String(url).includes('pick.worker') ? 'pick' : 'model'; } terminate(): void { /* nothing runs */ } });
await import('./worker');
await import('./pegs.worker');
await import('./pick.worker');
const { chooseJoints, jointKey, lockPart, modelLibrary, openKeptModel, quiet, redoModel, setAllJoints, setPegJoint, taperAllJoints, undoModel, useModel } = await import('./model');
const { pegsAfter, sameNames, taperKind, taperWords, tookOffWords } = await import('./taperAll');
const model = useModel.getState;

let data: ArrayBuffer;
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), ball = (at: Vec3, r: number) => M.sphere(r, 48).translate(at), arm = (s: number) => M.hull([ball([20 * s, 0, 5], 8), ball([52 * s, 0, 14], 8)]);
  const g = M.union([ball([0, 0, 0], 28), ball([0, 0, 36], 20), arm(1), arm(-1)]).refineToLength(2).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);
async function open(recipe: object): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockImplementation(async () => ({ card: { name: 'Figure' }, fileName: 'figure.stl', data: data.slice(0), recipe: JSON.parse(JSON.stringify(recipe)) as unknown }) as never);
  await openKeptModel('kept');
  await quiet();
  await vi.waitFor(() => expect([model().phase, model().problem, model().rest, model().health?.ready]).toEqual(['open', null, [], true]), { timeout: 30_000 });
}
/** The head off with a level cut, then one arm off the body with a standing one. */
const plain = { version: 2, checked: 1, tallMm: 84, turns: 0, names: {}, pegs: { on: true, gapMm: 0.15, all: 'pin' }, cuts: [{ part: '0', at: null, plane: { normal: [0, 0, 1], point: [0, 0, 54] } }, { part: '0.1', at: null, plane: { normal: [1, 0, 0], point: [36, 0, 0] } }] };

it('makes every joint again in one step to undo, with the same parts under their names, and keeps it', async () => {
  await open(plain);
  const was = model().now.parts;
  expect(was.map((p) => p.flats)).toEqual([undefined, undefined, undefined]);
  await vi.waitFor(() => expect(model().joined?.joints).toHaveLength(2), { timeout: 30_000 });
  const steps = model().past.length;
  await taperAllJoints();
  await quiet();
  const { parts } = model().now;
  expect(model().problem).toBeNull();
  expect(parts.map((p) => p.key).sort()).toEqual(was.map((p) => p.key).sort());
  for (const p of parts) {
    const old = was.find((q) => q.key === p.key)!;
    expect(p.flats!.length).toBeGreaterThan(0);
    expect(Math.abs(p.volumeMm3 / old.volumeMm3 - 1)).toBeLessThan(0.15);
  }
  // No pins on the flat faces.
  await vi.waitFor(() => expect(model().joined?.joints.map((j) => [j.built ?? null, j.why])).toEqual([[null, 'plain'], [null, 'plain']]), { timeout: 30_000 });
  expect(model().pegs.all).toBeUndefined();
  expect(model().past).toHaveLength(steps + 1);
  await vi.waitFor(() => expect((run.kept as { cuts: object[] }).cuts.map((c) => 'taper' in c)).toEqual([true, true]), { timeout: 10_000 });
  // Opened again it is the same; and all of it is so already, so nothing is cut again.
  const kept = run.kept as object, sizes = parts.map((p) => p.volumeMm3);
  undoModel();
  await quiet();
  expect(model().now.parts.map((p) => p.volumeMm3)).toEqual(was.map((p) => p.volumeMm3));
  expect(model().pegs.all).toBe('pin');
  redoModel();
  await quiet();
  expect(model().now.parts.map((p) => p.volumeMm3)).toEqual(sizes);
  await open(kept);
  expect(model().now.parts.map((p) => p.volumeMm3)).toEqual(sizes);
  const now = model().now;
  await taperAllJoints();
  expect(model().now).toBe(now);
}, 180_000);

it('knows which cuts it can make again', () => {
  const part = [{ key: '0.1' }, { key: '0.2' }], at = { centre: [0, 0, 0], areaMm2: 1, reachMm: 1 }, plane = { normal: [0, 0, 1], point: [0, 0, 0] };
  const kind = (step: object, parts: Parameters<typeof taperKind>[1] = part) => taperKind({ part: '0', ...step } as never, parts);
  expect([kind({ plane }), kind({ plane, at: [at] }), kind({ plane, at: [at, at] })]).toEqual(['line', 'line', 'no']);
  expect([kind({ loop: { points: [], way: [0, 0, 1] } }), kind({ loop: { points: [], way: [0, 0, 1], rim: true } }), kind({ seam: { dots: [], groove: false } })]).toEqual(['line', 'no', 'no']);
  expect([kind({ object: 'x' }), kind({ object: ['x', 'y'] }), kind({ object: 'x' }, [{ key: '0.1' }, { key: '0.2.1', clean: { connectors: [{ kind: 'seat' }] } }])]).toEqual(['object', 'no', 'own']);
  expect(kind({ plane }, [{ key: '0.1', flats: [{ cut: '0' }] }])).toBe('flat');
});

it('takes the parts for the same only where their names are sure', () => {
  const part = (key: string, volumeMm3: number, x = 0) => ({ key, volumeMm3, min: [x, 0, 0] as Vec3, max: [x + 50, 50, 50] as Vec3 }), was = new Map([part('0.1', 100), part('0.2', 99, 50)].map((p) => [p.key, p]));
  // By where they are, however alike their volumes; and with the names the other way round it is seen.
  expect(sameNames([part('0.1', 97, 2), part('0.2', 102, 50)], was, undefined)).toBe(true);
  expect(sameNames([part('0.1', 102, 50), part('0.2', 97, 2)], was, undefined)).toBe(false);
  const by = (is: number[], had: number[] | undefined) => sameNames(is.map((v, i) => part(`0.${i + 1}`, v)), new Map(), had);
  expect([by([98, 21], [100, 20]), by([97, 102], [100, 99]), by([21, 98], [100, 20]), by([100, 10, 10], [100, 20]), by([1], undefined)]).toEqual([true, false, false, false, true]);
});

it('takes pins and holes for loose pegs off again, with one Undo for all, and says of how many', async () => {
  await open(plain);
  await taperAllJoints();
  await quiet();
  expect(run.said).toBe(taperWords(2, 0, 0, 2));
  const { parts } = model().now, joints = async () => { await quiet(); await vi.waitFor(() => expect(model().joined?.joints).toHaveLength(2), { timeout: 30_000 }); return model().joined!.joints.map((j) => j.built?.kind ?? (j.pegs ? 'peg' : j.why)).sort(); };
  // Pins for all, and the press once more: the reader's case.
  setAllJoints('pin');
  expect(await joints()).toEqual(['pin', 'pin']);
  const steps = model().past.length;
  await taperAllJoints();
  expect(run.said).toBe(tookOffWords(2));
  expect(model().past).toHaveLength(steps + 1);
  expect(await joints()).toEqual(['plain', 'plain']);
  expect(model().now.parts).toEqual(parts);
  undoModel();
  expect(await joints()).toEqual(['pin', 'pin']);
  undoModel();
  expect(await joints()).toEqual(['plain', 'plain']);
  // Holes for loose pegs at one joint.
  const key = jointKey(...model().joined!.joints[0]!.between);
  setPegJoint(key, { mode: 'on', count: 2 });
  expect(await joints()).toEqual(['peg', 'plain']);
  await taperAllJoints();
  expect(run.said).toBe(tookOffWords(1));
  expect([await joints(), model().pegs.joints ?? {}]).toEqual([['plain', 'plain'], {}]);
  undoModel();
  expect([await joints(), model().pegs.joints]).toEqual([['peg', 'plain'], { [key]: { mode: 'on', count: 2 } }]);
  redoModel();
  expect(await joints()).toEqual(['plain', 'plain']);
  // Nothing to take off: no step.
  const now = model().past.length;
  await taperAllJoints();
  expect([run.said, model().past.length]).toEqual([tookOffWords(0), now]);
  // Magnets stay, unless Magnet was one of the kinds to choose from.
  const magnet = { mode: 'magnet', magnet: { diameterMm: 5, thickMm: 2 } } as const;
  chooseJoints({ [key]: magnet });
  await quiet();
  await taperAllJoints();
  expect(model().pegs.joints).toEqual({ [key]: magnet });
  await taperAllJoints(true);
  expect([run.said, model().pegs.joints ?? {}, await joints()]).toEqual([tookOffWords(1), {}, ['plain', 'plain']]);
  undoModel();
  expect(model().pegs.joints).toEqual({ [key]: magnet });
  await quiet();
  // With a locked part it is about the joints, not the size.
  await open(plain);
  await lockPart(model().now.parts[0]!.key, true);
  await quiet();
  await taperAllJoints();
  expect(model().problem ?? run.said).toMatch(/locked, so the joints stay as they are/);
}, 180_000);

it('leaves the other joints the connector that was chosen for all, and magnets where they are', () => {
  const magnet = { mode: 'magnet' }, eye = { mode: 'eye' }, pegs = { on: true, gapMm: 0.15, all: 'pin', joints: { '0.1|0.2': { mode: 'on' }, '0.1|0.3': magnet, '0.1|0.4': eye } } as never;
  const pairs = [['0.1', '0.2'], ['0.1', '0.3'], ['0.1', '0.4'], ['0.2.1', '0.2.2']].map((q) => ({ between: q as [string, string], holds: true }));
  expect(pegsAfter(pegs, pairs, ([a, b]) => a.split('.')[1] !== b.split('.')[1], jointKey, (kind) => ({ mode: kind }) as never)).toEqual({
    pegs: { on: true, gapMm: 0.15, joints: { '0.1|0.3': magnet, '0.1|0.4': eye, '0.2.1|0.2.2': { mode: 'pin' } } }, taken: 1,
  });
});
