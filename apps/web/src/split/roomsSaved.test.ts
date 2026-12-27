/**
 * Room behind the seams in the files that are saved, by the app's own code with its workers, run here: it goes by how the parts lie then, is
 * made anew when that changes, and no part is saved hollow on the face it is printed on.
 */
import { unzipSync } from 'fflate';
import { beforeAll, expect, it, vi } from 'vitest';
import { readModel, writeBinaryStl } from '@charm-studio/io';
import { loadEngine, volume, type TriMesh } from '@charm-studio/mesh';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
type Of = 'pegs' | 'model';
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, saved: [] as Uint8Array[], said: [] as string[], jobs: [] as string[], during: null as (() => void) | null }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: Of }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => {
    if (worker.of === 'pegs') run.jobs.push(job);
    if (job === 'room') run.during?.();
    return structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))));
  }) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: (text: string) => { run.said.push(text); } }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: (bytes: Uint8Array) => run.saved.push(bytes) }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: Of; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
const { modelLibrary, openKeptModel, quiet, saveParts, setLay, setStay, stopStep, useModel } = await import('./model');

let data: ArrayBuffer;
beforeAll(async () => {
  // Two cones, tip to tip outward: each half is widest where it is cut, so that both print best lying on that face.
  const { Manifold: M } = await loadEngine(), g = M.union([M.cylinder(20, 4, 26, 64), M.cylinder(20, 26, 4, 64).translate([0, 0, 20])]).refineToLength(2.5).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockResolvedValue(true);
}, 60_000);
async function open(seams: number): Promise<void> {
  const recipe = { version: 1, checked: 1, tallMm: 40, turns: 0, cuts: [{ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 20] }, at: null, seams }], names: {}, pegs: { on: false, gapMm: 0.15 } };
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.stl', data, recipe } as never);
  await openKeptModel('kept');
  await quiet();
  await vi.waitFor(() => expect([useModel.getState().phase, useModel.getState().problem, useModel.getState().now.parts.length]).toEqual(['open', null, 2]), { timeout: 30_000 });
}
/** The volumes of the saved upper and lower part, mm3, and how much of each lies on the plate, mm2. */
async function files(): Promise<{ mm3: number; plateMm2: number }[]> {
  await quiet();
  run.saved.length = run.said.length = run.jobs.length = 0;
  await saveParts();
  const keys = useModel.getState().now.parts, upper = keys.findIndex((p) => p.min[2] > 15), all = Object.entries(unzipSync(run.saved[0]!)).map(([name, bytes]) => {
    const m = readModel(name, bytes) as TriMesh, { positions: p, indices: x } = m, low = p.reduce((s, v, i) => (i % 3 === 2 ? Math.min(s, v) : s), Infinity);
    let plateMm2 = 0;
    for (let t = 0; t < x.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => 3 * x[t + k]!) as [number, number, number];
      if (Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) < low + 0.01) plateMm2 += Math.abs((p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!)) / 2;
    }
    return { mm3: volume(m), plateMm2 };
  });
  return upper === 0 ? all : all.reverse();
}

it('is taken from the part that does not lie on the joint, as the parts lie when they are saved, and from none when both do', async () => {
  await open(18);
  const [up, low] = await files() as [{ mm3: number; plateMm2: number }, { mm3: number; plateMm2: number }];
  expect(run.jobs).not.toContain('room');
  await open(19);
  // As they were split: the lower one stands on its tip and gives the room, the upper one lies on the cut.
  const [a, b] = await files();
  expect(a!.mm3).toBeCloseTo(up.mm3, 1);
  expect(b!.mm3).toBeLessThan(low.mm3 - 50);
  expect(a!.plateMm2).toBeGreaterThan(750);
  // Saved again it is not worked out again.
  await files();
  expect(run.jobs).not.toContain('room');
  // Turned to print, both lie on it: whole faces on the plate, and it is said.
  setLay(true);
  const [c, d] = await files();
  expect([c!.mm3, d!.mm3].map((v, i) => Math.abs(v - [up, low][i]!.mm3) < 0.5)).toEqual([true, true]);
  expect([c!.plateMm2 > 750, d!.plateMm2 > 750]).toEqual([true, true]);
  expect(run.said.join()).toContain('1 joint stays snug all over: both parts lie on the joint while they print.');
  // The lower one put back on its tip by hand: it gives the room again, by itself.
  const key = useModel.getState().now.parts.find((p) => p.min[2] < 15)!.key;
  setStay(key, true);
  const [e, f] = await files();
  expect([Math.abs(e!.mm3 - up.mm3) < 0.5, f!.mm3 < low.mm3 - 50, e!.plateMm2 > 750]).toEqual([true, true, true]);
  expect(run.said.join()).not.toContain('snug');
}, 180_000);

it('can be stopped, and then nothing is saved', async () => {
  await open(19);
  await quiet();
  run.saved.length = 0;
  run.during = () => stopStep();
  try { await saveParts(); } finally { run.during = null; }
  expect([run.saved.length, useModel.getState().busy, useModel.getState().stoppable]).toEqual([0, null, false]);
  expect(await files()).toHaveLength(2);
}, 180_000);
