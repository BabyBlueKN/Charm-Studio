/** The seam of a finished joint is dragged: only that joint is cut again. The app's own code and the model worker's, run here. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import { ballObj } from './testBall';

const made = vi.hoisted(() => ({ api: null as unknown, said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
Object.assign(splitterDefaults.even, { overMm: 5, mostMm: 5 });
const { cutModel, cutPlan, cutPlanOf, dotsDone, dragDot, pauseCorrecting, planParts, resizeModel, setPartsDown, setPlanItem, undoModel, useModel, workerForTest } = await import('./model');
const { allSeamJoints, cutSeam, leaveSeam, openSeam, seamJoints, setSeamSnap, useSeamDrag } = await import('./seamDrag');

type Asked = Record<string, (...a: unknown[]) => unknown>;
beforeEach(() => { vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined }); });
afterEach(() => { vi.unstubAllGlobals(); });
const corners = (key: string): string => { const { positions, indices } = s().now.parts.find((p) => p.key === key)!.shape; return Array.from(indices, (i) => positions.subarray(3 * i, 3 * i + 3).join()).join(' '); };
const s = useModel.getState, keys = (): string[] => s().now.parts.map((p) => p.key), named = (name: string): string => keys().find((q) => s().names[q] === name)!;
/** The parts cannot be joined again. */
let refuse = false;
async function cutBall(rows = 60, plan = true): Promise<string[]> {
  const real = made.api as Asked, bytes = ballObj(1, rows);
  const desk = Object.fromEntries(Object.keys(real).filter((name) => name !== 'handInput').map((name) => [name, async (...a: unknown[]) => (refuse && name === 'rejoin' ? { part: null, why: 'unsound' } : real[name]!(...a))]));
  const info = (await real.open!('ball.obj', bytes)) as { size: number[] };
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, plan: null, problem: null, health: null, rough: null, tallMm: 60, turns: 0, info: info as never, now: { parts: [], cuts: [] }, past: [], future: [], rest: [], hidden: [], names: {}, locks: {} });
  workerForTest(desk as never);
  await resizeModel(info.size[2]!, 0);
  await vi.waitFor(() => expect(s().rough).not.toBeNull(), { timeout: 20_000 });
  if (!plan) return [];
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  const { parts } = (await real.planLook!(s().plan!.part, s().plan!.items.map((i) => (i.kind === 'plane' ? '' : i.object)))) as { parts: ({ at: number[] } | null)[] }, taken: number[] = [];
  parts.forEach((p, k) => { if (p && taken.length < 3 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > 25)) taken.push(k); });
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: `Knob ${k + 1}`, on: taken.includes(k) }));
  await cutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null });
  return taken.map((k) => `Knob ${k + 1}`);
}
/** Drags a point of the seam by so many mm straight away from the middle of the part, onto the skin there. */
async function drag(i: number, mm: number): Promise<void> {
  const d = s().dots!, p = d.points[i]!, mid = d.points.reduce((a, q) => a.map((v, k) => v + q[k]! / d.points.length) as Vec3, [0, 0, 0] as Vec3), out = p.map((v, k) => v - mid[k]!) as Vec3, long = Math.hypot(...out), to = p.map((v, k) => v + (mm * out[k]!) / long) as Vec3, r = Math.hypot(...to);
  dragDot(i, d.part!, to.map((v) => (v * 200) / r) as Vec3, to.map((v) => -v / r) as Vec3, true);
  await dotsDone();
}
const offOf = (p: Vec3, l: ArrayLike<number>): number => Math.min(...Array.from({ length: l.length / 3 }, (_, i) => Math.hypot(...p.map((v, k) => v - l[3 * i + k]!))));

it('drags one point: the line follows at once, only that joint is cut again, and one Undo has both parts as they were', async () => {
  const names = await cutBall(), [one, ...others] = names as [string, ...string[]], was = Object.fromEntries([...names, 'Body'].map((n) => [n, corners(named(n))])), before = keys(), past = s().past.length;
  expect(seamJoints(s()).map((j) => j.name).sort()).toEqual([...names].sort());
  const joint = seamJoints(s()).find((j) => j.name === one)!;

  // Looked at and left: nothing is cut.
  await openSeam(joint);
  expect(s()).toMatchObject({ problem: null, plan: null });
  expect(s().dots!.points.length).toBeGreaterThan(5);
  leaveSeam();
  expect([keys(), s().dots, s().plan, useSeamDrag.getState().name, s().past.length]).toEqual([before, null, null, null, past]);
  expect(cutPlanOf(s())).not.toBeNull();

  const joints = (pegs: number): void => useModel.setState({ joined: { now: s().now, shapes: {}, boxes: {}, pegs: [], joints: [{ between: ['a', 'b'], pegs, why: null }] } as never });
  joints(1);
  await openSeam(joint);
  await vi.waitFor(() => expect(s().dots!.seam).not.toBeNull(), { timeout: 20_000 });
  const drawn = s().dots!.seam!.line;
  const at = s().dots!.points[2]!;
  // Held, not let go: the line goes through the point at once, on the skin all along, and nothing is cut.
  await drag(2, 4);
  const line = s().dots!.seam!.line, onto = (await (made.api as Asked).ontoSkin!(s().dots!.part, line)) as Float32Array;
  expect(Math.max(...line.map((v, i) => Math.abs(v - onto[i]!)))).toBeLessThan(0.05);
  const to = s().dots!.points[2]!;
  expect(Math.hypot(...to.map((v, k) => v - at[k]!))).toBeGreaterThan(0.5);
  expect(offOf(to, drawn)).toBeGreaterThan(0.4);
  // It lies on the edge, as the point does to within the way the edge is found.
  expect(offOf(to, line)).toBeLessThan(0.4);
  expect([keys().length, useSeamDrag.getState().soon]).toEqual([1, true]);
  await cutSeam();
  expect(s()).toMatchObject({ problem: null, busy: null, dots: null, plan: null });
  expect(made.said.at(-1)).toBe(`The seam of “${one}” is moved. Undo brings both parts back.`);
  expect(keys()).toHaveLength(before.length);
  for (const n of others) expect(corners(named(n)), n).toBe(was[n]);
  expect(corners(named(one))).not.toBe(was[one]);
  expect(corners(named('Body'))).not.toBe(was['Body']);
  expect(s().past.length).toBe(past + 1);
  // The connector that was there does not fit any more: that is said.
  joints(0);
  expect(made.said.at(-1)).toContain('fewer connectors fit now');
  undoModel();
  await vi.waitFor(() => expect(keys()).toEqual(before));
  for (const n of [...names, 'Body']) expect(corners(named(n)), n).toBe(was[n]);
  expect(cutPlanOf(s())).not.toBeNull();
}, 300_000);

it('leaves all as it is where the joint cannot be cut again by itself, and keeps the new line for “Go over the parts”', async () => {
  const [one] = await cutBall(24), before = keys(), joint = seamJoints(s()).find((j) => j.name === one)!;
  await openSeam(joint);
  await vi.waitFor(() => expect(s().dots!.seam).not.toBeNull(), { timeout: 20_000 });
  await drag(2, 4);
  // Whether what is cut again can be joined depends on the figure (`rejoin.test.ts`): here it cannot.
  refuse = true;
  try { await cutSeam(); } finally { refuse = false; }
  expect(s()).toMatchObject({ busy: null, dots: null, plan: null, problem: 'This joint cannot be cut again without all the others. The parts are as they were before. The new line waits under “Go over the parts”.' });
  expect(keys()).toEqual(before);
  expect(cutPlanOf(s())!.draft).toBeDefined();
  expect(seamJoints(s()).every((j) => /Corrections wait/.test(j.not!))).toBe(true);
}, 300_000);

it('drags the seam of a cut made by hand: a straight cut becomes a line, a part cut off later stays, and names and Undo hold', async () => {
  await cutBall(60, false);
  // Across the middle, then a slice off the top: that one stays.
  const cutAt = async (part: string, z: number): Promise<void> => { const plane = { normal: [0, 0, 1] as Vec3, point: [0, 0, z] as Vec3 }; useModel.setState({ selected: part, plane, places: (await (made.api as Asked).places!(part, plane)) as never, kept: [] }); await cutModel(); expect(s()).toMatchObject({ problem: null, busy: null }); };
  await cutAt(keys()[0]!, 32);
  const top = s().now.parts.reduce((a, b) => (a.max[2] >= b.max[2] ? a : b)).key;
  await cutAt(top, 52);
  const [low, mid, cap] = [...s().now.parts].sort((a, b) => a.min[2] - b.min[2]).map((p) => p.key) as [string, string, string];
  useModel.setState({ names: { [low]: 'Low', [mid]: 'Middle', [cap]: 'Cap' } });
  // Both lie on the face of the cut that is moved, and the third on its own.
  setPartsDown({ [low]: [0, 0, 1], [mid]: [0, 0, -1], [cap]: [0, 0, -1] });
  const before = keys(), was = Object.fromEntries([low, mid, cap].map((k) => [k, corners(k)])), look = Object.fromEntries(s().now.parts.map((p) => [s().names[p.key], p.number])), past = s().past.length, whole = s().now.parts.reduce((n, p) => n + p.volumeMm3, 0);
  expect(seamJoints(s())).toEqual([]);
  const joints = await allSeamJoints(), joint = joints.find((j) => j.hand!.two.includes(low))!;
  expect(joints).toHaveLength(2);
  expect(joint.not).toBeUndefined();
  await openSeam(joint);
  expect(s().problem).toBeNull();
  await vi.waitFor(() => expect(s().dots!.seam).not.toBeNull(), { timeout: 20_000 });
  const d = s().dots!, [x, y] = d.points[1]!, r = Math.hypot(x, y), way = [-x / r, -y / r, 0] as Vec3;
  expect(d.points.every((p) => Math.abs(p[2] - 32) < 0.01)).toBe(true);
  dragDot(1, d.part!, [-200 * way[0], -200 * way[1], 37], way, true, true);
  await dotsDone();
  // On the skin, at the height of the pointer: put freely, not on the edge beside it.
  const high = s().dots!.points[1]![2];
  expect(high).toBeGreaterThan(33);
  await cutSeam();
  expect(s()).toMatchObject({ problem: null, busy: null, dots: null, plan: null });
  expect(keys()).toHaveLength(3);
  expect(corners(named('Cap'))).toBe(was[cap]);
  expect(Object.fromEntries(s().now.parts.map((q) => [s().names[q.key], q.number]))).toEqual(look);
  // Nothing is lost between the parts, and they do not go into each other.
  expect(s().now.parts.reduce((n, p) => n + p.volumeMm3, 0) / whole).toBeCloseTo(1, 5);
  // The low half reaches up to the line, which goes by the point that was dragged.
  const step = s().now.cuts.find((c) => 'bend' in c)!;
  const up = Math.max(...(step as { bend: { line: Vec3[] } }).bend.line.map((q) => q[2])), reach = s().now.parts.find((q) => q.key === named('Low'))!.max[2];
  expect(Math.abs(up - high)).toBeLessThan(0.4);
  expect(Math.abs(reach - up)).toBeLessThan(0.15);
  expect(s().past.length).toBe(past + 1);
  // It is the straight cut still: its face is where it was, but near the moved stretch.
  expect(step).toMatchObject({ plane: { point: [0, 0, 32] } });
  const lowPart = s().now.parts.find((q) => q.key === named('Low'))!.shape, level = Array.from({ length: lowPart.positions.length / 3 }, (_, i) => lowPart.positions[3 * i + 2]!).filter((z) => Math.abs(z - 32) < 0.005).length;
  expect(level).toBeGreaterThan(30);
  // The upper part has a dent in its face and lies on it as before. The lower one would stand on a bump: it is laid like the others, and that is said.
  expect([s().lay.down?.[named('Low')], s().lay.down?.[named('Middle')], s().lay.down?.[named('Cap')]]).toEqual([undefined, [0, 0, -1], [0, 0, -1]]);
  expect([s().lay.hand?.[named('Low')], s().lay.hand?.[named('Middle')]]).toEqual([undefined, 'own']);
  expect(made.said.at(-1)).toMatch(/^“Low” cannot lie on the side you chose any more/);
  // No plan comes of it, and each seam can be dragged once more.
  expect(cutPlanOf(s())).toBeNull();
  expect((await allSeamJoints()).filter((j) => !j.not)).toHaveLength(2);
  undoModel();
  await vi.waitFor(() => expect(keys()).toEqual(before));
  for (const k of [low, mid, cap]) expect(corners(k)).toBe(was[k]);
  expect(s().lay.down).toMatchObject({ [low]: [0, 0, 1], [mid]: [0, 0, -1], [cap]: [0, 0, -1] });
}, 300_000);

it('keeps how both parts at the seam were laid by hand', async () => {
  const [one] = await cutBall() as [string], body = keys().find((k) => !s().names[k]?.startsWith('Knob'))!, called = s().names[body]!;
  setPartsDown({ [body]: [0, 1, 0], [named(one)]: [1, 0, 0] });
  useModel.setState((n) => ({ lay: { ...n.lay, tilt: { [named(one)]: 'brace' } } }));
  await openSeam(seamJoints(s()).find((j) => j.name === one)!);
  await vi.waitFor(() => expect(s().dots!.seam).not.toBeNull(), { timeout: 20_000 });
  await drag(2, 4);
  await cutSeam();
  expect(s().problem).toBeNull();
  expect(named(called)).not.toBe(body);
  expect([s().lay.down?.[named(called)], s().lay.down?.[named(one)]]).toEqual([[0, 1, 0], [1, 0, 0]]);
  expect([s().lay.hand?.[named(called)], s().lay.hand?.[named(one)], s().lay.tilt?.[named(one)]]).toEqual(['own', 'own', 'brace']);
}, 300_000);

it('leaves nothing waiting when the model goes to another tab while the points are shown', async () => {
  const [one] = await cutBall() as [string], before = keys(), open = async (): Promise<void> => { await openSeam(seamJoints(s()).find((j) => j.name === one)!); await vi.waitFor(() => expect(s().dots!.seam).not.toBeNull(), { timeout: 20_000 }); }, free = (): void => { expect(keys()).toEqual(before); expect(seamJoints(s()).map((j) => j.not)).toEqual([undefined, undefined, undefined]); };
  await open();
  made.said.length = 0;
  pauseCorrecting();
  free();
  expect(made.said).toEqual([]);
  // A point was moved and is not cut yet: the parts are as they were, and that is said.
  await open();
  await drag(2, 4);
  pauseCorrecting();
  free();
  expect(made.said).toEqual(['The seam was not cut again yet. The parts are as they were.']);
}, 300_000);

it('goes along the edge beside a dragged point, and not where Alt was held or Snap to edges is off', async () => {
  await cutBall(60, false);
  // A flat cut that passes 1 to 2 mm above the groove round the lowest knob on the side: the groove is an edge, the round skin has none.
  const a = made.api as Asked, part = keys()[0]!, plane = { normal: [0, 0, 1] as Vec3, point: [0, 0, 32] as Vec3 };
  useModel.setState({ selected: part, plane, places: (await a.places!(part, plane)) as never, kept: [] });
  await cutModel();
  expect(s().problem).toBeNull();
  const joint = (await allSeamJoints())[0]!, marked = async (free: boolean, on: boolean): Promise<{ line: Float32Array; points: Vec3[]; i: number }> => {
    setSeamSnap(on);
    await openSeam(joint);
    await vi.waitFor(() => expect(s().dots?.seam?.closed).toBe(true), { timeout: 20_000 });
    expect(s().dots!.snap).toBe(on);
    // The point nearest to a knob, dragged to where the groove round that is less than 1.5 mm beside the pointer.
    const d = s().dots!, radius = (p: Vec3): number => Math.hypot(p[0], p[1], p[2] - 30), i = d.points.reduce((b, p, k) => (radius(p) > radius(d.points[b]!) ? k : b), 0), turn = Math.atan2(d.points[i]![1], d.points[i]![0]);
    let aim: [Vec3, Vec3] | null = null;
    for (let deg = 5; deg < 30 && !aim; deg++) for (const z of [33.5, 34.5]) {
      const way = [-Math.cos(turn + (deg * Math.PI) / 180), -Math.sin(turn + (deg * Math.PI) / 180), 0] as Vec3, from = [-200 * way[0], -200 * way[1], z] as Vec3, edge = (await a.edgeDot!(part, from, way)) as Vec3 | null, plain = (await a.seamDot!(part, from, way, false)) as Vec3 | null;
      if (edge && plain && Math.hypot(...edge.map((v, k) => v - plain[k]!)) > 0.6) { aim = [from, way]; break; }
    }
    dragDot(i, d.part!, ...aim!, true, free);
    await dotsDone();
    await vi.waitFor(() => expect((s().dots!.seam!.line.length)).toBeGreaterThan(30));
    const line = s().dots!.seam!.line, points = s().dots!.points;
    return { line, points, i };
  };
  const snapped = await marked(false, true); leaveSeam();
  const free = await marked(true, true); leaveSeam();
  const off = await marked(false, false); leaveSeam();
  setSeamSnap(true);
  const apart = (p: Float32Array, q: Float32Array): number => Math.max(...Array.from({ length: p.length / 3 }, (_, i) => offOf([p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!], q)));
  expect(apart(snapped.line, free.line)).toBeGreaterThan(0.4);
  expect(apart(off.line, free.line)).toBeLessThan(0.05);
  // Along the edge too it goes through the point that was dragged.
  expect(offOf(snapped.points[snapped.i]!, snapped.line)).toBeLessThan(0.05);
  expect(apart(snapped.line, free.line)).toBeLessThan(3);
  // Left off the edge, it goes through the point as it was put.
  expect(offOf(free.points[free.i]!, free.line)).toBeLessThan(0.2);
  // Beside the points that stayed, it is the same line.
  const far = snapped.points.filter((_, k) => Math.min((k - snapped.i + snapped.points.length) % snapped.points.length, (snapped.i - k + snapped.points.length) % snapped.points.length) > 1);
  for (const p of far) expect(offOf(p, snapped.line)).toBeLessThan(0.2);
}, 300_000);
