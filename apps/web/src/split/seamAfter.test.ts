/** What was chosen before a seam is moved, and what is done after it: a cut that was stopped, a lock, print settings, and a piece that comes loose. The app's own code and the model worker's, run here. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import type { ModelPart } from './model';
import { ballObj } from './testBall';

const made = vi.hoisted(() => ({ api: null as unknown, beside: null as unknown, joined: [] as string[], said: [] as string[], wrap: {} as Record<string, (real: (...a: unknown[]) => unknown, a: unknown[]) => unknown> }));
vi.mock('../printing/printing', () => ({ usePrinting: Object.assign(() => null, { getState: () => ({}), subscribe: () => undefined }) }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
// The worker for the parts beside runs here as well; it gets copies, as it does in a browser.
vi.mock('comlink', () => ({ expose: (a: object) => { made['make' in a ? 'beside' : 'api'] = a; }, wrap: () => new Proxy({}, { get: (_, job: string) => async (...a: unknown[]) => { made.joined.push(job); return structuredClone(await (made.beside as Record<string, (...a: unknown[]) => unknown>)[job]!(...structuredClone(a))); } }), transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
await import('./pegs.worker');
Object.assign(splitterDefaults.even, { overMm: 5, mostMm: 5 });
const { cutModel, cutPlan, cutPlanOf, cutRest, dotsDone, dragDot, lockPart, planParts, redoModel, resizeModel, setPlanItem, stopSplitting, undoModel, unlockParts, useModel, workerForTest } = await import('./model');
const { allSeamJoints, cutSeam, leaveSeam, openSeam, seamJoints } = await import('./seamDrag');
const { splitSubject } = await import('./inkChoice');
const { changeOwn, ownOf } = await import('../printing/ownPrint');

type Asked = Record<string, (...a: unknown[]) => unknown>;
beforeEach(() => { made.wrap = {}; made.said = []; made.joined = []; vi.stubGlobal('Worker', class { terminate(): void { /* it does not run apart */ } }); vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined }); });
afterEach(() => { vi.unstubAllGlobals(); });
const s = useModel.getState, keys = (): string[] => s().now.parts.map((p) => p.key), named = (name: string): string => keys().find((q) => s().names[q] === name)!;
async function openBall(): Promise<Asked> {
  const real = made.api as Asked, info = (await real.open!('ball.obj', ballObj(1, 24))) as { size: number[] };
  const desk = Object.fromEntries(Object.keys(real).filter((name) => name !== 'handInput').map((name) => [name, async (...a: unknown[]) => (made.wrap[name] ? made.wrap[name](real[name]!, a) : real[name]!(...a))]));
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, plan: null, problem: null, health: null, rough: null, tallMm: 60, turns: 0, info: info as never, now: { parts: [], cuts: [] }, past: [], future: [], rest: [], hidden: [], names: {}, locks: {} });
  workerForTest(desk as never);
  await resizeModel(info.size[2]!, 0);
  await vi.waitFor(() => expect(s().rough).not.toBeNull(), { timeout: 20_000 });
  return real;
}
/** A plan of three knobs, stopped after so many. */
async function cutKnobs(stopAfter = Infinity): Promise<string[]> {
  const real = await openBall();
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  const { parts } = (await real.planLook!(s().plan!.part, s().plan!.items.map((i) => (i.kind === 'plane' ? '' : i.object)))) as { parts: ({ at: number[] } | null)[] }, taken: number[] = [];
  parts.forEach((p, k) => { if (p && taken.length < 3 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > 25)) taken.push(k); });
  expect(taken).toHaveLength(3);
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: `Knob ${k + 1}`, on: taken.includes(k) }));
  const off = useModel.subscribe((n) => { if (n.splitting === 'on' && Object.keys(n.cutSoFar?.ready ?? {}).length >= stopAfter) stopSplitting(); });
  await cutPlan();
  off();
  expect(s()).toMatchObject({ busy: null, problem: null });
  return taken.map((k) => `Knob ${k + 1}`);
}
/** Moves one point of the seam by so many mm, away from the middle of its line, and cuts. */
async function moveSeam(name: string, mm = 2): Promise<void> {
  await openSeam(seamJoints(s()).find((j) => j.name === name)!);
  expect(s().problem).toBeNull();
  await vi.waitFor(() => expect(s().dots!.seam).not.toBeNull(), { timeout: 20_000 });
  const d = s().dots!, p = d.points[2]!, mid = d.points.reduce((a, q) => a.map((v, k) => v + q[k]! / d.points.length) as Vec3, [0, 0, 0] as Vec3), out = p.map((v, k) => v - mid[k]!) as Vec3, long = Math.hypot(...out), to = p.map((v, k) => v + (mm * out[k]!) / long) as Vec3, r = Math.hypot(...to);
  dragDot(2, d.part!, to.map((v) => (v * 200) / r) as Vec3, to.map((v) => -v / r) as Vec3, true);
  await dotsDone();
  await cutSeam();
}

it('a cut that was stopped stays stopped when a seam is moved, and once it goes on the model from before the first cut is still known', async () => {
  const names = await cutKnobs(2), cut = cutPlanOf(s())!, whole = cut.before, done = names.filter((n) => named(n));
  expect([done.length, cut.open?.map((o) => o.why)]).toEqual([2, ['stopped']]);
  await moveSeam(done[0]!);
  // Only that joint is cut again: what was stopped waits for Continue.
  expect(s()).toMatchObject({ busy: null, problem: null, plan: null });
  expect(keys()).toHaveLength(3);
  expect(cutPlanOf(s())!.open).toEqual(cut.open);
  await cutRest();
  expect(s()).toMatchObject({ busy: null, problem: null, plan: null });
  expect(keys()).toHaveLength(4);
  const rest = cutPlanOf(s())!;
  expect(rest.before).toBe(whole);
  expect(rest.before.parts.map((p) => p.key)).toContain(rest.plan.part);
  // What was cut again before is still cut again: that is told to the next one.
  expect(rest.again).toBe(true);
  const others = names.filter((n) => n !== names[2]).map(named);
  await moveSeam(names[2]!);
  expect(s()).toMatchObject({ busy: null, problem: null, plan: null });
  expect(keys()).toEqual(expect.arrayContaining(others));
  expect(keys()).toHaveLength(4);
}, 300_000);

it('a part that is unlocked has a seam that can be moved, also after another seam was moved while it was locked, and its print settings go with it', async () => {
  const [one, two] = await cutKnobs() as [string, string, string];
  await lockPart(named(one), true);
  expect(s()).toMatchObject({ busy: null, problem: null });
  expect(seamJoints(s()).find((j) => j.name === one)!.not).toContain('locked');
  // How a part is printed, chosen for it alone.
  const subject = splitSubject(s().id), own = (): Record<string, unknown> => ownOf(subject).parts, was = named(two);
  changeOwn(subject, was, 'wall_loops', '4');
  await moveSeam(two);
  expect(s()).toMatchObject({ busy: null, problem: null });
  const now = named(two);
  expect(now).not.toBe(was);
  // The lock is one of the part, and not of the plan that is kept.
  expect(cutPlanOf(s())!.plan.items.filter((i) => i.locked)).toEqual([]);
  expect(own()[now]).toEqual({ wall_loops: '4' });
  // What is changed since goes back with Undo, and forth with Redo.
  changeOwn(subject, now, 'wall_loops', '5');
  undoModel();
  await vi.waitFor(() => expect(named(two)).toBe(was));
  expect(own()[was]).toEqual({ wall_loops: '5' });
  changeOwn(subject, was, 'wall_loops', null);
  redoModel();
  await vi.waitFor(() => expect(named(two)).toBe(now));
  expect(own()[now]).toBeUndefined();

  unlockParts([named(one)]);
  expect(seamJoints(s()).find((j) => j.name === one)!.not).toBeUndefined();
  await moveSeam(one);
  expect(s()).toMatchObject({ busy: null, problem: null });
  expect(made.said.at(-1)).toBe(`The seam of “${one}” is moved. Undo brings both parts back.`);
}, 300_000);

it('a large piece that comes loose when the seam of a cut by hand is moved has a name, and is told', async () => {
  const real = await openBall(), part = keys()[0]!;
  // A plane that takes the tips off two knobs: the larger one is cut, the other stays on.
  let best: { plane: { normal: Vec3; point: Vec3 }; places: { id: number; areaMm2: number }[] } | null = null;
  for (let turn = 0; turn < 360; turn += 5) for (let tilt = -60; tilt <= 60; tilt += 10) {
    const [a, b] = [turn, tilt].map((v) => (v * Math.PI) / 180) as [number, number], normal = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)] as Vec3, plane = { normal, point: [31 * normal[0], 31 * normal[1], 31 * normal[2] + 30] as Vec3 };
    const places = (await real.places!(part, plane)) as { id: number; areaMm2: number }[], least = (l: typeof places): number => l[1]?.areaMm2 ?? 0;
    if (places.length === 2 && (!best || least(places) > least(best.places))) best = { plane, places };
  }
  expect(best!.places[1]!.areaMm2).toBeGreaterThan(20);
  useModel.setState({ selected: part, plane: best!.plane, places: best!.places as never, kept: [best!.places[1]!.id] });
  await cutModel();
  expect(s()).toMatchObject({ problem: null, busy: null });
  expect(keys()).toHaveLength(2);
  const [joint] = await allSeamJoints(), [tip, body] = [...s().now.parts].sort((a, b) => a.volumeMm3 - b.volumeMm3).map((p) => p.key) as [string, string];
  useModel.setState({ names: { [tip]: 'Tip', [body]: 'Ball' } });
  // This time the cut goes through both.
  made.wrap.cut = (cut, [key, plane, , fix, line]) => cut(key, plane, null, fix, line);
  const least = splitterDefaults.strayPiece.leastMm3;
  Object.assign(splitterDefaults.strayPiece, { leastMm3: 5 });
  try {
    await openSeam(joint!);
    await vi.waitFor(() => expect(s().dots!.seam).not.toBeNull(), { timeout: 20_000 });
    const d = s().dots!, n = best!.plane.normal, p = d.points[1]!, mid = d.points.reduce((a, q) => a.map((v, k) => v + q[k]! / d.points.length) as Vec3, [0, 0, 0] as Vec3), out = p.map((v, k) => v - mid[k]!), long = Math.hypot(...out), way = out.map((v) => -v / long) as Vec3;
    dragDot(1, d.part!, p.map((v, k) => v - 100 * way[k]! - 1.5 * n[k]!) as Vec3, way, true, true);
    await dotsDone();
    await cutSeam();
  } finally { Object.assign(splitterDefaults.strayPiece, { leastMm3: least }); }
  expect(s()).toMatchObject({ problem: null, busy: null, plan: null });
  expect(keys().map((k) => s().names[k]).sort()).toEqual(['Ball', 'Loose piece', 'Tip']);
  expect(new Set(s().now.parts.map((p) => p.number)).size).toBe(3);
  expect(made.said.some((t) => t.includes('it is named “Loose piece”'))).toBe(true);
}, 300_000);

/** Cuts the ball by a plane that takes the tip off one knob and, of all there are, hardly touches a second one, or cuts it by about so many mm2. */
async function cutTips(real: Asked, aboutMm2 = 0): Promise<{ normal: Vec3; small: ModelPart }> {
  const part = keys()[0]!;
  type Places = { id: number; areaMm2: number }[];
  let best: { plane: { normal: Vec3; point: Vec3 }; places: Places } | null = null;
  const off = (l: Places): number => Math.abs(Math.min(...l.map((q) => q.areaMm2)) - aboutMm2);
  for (let turn = 0; turn < 360; turn += 5) for (let tilt = -60; tilt <= 60; tilt += 5) {
    const [a, b] = [turn, tilt].map((v) => (v * Math.PI) / 180) as [number, number], normal = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)] as Vec3, plane = { normal, point: [31 * normal[0], 31 * normal[1], 31 * normal[2] + 30] as Vec3 };
    const places = (await real.places!(part, plane)) as Places;
    if (places.length === 2 && Math.max(...places.map((q) => q.areaMm2)) > 60 && (!best || off(places) < off(best.places))) best = { plane, places };
  }
  useModel.setState({ selected: part, plane: best!.plane, places: best!.places as never, kept: [] });
  await cutModel();
  expect(s().now.parts).toHaveLength(3);
  return { normal: best!.plane.normal, small: [...s().now.parts].sort((a, b) => a.volumeMm3 - b.volumeMm3)[0]! };
}
/** Moves some points of the seam between the two others down along the cut's way, and cuts. */
async function moveTip(small: string, n: Vec3, mm: number, which: (i: number) => boolean): Promise<void> {
  await openSeam((await allSeamJoints()).find((j) => !j.hand!.two.includes(small))!);
  await vi.waitFor(() => expect(s().dots!.seam).not.toBeNull(), { timeout: 20_000 });
  for (let i = 0; i < s().dots!.points.length; i++) {
    if (!which(i)) continue;
    const d = s().dots!, p = d.points[i]!, mid = d.points.reduce((a, q) => a.map((v, k) => v + q[k]! / d.points.length) as Vec3, [0, 0, 0] as Vec3), out = p.map((v, k) => v - mid[k]!), long = Math.hypot(...out), way = out.map((v) => -v / long) as Vec3;
    dragDot(i, d.part!, p.map((v, k) => v - 100 * way[k]! - mm * n[k]!) as Vec3, way, true, true);
  }
  await dotsDone();
  await cutSeam();
  expect(s()).toMatchObject({ problem: null, busy: null, plan: null });
}
it('a crumb that the cut took off as well is joined again with both parts, but not one that was named', async () => {
  const real = await openBall(), whole = s().now.parts[0]!.volumeMm3, asked: unknown[][] = [];
  made.wrap.rejoin = (rejoin, a) => { asked.push(a[2] as unknown[]); return rejoin(...a); };
  const { normal, small } = await cutTips(real);
  expect(small.volumeMm3).toBeLessThan(splitterDefaults.seamDrag.crumbMm3);
  const move = (): Promise<void> => moveTip(small.key, normal, 1.5, (i) => i === 1);
  await move();
  // Nothing is held back from the joining, and nothing of the figure is lost: the two sides lie against each other.
  expect(asked).toEqual([[]]);
  expect(s().now.parts.reduce((n, p) => n + p.volumeMm3, 0) / whole).toBeCloseTo(1, 6);
  undoModel();
  await vi.waitFor(() => expect(keys()).toContain(small.key));
  useModel.setState({ names: { [small.key]: 'Button' } });
  await move();
  expect(asked[1]).toHaveLength(1);
  expect(named('Button')).toBe(small.key);
  expect(s().now.parts.find((p) => p.key === small.key)!.volumeMm3).toBe(small.volumeMm3);
}, 300_000);

it('works out what a seam is joined to while its points are shown, once, and cuts the same as without', async () => {
  const [one] = await cutKnobs(), before = keys(), shapes = (): string[] => s().now.parts.map((p) => `${p.key} ${p.volumeMm3} ${p.shape.positions.join().length}`), asked: unknown[] = [];
  await moveSeam(one!);
  expect(s()).toMatchObject({ problem: null, busy: null, plan: null });
  expect(made.joined.filter((j) => j === 'rejoined')).toHaveLength(1);
  const with_ = shapes();
  undoModel();
  await vi.waitFor(() => expect(keys()).toEqual(before));
  // Not begun before: worked out when it is cut.
  made.wrap.rejoinAhead = (_, a) => { asked.push(a); return null; };
  await moveSeam(one!);
  expect(asked).toHaveLength(1);
  expect(made.joined.filter((j) => j === 'rejoined')).toHaveLength(1);
  expect(shapes()).toEqual(with_);
}, 300_000);

it('says at once that a seam cannot be moved, and what to do, instead of after the cut', async () => {
  const [one] = await cutKnobs(), before = keys(), cuts = s().now.cuts, joint = seamJoints(s()).find((j) => j.name === one)!, asked: string[] = [];
  made.wrap.rejoin = (rejoin, a) => { asked.push('rejoin'); return rejoin(...a); };
  made.wrap.rejoinAhead = () => 'unsound';
  await openSeam(joint);
  await vi.waitFor(() => expect(s().problem).not.toBeNull());
  expect(s()).toMatchObject({ dots: null, plan: null, busy: null, problem: 'This seam cannot be moved by itself. Choose “Go over the parts” and change its line there: the other parts are cut again with it.' });
  expect([keys(), s().now.cuts, asked]).toEqual([before, cuts, []]);
  expect(cutPlanOf(s())!.draft).toBeUndefined();
  // Another one beside it can be cut again with it: then it is not refused.
  useModel.setState({ problem: null });
  made.wrap.rejoinAhead = () => 'loose';
  made.wrap.links = async (links, a) => { const l = (await links(...a)) as { between: [string, string] }[]; return [...l, { ...l[0]!, between: [joint.part, keys().find((k) => k !== joint.part && s().names[k] !== undefined)!] }]; };
  await openSeam(joint);
  await vi.waitFor(() => expect(s().dots!.seam).not.toBeNull(), { timeout: 20_000 });
  expect(s().problem).toBeNull();
  leaveSeam();
  expect(s()).toMatchObject({ dots: null, plan: null });
}, 300_000);
it('a small part that the cut took off as well stays when the seam beside it is moved, and a crumb that does not come off again is told', async () => {
  const real = await openBall(), { normal, small } = await cutTips(real, 60);
  // Small, but a part that can be printed.
  expect(small.volumeMm3).toBeGreaterThan(1);
  expect(small.volumeMm3).toBeLessThan(splitterDefaults.strayPiece.leastMm3);
  // All points moved: the new cut goes along the line and does not reach the small part.
  await moveTip(small.key, normal, 1, () => true);
  expect(s().now.parts).toHaveLength(3);
  expect(s().now.parts.find((p) => p.key === small.key)!.volumeMm3).toBe(small.volumeMm3);
  expect(made.said.join()).not.toContain('crumb');
  const other = await openBall(), crumb = await cutTips(other);
  await moveTip(crumb.small.key, crumb.normal, 1, () => true);
  expect(s().now.parts).toHaveLength(2);
  expect(made.said.at(-1)).toContain('A crumb too small to print is joined to the part beside it.');
}, 300_000);
