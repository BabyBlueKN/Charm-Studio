import { expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine } from '@charm-studio/mesh';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, said: [] as string[], kept: null as unknown }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: 'pegs' | 'model' }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: (text: string) => run.said.push(text) }));

vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: 'pegs' | 'model'; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
const { closeDots, dotsDone, viewOfModel, startDots, stopDots, lockPart, resizeSplit, cutWith, modelLibrary, openKeptModel, quiet, redoModel, undoModel, useModel } = await import('./model');
const { recipeAt } = await import('./newSize');
const { readRecipe, layoutOf } = await import('./recipe');

it('closes eight dots on the 20 mm neck edge with the back hidden', async () => {
  const { Manifold } = await loadEngine();
  const base = Manifold.cylinder(20, 15, 15, 64), neck = Manifold.cylinder(40, 10, 10, 64), solid = base.add(neck), g = solid.getMesh();
  const data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  for (const part of [base, neck, solid]) part.delete();
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Neck' }, fileName: 'neck.stl', data, recipe: { version: 2, checked: 1, tallMm: 40, turns: 0, cuts: [] } } as never);
  await openKeptModel('neck');
  await quiet();
  startDots();
  const points = Array.from({ length: 8 }, (_, i): [number, number, number] => [10 * Math.cos(i * Math.PI / 4), 10 * Math.sin(i * Math.PI / 4), 21.2]);
  useModel.setState({ dots: { ...useModel.getState().dots!, part: '0', points } });
  const was = viewOfModel.view;
  run.said.length = 0;
  viewOfModel.view = { seesPlace: (_: string, [, y]: number[]) => y! >= 0, setAim: () => undefined } as never;
  try {
    closeDots();
    await dotsDone();
    const dots = useModel.getState().dots!;
    expect(dots.closed).toBe(true);
    for (const p of dots.points) expect(p[2]).toBeCloseTo(20, 2);
    expect(run.said).toEqual([]);
  } finally { viewOfModel.view = was; stopDots(); }
});

async function block(layout = 11, choice: unknown = { mode: 'on', count: 3, widthMm: 5 }) {
  run.said.length = 0;
  const engine = await loadEngine(), box = engine.Manifold.cube([90, 60, 40], true), g = box.getMesh();
  const data = writeBinaryStl([{ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }]).slice().buffer as ArrayBuffer;
  box.delete();
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
  const state = useModel.getState;
  const open = async (recipe: unknown): Promise<void> => {
    vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Block' }, fileName: 'block.stl', data, recipe } as never);
    await openKeptModel('kept');
    await quiet();
    expect([state().problem, state().pegProblem, state().rest]).toEqual([null, null, []]);
  };
  await open({ version: 2, checked: 1, tallMm: 40, turns: 0, names: { '0.1': 'Top block' },
    cuts: [{ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 20] }, at: null }],
    pegs: { on: true, layout, gapMm: 0.15, magnets: { layout: 1, roomMm: 0.1 }, joints: choice ? { '0.1|0.2': choice } : {} } });
  const centers = () => [...state().joined!.positions!.values()].flat().map((p) => p.at.join()).sort();
  const original = centers();

  // The cut finishes before the new peg preview and plate layout.
  const cutOnly = async (x: number): Promise<void> => {
    await cutWith({ part: '0.1', plane: { normal: [1, 0, 0], point: [x, 0, 10] }, at: null }, 1, () => ({ mode: 'off' }));
    expect(state().problem).toBeNull();
    expect(state().now.parts).toHaveLength(3);
  };
  const cut = async (x: number) => { await cutOnly(x); await quiet(); };
  return { state, open, centers, original, cut, cutOnly };
}

it.each([17, 16, 11])('moves shared pegs with the face at three heights in layout %i', async (layout) => {
  const { state, cut } = await block(layout);
  await cut(5);
  const old = [...state().joined!.positions!.values()].flat();
  expect(old).toHaveLength(3);
  for (const height of [60, 36, 28]) {
    await resizeSplit(height);
    await quiet();
    const pegs = [...state().joined!.positions!.values()].flat();
    const choice = state().pegs.joints!['0.1.1|0.2']!;
    if (!('shared' in choice)) throw new Error('Missing shared positions');
    expect(choice.shared).toHaveLength(3);
    for (const p of choice.shared!) {
      const was = old.find((o) => Math.abs(o.at[0] * height / 40 - p.at[0]) < 0.001)!;
      expect(was).toBeDefined();
      p.at.forEach((v, axis) => expect(v).toBeCloseTo(was.at[axis]! * height / 40));
      expect([p.widthMm, p.lengthMm]).toEqual([was.widthMm, was.lengthMm]);
    }
    // At 28 mm some holes would leave too little wall.
    expect(pegs).toHaveLength(height === 28 ? (layout === 11 ? 1 : 0) : 3);
    for (const p of pegs) expect(p.at[2]).toBeCloseTo(height / 2);
    if (height === 36 && layout === 16) expect(pegs.map((p) => p.widthMm)).toEqual([5, 5, 5]);
    if (height === 36 && layout === 17) for (const p of pegs) {
      expect(p.widthMm).toBe(4);
      expect(27 - Math.abs(p.at[1]) - p.widthMm / 2 - 0.15 - 0.4).toBeGreaterThanOrEqual(1.2);
    }
    if (height === 28) expect(run.said.join(' ')).toContain('no longer fit');
  }
}, 60000);

it('saves a new cut in layout 17 and reopens the layout 16 holes unchanged', async () => {
  const { state, cut, open, centers, original } = await block(16);
  const dimensions = () => [...state().joined!.positions!.values()].flat().map((p) => [p.widthMm, p.lengthMm]).sort();
  const before = dimensions();
  expect(before.map(([width]) => width)).toEqual([5, 5, 5]);
  await cut(5);
  expect(centers()).toEqual(original);
  expect(dimensions()).toEqual(before);
  await vi.waitFor(() => expect(readRecipe(run.kept)?.cuts).toHaveLength(2));
  const saved = readRecipe(run.kept)!;
  expect(saved.pegs).toMatchObject({ layout: 17, older: { layout: 16, cuts: ['0'] } });
  await open(saved);
  expect(centers()).toEqual(original);
  expect(dimensions()).toEqual(before);
  expect(state().pegs).toEqual(saved.pegs);
});

it('keeps both previous layouts when a mixed split gets another cut', async () => {
  const { cut, open, state } = await block(11);
  await cut(5);
  const first = readRecipe(run.kept)!;
  await open({ ...first, pegs: { ...first.pegs, layout: 16 } });
  await cutWith({ part: '0.2', plane: { normal: [1, 0, 0], point: [15, 0, 30] }, at: null }, 1, null);
  await quiet();
  await vi.waitFor(() => expect(readRecipe(run.kept)?.cuts).toHaveLength(3));
  const saved = readRecipe(run.kept)!;
  await open(saved);
  const layouts = ['0.1.1|0.2.1', '0.1.1|0.1.2', '0.2.1|0.2.2'].map((key) => layoutOf(state().pegs, key));
  expect(layouts).toEqual([11, 16, 17]);
});

it('reopens a kept split with shared places beyond the adjustment range', async () => {
  const { cut } = await block(11);
  await cut(5);
  const scaled = recipeAt(readRecipe(run.kept)!, 20).recipe;
  const saved = readRecipe(JSON.parse(JSON.stringify(scaled)))!;
  const choice = saved.pegs!.joints!['0.1.1|0.2']!;
  if (!('shared' in choice)) throw new Error('Missing saved holes');
  expect(choice.shared!.map((p) => p.at[2])).toEqual([400, 400, 400]);
});

const magnetic = { mode: 'magnet', magnet: { diameterMm: 5, thickMm: 2 } };
it('names only the child left without a magnet', async () => {
  const { cut, state } = await block(16, { ...magnetic, hold: 'one' });
  await cut(12);
  const joined = state().joined!.magnets;
  expect(joined.map((m) => m.pairs.length).sort()).toEqual([0, 1]);
  const empty = joined.find((m) => !m.pairs.length)!;
  const child = state().now.parts.find((p) => p.key !== '0.2' && empty.between.includes(p.key))!;
  const warnings = run.said.filter((s) => s.includes('has no connector'));
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toContain('Part ' + child.number + ' has no connector');
});

it.each([16, 17])('resizes shared magnets in layout %i', async (layout) => {
  const { cut, state, open } = await block(layout, { ...magnetic, hold: 'two' });
  await cut(5);
  const pairs = () => state().joined!.magnets.flatMap((m) => m.pairs);
  expect(pairs()).toHaveLength(2);
  await resizeSplit(36);
  await quiet();
  if (layout === 16) { expect(pairs()).toHaveLength(0); return; }
  expect(pairs()).toHaveLength(2);
  expect(state().joined!.magnets.every((m) => m.moved)).toBe(true);
  for (const p of pairs()) {
    expect(p.pockets[0].at).toEqual(p.pockets[1].at);
    expect(p.pockets[0].diameterMm).toBeCloseTo(5.2);
  }
  const moved = pairs();
  await vi.waitFor(() => expect(readRecipe(run.kept)?.tallMm).toBe(36), { timeout: 5000 });
  await open(readRecipe(run.kept));
  expect(pairs()).toEqual(moved);
});

it('names the empty piece when the other part is locked', async () => {
  const { cut } = await block(16, null);
  await lockPart('0.2', true);
  await cut(5);
  expect(run.said.join(' ')).toMatch(/has no connector/);
}, 60000);

it('names a sliver where no automatic connector fits', async () => {
  const { cut, state } = await block(16, null);
  await cut(44);
  const thin = state().now.parts.find((p) => p.max[0] - p.min[0] < 2)!;
  expect(run.said.join(' ')).toContain(`Part ${thin.number} has no connector`);
}, 60000);

it('groups empty faces and lost holes from one cut', async () => {
  const { cut } = await block(16);
  const real = run.model.pegs!;
  const preview = vi.spyOn(run.model, 'pegs').mockImplementation(async (...args) => {
    const result = await real(...args) as { joints: { pegs: unknown[] }[] } | null;
    for (const joint of result?.joints ?? []) joint.pegs = [];
    return result;
  });
  try {
    await cut(5);
    const warnings = run.said.filter((s) => /has no connector|left out of both/.test(s));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('left out of both');
    expect(warnings[0]!.match(/has no connector/g)).toHaveLength(2);
  } finally { preview.mockRestore(); }
});

it('leaves a removed connector off', async () => {
  const { cut, centers } = await block(16, { mode: 'off' });
  await cut(5);
  expect(centers()).toEqual([]);
  expect(run.said.join(' ')).not.toContain('has no connector');
}, 60000);

function oldPreview(reply: () => Promise<null>) {
  const real = run.pegs.make!;
  const old = vi.fn(reply);
  const make = vi.spyOn(run.pegs, 'make').mockImplementation((...args) => {
    const [parts, settings] = args;
    // The old preview has two parts. The cut needs the real worker for all three.
    return Array.isArray(parts) && parts.length === 2 && settings ? old() : real(...args);
  });
  return { old, make };
}

it('cuts even when the old peg worker fails', async () => {
  const { state, cutOnly } = await block(16);
  useModel.setState({ joined: null });
  const { old, make } = oldPreview(() => Promise.reject(new Error('No room.')));
  try {
    await cutOnly(5);
    expect(old).toHaveBeenCalledTimes(1);
    expect(state().joined).toBeNull();
    expect(state().now.parts).toHaveLength(3);
    expect(run.said.join(' ')).toContain('old connector positions');
    expect(state().pegs.joints!['0.1.1|0.2']).toMatchObject({ count: 3 });
    await quiet();
    expect(state().joined).toBeTruthy();
  } finally { make.mockRestore(); }
}, 60000);

it('finishes the cut when the old peg preview stalls', async () => {
  const { state, cutOnly } = await block(16);
  useModel.setState({ joined: null });
  let release!: () => void;
  let expired = false;
  const stalled = new Promise<null>((resolve) => { release = () => resolve(null); });
  const { old, make } = oldPreview(() => stalled);
  const timer = setTimeout(() => { expired = true; release(); }, 4000);
  try {
    await cutOnly(5);
    expect(old).toHaveBeenCalledTimes(1);
    expect(state().joined).toBeNull();
    clearTimeout(timer);
    expect(expired).toBe(false);
    await quiet();
    expect(run.said.join(' ')).toContain('old connector positions');
    expect(state().joined).toBeTruthy();
  } finally { clearTimeout(timer); release(); make.mockRestore(); }
});

it('fills the empty automatic face and keeps the original peg', async () => {
  const { state, cut, original } = await block(16, null);
  expect(original).toHaveLength(1);
  await cut(5);
  const joints = state().joined!.joints.filter((j) => j.between.includes('0.2'));
  expect(joints.map((j) => j.built ? 1 : j.pegs)).toEqual([1, 1]);
  expect([...state().joined!.positions!.values()].flat().map((p) => p.at.join())).toContain(original[0]);
}, 60000);

it('keeps a shared joint through Undo, Redo and reopening, and explains a lost peg once', async () => {
  const { open, centers, original, cut } = await block();
  expect(original).toHaveLength(3);
  await cut(0);
  expect(centers()).toEqual(original);
  undoModel();
  await quiet();
  expect(centers()).toEqual(original);
  redoModel();
  await quiet();
  expect(centers()).toEqual(original);
  undoModel();
  await quiet();
  const x = Number(original[0]!.split(',')[0]);
  await cut(x);
  const kept = centers();
  expect(kept.length).toBeLessThan(3);
  expect(kept.length).toBeGreaterThan(0);
  const warnings = () => run.said.filter((s) => s.includes('left out of both parts'));
  expect(warnings()).toHaveLength(1);
  expect(warnings()[0]).toContain('Top block');
  await vi.waitFor(() => expect(readRecipe(run.kept)?.cuts).toHaveLength(2), { timeout: 5000 });
  await open(readRecipe(run.kept));
  expect(centers()).toEqual(kept);
  expect(warnings()).toHaveLength(1);
}, 60_000);
