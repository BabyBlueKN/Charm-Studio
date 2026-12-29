/**
 * Draw around it where an arm that is grown into a post stands in the way, without a screen: the app's own code with its workers, run here,
 * on a post made here. The arm stays whole, and what cannot be cut says what to do first.
 */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadEngine, type Vec3 } from '@charm-studio/mesh';

type Jobs = Record<string, (...args: unknown[]) => unknown>;
type Of = 'pegs' | 'model' | 'pick';
const run = vi.hoisted(() => ({ model: {} as Jobs, pegs: {} as Jobs, pick: {} as Jobs, kept: null as unknown }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run[jobs['make'] ? 'pegs' : jobs['under'] ? 'pick' : 'model'] = jobs; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: (worker: { of: Of }) => new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : async (...args: unknown[]) => structuredClone(await run[worker.of][job]!(...args.map((a) => (typeof a === 'function' ? a : structuredClone(a)))))) }),
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class { of: Of; constructor(url: URL) { this.of = String(url).includes('pegs.worker') ? 'pegs' : String(url).includes('pick.worker') ? 'pick' : 'model'; } terminate(): void { /* nothing runs beside */ } });
await import('./worker');
await import('./pegs.worker');
await import('./pick.worker');
const { modelLibrary, openKeptModel, closeModel, quiet, useModel, dotsDone, goBehind, legsBehind, snapToEdges, chooseAt, undoDots, redoDots } = await import('./model');
const { closeTool, goOn, openTool, useCutTool, canGoOn, holdArea, takeFront } = await import('./cutTool');
const tool = useCutTool.getState, model = useModel.getState;

/** Small, since the cut along a whole edge takes its time: half as large as the post of the browser test. */
const R = 10;
let data: ArrayBuffer;
beforeAll(async () => {
  const { Manifold: M } = await loadEngine(), ball = (z: number) => M.sphere(2.5, 32).translate([0, -11, z]), g = M.union([M.cylinder(50, R, R, 96), M.hull([ball(15), ball(44)])]).refineToLength(1.5).getMesh(), v: string[] = [], f: string[] = [];
  const { vertProperties: p, triVerts: t, numProp: n } = g;
  for (let i = 0; i < t.length; i += 3) {
    const c = [0, 1, 2].map((k) => [0, 1, 2].map((q) => p[n * t[i + k]! + q]!)), mid = [0, 1].map((q) => (c[0]![q]! + c[1]![q]! + c[2]![q]!) / 3);
    for (const [x, y, z] of c) v.push(`v ${x!.toFixed(4)} ${y!.toFixed(4)} ${z!.toFixed(4)} ${Math.hypot(...mid) > R + 0.05 ? '0.95 0.6 0.25' : '0.35 0.55 0.8'}`);
    f.push(`f ${i + 1} ${i + 2} ${i + 3}`);
  }
  data = new TextEncoder().encode([...v, ...f].join('\n')).buffer as ArrayBuffer;
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { run.kept = JSON.parse(JSON.stringify(recipe)); return true; });
}, 60_000);
async function open(recipe: unknown = { version: 1, checked: 1, tallMm: 50, turns: 0, cuts: [], names: {}, pegs: { on: false, gapMm: 0.15 } }): Promise<void> {
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Post' }, fileName: 'post.obj', data, recipe: JSON.parse(JSON.stringify(recipe)) as unknown } as never);
  await openKeptModel('kept');
  await quiet();
  await vi.waitFor(() => expect([model().phase, model().problem, model().rest, model().now.parts.length > 0, model().health?.ready]).toEqual(['open', null, [], true, true]), { timeout: 60_000 });
}
const until = (what: () => boolean) => vi.waitFor(() => { if (!what()) throw new Error(`Not yet: ${JSON.stringify({ step: tool().step, working: tool().working, problem: tool().problem })}`); }, { timeout: 120_000, interval: 20 });
/** Dots at one height round the post, the first two at either side of the arm: where a click from outside meets it. */
async function drawRound(z: number, snap: boolean): Promise<void> {
  openTool('draw');
  if (!snap) snapToEdges(false);
  const { min, max } = model().now.parts[0]!, x = (min[0] + max[0]) / 2, y = max[1] - R;
  for (const deg of [-28, 28, 80, 140, 200, 270]) { const a = (deg * Math.PI) / 180, w: Vec3 = [-Math.sin(a), Math.cos(a), 0]; chooseAt('0', [x - 100 * w[0], y - 100 * w[1], min[2] + z], w); }
  await dotsDone();
  await until(() => model().dots!.points.length === 6 && !!model().dots!.seam?.over);
}
beforeEach(() => { closeTool(); closeModel(); });

it('says that something stands in the way, and goes behind it as one step that can be taken back', async () => {
  await open();
  await drawRound(25, false);
  const over = () => model().dots!.seam?.over ?? [];
  await until(() => over().length === 1);
  expect(over()[0]).toMatchObject({ leg: 0, on: false });
  goBehind(0, true);
  await dotsDone();
  await until(() => over()[0]?.on === true);
  const { line } = model().dots!.seam!, { from, to } = over()[0]!, { max } = model().now.parts[0]!, x = 0.5 * (model().now.parts[0]!.min[0] + max[0]);
  // Shown in the round of the post, not over the arm.
  for (let i = from; i <= to; i++) expect(Math.hypot(line[3 * i]! - x, line[3 * i + 1]! - (max[1] - R))).toBeCloseTo(R, 0);
  undoDots();
  await dotsDone();
  expect(legsBehind(model().dots!.points)).toEqual([]);
  redoDots();
  await dotsDone();
  expect(legsBehind(model().dots!.points)).toEqual([0]);
}, 120_000);

it.each([[false, 25], [true, 35]] as const)('cuts behind the arm, which stays whole (Snap to edges %s, at %s mm)', async (snap, z) => {
  await open();
  await drawRound(z, snap);
  goBehind(0, true);
  await dotsDone();
  goOn();
  await until(() => tool().step === 'check' && (!!tool().area || !!tool().problem));
  expect(tool().problem).toBeNull();
  expect(legsBehind(model().dots!.points)).toHaveLength(1);
  const { text } = tool().area!;
  if (z !== 25) return;
  holdArea(false);
  await until(() => canGoOn(tool(), model()));
  goOn();
  await until(() => tool().step === 'done' || !!tool().problem);
  expect(tool().problem).toBeNull();
  const { parts } = model().now, front = Math.min(...parts.map((p) => p.min[1])), armed = parts.find((p) => p.min[1] < front + 0.1)!, bare = parts.find((p) => p !== armed)!;
  expect(parts).toHaveLength(2);
  expect(bare.min[1] - front).toBeGreaterThan(3);
  // More of the arm is above 25 mm.
  expect(armed.min[2]).toBeCloseTo(12.5, 0);
  // Kept as the cut along the whole edge of a chosen area always is, which is made again as before.
  await quiet();
  expect((run.kept as { cuts: { object?: string }[] }).cuts.map((c) => c.object)).toEqual([text]);
}, 300_000);

it('says to take the part in front off first where one side would be in pieces, with a button that does', async () => {
  await open();
  await drawRound(25, false);
  goBehind(0, true);
  await dotsDone();
  const real = run.model['areaBehind']!;
  run.model['areaBehind'] = async (...args) => { const r = await real(...args) as { front: unknown }; return { ok: false, why: 'pieces', front: r.front }; };
  try {
    goOn();
    await until(() => !!tool().problem);
    expect(tool().problem).toMatchObject({ fix: 'front', text: expect.stringContaining('Take the part in front off first') as string });
    takeFront();
    expect(tool()).toMatchObject({ step: 'check', problem: null });
    expect(model().dots).toBeNull();
    await until(() => canGoOn(tool(), model()));
    // What is colored is the arm, and nothing of the post.
    const { min } = model().now.parts[0]!, { positions: p } = tool().area!.shape!, high = Array.from(p).filter((_, i) => i % 3 === 2);
    expect(Math.min(...high) - min[2]).toBeCloseTo(12.5, 0);
    expect(Math.max(...high) - min[2]).toBeCloseTo(46.5, 0);
  } finally { run.model['areaBehind'] = real; }
}, 120_000);
