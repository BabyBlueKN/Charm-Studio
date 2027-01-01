/** The model worker's own code, run here (CX-35g): a split that would need more memory than a browser has is refused in words. */
import { describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine } from '@charm-studio/mesh';
import { sphere } from '../../../../packages/mesh/test/shapes';
import type { ModelWorkerApi } from './worker';

const held = vi.hoisted(() => ({ bytes: null as number | null }));
let api!: ModelWorkerApi;
// Make lighter runs here instead of in a worker of its own.
const job = vi.hoisted(() => ({ make: null as ((...a: unknown[]) => Promise<unknown>) | null, ended: 0 }));
vi.stubGlobal('Worker', class { terminate(): void { job.ended++; } });
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({ make: (...a: Parameters<typeof lightenJob>) => (job.make ?? (lightenJob as (...x: unknown[]) => Promise<unknown>))(...a) }) }));
// The cutting library loads from its own package here, not from the address the bundler gives it.
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
// What the library holds can be made to look large, as after a heavy step on a large model.
vi.mock('@charm-studio/mesh', async (original) => {
  const m = await original<typeof import('@charm-studio/mesh')>();
  return { ...m, engineBytes: (e: Parameters<typeof m.engineBytes>[0]) => held.bytes ?? m.engineBytes(e) };
});

const { lightenJob } = await import('./lightenJob');
const { FULL, roomFor } = await import('./worker');
const GiB = 2 ** 30, { mostBytes, bytesPerTriangle } = splitterDefaults.memory;

/** A ball, red on top and blue below, as an OBJ with a colour at each point. */
function ballObj(n = 48): string {
  const m = sphere(20, n), v: string[] = [], f: string[] = [];
  for (let i = 0; i < m.positions.length; i += 3) v.push(`v ${m.positions[i]} ${m.positions[i + 2]} ${-m.positions[i + 1]!} ${m.positions[i + 2]! > 8 ? '0.9 0.1 0.1' : '0.2 0.3 0.8'}`);
  for (let t = 0; t < m.indices.length; t += 3) f.push(`f ${m.indices[t]! + 1} ${m.indices[t + 1]! + 1} ${m.indices[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}

describe('room in the browser for a split', () => {
  it('lets a split go on while what it needs stays under the limit, refuses it in words beyond, and says when the library is full', () => {
    expect(mostBytes).toBe(3.5 * GiB);
    const smaller = 'Try cutting it straight into smaller parts first, or use a simpler copy of the model with less detail.';
    // 400,000 triangles in a fresh library, as the owner's figure: room for each kind of split.
    for (const step of ['colour', 'object', 'divide', 'enhance'] as const) expect(() => roomFor(16 * 2 ** 20, 400_000, step)).not.toThrow();
    // The same after a split by colour left 1.65 GiB held: that is reused, so there is room still.
    expect(() => roomFor(1.65 * GiB, 400_000, 'object')).not.toThrow();
    // 700,000 triangles: too many to split by colour (3.6 GiB), not at the joints (2.0 GiB) nor to divide (1.0 GiB).
    expect(() => roomFor(16 * 2 ** 20, 700_000, 'colour')).toThrow(`This model is too large to split by color in the browser. ${smaller}`);
    expect(() => roomFor(16 * 2 ** 20, 700_000, 'object')).not.toThrow();
    expect(() => roomFor(16 * 2 ** 20, 700_000, 'divide')).not.toThrow();
    expect(() => roomFor(16 * 2 ** 20, 1_300_000, 'object')).toThrow(`This part is too large to split off this way in the browser. ${smaller}`);
    expect(() => roomFor(16 * 2 ** 20, 2_600_000, 'divide')).toThrow(`This part is too large to divide in the browser. ${smaller}`);
    // Enhance needs next to nothing of the library: only a full one stops it.
    expect(() => roomFor(16 * 2 ** 20, 1_500_000, 'enhance')).not.toThrow();
    // A library that already holds more than is safe takes on nothing more, whatever the step: the part is not to blame.
    for (const step of ['colour', 'object', 'divide', 'enhance'] as const) expect(() => roomFor(3.6 * GiB, 1000, step)).toThrow(FULL);
    expect(FULL).toBe('The Splitter has used all the memory the browser gives it. Save your work, then close the model and open it again.');
    // The words for a split too large name no memory, so that the page says them as they are; neither says "smaller" of the model's size.
    expect(() => roomFor(0, 1e6, 'colour')).toThrow(/^(?!.*memory)(?!.*make it smaller)/i);
    expect(bytesPerTriangle.colour * 700_000).toBeGreaterThan(mostBytes);
  });

  it('is checked by the worker before it splits by color, full or too large, and the split is made where there is room', async () => {
    const opened = await api.open('ball.obj', new TextEncoder().encode(ballObj()).buffer as ArrayBuffer);
    expect(opened.triangles).toBeGreaterThan(4000);
    api.settle(1, 0);
    expect(await api.check()).toMatchObject({ ready: true });
    const { groups = [] } = await api.byColour('0', 6);
    expect(groups).toHaveLength(2);
    const masks = groups.slice(1).map((g) => g.object);
    // The library is really measured: it holds some memory once loaded.
    expect(await api.memory()).toBeGreaterThan(0);
    held.bytes = 3.6 * GiB;
    await expect(api.cutOut('0', masks, null, 6, null, false)).rejects.toThrow(FULL);
    held.bytes = null;
    // A part that would need more than is safe: here as if each of its triangles needed a megabyte.
    const factors = splitterDefaults.memory.bytesPerTriangle as Record<string, number>, usual = factors.colour!;
    factors.colour = 2 ** 20;
    await expect(api.cutOut('0', masks, null, 6, null, false)).rejects.toThrow(/too large to split by color in the browser/);
    factors.colour = usual;
    const made = await api.cutOut('0', masks, null, 6, null, false);
    expect(made.parts).toHaveLength(2);
  });

  it('makes the opened model lighter with its colors, the same again from what is saved, and refuses what comes out otherwise (CX-45d)', async () => {
    const rows = ballObj(120);
    const { moveMm, colour } = splitterDefaults.lighten, ask = { moveMm, colour };
    const opened = await api.open('ball.obj', new TextEncoder().encode(rows).buffer as ArrayBuffer);
    api.settle(1, 0);
    const before = await api.inks(['0'], 6), stages: string[] = [], { part, done } = (await api.lighten('0', ask, (pass, stage) => { stages.push(`${pass} ${stage}`); }))!;
    expect(stages.slice(0, 2)).toEqual(['1 joining', '1 measuring']);
    expect(stages.at(-1)).toMatch(/checking$/);
    expect(done).toMatchObject({ before: opened.triangles });
    expect(done.after).toBeLessThan(0.7 * done.before);
    expect(done.movedMm).toBeLessThanOrEqual(moveMm);
    const after = await api.inks([part.key], 6);
    expect(after!.map((i) => i.hex)).toEqual(before!.map((i) => i.hex));
    after!.forEach((i, k) => expect(i.parts[part.key]).toBeCloseTo(before![k]!.parts['0']!, 2));
    api.settle(1, 0);
    expect((await api.lighten('0', { ...ask, done }))!.done).toEqual(done);
    // One saved before places were left alone has no `frozen`: this one had none to leave alone, so it is the same.
    const { frozen, ...old } = done;
    expect(frozen).toBe('');
    expect((await api.lighten('0', { ...ask, done: old }))!.done).toEqual(done);
    // Stopped while it runs: its worker is ended, nothing is made, and the model can still be used.
    api.settle(1, 0);
    const ended = job.ended;
    let started!: () => void;
    const working = new Promise<void>((resolve) => { started = resolve; });
    job.make = () => new Promise(() => started());
    const running = api.lighten('0', ask);
    await working;
    api.noLighten();
    expect(await running).toBeNull();
    expect(job.ended).toBe(ended + 1);
    expect(() => api.links(['0.1'])).toThrow('no longer there');
    // The library crashing in that worker is not one here: said without the words that mean this one is broken, and the model stays.
    job.make = () => Promise.reject(new Error('memory access out of bounds'));
    await expect(api.lighten('0', ask)).rejects.toThrow('The model could not be made lighter, perhaps because that needs more memory');
    expect((await api.check()).ready).toBe(true);
    job.make = () => new Promise(() => undefined);
    // Stopped before that worker is even there.
    const early = api.lighten('0', ask);
    api.noLighten();
    expect(await early).toBeNull();
    job.make = null;
    expect((await api.lighten('0', ask))!.done).toEqual(done);
    // A split by colour goes on from it.
    const { groups = [] } = await api.byColour('0.1', 6);
    expect((await api.cutOut('0.1', groups.slice(1).map((g) => g.object), null, 6, null, false)).parts).toHaveLength(2);
    // Other paint, as when it could not be read the same: other triangles, so it is refused and nothing is made.
    await api.open('ball.obj', new TextEncoder().encode(rows.replaceAll('0.9 0.1 0.1', '0.2 0.3 0.8')).buffer as ArrayBuffer);
    api.settle(1, 0);
    await expect(api.lighten('0', { ...ask, done })).rejects.toThrow('did not come out exactly as it was saved');
    expect(() => api.links(['0.1'])).toThrow('no longer there');
    held.bytes = 3.6 * GiB;
    await expect(api.lighten('0', ask)).rejects.toThrow(FULL);
    held.bytes = null;
  });

  it('refuses Enhance of the part it opened when the library is full', async () => {
    held.bytes = 3.6 * GiB;
    await expect(api.enhance('0', splitterDefaults.enhance, [])).rejects.toThrow(FULL);
    held.bytes = null;
  });
});

describe('check before printing (CX-49)', () => {
  /** A block 20 mm wide with a fin 0.3 mm thin on its top, in one piece. */
  const finned = async (): Promise<string> => {
    const { Manifold } = await loadEngine(), m = Manifold.cube(20).add(Manifold.cube([0.3, 14, 9]).translate([10, 3, 19])).getMesh();
    return [...Array.from({ length: m.numVert }, (_, i) => `v ${[...m.vertProperties.subarray(m.numProp * i, m.numProp * i + 3)].join(' ')}`), ...Array.from({ length: m.numTri }, (_, t) => `f ${[...m.triVerts.subarray(3 * t, 3 * t + 3)].map((v) => v + 1).join(' ')}`)].join('\n');
  };
  const opened = async () => {
    await api.open('fin.obj', new TextEncoder().encode(await finned()).buffer as ArrayBuffer);
    api.settle(1, 0);
    await api.check();
    const { parts } = await api.cut('0', { normal: [0, 0, 1], point: [0, 0, 8] }, null);
    expect(parts).toHaveLength(2);
    // The upper one, with the fin, is the larger one.
    expect(parts![0]).toMatchObject({ key: '0.1', min: [expect.any(Number), expect.any(Number), 8] });
    return parts!.map((p) => ({ key: p.key, ways: [] }));
  };

  it('names the parts, marks the place in the coordinates of the model, and changes nothing', async () => {
    const list = await opened(), found = await api.checkParts(list, false);
    expect(found).toHaveLength(1);
    expect(found![0]).toMatchObject({ kind: 'thin', part: '0.1', on: '0.1', place: { id: 0 } });
    expect(found![0]!.mm).toBeCloseTo(0.3, 2);
    expect(found![0]!.place.centre[2]).toBeGreaterThan(20);
    expect(found![0]!.place.positions.length).toBeGreaterThan(0);
    // The same again: nothing was changed by looking.
    expect(await api.checkParts(list, false)).toEqual(found);
    // By the other order of the parts, the names are still right.
    expect((await api.checkParts([...list].reverse(), false))![0]!.part).toBe('0.1');
  });
  it('says how far it is, and stops when it is told to or asked again', async () => {
    const list = await opened();
    // Every turn is long enough for it to look up, as on a large figure.
    const now = vi.spyOn(performance, 'now');
    let at = 0;
    now.mockImplementation(() => (at += 100));
    try {
      let turns = 0;
      expect(await api.checkParts(list, false, () => { if (++turns === 3) api.noCheck(); })).toBeNull();
      expect(turns).toBe(3);
      const first = api.checkParts(list, false), second = api.checkParts(list, false);
      expect(await first).toBeNull();
      expect(await second).toHaveLength(1);
    } finally {
      now.mockRestore();
    }
  });
});

it('sends one red mesh and the full place count past the edge limit', async () => {
  const { mostEdges } = splitterDefaults.check, count = mostEdges + 1;
  const rows = Array.from({ length: count }, (_, i) => {
    const x = 2 * (i % 200), y = 2 * Math.floor(i / 200), v = 3 * i + 1;
    return [`v ${x} ${y} 0`, `v ${x + 1} ${y} 0`, `v ${x} ${y + 1} 1`, `f ${v} ${v + 1} ${v + 2}`].join('\n');
  });
  await api.open('triangles.obj', new TextEncoder().encode(rows.join('\n')).buffer as ArrayBuffer);
  api.settle(1, 0);
  const marks = api.marks('edges', 1);
  expect(marks).toHaveLength(1);
  expect(marks[0]).toMatchObject({ edgePlaces: count, sampled: true });
  expect(marks[0]!.indices).toHaveLength(36 * mostEdges);
});
