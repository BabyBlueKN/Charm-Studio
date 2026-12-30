/**
 * Room behind the seams in the files that are saved, by the app's own code with its workers, run here: it goes by how the parts lie then, is
 * made anew when that changes, and no part is saved hollow on the face it is printed on.
 */
import { unzipSync } from 'fflate';
import { beforeAll, expect, it, vi } from 'vitest';
import { readModel, writeBinaryStl } from '@charm-studio/io';
import { CLEANUP, connect, loadEngine, volume, type TriMesh } from '@charm-studio/mesh';
import { edges } from '../../../../packages/mesh/src/topology';
import { TriTree } from '../../../../packages/mesh/src/tree';
import { sphere } from '../../../../packages/mesh/test/shapes';
import type { ModelWorkerApi } from './worker';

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
const { modelLibrary, openKeptModel, quiet, saveParts, setHollow, setLay, setStay, stopStep, useModel } = await import('./model');

let data: ArrayBuffer;
beforeAll(async () => {
  // Two cones, tip to tip outward: each half is widest where it is cut, so that both print best lying on that face.
  const { Manifold: M } = await loadEngine(), g = M.union([M.cylinder(20, 4, 26, 64), M.cylinder(20, 26, 4, 64).translate([0, 0, 20])]).refineToLength(2.5).getMesh();
  data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockResolvedValue(true);
}, 60_000);
async function open(seams: number, normal = [0, 0, 1]): Promise<void> {
  const recipe = { version: 1, checked: 1, tallMm: 40, turns: 0, cuts: [{ part: '0', plane: { normal, point: [0, 0, 20] }, at: null, seams }], names: {}, pegs: { on: false, gapMm: 0.15 } };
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

it('the parts are the whole less what is told, and exactly the whole without room', async () => {
  const whole = volume(readModel('figure.stl', new Uint8Array(data)) as TriMesh), told = (): number => (window as unknown as { __charmStudio: { roomTakenMm3: number } }).__charmStudio.roomTakenMm3, sum = async (): Promise<number> => (await files()).reduce((s, f) => s + f.mm3, 0);
  await open(18);
  expect(Math.abs((await sum()) / whole - 1)).toBeLessThan(1e-6);
  expect(told()).toBe(0);
  await open(19);
  const parts = await sum();
  expect(told()).toBeGreaterThan(50);
  expect(Math.abs((parts + told()) / whole - 1)).toBeLessThan(1e-5);
}, 180_000);

it('a hollow part keeps the wall that was asked for behind the room too', async () => {
  // Cut upright: under a level face the roof of the hollow leans away from it, beside an upright one the wall is just as thick as asked.
  await open(19, [1, 0, 0]);
  for (const { key } of useModel.getState().now.parts) setHollow(key, { on: true, wallMm: 2, solidMm: 0 });
  await quiet();
  await saveParts();
  const walls = Object.entries(unzipSync(run.saved.at(-1)!)).map(([name, bytes]) => {
    const { positions: p, indices: x } = connect({ ...(readModel(name, bytes) as TriMesh), source: new Int32Array(0) }), { shell, shells } = edges(x), of = (i: number): TriMesh => ({ positions: p, indices: x.filter((_, k) => shell[Math.floor(k / 3)] === i) });
    // The largest shell is the outside, the others are the room in it.
    const all = Array.from({ length: shells }, (_, i) => of(i)).sort((a, b) => Math.abs(volume(b)) - Math.abs(volume(a))), skin = new TriTree(p, all[0]!.indices);
    expect(shells).toBeGreaterThan(1);
    let least = Infinity;
    for (const { indices } of all.slice(1)) for (const v of new Set(indices)) least = Math.min(least, skin.nearest(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!, 30));
    return least;
  });
  expect((window as unknown as { __charmStudio: { roomTakenMm3: number } }).__charmStudio.roomTakenMm3).toBeGreaterThan(50);
  expect(walls).toHaveLength(2);
  // 1.96 mm when nothing is added for the room.
  expect(Math.min(...walls)).toBeGreaterThan(2);
  expect(Math.max(...walls)).toBeLessThan(2.4);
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

it('a part with room is saved in its clean colours, in the same shape', async () => {
  // A ball, red on top and blue below, with a red stripe down its front that ends at the seam, where the room begins. One click takes the stripe off.
  const m = sphere(20, 96), lines: string[] = [];
  for (let i = 0; i < m.positions.length; i += 3) lines.push(`v ${m.positions[i]} ${m.positions[i + 2]} ${-m.positions[i + 1]!} ${m.positions[i + 2]! > 0.1 || (Math.abs(m.positions[i]!) < 1.5 && m.positions[i + 1]! < 0 && m.positions[i + 2]! > -11) ? '0.9 0.1 0.1' : '0.2 0.3 0.8'}`);
  for (let t = 0; t < m.indices.length; t += 3) lines.push(`f ${m.indices[t]! + 1} ${m.indices[t + 1]! + 1} ${m.indices[t + 2]! + 1}`);
  const api = run.model as unknown as ModelWorkerApi;
  await api.open('ball.obj', new TextEncoder().encode(lines.join('\n')).buffer as ArrayBuffer);
  api.settle(1, 1);
  await api.check();
  const { parts, seats } = await api.cut('0', { normal: [0, 0, 1], point: [0, 0, 20.9] }, null, CLEANUP), keys = parts!.map((p) => p.key), low = parts!.findIndex((p) => p.min[2]! < 1), asked = { on: true, one: [], keys }, { at, hex, areaMm2 } = (await api.cleanParts(asked, []))!.about[keys[low]!]!.left[0]!, ask = { ...asked, places: [{ at, hex, mm2: areaMm2 }] };
  const saved = async (clean: typeof ask | null) => {
    const inks = (await api.inks(keys, 6, {}, clean))!;
    return (await api.painted(keys.map((key) => ({ key, name: key })), false, 6, inks.map((_, i) => i + 1), inks.map((i) => i.hex), true, {}, clean))[low]!;
  };
  const cut = await saved(null), rooms = (await api.rooms(keys.map((key) => ({ key, turned: false })), seats!, null, false))!;
  expect(rooms.takenMm3).toBeGreaterThan(50);
  const raw = await saved(null), clean = await saved(ask);
  expect(cut.positions.length).not.toBe(raw.positions.length);
  expect(clean.positions).toEqual(raw.positions);
  // Without the click the stripe is still there, with it the part has one colour.
  expect([raw.paint?.some(Boolean), clean.paint]).toEqual([true, undefined]);
}, 180_000);

it('visiting the plates between a cut and Undo preserves the saved parts and their magnet pockets', async () => {
  const { aim, cutModel, selectPart, setAllJoints, WAYS, layForPrint, undoModel } = await import('./model');
  const { chooseMagnet } = await import('./magnetActions');
  const g = (await loadEngine()).Manifold.cylinder(60, 20, 16, 48, true).getMesh();
  const block = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer;
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Block' }, fileName: 'block.stl', data: block, recipe: { version: 1, checked: 1, tallMm: 60, turns: 0, cuts: [], names: {} } } as never);
  await openKeptModel('block');
  const state = useModel.getState;
  const cut = async (index: number, way: 'side' | 'flat') => {
    await quiet();
    selectPart(state().now.parts.at(index)!.key);
    aim(WAYS[way]);
    await quiet();
    await cutModel();
    expect(state().problem).toBeNull();
  };
  const saved = async () => {
    run.saved.length = 0;
    await saveParts();
    expect(state().problem).toBeNull();
    return Object.entries(unzipSync(run.saved[0]!)).filter(([name]) => !name.startsWith('Pegs')).map(([name, bytes]) => volume(readModel(name, bytes) as TriMesh));
  };
  await cut(0, 'flat');
  await cut(0, 'side');
  setAllJoints('peg');
  chooseMagnet('0.1.1|0.1.2', { diameterMm: 5, thickMm: 2 });
  const before = await saved();
  expect(state().joined?.discs.length).toBeGreaterThan(0);
  await cut(-1, 'flat');
  await quiet();
  const leave = layForPrint();
  expect(state().lay.on).toBe(true);
  leave?.();
  undoModel();
  const after = await saved();
  expect(state().joined?.discs.length).toBeGreaterThan(0);
  expect(after).toEqual(before);
  const again = layForPrint();
  setLay(true);
  again?.();
  expect(state().lay.on).toBe(true);
}, 60_000);

it('whoever leaves the plates while the files are made gets them as the plates showed them', async () => {
  const { layForPrint } = await import('./model');
  await open(19);
  const before = useModel.getState().lay, stayed = await savedFromPlates(layForPrint, false), left = await savedFromPlates(layForPrint, true);
  expect(left).toEqual(stayed);
  await vi.waitFor(() => expect(useModel.getState().lay).toBe(before));
}, 100_000);
it('coming back to the plates of the same split finds the same layers', async () => {
  const { layForPrint } = await import('./model'), { sameOf, slicedOf } = await import('../print/layers');
  await open(19);
  const before = useModel.getState().lay, leave = layForPrint(), of = slicedOf(useModel.getState());
  leave?.();
  expect(useModel.getState().lay).toBe(before);
  layForPrint()?.();
  layForPrint();
  expect(sameOf(slicedOf(useModel.getState()), of)).toBe(true);
}, 60_000);
/** The saved parts, saved from the plates, with the page left right after Save or not. */
async function savedFromPlates(lay: () => (() => void) | undefined, away: boolean): Promise<number[][]> {
  await quiet();
  const leave = lay();
  run.saved.length = 0;
  const doing = saveParts();
  if (away) leave?.();
  await doing;
  if (!away) leave?.();
  return Object.entries(unzipSync(run.saved[0]!)).map(([name, bytes]) => {
    const { positions: p } = readModel(name, bytes) as TriMesh, at = (k: number) => Array.from({ length: p.length / 3 }, (_, i) => p[3 * i + k]!), z = at(2), low = Math.min(...z), foot = at(0).filter((_, i) => z[i]! < low + 0.01);
    return [volume({ ...(readModel(name, bytes) as TriMesh) }), Math.max(...foot) - Math.min(...foot)].map((v) => Math.round(1000 * v) / 1000);
  });
}
