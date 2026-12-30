/**
 * Room behind the seams of a part that is printed on support of our own: in one with it, or as two objects that only touch. Both ways the part
 * has the same hidden faces and the filaments it was painted with, and nothing is saved without its room and without a word. By the app's own code with its workers, run here.
 */
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, expect, it, vi } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigureInput } from '@charm-studio/bambu3mf';
import { clearBelow, loadEngine, packCoats, TriTree, triangleArea, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { PaintedPart, ToSave } from './worker';
import type { FilamentCoat } from './handPaint';
import type { RoomPart, Rooms } from './rooms';
import { redOn, shapeIdOf, type MarksFit, type PartMarks } from '../export/partMarks';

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
// The file is made here too, not in a worker of its own.
vi.mock('../export/client', async (original) => ({ ...(await original<typeof import('../export/client')>()), figureInWorker: async (job: Omit<FigureInput, 'presets'>) => buildFigureProject({ ...job, presets }) }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: Of; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
const { inksOfModel, makeProject, modelLibrary, openKeptModel, partsToPrint, quiet, setPaint, steadyNow, useModel } = await import('./model');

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
let rooms: Rooms, fits: Readonly<Record<string, MarksFit>>;
async function print(touch: boolean, paints?: Record<string, PartMarks>): Promise<Record<string, PaintedPart>> {
  run.gave.length = 0;
  const inks = (await inksOfModel(8))!, r = (await partsToPrint({ catalog: null, printerId: '', filaments: [], most: 8, to: inks.map((_, i) => i + 1), colours: inks.map((i) => i.hex), painted: false, ...(touch && { touch }), ...(paints && { paints }) } as never))!;
  rooms = r.rooms; fits = r.fits;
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

it('keeps the filaments it was painted with, in the project too, however it is held', async () => {
  // One side of the whole model painted by hand, before it was cut: the border runs across the joint.
  const lines = new TextDecoder().decode(data).split('\n'), at = lines.filter((l) => l.startsWith('v ')).map((l) => Number(l.split(' ')[2])), side = lines.filter((l) => l.startsWith('f ')).map((l) => (l.split(' ').slice(1).reduce((n, v) => n + at[Number(v) - 1]!, 0) > 0 ? 1 : 0));
  const pla = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, green = { productId: pla.id, colour: 'Green', hex: '#00aa22' }, hand = { '0': packCoats<FilamentCoat>(Uint8Array.from(side), [green]) };
  /** The skin of a part that has the wrong filament, mm2, and how much is painted. */
  const wrong = (m: PaintedPart, own: number): { off: number; painted: number } => {
    let min = Infinity, max = -Infinity, off = 0, painted = 0;
    m.indices.forEach((v, i) => { if (!m.hidden![Math.floor(i / 3)]) { min = Math.min(min, m.positions[3 * v + 1]!); max = Math.max(max, m.positions[3 * v + 1]!); } });
    m.hidden!.forEach((h, t) => {
      if (h) return;
      // Triangles of the file reach 2.5 mm across the middle.
      const y = [0, 1, 2].reduce((n, k) => n + m.positions[3 * m.indices[3 * t + k]! + 1]! / 3, 0) - (min + max) / 2, on = (m.paint?.[t] || m.filament) === own, mm2 = triangleArea(m.positions as Float32Array, m.indices as Uint32Array, t);
      if (on) painted += mm2;
      if (Math.abs(y) > 2.5 && on !== y > 0) off += mm2;
    });
    return { off, painted };
  };
  const all = async (touch: boolean): Promise<{ off: number; painted: number }> => {
    const inks = (await inksOfModel(8))!, own = inks.findIndex((i) => i.hex.startsWith(green.hex)) + 1, job = { catalog, printerId: 'N2S', filaments: inks.map((_, i) => slotFor(pla, pla.colours[i]!)), most: 8, to: inks.map((_, i) => i + 1), colours: inks.map((i) => i.hex), painted: true, ...(touch && { touch }) } as never;
    expect(own).toBeGreaterThan(0);
    const r = (await partsToPrint(job))!, low = r.parts[r.list.findIndex((l) => l.key === LOW)]!, file = await makeProject(job);
    expect([useModel.getState().problem, useModel.getState().busy]).toEqual([null, null]);
    rooms = r.rooms;
    // What the project has for each triangle is what was worked out.
    const files = Object.entries(unzipSync(file!.files[0]!.bytes)).filter(([name]) => /3D\/Objects\/.*\.model$/.test(name)).map(([, bytes]) => [...strFromU8(bytes).matchAll(/<triangle [^>]*>/g)].map(([t]) => (t.includes('paint_color') ? 1 : 0)));
    expect(files).toContainEqual([...low.paint!].map((f) => (f ? 1 : 0)));
    return wrong(low, own);
  };
  await open(18);
  setPaint({ hand });
  const snug = await all(false);
  expect([rooms.made, snug.off < 0.01, snug.painted > 500]).toEqual([0, true, true]);
  await open(19);
  setPaint({ hand });
  for (const touch of [false, true]) {
    const now = await all(touch);
    expect(rooms.made).toBe(1);
    expect(now.off).toBeLessThan(0.01);
    // As much of it as without room, but for the hair of skin that goes right at the seam.
    expect(Math.abs(now.painted / snug.painted - 1)).toBeLessThan(0.01);
  }
}, 400_000);

it('takes support that was made before out from below red, joined or an object by itself, and leaves it alone elsewhere', async () => {
  await open(19);
  const plain = (await print(false))[LOW]!, { bare } = plain, of = shapeIdOf(bare!), engine = await loadEngine(), held = new TriTree(bare!.beside.positions, bare!.beside.indices);
  expect(plain.lost).toBeUndefined();
  // Where the two meet, and a place up on the skin that looks to the side.
  const mid = (t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((n, v) => n + bare!.positions[3 * bare!.indices[3 * t + v]! + k]! / 3, 0)) as Vec3, all = Array.from({ length: bare!.indices.length / 3 }, (_, t) => t), meets = all.filter((t) => mid(t)[2] > 5 && held.nearest(...mid(t), 1) < 0.3);
  expect(meets.length).toBeGreaterThan(0);
  const paint = (list: readonly number[], m: string): Record<string, PartMarks> => ({ [LOW]: { of, marks: new Map(list.map((t) => [t, m] as const)) } }), red = redOn(bare!, paint(meets, '8')[LOW]!.marks), sizes = { besideMm: 0.9, firstLayerMm: 0.2 };
  expect(clearBelow(engine, bare!.beside, bare!, red, sizes)).not.toBe(bare!.beside);
  for (const touch of [false, true]) {
    const now = (await print(touch, paint(meets, '8')))[LOW]!;
    expect([fits[LOW], !!now.lost, now.support, now.stuck]).toEqual(['same', true, undefined, undefined]);
    // The room behind the seam is there all the same.
    expect(rooms.made).toBe(1);
    if (now.beside) expect(clearBelow(engine, now.beside, bare!, red, sizes)).toBe(now.beside);
    // Without support of ours the skin of the part is all there is, but for a foot that is one with it.
    expect(now.painted!.size).toBeGreaterThan(0);
    const mm2 = (l: readonly (readonly [Vec3, Vec3, Vec3])[]): number => l.reduce((n, t) => n + triangleArea(Float32Array.from(t.flat()), Uint32Array.of(0, 1, 2), 0), 0);
    expect(mm2(redOn(now, now.painted!)) / mm2(red)).toBeGreaterThan(0.95);
    expect(mm2(redOn(now, now.painted!)) / mm2(red)).toBeLessThan(1.1);
  }
  // Red away from it, and green: the support stays joined as it was, and the paint is on the finished part.
  const side = all.filter((t) => mid(t)[2] > 25 && held.nearest(...mid(t), 20) >= 8).slice(0, 5);
  expect(side.length).toBe(5);
  for (const [list, m] of [[side, '8'], [meets, '4']] as const) {
    const now = (await print(false, paint(list, m)))[LOW]!;
    expect([now.lost, now.beside, now.indices.length, now.support]).toEqual([undefined, undefined, plain.indices.length, plain.support]);
    expect(now.onBare!.size).toBe(list.length);
    if (m === '8') expect(now.painted!.size).toBeGreaterThan(0);
  }
  // Another part by now: as without paint.
  const other = (await print(false, { [LOW]: { ...paint(meets, '8')[LOW]!, of: { ...of, form: of.form + 1 } } }))[LOW]!;
  expect([fits[LOW], other.lost, other.painted, other.indices.length]).toEqual(['other', undefined, undefined, plain.indices.length]);
}, 400_000);
