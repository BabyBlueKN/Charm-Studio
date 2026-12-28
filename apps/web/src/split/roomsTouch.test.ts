/**
 * Room behind the seams of a part that is printed on support of our own: in one with it, or as two objects that only touch. Both ways the part
 * has the same hidden faces, and nothing is saved without its room and without a word. By the app's own code with its workers, run here.
 */
import { beforeAll, expect, it, vi } from 'vitest';
import { loadEngine, TriTree, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { PaintedPart, ToSave } from './worker';
import type { RoomPart, Rooms } from './rooms';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
type Of = 'pegs' | 'model';
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, gave: [] as string[], stuck: false, asked: null as unknown[] | null }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: Of }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => {
    if (job === 'room') run.gave.push(`${(args[0] as RoomPart).key}${(args[0] as RoomPart).held ? ' joined' : ''}`);
    if (job === 'painted') run.asked = args;
    return structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))));
  }) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.mock('@charm-studio/mesh', async (original) => {
  const all = await original<typeof import('@charm-studio/mesh')>();
  return { ...all, looseHold: (...a: Parameters<typeof all.looseHold>) => (run.stuck ? null : all.looseHold(...a)) };
});
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: Of; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
const { inksOfModel, modelLibrary, openKeptModel, partsToPrint, quiet, steadyNow, useModel } = await import('./model');

/** Where it is cut, mm. */
const HIGH = 34;
let data: ArrayBuffer;
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), { vertProperties: p, triVerts: x } = M.union([M.hull([M.cylinder(1, 5, 5, 64).translate([-32, 0, 0]), M.cylinder(1, 14, 14, 64).translate([0, 0, HIGH - 1])]), M.cylinder(9, 14, 4, 64).translate([0, 0, HIGH])]).refineToLength(2.5).getMesh();
  const rows = Array.from({ length: p.length / 3 }, (_, i) => `v ${p[3 * i]} ${p[3 * i + 1]} ${p[3 * i + 2]} ${p[3 * i + 2]! > HIGH ? '1 0 0' : '0 0 1'}`), faces = Array.from({ length: x.length / 3 }, (_, t) => `f ${x[3 * t]! + 1} ${x[3 * t + 1]! + 1} ${x[3 * t + 2]! + 1}`);
  data = new TextEncoder().encode([...rows, ...faces, ''].join('\n')).buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockResolvedValue(true);
}, 60_000);
const LOW = '0.1';
// The lower half leans out from a small foot, held by support of our own, with its joint on top; the upper one lies on the cut.
async function open(seams: number): Promise<void> {
  const recipe = { version: 1, checked: 1, tallMm: HIGH + 9, turns: 0, cuts: [{ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, HIGH] }, at: null, seams }], names: {}, pegs: { on: false, gapMm: 0.15 }, lay: { on: true, stay: [LOW], props: true } };
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Post' }, fileName: 'post.obj', data, recipe } as never);
  await openKeptModel('kept');
  await quiet();
  expect([useModel.getState().problem, useModel.getState().rest]).toEqual([null, []]);
  expect(useModel.getState().now.parts.find((p) => p.min[2] < 1)?.key).toBe(LOW);
}
let rooms: Rooms;
async function print(touch: boolean): Promise<Record<string, PaintedPart>> {
  run.gave.length = 0;
  const inks = (await inksOfModel(8))!, r = (await partsToPrint({ catalog: null, printerId: '', filaments: [], most: 8, to: inks.map((_, i) => i + 1), colours: inks.map((i) => i.hex), painted: false, ...(touch && { touch }) } as never))!;
  rooms = r.rooms;
  return Object.fromEntries(r.list.map((l, i) => [l.key, r.parts[i]!]));
}
/** Where a part lies, by its skin alone: with support joined to it, it is put elsewhere on the plate. */
function corner(m: PaintedPart): Vec3 {
  const low: Vec3 = [Infinity, Infinity, Infinity];
  m.indices.forEach((v, i) => { if (!m.hidden![Math.floor(i / 3)]) low.forEach((l, k) => { low[k] = Math.min(l, m.positions[3 * v + k]!); }); });
  return low;
}
/** How far the hidden faces of one lie from those of the other, mm: the most, away from where support or its foot meets them. */
function apart(a: PaintedPart, b: PaintedPart): number {
  const of = (m: PaintedPart): TriMesh => ({ positions: m.positions, indices: m.indices.filter((_, i) => m.hidden![Math.floor(i / 3)]) }), one = of(a), all = new TriTree(b.positions, b.indices), from = corner(a), to = corner(b);
  let most = 0;
  for (let t = 0; t < one.indices.length; t += 3) {
    const c = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, v) => s + one.positions[3 * one.indices[t + v]! + k]! / 3, 0)) as Vec3;
    if (c[2] > 12) most = Math.max(most, all.nearest(c[0] - from[0] + to[0], c[1] - from[1] + to[1], c[2] - from[2] + to[2], 3));
  }
  return most;
}

it('has the same room both ways it can be held, also where support that was to touch it only has to be joined after all', async () => {
  await open(18);
  const snug = { joined: await print(false), touching: await print(true) };
  expect(run.gave).toEqual([]);
  expect(steadyNow(useModel.getState(), LOW)?.support).toBeTruthy();
  await open(19);
  const key = LOW, joined = await print(false);
  expect(run.gave).toEqual([`${key} joined`]);
  // Every joint is either made or counted, and what is counted is said.
  const all = { made: 1, lies: 0, thin: 0, partly: 0, unsafe: 0, large: 0, plate: 0, takenMm3: expect.any(Number) as number };
  expect(rooms).toEqual(all);
  const touching = await print(true);
  expect(run.gave).toEqual([key]);
  expect(rooms).toEqual(all);
  expect([!!joined[key]!.beside, !!touching[key]!.beside, touching[key]!.stuck]).toEqual([false, true, undefined]);
  // As much room either way, in the same places.
  expect(apart(touching[key]!, snug.touching[key]!)).toBeGreaterThan(0.18);
  expect(apart(joined[key]!, snug.joined[key]!)).toBeGreaterThan(0.18);
  expect(apart(touching[key]!, joined[key]!)).toBeLessThan(0.03);
  // It cannot only touch: the part is one with it, and has its room there too.
  run.stuck = true;
  try {
    const stuck = await print(true);
    expect(run.gave).toContain(`${key} joined`);
    expect(stuck[key]!.stuck).toBe(true);
    expect(apart(stuck[key]!, joined[key]!)).toBeLessThan(0.001);
  } finally { run.stuck = false; }
}, 400_000);

it('is never left out without a word: a part asked for in another form than the room was made for is refused', async () => {
  await open(19);
  await print(false);
  const key = LOW, [list, ...more] = run.asked as [ToSave[], ...unknown[]], support = steadyNow(useModel.getState(), key)!.support!;
  await expect(run.model['painted']!(list, ...more)).resolves.toHaveLength(list.length);
  await expect(run.model['painted']!(list.map((l) => (l.key === key ? { ...l, loose: support } : l)), ...more)).rejects.toThrow('room behind the seams');
  const bare = list.map((l) => { if (l.key !== key) return l; const { held: _, ...rest } = l; return rest; });
  await expect(run.model['painted']!(bare, ...more)).rejects.toThrow('room behind the seams');
  await expect(run.model['save']!(bare, 'Post', false)).rejects.toThrow('room behind the seams');
}, 400_000);
