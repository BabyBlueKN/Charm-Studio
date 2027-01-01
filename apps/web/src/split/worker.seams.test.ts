/**
 * Every way to take a part off puts its seams right by itself (CX-60), by the model worker's own code, run here: a straight cut, a line
 * drawn with dots, a line worked out for a limb, a divide, a part taken off with the brush or by clicks, and a split by colour. A step
 * kept from before has no `seams`, and is made again with its seams as they were cut.
 */
import { onTestFinished, beforeAll, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { cutCheck, cutObject, evenSeam, loadEngine, lockedIn, packChoice, sealed, wholeMark, type CutCheck, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { sphere } from '../../../../packages/mesh/test/shapes';
import { readTagged, solidOf } from '../../../../packages/mesh/src/cleanSplit';
import { withSolids } from '../../../../packages/mesh/src/engine';
import { splitterDefaults } from '@charm-studio/defaults';
import { joinSeams, seamWords } from './clean';
import { BARE, CLEANUP, HELD, outlineSizes, taperShape, taperSizes, touchSizes, planTries, readRecipe, recipeProblem, ROUND, seamsOf, withSeams, type CutStep, type MayWait } from './recipe';
import { ROOM_CLEANUP } from '@charm-studio/mesh';
import type { Seat } from './rooms';
import type { ModelWorkerApi, PartData, Seams } from './worker';

vi.mock('@charm-studio/mesh', async (load) => {
  const real = await load<typeof import('@charm-studio/mesh')>();
  return { ...real, cutCheck: vi.fn(real.cutCheck), cutObject: vi.fn(real.cutObject), evenSeam: vi.fn(real.evenSeam), lockedIn: vi.fn(real.lockedIn), wholeMark: vi.fn(real.wholeMark) };
});
let api!: ModelWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const RED: Vec3 = [200, 40, 30], CREAM: Vec3 = [230, 220, 150], BLUE: Vec3 = [20, 60, 200];
let bytes: ArrayBuffer, top: string, belt: string, dot: string;
/** Up the post: red above, cream below, parted triangle by triangle at half height; and a blue stripe up one side. */
const paint = (c: Vec3): Vec3 => (c[1] > 9 && Math.abs(c[0]) < 3 ? BLUE : c[2] > 30 ? RED : CREAM);
/** How high a point is above a slanted line round the post, along which a part is chosen: no row of triangles follows it. */
const aslant = (v: Vec3): number => v[2] - 0.35 * v[0];
beforeAll(async () => {
  const M = (await loadEngine()).Manifold, { vertProperties: p, triVerts: x } = M.cylinder(60, 12, 12, 96).refineToLength(1.3).rotate([7, 0, 0]).rotate([-7, 0, 0]).getMesh();
  const points: string[] = [], faces: string[] = [], on = new Uint8Array(x.length / 3), positions: number[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!) as Vec3), rgb = paint([0, 1, 2].map((a) => (q[0]![a]! + q[1]![a]! + q[2]![a]!) / 3) as Vec3);
    for (const v of q) {
      points.push(`v ${v.join(' ')} ${rgb.map((c) => c / 255).join(' ')}`);
      positions.push(...v);
    }
    faces.push(`f ${3 * t + 1} ${3 * t + 2} ${3 * t + 3}`);
    on[t] = Number([0, 1, 2].reduce((s, k) => s + aslant(q[k]!), 0) > 90);
  }
  const mesh: TriMesh = { positions: Float32Array.from(positions), indices: Uint32Array.from({ length: x.length }, (_, i) => i) };
  top = packChoice({ ...mesh, source: Int32Array.from(on.keys()) }, on);
  const small = (yes: (v: Vec3) => boolean): string => packChoice({ ...mesh, source: Int32Array.from(on.keys()) }, on.map((_, t) => Number(yes([0, 1, 2].map((e) => [0, 1, 2].reduce((sum, k) => sum + positions[9 * t + 3 * k + e]! / 3, 0)) as Vec3))));
  belt = small((v) => Math.abs(v[2] - 30) < 0.9 && Math.hypot(v[0], v[1]) > 11);
  dot = small((v) => v[1] < 0 && Math.hypot(v[0], v[2] - 30) < 3);
  bytes = new TextEncoder().encode([...points, ...faces].join('\n')).buffer as ArrayBuffer;
}, 120_000);

const fresh = async (): Promise<void> => { await api.open('post.obj', bytes.slice(0)); api.settle(1, 0); await api.check(); };
/** How much skin of a part is of a colour, mm2. */
function skin({ picture: { positions: p, indices: x, colours: c } }: PartData, rgb: Vec3): number {
  let sum = 0;
  for (let i = 0; i < x.length; i += 3) {
    if (rgb.some((v, k) => Math.abs((c![3 * x[i]! + k]! + c![3 * x[i + 1]! + k]! + c![3 * x[i + 2]! + k]!) / 3 - v) > 3)) continue;
    const [a, b, d] = [x[i]!, x[i + 1]!, x[i + 2]!].map((v) => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]) as [Vec3, Vec3, Vec3], u = b.map((v, k) => v - a[k]!) as Vec3, w = d.map((v, k) => v - a[k]!) as Vec3;
    sum += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
  }
  return sum;
}
const middleOf = (p: PartData): number => (p.min[2] + p.max[2]) / 2;
/** The upper and the lower part of the two that were made. */
const two = (parts: PartData[]): [PartData, PartData] => { expect(parts).toHaveLength(2); return [...parts].sort((a, b) => middleOf(b) - middleOf(a)) as [PartData, PartData]; };
/** A ring of points round the post, a little under where the colours part, so that a band of cream stays on the red piece. */
const ring = (n: number): Vec3[] => Array.from({ length: n }, (_, i): Vec3 => [12 * Math.cos((2 * Math.PI * i) / n), 12 * Math.sin((2 * Math.PI * i) / n), 29.4]);
const line: Vec3[] = [[-20, 0, 29.4], [20, 0, 29.4]];

const byHand: [string, (fix: number) => Promise<{ parts: PartData[] | null; seams?: Seams; seats?: Seat[] }>][] = [
  ['a straight cut', (fix) => api.cut('0', { normal: [0, 0, 1], point: [0, 0, 29.4] }, null, fix)],
  ['a line drawn with dots', (fix) => api.seamCut('0', ring(8), false, true, undefined, fix)],
  ['a line worked out for a limb', (fix) => api.loopCut('0', ring(180), [0, 0, 1], false, null, null, fix)],
  ['a divide', (fix) => api.divide('0', line, [0, 1, 0], 'none', 0.15, undefined, fix)],
];
it('reports the raw edge when smoothing was requested but unavailable', async () => {
  await fresh();
  vi.mocked(evenSeam).mockReturnValueOnce(null);
  vi.mocked(cutCheck).mockClear();
  const r = await api.cutOut('0', top, null, undefined, null, false, undefined, CLEANUP);
  expect(cutCheck).toHaveBeenCalledTimes(1);
  expect(r.seams?.even).toBe(false);
  expect(r.cutCheck?.smoothed).toBe(false);
  expect(r.cutCheck?.fallbacks.join()).toContain('original edge');
}, 120_000);

it('keeps the finished cut, without a report, when the check itself fails', async () => {
  await fresh();
  const good = await api.cut('0', { normal: [0, 0, 1], point: [0, 0, 29.4] }, null, CLEANUP), warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await fresh();
  vi.mocked(cutCheck).mockImplementationOnce(() => { throw new Error('no room'); });
  const r = await api.cut('0', { normal: [0, 0, 1], point: [0, 0, 29.4] }, null, CLEANUP);
  expect(warn).toHaveBeenCalledTimes(1);
  warn.mockRestore();
  expect(good.cutCheck).toBeTruthy();
  expect(r.cutCheck).toBeUndefined();
  expect(r.parts!.map((p) => [p.key, p.volumeMm3, p.cutCheck])).toEqual(good.parts!.map((p) => [p.key, p.volumeMm3, undefined]));
}, 120_000);

it('measures a cut that tapers in from its line and then is flat, once, and has nothing to tell of it', async () => {
  const { runMm, spreadMm, patchMm2 } = splitterDefaults.cutCheck, wavy = ring(48).map(([x, y, z], i): Vec3 => [x, y, z + 0.8 * Math.sin((4 * Math.PI * i) / 48)]);
  // As a straight cut gets it, and along a line that goes up and down.
  for (const line of [ring(48), wavy]) for (const on of ['part', 'body'] as const) {
    await fresh();
    vi.mocked(cutCheck).mockClear();
    const { cutCheck: r, parts: made } = await api.taperCut('0', { line, way: [0, 0, 1], on, shape: taperShape(), sizes: taperSizes() }, CLEANUP);
    expect(cutCheck).toHaveBeenCalledTimes(1);
    expect(made!.every((p) => p.cutCheck === r)).toBe(true);
    expect(r!.max).toBeTruthy();
    expect(r!.off?.lengthMm ?? 0).toBeLessThan(runMm);
    expect(r!.p95!.mm).toBeLessThan(spreadMm);
    expect(r!.patches.filter((p) => p.mm2 >= patchMm2)).toEqual([]);
    expect(r!.missingMm2).toBeLessThan(patchMm2);
    expect(r!.slivers).toEqual([]);
  }
}, 120_000);

it('measures an outline and a touch-up once each, without counting new paint as lost skin', async () => {
  await fresh();
  vi.mocked(cutCheck).mockClear();
  const outline = await api.outlineCut('0', { line: ring(48), shape: { heightMm: 4, taperDeg: 8, coverShare: 0.45, gapMm: 0.15 }, on: 'part', sizes: outlineSizes() }, CLEANUP);
  expect(outline.cutCheck?.max).toBeTruthy();
  expect(cutCheck).toHaveBeenCalledTimes(1);
  await fresh();
  const sizes = { ...touchSizes(), mostMm2: 1000 }, colors = (await api.touchColours('0', sizes))!;
  const target = colors.find((c) => parseInt(c.hex.slice(3, 5), 16) > 200)!;
  const mark = api.touchMark('0', [0, 60, 15], [[0, -1, 0]], null, target.triangle)!;
  const changed = await api.touch('0', [mark], sizes);
  expect(cutCheck).toHaveBeenCalledTimes(2);
  expect(changed.cutCheck?.missingMm2).toBeLessThan(0.1);
}, 120_000);

it('only what lies in the skin is taken for an eye with lashes, not what goes round a limb; in a split kept before both were', async () => {
  const asked = async (what: string, cleanup: number): Promise<boolean> => {
    await fresh();
    vi.mocked(wholeMark).mockClear();
    // Asked for right after: the cut itself says nothing here.
    vi.mocked(evenSeam).mockImplementationOnce(() => { throw new Error('far enough'); });
    await api.cutOut('0', what, null, undefined, { fill: true, kind: 'auto', gapMm: 0.15, cleanup }, true, undefined, cleanup).catch(() => null);
    return vi.mocked(wholeMark).mock.calls.length > 0;
  };
  expect(await asked(dot, CLEANUP)).toBe(true);
  expect(await asked(belt, CLEANUP)).toBe(false);
  expect(await asked(belt, 34)).toBe(true);
}, 240_000);

it('a part of a plan that its own edge would lock in is not cut so while others can still come off first', async () => {
  const cut = async (mayWait: MayWait, whole: boolean | 'apart'): Promise<string[]> => { await fresh(); return (await api.cutOut('0', top, null, undefined, null, false, undefined, CLEANUP, mayWait, false, whole)).parts.map((p) => p.key); };
  expect(await cut(false, 'apart')).toEqual(['0.1', '0.2']);
  onTestFinished(() => void vi.mocked(lockedIn).mockReset());
  vi.mocked(lockedIn).mockReturnValue(true);
  await expect(cut(true, 'apart')).rejects.toThrow(HELD);
  await expect(cut(false, 'apart')).rejects.toThrow(ROUND);
  // With nothing left that could free it, it comes off as before, and the check before printing names it. So it does by hand.
  for (const whole of [true, false]) expect(await cut(false, whole)).toEqual(['0.1', '0.2']);
}, 120_000);

it('a part of a plan that would leave a bare place is not cut off: it waits, then stays on; by hand it is', async () => {
  const real = vi.mocked(cutCheck).getMockImplementation()!, cut = async (missingMm2: number, mayWait: MayWait, plan: boolean, wrongMm2 = 0, slice = false): Promise<string[]> => {
    await fresh();
    let key = '0';
    if (slice) for (const z of [20, 40]) key = two((await api.cut(key, { normal: [0, 0, 1], point: [0, 0, z] }, null, CLEANUP)).parts!)[z === 20 ? 0 : 1].key;
    vi.mocked(cutCheck).mockImplementationOnce((...a) => ({ ...real(...a), missingMm2, patches: [0.5, 0.5].map((v) => ({ from: 0, to: 1, mm2: v * wrongMm2, widthMm: 1 }) as CutCheck['patches'][number]) }));
    return (await api.cutOut(key, top, null, undefined, null, false, undefined, CLEANUP, mayWait, false, plan)).parts.map((p) => p.key);
  };
  const { bareShare, wrongShare } = splitterDefaults.plannedCut, shares = (bare: number, wrong: number): unknown => Object.assign(splitterDefaults.plannedCut, { bareShare: bare, wrongShare: wrong });
  onTestFinished(() => void shares(bareShare, wrongShare));
  shares(0, 0);
  // The post is 60 mm tall: what may be missing goes with the square of that.
  const most = splitterDefaults.plannedCut.bareMm2 * (60 / splitterDefaults.height.usualMm) ** 2;
  expect(await cut(0.9 * most, false, true)).toEqual(['0.1', '0.2']);
  expect(await cut(0.9 * most, true, true)).toEqual(['0.1', '0.2']);
  await expect(cut(1.1 * most, true, true)).rejects.toThrow(HELD);
  for (const mayWait of [false, 'last'] as const) await expect(cut(1.1 * most, mayWait, true)).rejects.toThrow(BARE);
  // Off a small part, as a cuff off a sleeve, no less may be missing: the figure is as tall as it was.
  expect(await cut(0.9 * most, false, true, 0, true)).toHaveLength(2);
  // Skin on the wrong part counts as well, all patches of it together.
  const torn = (most * splitterDefaults.plannedCut.wrongMm2) / splitterDefaults.plannedCut.bareMm2;
  expect(await cut(0, false, true, 0.9 * torn)).toEqual(['0.1', '0.2']);
  await expect(cut(0, false, true, 1.1 * torn)).rejects.toThrow(BARE);
  // While it can still wait, less of that.
  const { whileWaiting } = splitterDefaults.plannedCut;
  expect(await cut(0, true, true, 0.9 * whileWaiting * torn)).toEqual(['0.1', '0.2']);
  await expect(cut(0, true, true, 1.1 * whileWaiting * torn)).rejects.toThrow(HELD);
  // On a large part more is as little of it, once it can wait no longer.
  shares(0.5, 0.5);
  await expect(cut(1.1 * most, true, true)).rejects.toThrow(HELD);
  expect(await cut(1.1 * most, false, true, 1.1 * torn)).toEqual(['0.1', '0.2']);
  // The part it was to come off is whole and can be cut another way.
  expect((await api.cut('0', { normal: [0, 0, 1], point: [0, 0, 29.4] }, null, CLEANUP)).parts).toHaveLength(2);
  expect(await cut(100 * most, false, false)).toEqual(['0.1', '0.2']);
}, 120_000);

it('a lump that came loose inside goes back to its part where one is cut with no filling and no connector, as the last try of a plan is', async () => {
  const { cutObject: real } = await vi.importActual<typeof import('@charm-studio/mesh')>('@charm-studio/mesh'), engine = await loadEngine();
  // What stays falls in two: a block of 14 by 14 by 20 mm out of its inside, with no skin on it.
  vi.mocked(cutObject).mockImplementation((...a) => {
    const made = real(...a), rest = made.parts.find((p) => !p.chosen)!, two = withSolids((own) => { const tags: Parameters<typeof solidOf>[3] = [], whole = solidOf(engine, own, rest.mesh, tags), block = own(own(engine.Manifold.cube([14, 14, 20], true)).translate([0, 0, 15])); return [own(whole.subtract(block)), own(whole.intersect(block))].map((p) => ({ ...rest, mesh: readTagged(p, tags), volumeMm3: p.volume() })); });
    return { ...made, parts: [...made.parts.filter((p) => p.chosen), ...two] };
  });
  onTestFinished(() => void vi.mocked(cutObject).mockImplementation(real));
  const volumes = async (cleanup: number): Promise<number[]> => { await fresh(); return (await api.cutOut('0', top, null, undefined, null, true, undefined, cleanup)).parts.map((p) => p.volumeMm3); };
  const [before, now] = [await volumes(34), await volumes(35)];
  expect([before.length, now.length]).toEqual([3, 2]);
  expect(now[1]! - before[1]!).toBeCloseTo(3920, -1);
}, 300_000);

it('the ring of a band comes off against the way its middle looks', async () => {
  // A dome on a disc: what of the disc lies beyond the dome is the ring, and it goes on from below.
  const M = (await loadEngine()).Manifold, { vertProperties: p, triVerts: x } = M.union([M.cylinder(6, 20, 20, 96), M.sphere(15, 96).translate([0, 0, 6]).trimByPlane([0, 0, 1], 0)]).refineToLength(1.5).getMesh(), text = [...Array.from({ length: p.length / 3 }, (_, v) => `v ${p[3 * v]} ${p[3 * v + 1]} ${p[3 * v + 2]}`), ...Array.from({ length: x.length / 3 }, (_, t) => `f ${x[3 * t]! + 1} ${x[3 * t + 1]! + 1} ${x[3 * t + 2]! + 1}`)].join('\n');
  await api.open('dome.obj', new TextEncoder().encode(text).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  vi.mocked(cutCheck).mockClear();
  const line = Array.from({ length: 90 }, (_, i): Vec3 => [15 * Math.cos((2 * Math.PI * i) / 90), 15 * Math.sin((2 * Math.PI * i) / 90), 6]), { parts, seats } = await api.bandCut('0', line, [0, 0, 1], CLEANUP), seat = seats![0]!, of = (key: string): PartData => parts!.find((q) => q.key === key)!;
  expect(cutCheck).toHaveBeenCalledTimes(1);
  expect(seats).toHaveLength(1);
  expect(of(seat.goes).max[2]).toBeLessThan(of(seat.stays).max[2] - 10);
  for (const way of [seat.way!, seat.out!]) expect(way[2]).toBeCloseTo(-1, 6);
});
// As a cut kept from before the number was kept has it, and as a new one.
it.each(byHand.flatMap(([name, cut]) => [12, ROOM_CLEANUP - 1, CLEANUP].map((number) => [name, number, cut] as const)))('puts the color right beside %s, and leaves the line where it is (cleanup %i)', async (name, number, cut) => {
  await fresh();
  const was = two((await cut(0)).parts!), before = skin(was[0], CREAM);
  await fresh();
  vi.mocked(cutCheck).mockClear();
  const r = await cut(number), now = two(r.parts!);
  expect(cutCheck).toHaveBeenCalledTimes(1);
  expect(now[0].cutCheck?.max).toBeTruthy();
  expect(before).toBeGreaterThan(20);
  expect(skin(now[0], CREAM)).toBeLessThan(0.02 * before);
  expect(skin(now[1], RED)).toBeLessThan(0.5);
  // The joint is told, for the room behind its seam that is made last, and gets none in a cut from before there was any.
  expect(r.seats).toEqual([expect.objectContaining({ of: '0', goes: expect.stringMatching(/^0\.[12]$/), stays: expect.stringMatching(/^0\.[12]$/) })]);
  expect(!!r.seats![0]!.room).toBe(number >= ROOM_CLEANUP);
  expect(r.seams!.even).toBe(false);
  expect(r.seams!.fixedMm2).toBeGreaterThan(0.8 * before);
  // The stripe the cut runs through stays on both, and nothing moved.
  for (const i of [0, 1]) expect(skin(now[i]!, BLUE) / skin(was[i]!, BLUE)).toBeCloseTo(1, 1);
  const reach = Math.max(...now.flatMap((p, i) => (['min', 'max'] as const).flatMap((end) => p[end].map((v, k) => Math.abs(v - was[i]![end][k]!)))));
  const moved = now.map((p, i) => p.volumeMm3 - was[i]!.volumeMm3) as [number, number];
  if (number < 13 || !name.startsWith('a line')) expect([...moved, reach]).toEqual([0, 0, 0]);
  else {
    // From cleanup 13 the piece takes the hairs of skin that the other part had left beside the line: no more than a bead along it.
    expect(moved[0] * moved[1]).toBeLessThan(0);
    // And what the one gains is what the other loses: nothing is taken out of the gap between them, and no new gap is left.
    expect(Math.abs(moved[0] + moved[1])).toBeLessThan(1e-3);
    expect(reach).toBeLessThan(splitterDefaults.seamBeadMm);
    for (const mm3 of moved) expect(Math.abs(mm3)).toBeLessThan(2 * Math.PI * 12 * splitterDefaults.seamBeadMm ** 2);
  }
}, 120_000);

it('lays the seam of a part taken off with the brush or by clicks along one line, filled and connected or not', async () => {
  // How far the edge of the piece goes up and down off that line. Its long waves, where the slant crosses the rows, stay.
  const teeth = ({ picture: { positions: p, indices: x } }: PartData): number => {
    let low = Infinity, high = -Infinity;
    const at = new Map<string, number>(), name = (i: number): string => [0, 1, 2].map((k) => p[3 * i + k]!.toFixed(3)).join();
    for (let i = 0; i < x.length; i += 3) for (let k = 0; k < 3; k++) { const e = [name(x[i + k]!), name(x[i + ((k + 1) % 3)]!)].sort().join('|'); at.set(e, (at.get(e) ?? 0) + 1); }
    for (const [e, n] of at) if (n === 1) for (const q of e.split('|')) { const v = aslant(q.split(',').map(Number) as Vec3); low = Math.min(low, v); high = Math.max(high, v); }
    return high - low;
  };
  await fresh();
  const was = teeth((await api.cutOut('0', top, null, undefined, null, false)).parts.find((p) => p.chosen)!);
  expect(was).toBeGreaterThan(0.8);
  for (const clean of [null, { fill: true, kind: 'none' as const, gapMm: 0.15, cleanup: CLEANUP }]) {
    await fresh();
    vi.mocked(cutCheck).mockClear();
    const r = await api.cutOut('0', top, null, undefined, clean, false, undefined, clean ? 0 : CLEANUP);
    expect(cutCheck).toHaveBeenCalledTimes(1);
    expect(r.seams).toMatchObject({ even: true });
    expect(teeth(r.parts.find((p) => p.chosen)!)).toBeLessThan(0.55 * was);
  }
}, 120_000);

it('does the same for a split by color, which still loses no color', async () => {
  await fresh();
  const { groups = [] } = await api.byColour('0', 6), masks = groups.slice(1).map((g) => g.object);
  expect(groups).toHaveLength(3);
  vi.mocked(cutCheck).mockClear();
  const r = await api.cutOut('0', masks, null, 6, null, true, undefined, CLEANUP);
  expect(cutCheck).toHaveBeenCalledTimes(1);
  expect(r.parts).toHaveLength(3);
  expect(r.seams).toMatchObject({ even: true });
  for (const p of r.parts) {
    const areas = [RED, CREAM, BLUE].map((c) => skin(p, c)).sort((a, b) => b - a);
    expect(areas[1]).toBeLessThan(0.01 * areas[0]!);
  }
}, 120_000);

/** A blue ball with a red ball standing out on top and a green one at its side: a triangle a tenth of a millimetre long comes to lie beside the even line. */
function ballsObj(): string {
  const m = sphere(1, 80), v: string[] = [], bumps: [Vec3, Vec3][] = [[[0, 0, 1], [0.9, 0.1, 0.1]], [[1, 0, 0], [0.1, 0.7, 0.2]]];
  for (let i = 0; i < m.positions.length; i += 3) {
    const d = [...m.positions.subarray(i, i + 3)], r = { far: 50, rgb: [0.2, 0.3, 0.8] as Vec3 };
    for (const [at, rgb] of bumps) {
      const to = d.reduce((s, x, k) => s + x * at[k]!, 0), inside = 50 * 50 * (to * to - 1) + 20 * 20, far = inside > 0 && to > 0 ? 50 * to + Math.sqrt(inside) : 0;
      if (far > r.far) Object.assign(r, { far, rgb });
    }
    v.push(`v ${d[0]! * r.far} ${d[2]! * r.far} ${-d[1]! * r.far} ${r.rgb.join(' ')}`);
  }
  return [...v, ...Array.from({ length: m.indices.length / 3 }, (_, t) => `f ${[0, 1, 2].map((k) => m.indices[3 * t + k]! + 1).join(' ')}`)].join('\n');
}
it('leaves every part a closed solid as it is saved, also where a tiny triangle lies beside the line', async () => {
  await api.open('balls.obj', new TextEncoder().encode(ballsObj()).buffer as ArrayBuffer);
  api.settle(1, 0);
  await api.check();
  const { groups = [] } = await api.byColour('0', 6);
  const { parts } = await api.cutOut('0', groups.slice(1).map((g) => g.object), null, 6, null, true, undefined, CLEANUP);
  const files = Object.values(unzipSync((await api.save(parts.map(({ key }) => ({ key, name: key })), 'balls', false)).bytes));
  expect(files).toHaveLength(3);
  for (const file of files) {
    const v = new DataView(file.buffer, file.byteOffset, file.byteLength), n = v.getUint32(80, true);
    const positions = Float32Array.from({ length: 9 * n }, (_, i) => v.getFloat32(96 + 50 * Math.floor(i / 9) + 4 * (i % 9), true));
    expect(sealed({ positions, indices: Uint32Array.from({ length: 3 * n }, (_, i) => i) })).toBe(true);
  }
}, 120_000);

it('marks a new cut and no other step, and reads the mark back', () => {
  const plane: CutStep = { part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 1] }, at: null }, base: CutStep = { part: '0', base: { at: 1, upTo: 2 } };
  expect(withSeams(plane)).toEqual({ ...plane, seams: CLEANUP });
  // One kept before the number was kept is read as it is, and made the way of cleanup 12.
  expect([plane, { ...plane, seams: true as const }, withSeams(plane)].map(seamsOf)).toEqual([0, 12, CLEANUP]);
  expect(withSeams(base)).toBe(base);
  // One split off with the cleanup of now has it with that number.
  const [filled] = planTries('0', 'BQo=', 'auto', 0.15);
  expect(withSeams(filled!)).toBe(filled);
  expect(withSeams({ part: '0', object: 'BQo=' })).toMatchObject({ seams: CLEANUP });
  const read = (c: unknown) => readRecipe({ version: 1, tallMm: 60, turns: 0, names: {}, cuts: [c] });
  expect(read(withSeams(plane))!.cuts[0]).toEqual({ ...plane, seams: CLEANUP });
  expect(read({ ...plane, seams: true })!.cuts[0]).toEqual({ ...plane, seams: true });
  expect(read(plane)!.cuts[0]).toEqual(plane);
  for (const bad of [{ ...plane, seams: false }, { ...plane, seams: 12 }, { ...plane, seams: CLEANUP + 1 }, { ...base, seams: true }]) expect(read(bad)).toBeNull();
  expect(recipeProblem({ cuts: [{ ...plane, seams: CLEANUP + 1 }] })).toMatch(/newer version/);
});

it('says it in plain words, and says nothing when there is nothing to see', () => {
  expect(seamWords({ even: true, fixedMm2: 12 })).toBe('Seams made smooth, color fixed along them.');
  expect(seamWords({ even: true, fixedMm2: 0.1 })).toBe('Seams made smooth.');
  expect(seamWords({ even: false, fixedMm2: 3 })).toBe('Color fixed along the seam.');
  expect(seamWords({ even: false, fixedMm2: 0.1 })).toBe('');
  expect(seamWords(joinSeams(undefined, joinSeams({ even: true, fixedMm2: 0.3 }, { even: false, fixedMm2: 0.3 })))).toBe('Seams made smooth, color fixed along them.');
  expect(splitterDefaults.seamColour.sliverMm).toBeLessThan(splitterDefaults.seamColour.lookMm);
});
