/**
 * What the steps of a split made comes back from the browser's store exactly as it is worked out anew, to the last bit (W-12): every kind of
 * step, pegs, rooms, the way up and what holds a part, by the app's own workers, run here on models made here. And nothing that is missing,
 * damaged or of another version is ever used.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { evenCuts, loadEngine, packChoice, type HealMark, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { ResultLibrary, sumOf } from '@charm-studio/persistence';
import { HandStopped, runHand, stopHandCut, type CutDesk } from './handCut';
import type { Desk, Mesh } from './keptResults';
import { CLEANUP, gridAsk, outlineSizes, PEG_LAYOUT, touchSizes, type CutStep } from './recipe';
import type { ModelWorkerApi } from './worker';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
const run = vi.hoisted(() => ({ model: {} as Jobs, jobs: {} as Record<string, Jobs>, done: [] as string[], desk: null as unknown, plain: null as unknown, code: 'one', library: null as unknown, said: [] as string[], kept: null as unknown }));
const copy = (args: unknown[]): unknown[] => args.map((a) => (typeof a === 'function' ? a : structuredClone(a)));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { if (jobs['make'] || jobs['look']) run.jobs[jobs['tilt'] ? 'pegs' : jobs['look'] ? 'ready' : 'lighten'] = jobs; else run.model = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  // What goes to a worker and comes back is copied. Noted: what the workers beside the model's own one did.
  wrap: ({ of }: { of: string }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => { if (of !== 'model') run.done.push(`${of} ${job}`); return structuredClone(await (of === 'model' ? run.model : run.jobs[of]!)[job]!(...copy(args))); }) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('./codeVersion', () => ({ codeVersion: 'one' }));
vi.mock('../state/app', () => ({ toast: (text: string) => run.said.push(text) }));
vi.mock('./keptResults', async (original) => {
  const m = await original<typeof import('./keptResults')>();
  // Around the real one, so that a test can take another store or another version, and see what the worker itself was asked.
  return { ...m, keptResults: (api: ModelWorkerApi, desk: Desk) => {
    const noted = Object.fromEntries(Object.entries(api).map(([k, f]) => [k, (...a: unknown[]) => { run.done.push(k); return (f as (...a: unknown[]) => unknown)(...a); }])) as unknown as ModelWorkerApi;
    Object.assign(run, { desk, plain: noted });
    return noted;
  } };
});
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: string; constructor(url: URL) { this.of = /(pegs|ready|lighten)\.worker/.exec(String(url))?.[1] ?? 'model'; } terminate(): void { /* it does not run apart */ } });
await import('./worker');
await import('./pegs.worker');
await import('./ready.worker');
await import('./lighten.worker');
const real = await vi.importActual<typeof import('./keptResults')>('./keptResults');
const { closeModel, holdsNow, inksOfModel, modelLibrary, openKeptModel, partsToPrint, quiet, redoModel, setPegs, undoModel, useModel } = await import('./model');
const { readySizes } = await import('./readyWords');
const desk = run.desk as Desk, plain = run.plain as ModelWorkerApi, room = { ...splitterDefaults.kept, leaveBytes: 0, settleMs: 0 };
/** What the worker answers with from now on: with results kept in `library`, or as it was before there were any. */
const workWith = (library: ResultLibrary | null, code = 'one'): ModelWorkerApi => { const api = library ? real.keptResults(plain, desk, code, library) : plain; run.model = api as unknown as Jobs; return api; };
let n = 0;
const store = (): ResultLibrary => new ResultLibrary(room, `results-${n++}`);
const later = (ms = 0): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
/** Until everything there is to keep is kept. */
const written = async (library: ResultLibrary): Promise<number> => { for (let was = -1, same = 0; ;) { await later(60); const now = (await library.list()).length; if (now === was && ++same > 6) return now; if (now !== was) same = 0; was = now; } };

const RED: Vec3 = [200, 40, 30], CREAM: Vec3 = [230, 220, 150], BLUE: Vec3 = [20, 60, 200];
let block: ArrayBuffer, post: ArrayBuffer, top: string, figure: ArrayBuffer, sleeve: ArrayBuffer;
/** Each triangle with its own corners and one colour, as an OBJ: a post, red above and cream below, with a blue stripe. */
beforeAll(async () => {
  const M = (await loadEngine()).Manifold;
  const obj = (g: { vertProperties: Float32Array; triVerts: Uint32Array }, paint: (c: Vec3) => Vec3): { bytes: ArrayBuffer; middles: Vec3[]; mesh: TriMesh } => {
    const { vertProperties: p, triVerts: x } = g, points: string[] = [], faces: string[] = [], middles: Vec3[] = [], positions: number[] = [];
    for (let t = 0; t < x.length / 3; t++) {
      const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!) as Vec3), c = [0, 1, 2].map((a) => (q[0]![a]! + q[1]![a]! + q[2]![a]!) / 3) as Vec3;
      for (const v of q) { points.push(`v ${v.join(' ')} ${paint(c).map((k) => k / 255).join(' ')}`); positions.push(...v); }
      faces.push(`f ${3 * t + 1} ${3 * t + 2} ${3 * t + 3}`);
      middles.push(c);
    }
    return { bytes: new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer, middles, mesh: { positions: Float32Array.from(positions), indices: Uint32Array.from({ length: x.length }, (_, i) => i) } };
  };
  const a = obj(M.cylinder(60, 12, 12, 40).refineToLength(3).rotate([7, 0, 0]).rotate([-7, 0, 0]).getMesh(), (c) => (c[1] > 9 && Math.abs(c[0]) < 3 ? BLUE : c[2] > 30 ? RED : CREAM));
  block = obj(M.cube([80, 40, 60], true).getMesh(), () => RED).bytes;
  post = a.bytes;
  const on = Uint8Array.from(a.middles, (c) => Number(c[2] - 0.35 * c[0] > 30));
  top = packChoice({ ...a.mesh, source: Int32Array.from(on.keys()) }, on);
  // A sleeve with twelve ribs, each painted red on one half and cream on the other.
  const RIBS = 12, round = Array.from({ length: 192 }, (_, i): [number, number] => { const a = (2 * Math.PI * i) / 192, far = 13 + 0.9 * Math.abs(Math.sin((RIBS * a) / 2)); return [far * Math.cos(a), far * Math.sin(a)]; });
  sleeve = obj(M.extrude([round], 24).refineToLength(1.2).getMesh(), (c) => { const at = ((Math.atan2(c[1], c[0]) / (2 * Math.PI) + 1) * RIBS) % 1; return at < 0.45 ? RED : CREAM; }).bytes;
  const box = (x: number, y: number, z: number, at: Vec3) => M.cube([x, y, z], true).translate(at);
  figure = obj(M.union([box(30, 24, 40, [0, 0, 20]), M.sphere(17, 24).translate([0, 0, 50]), box(26, 14, 14, [24, 0, 28]), box(26, 14, 14, [-24, 0, 28])]).refineToLength(9).getMesh(), (c) => (c[2] > 41 ? RED : Math.abs(c[0]) > 15.5 ? BLUE : CREAM)).bytes;
}, 120_000);
beforeEach(() => { run.done.length = run.said.length = 0; });
afterEach(() => { vi.restoreAllMocks(); });

/** The same to the last bit. By their sums, which is quick; where they differ, by what is in them, which tells where. */
const alike = (now: unknown, was: unknown): void => { if (sumOf(now) !== sumOf(was)) { expect(now).toEqual(was); expect(sumOf(now)).toBe(sumOf(was)); } };
/** Everything of the parts the worker has: with their way under a plan, whether their colours were fixed, what the check found, and where their skin was before it was brushed. */
const inside = (): unknown => [...desk.parts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, m]) => { const u = desk.planned.get(m), all = (q: Mesh) => ({ positions: q.positions, indices: q.indices, source: q.source, fixed: desk.fixed.has(q) }); return [k, all(m), u && all(u), desk.checked.get(m), desk.brushed.was(m)]; });
const ring = (count: number, z = 29.4): Vec3[] => Array.from({ length: count }, (_, i): Vec3 => [12 * Math.cos((2 * Math.PI * i) / count), 12 * Math.sin((2 * Math.PI * i) / count), z]);
const flat = (z: number) => ({ normal: [0, 0, 1] as Vec3, point: [0, 0, z] as Vec3 });
const taper = () => ({ line: ring(48), shape: { heightMm: 4, taperDeg: 8, coverShare: 0.45, gapMm: 0.15 }, on: 'part' as const, sizes: outlineSizes() });
/** A click on the blue stripe, to be made cream. */
const onBlue = async (api: ModelWorkerApi, key: string): Promise<HealMark> => {
  const colours = (await api.touchColours(key, touchSizes()))!, cream = colours.find((c) => parseInt(c.hex.slice(1, 3), 16) > 200 && parseInt(c.hex.slice(3, 5), 16) > 200)!;
  return api.touchMark(key, [0, 60, 15], [[0, -1, 0]], null, cream.triangle)!;
};
/** The blue stripe is larger than a patch usually is. */
const wideTouch = () => ({ ...touchSizes(), mostMm2: 1000 });
type Step = (api: ModelWorkerApi, before: Record<string, never>) => Promise<unknown>;
/** Each kind of step, as it is made for the first time, and as `makeStep` asks for it again with what came out. */
const kinds: { what: string; does: string; made: Step; again?: (api: ModelWorkerApi, r: never) => Promise<unknown>; first?: Step }[] = [
  { what: 'a straight cut', does: 'cut', made: (api) => api.cut('0', flat(29.4), null, CLEANUP) },
  { what: 'a cut through one chosen place', does: 'cut', made: async (api) => { const [p] = api.places('0', flat(29.4)); return api.cut('0', flat(29.4), { at: [{ centre: p!.centre, areaMm2: p!.areaMm2, reachMm: p!.reachMm }], of: 1 }, CLEANUP); }, again: (api, r: { at: never }) => api.cut('0', flat(29.4), { at: r.at, of: 0 }, CLEANUP) },
  { what: 'a part taken off by its edge, filled and connected', does: 'cutOut', made: (api) => api.cutOut('0', top, null, undefined, { fill: true, kind: 'auto', gapMm: 0.15, cleanup: CLEANUP }, false, undefined, 0) },
  { what: 'a part of a plan that might have waited, made again when nothing waits', does: 'cutOut', made: (api) => api.cutOut('0', top, null, undefined, { fill: true, kind: 'auto', gapMm: 0.15, cleanup: CLEANUP }, false, undefined, 0, true), again: (api) => api.cutOut('0', top, null, undefined, { fill: true, kind: 'auto', gapMm: 0.15, cleanup: CLEANUP }, false, undefined, 0) },
  { what: 'a split by color', does: 'cutOut', made: async (api) => { const { groups = [] } = await api.byColour('0', 6); return api.cutOut('0', groups.slice(1).map((g) => g.object), null, undefined, null, true, () => undefined, CLEANUP); }, again: async (api) => { const { groups = [] } = await api.byColour('0', 6); return api.cutOut('0', groups.slice(1).map((g) => g.object), null, undefined, null, true, undefined, CLEANUP); } },
  { what: 'a divide', does: 'divide', made: (api) => api.divide('0', [[-20, 0, 29.4], [20, 0, 29.4]], [0, 1, 0], 'none', 0.15, undefined, CLEANUP), again: (api, r: { sizes: never }) => api.divide('0', [[-20, 0, 29.4], [20, 0, 29.4]], [0, 1, 0], 'none', 0.15, r.sizes, CLEANUP) },
  { what: 'a line drawn with dots', does: 'seamCut', made: (api) => api.seamCut('0', ring(8), false, true, undefined, CLEANUP) },
  { what: 'a line along an edge', does: 'loopCut', made: (api) => api.loopCut('0', ring(180), [0, 0, 1], false, null, null, CLEANUP) },
  { what: 'a cut along a line with a taper, by the splitting tools', does: 'outlineCut', made: (api) => api.outlineCut('0', taper(), CLEANUP) },
  { what: 'a band cut off as a ring', does: 'bandCut', made: (api) => api.bandCut('0', ring(180), [0, 0, 1], CLEANUP) },
  { what: 'a grid', does: 'gridCut', made: (api) => api.gridCut('0', gridAsk(evenCuts([2, 1, 2]), { widthMm: 256, depthMm: 256, heightMm: 250 }), CLEANUP) },
  { what: 'Enhance', does: 'enhance', made: (api) => api.enhance('0', { creaseDeg: 40, smoothDeg: 1, maxLevels: 1, fits: 2 }, []), again: (api, r: { levels: number }) => api.enhance('0', { creaseDeg: 40, smoothDeg: 1, maxLevels: 1, fits: 2, levels: r.levels }, []) },
  { what: 'Make lighter', does: 'lighten', made: (api) => api.lighten('0', { moveMm: 0.02, colour: 10 } as never), again: (api, r: { done: never }) => api.lighten('0', { moveMm: 0.02, colour: 10, done: r.done } as never) },
  { what: 'Get your model ready', does: 'makeReady', made: (api) => api.makeReady('0', { jobs: ['repair', 'through', 'loose', 'smooth', 'colours', 'simplify'], sizes: { ...readySizes(), simplifyFrom: 100 } }), again: (api, r: { done: { through?: unknown } }) => api.makeReady('0', { jobs: ['repair', 'loose', 'smooth', 'colours', 'simplify'], sizes: { ...readySizes(), simplifyFrom: 100 }, done: r.done as never }) },
  { what: 'colors touched up by hand', does: 'touch', made: async (api) => api.touch('0', [await onBlue(api, '0')], wideTouch()) },
  { what: 'colors touched up on a model made ready', does: 'touch', first: (api) => api.makeReady('0', { jobs: ['colours', 'simplify'], sizes: { ...readySizes(), simplifyFrom: 100 } }), made: async (api) => api.touch('0.1', [await onBlue(api, '0.1')], wideTouch()) },
  { what: 'smooth spots', does: 'smooth', made: (api) => api.smooth('0', [{ triangle: 40, radiusMm: 4 }], true) },
  { what: 'smooth triangles of a model made ready', does: 'smooth', first: (api) => api.makeReady('0', { jobs: ['colours', 'simplify'], sizes: { ...readySizes(), simplifyFrom: 100 } }), made: (api) => api.smooth('0.1', [], true, undefined, [3, 4, 5, 6]) },
  { what: 'brushed by hand', does: 'sculpt', made: async (api) => { await api.sculptOpen('0'); api.sculptGo({ kind: 'move', radiusMm: 5, strength: 1, free: true, mirror: false }, [60, 0, 20], [[-1, 0, 0]], null); api.sculptGo(null, [60, 0, 20], [[-1, 0.03, 0.02]], 'end'); const step = api.sculptSteps()!; expect(step.strokes).toHaveLength(1); const made = await api.sculpt('0', step); api.sculptClose(); return made; } },
  { what: 'a flat base', does: 'base', made: (api) => api.base('0', { at: 3, upTo: 6 } as never) },
  { what: 'a part made whole again, with room in the other', does: 'repair', first: (api) => api.cut('0', flat(29.4), null, CLEANUP), made: (api) => { const { places } = api.scars('0.1'); return api.repair('0.1', places.map((p) => p.id), 2.5, ['0.2']); } },
];
describe('each kind of step', () => {
  it.each(kinds)('$what: from the store the same as anew, to the last bit', async ({ does, made, again, first }) => {
    const opened = async (api: ModelWorkerApi): Promise<void> => { await api.open('post.obj', post.slice(0)); api.settle(1, 0); await api.check(); await first?.(api, {}); };
    // As a list of steps is made again without anything kept.
    let api = workWith(null);
    await opened(api);
    let anew = structuredClone(await made(api, {}));
    if (again) { await opened(api); anew = structuredClone(await again(api, anew as never)); }
    const was = structuredClone(inside());
    // Made for the first time with a store, then opened again.
    const library = store();
    api = workWith(library);
    await opened(api);
    const firstTime = structuredClone(await made(api, {}));
    alike(inside(), was);
    expect(await written(library)).toBeGreaterThan(1);
    api = workWith(library);
    await opened(api);
    run.done.length = 0;
    const back = structuredClone(await (again ? again(api, structuredClone(firstTime) as never) : made(api, {})));
    expect(run.done).not.toContain(does);
    alike(back, anew);
    alike(inside(), was);
  }, 240_000);
});

describe('a cut by hand, in a worker of its own', () => {
  const asDesk = (api: ModelWorkerApi): CutDesk => ({ lost: new Promise<never>(() => undefined), end: () => undefined, api: new Proxy({}, { get: (_, job: string) => async (...args: unknown[]) => structuredClone(await (api as unknown as Jobs)[job]!(...copy(args))) }) as CutDesk['api'] });
  let other: ModelWorkerApi;
  beforeAll(async () => {
    // Really another one: it knows nothing but what it is given.
    vi.resetModules();
    await import('./worker');
    other = run.plain as ModelWorkerApi;
    Object.assign(run, { plain, desk });
  });
  const byHand = ['a straight cut', 'a part taken off by its edge, filled and connected', 'a line drawn with dots', 'a line along an edge', 'a cut along a line with a taper, by the splitting tools'];
  it.each(kinds.filter((k) => byHand.includes(k.what)))('$what: the same as in the open model, and kept', async ({ does, made }) => {
    const opened = async (api: ModelWorkerApi): Promise<void> => { await api.open('post.obj', post.slice(0)); api.settle(1, 0); await api.check(); };
    let api = workWith(null);
    await opened(api);
    const there = structuredClone(await made(api, {})), was = structuredClone(inside()), library = store();
    api = workWith(library);
    await opened(api);
    const hand = await runHand(asDesk(api), () => asDesk(other), '0', 'Cutting', (a) => made(a as unknown as ModelWorkerApi, {}) as Promise<{ parts: { key: string }[] }>);
    alike(hand, there);
    alike(inside(), was);
    expect(await written(library)).toBeGreaterThan(1);
    api = workWith(library);
    await opened(api);
    run.done.length = 0;
    alike(structuredClone(await made(api, {})), there);
    expect(run.done).not.toContain(does);
    alike(inside(), was);
    // Asked for by hand once more, no other worker is started.
    await opened(api);
    alike(await runHand(asDesk(api), () => { throw new Error('not needed'); }, '0', 'Cutting', (a) => made(a as unknown as ModelWorkerApi, {}) as Promise<{ parts: { key: string }[] }>), there);
  }, 240_000);
  it('stopped while a cut made before is looked up, the parts that Redo has under the same names stay', async () => {
    const library = store(), api = workWith(library), desk = asDesk(api);
    await api.open('post.obj', post.slice(0)); api.settle(1, 0); await api.check();
    await api.cut('0', flat(29.4), null, CLEANUP);
    expect(await written(library)).toBeGreaterThan(1);
    await api.cut('0', flat(20), null, CLEANUP);
    const was = structuredClone(inside());
    let found: Promise<unknown> | undefined;
    const looks: CutDesk = { ...desk, api: new Proxy({}, { get: (_, job: string) => (...args: unknown[]) => { const answer = (desk.api as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[job]!(...args); if (job === 'handKnown') { found = answer; stopHandCut(); } return answer; } }) as CutDesk['api'] };
    await expect(runHand(looks, () => { throw new Error('not needed'); }, '0', 'Cutting', (a) => (a as unknown as ModelWorkerApi).cut('0', flat(29.4), null, CLEANUP) as Promise<{ parts: { key: string }[] }>)).rejects.toThrow(HandStopped);
    // It was there, and is not put back.
    expect(await found).toBe(true);
    alike(inside(), was);
  }, 120_000);
});

describe('colors touched up, opened again from the store', () => {
  it('goes on with the next touch as without a store: the grooves are looked for on the shape before any touch', async () => {
    const opened = async (api: ModelWorkerApi): Promise<void> => { await api.open('sleeve.obj', sleeve.slice(0)); api.settle(1, 0); await api.check(); };
    const rib = async (api: ModelWorkerApi, key: string, n: number, turns = false): Promise<HealMark> => {
      const a = (2 * Math.PI * (n + 0.5)) / 12, colours = (await api.touchColours(key, touchSizes()))!;
      return { ...api.touchMark(key, [60 * Math.cos(a), 60 * Math.sin(a), 12.3], [[-Math.cos(a), -Math.sin(a), 0]], null, colours[0]!.triangle)!, fill: 0.03, ...(turns && { turns: colours[1]!.triangle }) };
    };
    for (const turns of [false, true]) {
      const last = (): unknown => { const { positions, indices, source } = desk.parts.get('0.2')!; return [positions, indices, source]; };
      // As the list of steps is made again: both touches at once.
      let api = workWith(null);
      await opened(api);
      const marks = [await rib(api, '0', 2), await rib(api, '0', 5, turns)];
      expect((await api.touch('0', marks, touchSizes())).part).not.toBeNull();
      const was = structuredClone(last()), library = store();
      api = workWith(library);
      await opened(api);
      await api.touch('0', marks.slice(0, 1), touchSizes());
      await written(library);
      api = workWith(library);
      await opened(api);
      run.done.length = 0;
      await api.touch('0', marks.slice(0, 1), touchSizes());
      expect(run.done).not.toContain('touch');
      await api.touch('0', marks, touchSizes(), '0.1');
      expect(run.done).toContain('touch');
      alike(structuredClone(last()), was);
    }
  }, 120_000);

  it('gives every color its own filament when one was touched away, and says so when the colors are others', async () => {
    const api = workWith(null);
    await api.open('post.obj', post.slice(0));
    api.settle(1, 0);
    await api.check();
    const before = (await api.inks(['0'], 8))!.map((i) => i.hex);
    expect(before).toHaveLength(3);
    const { part } = await api.touch('0', [await onBlue(api, '0')], wideTouch()), inks = (await api.inks([part!.key], 8))!, left = inks.map((i) => i.hex);
    // Whichever place the blue had in the list: the others keep their own.
    expect(before.filter((h) => !left.includes(h))).toHaveLength(1);
    const list = [{ key: part!.key, name: 'Post', turn: null, at: [0, 0, 0] }] as unknown as Parameters<ModelWorkerApi['painted']>[0];
    const p = (await api.painted(list, false, 8, left.map((_, i) => i + 1), left, true))[0]!, corner = (t: number, k: number): Vec3 => { const o = 3 * p.indices[3 * t + k]!; return [p.positions[o]!, p.positions[o + 1]!, p.positions[o + 2]!]; };
    const area = new Map<number, number>(), share = inks.map((i) => i.parts[part!.key]!);
    p.paint!.forEach((f, t) => {
      const [a, b, c] = [corner(t, 0), corner(t, 1), corner(t, 2)], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!), is = f || p.filament;
      area.set(is, (area.get(is) ?? 0) + Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2);
    });
    const whole = [...area.values()].reduce((x, y) => x + y);
    expect([...area.keys()].sort()).toEqual([1, 2]);
    share.forEach((v, i) => expect(area.get(i + 1)! / whole).toBeCloseTo(v, 2));
    await expect(api.painted(list, false, 8, [1, 2], [left[0]!, '#123456'], true)).rejects.toThrow('The colors have changed');
  }, 120_000);
});

/** What holds each part, by what it is for: as it goes into the files. */
const heldNow = (keys: readonly string[]): unknown => keys.map((k) => Object.entries(desk.held.get(desk.parts.get(k)!) ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([how, m]) => [how, m.positions, m.indices, m.source]));
describe('how parts lie to look best, to be simple and to be strong', () => {
  /** As an OBJ of one colour. */
  const file = ({ vertProperties: p, triVerts: x }: { vertProperties: Float32Array; triVerts: Uint32Array }): ArrayBuffer => new TextEncoder().encode([...Array.from({ length: p.length / 3 }, (_, i) => `v ${[...p.subarray(3 * i, 3 * i + 3)].join(' ')} 0.8 0.2 0.1`), ...Array.from({ length: x.length / 3 }, (_, t) => `f ${[...x.subarray(3 * t, 3 * t + 3)].map((v) => v + 1).join(' ')}`)].join('\n')).buffer as ArrayBuffer;
  /** Two lamps on thin stems that are each other's mirror image, cut from the bar between them. */
  const lay = async (api: ModelWorkerApi): Promise<string[]> => {
    const M = (await loadEngine()).Manifold, lamp = M.union([M.cylinder(3, 6, 6, 32), M.cylinder(45, 2.5, 2.5, 24), M.sphere(10, 32).translate([0, 0, 50])]);
    await api.open('lamps.obj', file(M.union([lamp.translate([20, 0, 0]), lamp.translate([-20, 0, 0]), M.cylinder(32, 1, 1, 12, true).rotate([0, 90, 0]).translate([0, 0, 1.5])]).refineToLength(4).getMesh())); api.settle(1, 0); await api.check();
    await api.cut('0', { normal: [1, 0, 0], point: [13, 0, 0] }, null, CLEANUP);
    const [middle, other] = ['0.1', '0.2'].sort((a, b) => desk.parts.get(b)!.indices.length - desk.parts.get(a)!.indices.length) as [string, string];
    await api.cut(middle, { normal: [1, 0, 0], point: [-13, 0, 0] }, null, CLEANUP);
    return [other, ...[...desk.parts.keys()].filter((k) => k.startsWith(`${middle}.`)).sort((a, b) => desk.parts.get(b)!.indices.length - desk.parts.get(a)!.indices.length).slice(0, 1)];
  };
  const goals = (api: ModelWorkerApi, keys: string[], tableMm = 0) => { api.ways(keys, false); return api.goals(keys.map((key) => ({ key, now: null, dome: null })), false, tableMm); };
  it('come from the store the same as anew, with their supports, and only for the same question', async () => {
    let api = workWith(null), keys = await lay(api);
    const anew = structuredClone(await goals(api, keys)), was = structuredClone(heldNow(keys));
    expect(anew).toHaveLength(2);
    // Lying down to be strong they are held by props, which are part of what is kept.
    expect(anew!.map((g) => g.laid.strong?.what)).toEqual(['prop', 'prop']);
    expect((was as unknown[][]).map((held) => held.length)).toEqual([1, 1]);
    const library = store();
    api = workWith(library);
    keys = await lay(api);
    alike(structuredClone(await goals(api, keys)), anew);
    await written(library);
    api = workWith(library);
    keys = await lay(api);
    run.done.length = 0;
    alike(structuredClone(await goals(api, keys)), anew);
    alike(heldNow(keys), was);
    expect(run.done).not.toContain('pegs goals');
    // The other one first, one alone, or a figure that stands lower: that is another question.
    for (const ask of [() => goals(api, [...keys].reverse()), () => goals(api, keys.slice(1)), () => goals(api, keys, -5)]) { run.done.length = 0; await ask(); expect(run.done).toContain('pegs goals'); }
  }, 240_000);
  it('with a support for leaning, through the app: opened again without working it out', async () => {
    // As small as an eye, so that no brace of a shell is worth it.
    const g = (await loadEngine()).Manifold.sphere(1, 96).scale([13.5, 13.5, 7]).translate([0, 0, 7]).getMesh();
    const eye = file(g), steps = [{ part: '0', plane: flat(7), at: null }], show = async (): Promise<Record<string, unknown>> => {
      vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Eye' }, fileName: 'eye.obj', data: eye.slice(0), recipe: { version: 2, tallMm: 14, turns: 0, cuts: steps, names: {}, lay: { on: true, stay: [], props: true, goal: 'looks' } } } as never);
      vi.spyOn(modelLibrary, 'keep').mockResolvedValue(true);
      await openKeptModel('kept');
      await settled();
      expect([useModel.getState().problem, useModel.getState().rest]).toEqual([null, []]);
      return { ...(await everything()), held: structuredClone(heldNow(['0.1', '0.2'])) };
    };
    workWith(null);
    run.done.length = 0;
    const anew = await show();
    expect(run.done).toEqual(expect.arrayContaining(['pegs goals', 'pegs lean']));
    expect(Object.values(holdsNow(useModel.getState())).some((h) => h.goals?.laid.looks?.what === 'own')).toBe(true);
    const library = store();
    workWith(library);
    alike(await show(), anew);
    await written(library);
    workWith(library);
    run.done.length = 0;
    alike(await show(), anew);
    expect(run.done.filter((d) => WORK.includes(d))).toEqual([]);
    closeModel();
  }, 240_000);
});

/* ---------------------------------------------------------------- a whole split, through the app */

const [head, left, , body] = ['0.2', '0.1.2', '0.1.1.2', '0.1.1.1'];
const cuts: CutStep[] = [
  { part: '0', plane: flat(41), at: null, seams: true },
  { part: '0.1', plane: { normal: [1, 0, 0], point: [15.5, 0, 0] }, at: null, seams: true },
  { part: '0.1.1', plane: { normal: [1, 0, 0], point: [-15.5, 0, 0] }, at: null, seams: true },
];
const recipe = { version: 2, checked: 1, tallMm: 67, turns: 0, cuts, names: { [head!]: 'Head', [body!]: 'Body' }, pegs: { on: true, gapMm: 0.15, layout: PEG_LAYOUT, joints: { [`${body}|${left}`]: { mode: 'pin', on: left } } }, hollow: { [head!]: { on: true, wallMm: 2, solidMm: 1 } }, lay: { on: true, stay: [], props: true } };
/** Without what holds the parts while they print, which takes longest. */
const bare = { lay: { on: false, stay: [] }, hollow: {} };
const settled = async (): Promise<void> => { await quiet(); for (let calm = 0; calm < 12;) { await later(50); calm = useModel.getState().holding.length === 0 ? calm + 1 : 0; } await quiet(); };
const open = async (more: object = {}): Promise<void> => {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Figure' }, fileName: 'figure.obj', data: figure.slice(0), recipe: structuredClone({ ...recipe, ...more }) } as never);
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, r) => { run.kept = structuredClone(r); return true; });
  await openKeptModel('kept');
  await settled();
  expect([useModel.getState().problem, useModel.getState().pegProblem, useModel.getState().rest]).toEqual([null, null, []]);
};
/** All that the app has of the split, and the parts as they go into the project. */
const everything = async (): Promise<Record<string, unknown>> => {
  const s = useModel.getState(), { now: _, ...joined } = s.joined ?? { now: null };
  const colours = (await inksOfModel(8))!.map((i) => i.hex), print = await partsToPrint({ catalog: null, printerId: '', filaments: [], most: 8, to: colours.map((_, i) => i + 1), colours, painted: true } as never);
  return structuredClone({ steps: [...s.past, s.now].map((q) => ({ parts: q.parts, cuts: q.cuts, health: q.health })), joined, ways: s.ways?.parts, holds: holdsNow(s), names: s.names, health: s.health, links: s.links, print, inside: inside() });
};
const WORK = ['cut', 'cutOut', 'pegs', 'pegs make', 'pegs tilt', 'pegs steady', 'pegs brace', 'pegs goals', 'pegs lean', 'check', 'links'];

describe('a whole split with pegs, pins, a room inside and supports', () => {
  it('replays a kept split with its pegs without starting a parts check', async () => {
    workWith(null);
    await open({ ...bare, cuts: cuts.slice(0, 1), pegs: { on: true, gapMm: 0.15, layout: PEG_LAYOUT } });
    expect(useModel.getState().now.parts).toHaveLength(2);
    expect(useModel.getState().joined).not.toBeNull();
    expect(run.done).not.toContain('checkParts');
  });

  it('opens again the same without working anything out, and Undo and Redo give what was there', async () => {
    workWith(null);
    await open();
    const anew = await everything();
    const library = store();
    workWith(library);
    await open();
    alike(await everything(), anew);
    await written(library);
    workWith(library);
    run.done.length = 0;
    await open();
    expect(run.done.filter((d) => WORK.includes(d))).toEqual([]);
    const back = await everything();
    alike(back, anew);
    // Undo gives fewer parts, with other pegs; Redo has those from before in memory.
    undoModel();
    await settled();
    const less = await everything();
    run.done.length = 0;
    redoModel();
    await settled();
    expect(run.done.filter((d) => WORK.includes(d))).toEqual([]);
    alike(await everything(), anew);
    undoModel();
    await settled();
    alike(await everything(), less);
    expect(run.done.filter((d) => WORK.includes(d))).toEqual([]);
    closeModel();
  }, 240_000);
  it('finds the pegs of parts whatever was chosen for parts that are not there, and not those with another choice', async () => {
    const library = store(), open = async (): Promise<ModelWorkerApi> => { const api = workWith(library); await api.open('post.obj', post.slice(0)); api.settle(1, 0); await api.check(); await api.cut('0', flat(29.4), null, CLEANUP); return api; };
    const hand = (joints: Record<string, unknown>) => ({ layout: PEG_LAYOUT, joints }) as never, none = [null, null], pin = { mode: 'pin' }, keys = ['0.1', '0.2'];
    let api = await open();
    const was = structuredClone(await api.pegs(keys, 0.15, none, [], hand({ '0.1|0.2': pin })));
    await later(splitterDefaults.kept.settleMs + 100);
    await written(library);
    // As after Undo in a model that was opened again: the choices for the parts of the step that was taken back are still there.
    api = await open();
    run.done.length = 0;
    alike(structuredClone(await api.pegs(keys, 0.15, none, [], hand({ '0.1|0.2': pin, '0.1.1|0.2': pin, '0.1.2|0.2': pin }))), was);
    expect(run.done).not.toContain('pegs make');
    // The same as worked out anew with them.
    alike(structuredClone(await workWith(null).pegs(keys, 0.15, none, [], hand({ '0.1|0.2': pin, '0.1.1|0.2': pin, '0.1.2|0.2': pin }))), was);
    run.done.length = 0;
    await workWith(library).pegs(keys, 0.15, none, [], hand({ '0.1.1|0.2': pin }));
    expect(run.done).toContain('pegs make');
  }, 240_000);
  it('keeps what holds a part apart by the rule that laid it on a flat side', async () => {
    const library = store(), open = async (rule: true | 2): Promise<ModelWorkerApi> => { const api = workWith(library); await api.open('post.obj', post.slice(0)); api.settle(1, 0); await api.check(); await api.cut('0', flat(29.4), null, CLEANUP); await api.ways(['0.1'], false, rule); return api; };
    await (await open(true)).steady('0.1', false, false);
    await later(splitterDefaults.kept.settleMs + 100);
    await written(library);
    for (const [rule, again] of [[true, false], [2, true]] as const) {
      const api = await open(rule);
      run.done.length = 0;
      await api.steady('0.1', false, false);
      expect(run.done.includes('pegs steady')).toBe(again);
    }
  }, 240_000);
  it('keeps the pegs of a step when the next step follows at once, and not those a slider passed over', async () => {
    const sizes = splitterDefaults.kept as { settleMs: number }, usual = sizes.settleMs, library = store(), pegs = async (): Promise<number> => { await later(150); return (await library.list()).filter((c) => c.kind === 'pegs').length; };
    // So long that nothing here is kept for having stayed.
    sizes.settleMs = 3_600_000;
    try {
      workWith(library);
      await open(bare);
      expect(await pegs()).toBe(0);
      undoModel();
      await settled();
      expect(await pegs()).toBe(1);
      // A transient slider value. Committing a gap now starts a new history branch and clears Redo.
      useModel.setState(({ pegs }) => ({ pegs: { ...pegs, gapMm: 0.2 } }));
      await settled();
      expect(await pegs()).toBe(1);
      redoModel();
      await settled();
      expect(await pegs()).toBe(2);
      // Those of the step come back without being worked out.
      run.done.length = 0;
      undoModel();
      await settled();
      setPegs({ gapMm: 0.15 });
      await settled();
      workWith(library);
      await open(bare);
      undoModel();
      await settled();
      expect(run.done.filter((d) => d === 'pegs make')).toHaveLength(1);
      closeModel();
    } finally {
      sizes.settleMs = usual;
    }
  }, 240_000);
  it.each([
    ['damaged', async (l: ResultLibrary, name: string) => { await damage(name); return workWith(l); }],
    ['of another version of the code', async (l: ResultLibrary) => workWith(l, 'two')],
    ['half gone', async (l: ResultLibrary, name: string) => { await damage(name, true); return workWith(l); }],
  ] as const)('works it out as ever when what is kept is %s', async (_, spoil) => {
    workWith(null);
    await open(bare);
    const anew = sumOf(await everything()), name = `results-${n}`, library = store();
    workWith(library);
    await open(bare);
    await written(library);
    await spoil(library, name);
    run.done.length = 0;
    await open(bare);
    expect(run.done.filter((d) => d === 'cut')).toHaveLength(3);
    expect(run.done).toContain('pegs make');
    expect(sumOf(await everything())).toBe(anew);
    closeModel();
  }, 240_000);
});

/** One bit of every mesh in the store is another, or the data are gone while their card is still there. */
async function damage(name: string, gone = false): Promise<void> {
  const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); });
  const s = db.transaction('data', 'readwrite').objectStore('data'), all = await new Promise<{ key: string; value: unknown }[]>((ok) => { const r = s.getAll(); r.onsuccess = () => ok(r.result as never); });
  const spoil = (v: unknown): void => { if (v instanceof Float32Array) new Uint32Array(v.buffer)[v.length >> 1]! ^= 1; else if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) Object.values(v).forEach(spoil); };
  await new Promise<void>((ok) => { const tx = db.transaction('data', 'readwrite'), d = tx.objectStore('data'); for (const e of all) { if (gone) d.delete(e.key); else { spoil(e.value); d.put(e); } } tx.oncomplete = () => ok(); });
  db.close();
}

it('keeps nothing without a version of the code, and nothing of a mesh that is not closed', () => {
  expect(real.keptResults(plain, desk, '')).toBe(plain);
  const box: Mesh = { positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), indices: Uint32Array.from([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]), source: Int32Array.from([0, 1, 2, 3]) };
  expect(real.closedMesh(box)).toBe(true);
  expect(real.closedMesh({ ...box, indices: box.indices.slice(3), source: box.source.slice(1) })).toBe(false);
  expect(real.closedMesh({ ...box, indices: Uint32Array.from([0, 1, 2, ...box.indices.slice(3)]) })).toBe(false);
  expect(real.closedMesh({ ...box, indices: Uint32Array.from([...box.indices.slice(0, 11), 9]) })).toBe(false);
  expect(real.closedMesh({ ...box, source: box.source.slice(1) })).toBe(false);
});

it('keeps the wall behind a rail after reopening and cutting again', async () => {
  const library = store();
  const reopen = async () => {
    const api = workWith(library);
    await api.open('box.obj', block.slice(0));
    api.settle(1, 0);
    await api.check();
    const grid = await api.gridCut('0', gridAsk(evenCuts([2, 1, 1]), { widthMm: 256, depthMm: 256, heightMm: 250 }), CLEANUP);
    return { api, grid };
  };
  const { grid } = await reopen();
  const key = grid.parts.find((p) => desk.parts.get(p.key)?.railRoots?.length)!.key;
  const [root] = desk.parts.get(key)!.railRoots!;
  await written(library);
  run.done.length = 0;
  const { api } = await reopen();
  expect(run.done).not.toContain('gridCut');
  const check = async (id: string) => {
    const input = desk.parts.get(id)!;
    await api.pegs([id], null, [{ wallMm: 2, solidMm: 0 }]);
    const made = desk.finished()!.parts.get(id)!;
    const inside = made.indices.slice(input.indices.length);
    expect(inside.length).toBeGreaterThan(0);
    let least = Infinity;
    for (const i of inside) least = Math.min(least, root!.out * (root!.at - made.positions[3 * i + root!.axis]!));
    expect(least).toBeGreaterThanOrEqual(1.98);
  };
  await check(key);
  const cut = await api.cut(key, flat(30), null, CLEANUP);
  expect(cut.parts).toHaveLength(2);
  for (const p of cut.parts!) await check(p.key);
});
