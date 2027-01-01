/**
 * The tile Print has two halves, Plates and Parts, and the project can be saved from both: the file is the same, with every part as the plates show
 * it. What is saved for other programs stays as the split is. By the app's own code with its workers, run here.
 */
import 'fake-indexeddb/auto';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigureInput } from '@charm-studio/bambu3mf';
import { loadEngine } from '@charm-studio/mesh';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
type Of = 'pegs' | 'model';
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, during: null as (() => void) | null }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: Of }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => {
    if (job === 'painted') run.during?.();
    return structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))));
  }) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', async (original) => ({ ...(await original<typeof import('../state/app')>()), toast: () => undefined }));
const saved = vi.hoisted(() => ({ zip: null as Uint8Array | null }));
vi.mock('@charm-studio/io', async (original) => ({ ...(await original<typeof import('@charm-studio/io')>()), downloadBytes: (bytes: Uint8Array) => { saved.zip = bytes; } }));
// The file is made here too, not in a worker of its own.
vi.mock('../export/client', async (original) => ({ ...(await original<typeof import('../export/client')>()), figureInWorker: async (job: Omit<FigureInput, 'presets'>) => buildFigureProject({ ...job, presets }) }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: Of; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } addEventListener(): void { /* the design is not needed here */ } postMessage(): void { /* nor its worker */ } });
await import('./worker');
await import('./pegs.worker');
const { makeProject, inksOfModel, layFlat, layForPrint, modelLibrary, openKeptModel, quiet, saveParts, setStay, useModel } = await import('./model');
const { makeSplit, setInks } = await import('./inkChoice');
const { splitSubject } = await import('../printing/ownPrint');
const { planInks } = await import('../printing/spools');
const { useSplitPrinter } = await import('./plates');
const { leaveOut } = await import('../printing/printedAlready');

let data: ArrayBuffer;
beforeAll(async () => {
  // A block with an arm that leans out: cut at 60 mm the arm falls over as it stands, and lies on its side on the plates.
  const { Manifold: M } = await loadEngine(), slab = (x: number, to: number, z: number) => M.cube([to - x, 40, 0.1]).translate([x, -20, z]), low = 7 + (10 * 0.1) / 10.1;
  const g = M.union([M.cube([40, 40, 60]).translate([-20, -20, 0]), M.hull([slab(0, low, 60), slab(0, 17, 70)]), M.hull([slab(0, 17, 70), slab(55, 74, 120)])]).getMesh(), p = g.vertProperties, x = g.triVerts;
  const rows = Array.from({ length: p.length / 3 }, (_, i) => `v ${p[3 * i]} ${p[3 * i + 1]} ${p[3 * i + 2]} ${p[3 * i + 2]! > 60 ? '1 0 0' : '0 0 1'}`), faces = Array.from({ length: x.length / 3 }, (_, t) => `f ${x[3 * t]! + 1} ${x[3 * t + 1]! + 1} ${x[3 * t + 2]! + 1}`);
  data = new TextEncoder().encode([...rows, ...faces, ''].join('\n')).buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockResolvedValue(true);
}, 60_000);
const s = useModel.getState;
beforeEach(async () => {
  const recipe = { version: 1, checked: 1, tallMm: 120.1, turns: 0, cuts: [{ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 60] }, at: null }], names: { '0.1': 'Block', '0.2': 'Arm' }, pegs: { on: true, gapMm: 0.15, layout: 8 } };
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Arm' }, fileName: 'arm.obj', data, recipe } as never);
  await openKeptModel('kept');
  await quiet();
  expect([s().problem, s().rest, s().now.parts.length, s().lay.on]).toEqual([null, [], 2, false]);
  useSplitPrinter.setState({ id: 'N2S' });
  setInks({ painted: false });
  leaveOut(splitSubject(s().id), { stand: false }, '');
}, 60_000);

/** The project as the button makes it: each part by its name, with its points as they lie on their plate. */
async function project(during: (() => void) | null = null): Promise<Record<string, string>> {
  await quiet();
  const inks = (await inksOfModel(8))!;
  run.during = during;
  const made = await makeSplit(catalog, planInks(inks.map((i) => i.hex), [], catalog, null).map((p) => ({ ...p })));
  run.during = null;
  expect([s().problem, s().busy, !!made]).toEqual([null, null, true]);
  const file = unzipSync(made!.files[0]!.bytes);
  return Object.fromEntries(Object.entries(file).filter(([name]) => /\.(model|config)$/.test(name)).map(([name, b]) => [name, strFromU8(b)]));
}
it('checks all three filaments when saving a painted figure with a waiting figure on the H3C', async () => {
  const { slotFor } = await import('@charm-studio/catalog');
  const { withFigures } = await import('../export/figureSet');
  const pla = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
  const slots = pla.colours.slice(0, 3).map((c) => slotFor(pla, c));
  const inks = (await inksOfModel(8))!;
  const spy = vi.spyOn(await import('../export/client'), 'figureInWorker').mockImplementationOnce(async (job) => {
    const other = { ...job.parts[0]!, filament: 1, paint: new Uint8Array(job.parts[0]!.indices.length / 3) };
    const all = withFigures(job.filaments, job.parts, [{ name: 'Cube', subject: 'b', parts: [other], filaments: slots.slice(2), tiny: [false] }], job.set);
    const result = buildFigureProject({ ...job, ...all, presets });
    return { ...result, more: all.more };
  });
  const made = await makeProject({ catalog, printerId: 'N10', filaments: slots.slice(0, 2), most: 8, to: inks.map((_, i) => i % 2 + 1), colours: inks.map((i) => i.hex), painted: true, set: { not: 'a', which: 'all' } });
  spy.mockRestore();
  expect([s().problem, !!made]).toEqual([null, true]);
  expect(JSON.parse(strFromU8(unzipSync(made!.files[0]!.bytes)['Metadata/project_settings.config']!)).filament_colour).toHaveLength(3);
});

const stls = async (): Promise<string[]> => { await quiet(); saved.zip = null; await saveParts(); return Object.entries(unzipSync(saved.zip!)).map(([name, b]) => `${name} ${b.length} ${b.reduce((n, v) => (n * 31 + v) | 0, 7)}`); };
/** How tall each object of the project is, mm. */
const tall = (f: Record<string, string>): number[] => Object.entries(f).filter(([name]) => name.includes('Objects/')).flatMap(([, t]) => { const z = [...t.matchAll(/<vertex [^>]*z="([^"]+)"/g)].map((m) => Number(m[1])); return z.length ? [Math.round(z.reduce((a, b) => Math.max(a, b)) - z.reduce((a, b) => Math.min(a, b)))] : []; });

it('saves the same project from Plates and from Parts, part by part, whichever is opened first, and the files for other programs as the split is', async () => {
  const split = await stls(), first = s().lay;
  // Parts first: the plates were never opened.
  const parts = await project();
  expect(s().lay).toBe(first);
  const leave = layForPrint(), plates = await project();
  expect(tall(plates).some((h) => h < 40)).toBe(true); // the arm lies down
  leave!();
  expect(s().lay).toBe(first);
  const again = await project();
  expect(Object.keys(parts)).toEqual(Object.keys(plates));
  for (const name of Object.keys(plates)) expect([name, parts[name] === plates[name], again[name] === plates[name]]).toEqual([name, true, true]);
  expect(s().lay).toBe(first);
  expect(await stls()).toEqual(split);
}, 300_000);
it('leaves the parts on the plates when those are opened while the project is made', async () => {
  const first = s().lay, parts = await project();
  let leave: (() => void) | undefined;
  const meanwhile = await project(() => { leave ??= layForPrint(); });
  expect(meanwhile).toEqual(parts);
  expect(s().lay).not.toBe(first); // the page is still open
  leave!();
  await vi.waitFor(() => expect(s().lay).toBe(first));
}, 300_000);
it('keeps what a person chose: a part left as it stands, and all of them, is so in the project from Parts too', async () => {
  const flat = tall(await project());
  leaveOut(splitSubject(s().id), { stand: true }, '');
  const stands = tall(await project());
  expect(Math.max(...stands)).toBeGreaterThan(Math.max(...flat));
  leaveOut(splitSubject(s().id), { stand: false }, '');
  layFlat(false);
  expect(tall(await project())).toEqual(stands);
  layFlat(true);
  setStay('0.2', true);
  expect(Math.max(...tall(await project()))).toBe(60);
}, 300_000);
