/** Undo and Redo with the tool Pose (the reader's two faults of 2026-12-31), and that the graphics card shows a lifted arm as it is made: the app's own code with its worker, run here, on the figure made up for it. The graphics card is the only thing that is not there: what it is told is kept. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import { commands, createProject, makePrimitiveNode, NotNow, packed, triangles, type DocumentStore, type MeshNode } from '@charm-studio/document';
import { loadEngine, type Vec3 } from '@charm-studio/mesh';
import { PLACES, poseFigure } from '../../../../packages/mesh/test/poseFigure';

interface Shown { positions: Float32Array; follow: Float32Array; centre: number[]; skin?: { spots: Float32Array; parts: Float32Array } }
interface Told { softMm: number; leadMm: number; turns: Float32Array; skinTurns?: Float32Array }
type Jobs = Record<string, (...args: unknown[]) => unknown>;
const run = vi.hoisted(() => ({ jobs: {} as Record<string, (...args: unknown[]) => unknown>, slow: null as Promise<void> | null, slowBrush: null as Promise<void> | null, shown: null as Shown | null, told: null as Told | null, said: [] as string[], hit: null as { id: string; point: [number, number, number] } | null }));
vi.mock('../state/sharedModel', () => ({ canPoseWhole: () => false, wholeInEdit: () => null, wholeLeft: () => undefined, wholePosed: async () => undefined, wholeToPose: async () => false }));
vi.mock('comlink', () => ({
  expose: (jobs: Jobs) => { run.jobs = jobs; }, transfer: <T>(v: T) => v,
  // One job after the other, as in a worker; `slow` holds the exact shape back.
  wrap: () => { let last: Promise<unknown> = Promise.resolve(); return new Proxy({}, { get: (_, job: string) => (job === 'then' ? undefined : (...args: unknown[]) => { const mine = last.then(async () => { if (job === 'make' && run.slow) await run.slow; if (job === 'painted' && run.slowBrush) await run.slowBrush; return structuredClone(await run.jobs[job]!(...structuredClone(args))); }); last = mine.catch(() => undefined); return mine; }) }); },
}));
vi.mock('../mechanical/holes', () => ({ finish: () => undefined, stopPlacing: () => undefined, useHoles: create(() => ({ placing: null, draft: null })) }));
vi.mock('../state/modelText', () => ({ finish: () => undefined, stopPlacing: () => undefined, useModelText: create(() => ({ placing: null, draft: null })) }));
vi.mock('../printing/printing', () => ({ slotsOf: () => [] }));
vi.mock('../text/fonts', () => ({ fonts: {} }));
vi.mock('../state/workspace', () => ({ useWorkspace: create(() => ({ artBusy: 0 })) }));
vi.mock('@charm-studio/render', () => ({
  setPosed: (_: unknown, s: Shown | null) => { run.shown = s; },
  turnPosed: (_: unknown, t: Told) => { run.told = t; },
  wearPosed: (_: unknown, skin: NonNullable<Shown['skin']>) => { if (run.shown) run.shown = { ...run.shown, skin }; },
  followPosed: (_: unknown, follow: Float32Array) => { if (run.shown) run.shown = { ...run.shown, follow }; },
}));
vi.mock('../state/app', async () => {
  const { DocumentStore: Store } = await import('@charm-studio/document'), docStore = new Store((await import('@charm-studio/document')).createProject()), useApp = create(() => ({ project: docStore.project, resultsProject: docStore.project, kernelStatus: 'ready', tool: 'select', selection: [] as string[] }));
  docStore.subscribe((p) => useApp.setState({ project: p, resultsProject: p }));
  return { docStore, useApp, staysHere: () => () => true, toast: (t: string) => { run.said.push(t); }, viewportRef: { current: { pick: () => run.hit } } };
});
vi.stubGlobal('Worker', class { terminate(): void { /* nothing runs beside this */ } });
vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0));
await import('./pose.worker');
const { docStore } = await import('../state/app') as unknown as { docStore: DocumentStore };
const { closePose, letGo, nextPose, paintAt, paintDone, posePick, setBrush, startPose, setSoft, straight, takeAlong, turnAbout, usePose, dragTo } = await import('./pose');
const { useTextEdit } = await import('../state/textEdit');
const { wordsSettled } = await import('../state/textEdit');

let figure: ReturnType<typeof poseFigure>;
beforeAll(async () => { figure = poseFigure(await loadEngine(), 2); });

const node = (): MeshNode => Object.values(docStore.project.nodes)[0] as MeshNode, state = usePose.getState;
const idle = () => vi.waitFor(() => expect(state()).toMatchObject({ making: false, finding: false }), { timeout: 20_000, interval: 5 });
/** What the card was told last, and what the worker makes of the figure now: with the design, all three must be the same. */
const onCard = (): number[] => [...run.shown!.follow].map((v) => Math.fround(v));
const inWorker = async (): Promise<string> => ((await run.jobs.make!(state().turn, state().soft, state().turn)) as { positions: string }).positions;
/** The furthest that two shapes are apart, mm. */
const apart = (a: string, b: string): number => {
  const [p, q] = [a, b].map((positions) => triangles({ ...node(), positions }).positions) as [Float32Array, Float32Array];
  let most = 0;
  for (let i = 0; i < p.length; i += 3) most = Math.max(most, Math.hypot(p[i]! - q[i]!, p[i + 1]! - q[i + 1]!, p[i + 2]! - q[i + 2]!));
  return most;
};
let first: string;
async function click(at: Vec3): Promise<void> { run.hit = { id: node().id, point: at }; posePick(run.hit as never, { clientX: 0, clientY: 0 }); await new Promise((ok) => setTimeout(ok, 20)); }
/** The head, turned about its own length. */
async function turnHead(deg: number): Promise<void> { turnAbout(deg); letGo(); await idle(); }
async function stroke(at: Vec3): Promise<void> { setBrush(-1); run.hit = { id: node().id, point: at }; paintAt({ clientX: 0, clientY: 0 }); paintDone(); setBrush(null); await vi.waitFor(() => expect(state().painted).toBe(true), { timeout: 20_000, interval: 5 }); await idle(); }

beforeEach(async () => {
  run.slow = run.slowBrush = null; run.shown = null; run.said = [];
  const p = createProject(), n = { ...makePrimitiveNode('box', 'Figure', '#c08060'), kind: 'mesh' as const, positions: packed(figure.positions), indices: packed(figure.indices) } as unknown as MeshNode;
  p.nodes[n.id] = n; p.rootIds.push(n.id);
  docStore.load(p);
  startPose();
  await click([...PLACES.neck]);
  await click([...PLACES.nose]);
  await vi.waitFor(() => expect(state().step).toBe('move'), { timeout: 20_000 });
  first = node().positions;
});
/** What a test holds back is let go at its end, also when it fails, so that the next one is not held up. */
let freed: (() => void)[] = [];
const hold = (what: 'slow' | 'slowBrush'): (() => void) => { let go!: () => void; run[what] = new Promise((ok) => { go = ok; }); freed.push(go); return go; };
afterEach(async () => { freed.forEach((go) => go()); freed = []; closePose(); await idle(); await new Promise((ok) => setTimeout(ok, 20)); });

it('Undo after a stroke of the brush puts the painting back on the screen and in the worker, and Redo brings it again', async () => {
  await turnHead(60);
  const turned = node().positions, card = onCard();
  await stroke([0, -4, 95]);
  const painted = node().positions, cardPainted = onCard();
  expect(painted).not.toBe(turned);
  expect(cardPainted).not.toEqual(card);

  docStore.undo();
  await vi.waitFor(() => expect(state().painted).toBe(false));
  expect(node().positions).toBe(turned);
  expect(onCard()).toEqual(card);
  expect(await inWorker()).toBe(turned);

  docStore.redo();
  await vi.waitFor(() => expect(state().painted).toBe(true));
  expect(node().positions).toBe(painted);
  expect(onCard()).toEqual(cardPainted);
  expect(await inWorker()).toBe(painted);

  // The next drag after an Undo goes on without the stroke that was undone.
  docStore.undo();
  docStore.undo();
  await vi.waitFor(() => expect(state().painted).toBe(false));
  expect(onCard()).toEqual(card);
  await turnHead(60);
  expect(node().positions).toBe(turned);
  expect(apart(painted, turned)).toBeGreaterThan(0.3);
});

it('an Undo that comes before a stroke is worked in is not overtaken by it', async () => {
  await turnHead(60);
  setBrush(-1);
  run.hit = { id: node().id, point: [0, -4, 95] };
  paintAt({ clientX: 0, clientY: 0 });
  paintDone();
  docStore.undo();
  await new Promise((ok) => setTimeout(ok, 300));
  await idle();
  expect(node().positions).toBe(first);
  expect(state()).toMatchObject({ painted: false, turn: [0, 0, 0] });
});

it('a stroke on the figure as it was found stays when a turn after it is undone', async () => {
  await stroke([0, -4, 95]);
  const card = onCard();
  await turnHead(40);
  docStore.undo();
  await new Promise((ok) => setTimeout(ok, 50));
  expect(node().positions).toBe(first);
  expect(state().painted).toBe(true);
  expect(onCard()).toEqual(card);
});

for (const [name, leave] of [['Done', closePose], ['Another place', nextPose]] as const) it(`Undo while the shape is still made after ${name} is not overtaken, and Redo still works`, async () => {
  await turnHead(30);
  const turned = node().positions;
  let go!: () => void;
  run.slow = new Promise((ok) => { go = ok; });
  turnAbout(60);
  letGo();
  leave();
  docStore.undo();
  go();
  await new Promise((ok) => setTimeout(ok, 300));
  expect(node().positions).toBe(first);
  // The screen shows the design, not the pose that was let go.
  expect(run.shown).toBeNull();
  expect(docStore.canRedo()).toBe(true);
  docStore.redo();
  expect(node().positions).toBe(turned);
});

it('Pose pressed again right after Done lets go of the figure once the shape is in: Undo shows the design', async () => {
  let go!: () => void;
  run.slow = new Promise((ok) => { go = ok; });
  turnAbout(60);
  letGo();
  closePose();
  startPose();
  expect(state()).toMatchObject({ step: 'start', making: true });
  go();
  await idle();
  await vi.waitFor(() => expect(run.shown).toBeNull());
  expect(node().positions).not.toBe(first);
  docStore.undo();
  await new Promise((ok) => setTimeout(ok, 50));
  expect(node().positions).toBe(first);
  expect(run.shown).toBeNull();
});

for (const [name, leave] of [['Done', closePose], ['Another place', nextPose]] as const) it(`a turn by key is kept when ${name} comes before it is let go`, async () => {
  turnAbout(60);
  expect(state().dragging).toBe(true);
  leave();
  await idle();
  const turned = node().positions;
  expect(turned).not.toBe(first);
  await vi.waitFor(() => expect(run.shown).toBeNull());
  docStore.undo();
  expect(node().positions).toBe(first);
  // The same shape as when it is let go first.
  docStore.redo();
  expect(node().positions).toBe(turned);
});

it('a change by somebody else during a turn ends the joint without that turn', async () => {
  await turnHead(30);
  const turned = node().positions;
  docStore.transact('Color', (d) => { d.nodes[node().id]!.color = '#336699'; });
  await vi.waitFor(() => expect(state().step).toBe('start'));
  await click([...PLACES.neck]);
  await click([...PLACES.nose]);
  await vi.waitFor(() => expect(state().step).toBe('move'), { timeout: 20_000 });
  turnAbout(20);
  docStore.undo();
  await idle();
  await new Promise((ok) => setTimeout(ok, 100));
  expect(node().positions).toBe(turned);
  expect(docStore.canRedo()).toBe(true);
});

it('without an Undo the last shape goes into the design after Done, and a file waits for it', async () => {
  let go!: () => void, ready = false;
  run.slow = new Promise((ok) => { go = ok; });
  turnAbout(60);
  // Not even let go yet, as after an arrow key.
  const file = wordsSettled().then(() => { ready = true; return node().positions; });
  closePose();
  await new Promise((ok) => setTimeout(ok, 100));
  expect(state()).toMatchObject({ step: null, making: true });
  expect(ready).toBe(false);
  go();
  expect(await file).not.toBe(first);
  expect(state().making).toBe(false);
});

for (const [name, change] of [['resizing', () => commands.resize(docStore, node().id, [2, 2, 2])], ['locking', () => commands.setLocked(docStore, [node().id], true)]] as const) it(`${name} the figure while its pose is still made is refused, says so, and works a moment later: the pose is kept`, async () => {
  const go = hold('slow');
  turnAbout(45);
  closePose();
  expect(change).toThrow(NotNow);
  expect(run.said.join()).toContain('still being finished');
  expect(node().positions).toBe(first);
  // What does not touch the shape goes through, and does not end it.
  commands.rename(docStore, node().id, 'Mia');
  go();
  await idle();
  const turned = node().positions;
  expect(turned).not.toBe(first);
  expect(node().name).toBe('Mia');
  change();
  docStore.undo();
  expect(node()).toMatchObject({ positions: turned, locked: false });
});

for (const [name, leave] of [['Done', closePose], ['Another place', nextPose], ['a file', null]] as const) it(`the last stroke of the brush is in the design when ${name} comes before it is worked in`, async () => {
  await turnHead(60);
  const turned = node().positions;
  await stroke([0, -4, 95]);
  const painted = node().positions;
  docStore.undo();
  await idle();
  await new Promise((ok) => setTimeout(ok, 50));
  expect(node().positions).toBe(turned);

  const go = hold('slowBrush');
  let ready = false;
  setBrush(-1);
  run.hit = { id: node().id, point: [0, -4, 95] };
  paintAt({ clientX: 0, clientY: 0 });
  if (leave !== nextPose) paintDone();
  leave?.();
  const file = wordsSettled().then(() => { ready = true; return node().positions; });
  await new Promise((ok) => setTimeout(ok, 100));
  expect(ready).toBe(false);
  go();
  expect(await file).toBe(painted);
  if (leave) await vi.waitFor(() => expect(run.shown).toBeNull());
  docStore.undo();
  expect(node().positions).toBe(turned);
});

it('straight again with something painted, and then all of it undone: nothing is painted any more', async () => {
  await turnHead(45);
  const turned = node().positions;
  await stroke([0, -4, 95]);
  const painted = node().positions;
  straight();
  await idle();
  expect(node().positions).toBe(first);
  expect(state().painted).toBe(true);
  for (let i = 0; i < 3; i++) docStore.undo();
  await vi.waitFor(() => expect(state().painted).toBe(false));
  expect(node().positions).toBe(first);
  // And back again: the same points, but painted.
  for (let i = 0; i < 3; i++) docStore.redo();
  await vi.waitFor(() => expect(state().painted).toBe(true));
  for (let i = 0; i < 3; i++) docStore.undo();
  await vi.waitFor(() => expect(state().painted).toBe(false));
  await turnHead(45);
  expect(node().positions).toBe(turned);
  expect(painted).not.toBe(turned);
});

it('a loose piece that stands beside the head stays and is named; one press takes it along, and Undo takes that back', async () => {
  closePose();
  await idle();
  const g = (await loadEngine()).Manifold.cylinder(90, 1, 1, 24).refineToLength(6).translate([0, 27, 0]).getMesh(), n = figure.positions.length / 3, last = 3 * (n + g.vertProperties.length / 3) - 3;
  const p = createProject(), both = { ...makePrimitiveNode('box', 'Figure', '#c08060'), kind: 'mesh' as const, positions: packed(Float32Array.from([...figure.positions, ...g.vertProperties])), indices: packed(Uint32Array.from([...figure.indices, ...[...g.triVerts].map((v) => v + n)])) } as unknown as MeshNode;
  p.nodes[both.id] = both; p.rootIds.push(both.id);
  docStore.load(p);
  startPose();
  await click([...PLACES.neck]);
  await click([...PLACES.nose]);
  await vi.waitFor(() => expect(state().step).toBe('move'), { timeout: 20_000 });
  const at = (): number[] => [...triangles(node()).positions.slice(last, last + 3)], was = at();
  expect(state().left).toEqual({ count: 1, hex: null });
  await turnHead(20);
  expect(at()).toEqual(was);
  takeAlong();
  await vi.waitFor(() => expect(state().painted).toBe(true));
  await idle();
  expect(state().left).toBeNull();
  expect(Math.hypot(...at().map((c, d) => c - was[d]!))).toBeGreaterThan(5);
  docStore.undo();
  await vi.waitFor(() => expect(state().painted).toBe(false));
  expect(at()).toEqual(was);
  // Painted as staying it is left alone: the line is gone, and nothing takes it along.
  await stroke([0, 27, 60]);
  expect(state().left).toBeNull();
  const done = () => vi.waitFor(() => expect(useTextEdit.getState().shaping).toBe(false), { timeout: 20_000, interval: 5 });
  await done();
  takeAlong();
  await done();
  expect(at()).toEqual(was);
  docStore.undo();
  await done();
  if (!state().left) docStore.undo();
  await vi.waitFor(() => expect(state().left).toEqual({ count: 1, hex: null }));
  // A stroke somewhere else does not hide that it stays.
  expect(state().left).toEqual({ count: 1, hex: null });
  await stroke([0, -4, 95]);
  expect(state().left).toEqual({ count: 1, hex: null });
});

/** Where the card draws each point: the sums of packages/render/src/posedPart.ts, one by one. */
function drawn(): Float32Array {
  const { positions: p, follow: f, centre: c, skin } = run.shown!, { softMm, leadMm, turns, skinTurns: by } = run.told!, out = Float32Array.from(p);
  for (let i = 0; i < p.length / 3; i++) {
    const u = Math.min(softMm, f[3 * i]!) * (1 - f[3 * i + 1]!) + f[3 * i + 2]! * softMm * f[3 * i + 1]!, spot = skin!.spots[i]!;
    if (u <= leadMm) continue;
    if (spot < 0 || u >= softMm) {
      const g = Math.min(32, (32 * u) / softMm), k = Math.min(31, Math.floor(g)), q = [0, 1, 2, 3].map((d) => turns[4 * k + d]! * (1 - g + k) + turns[4 * k + 4 + d]! * (g - k)), l = Math.hypot(...q), [x, y, z, w] = q.map((v) => v / l) as [number, number, number, number];
      const v = [0, 1, 2].map((d) => p[3 * i + d]! - c[d]!) as Vec3, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])] as Vec3;
      out.set([c[0]! + v[0] + w * t[0] + y * t[2] - z * t[1], c[1]! + v[1] + w * t[1] + z * t[0] - x * t[2], c[2]! + v[2] + w * t[2] + x * t[1] - y * t[0]], 3 * i);
    } else for (let k = 0; k < 5; k++) for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) out[3 * i + row]! += by![9 * k + 3 * col + row]! * skin!.parts[15 * spot + 3 * k + col]!;
  }
  return out;
}
it('a lifted arm is on the screen as it is made: as it comes, softer, stiffer, with a part of it told to stay, and after Undo', async () => {
  nextPose();
  await vi.waitFor(() => expect(run.shown).toBeNull());
  await click(PLACES.shoulder);
  await click(PLACES.hand);
  await vi.waitFor(() => expect(state().step).toBe('move'), { timeout: 20_000, interval: 5 });
  const rest = triangles({ ...node(), positions: first }).positions, spot = new Map<string, number>();
  for (let v = 0; v < rest.length / 3; v++) spot.set([rest[3 * v], rest[3 * v + 1], rest[3 * v + 2]].join(), v);
  const same = async (what: string): Promise<void> => {
    await vi.waitFor(async () => {
      const made = triangles({ ...node(), positions: node().positions }).positions, seen = drawn(), was = run.shown!.positions;
      let most = 0, moved = 0;
      for (let i = 0; i < seen.length; i += 3) { const v = spot.get([was[i], was[i + 1], was[i + 2]].join())!; most = Math.max(most, Math.hypot(seen[i]! - made[3 * v]!, seen[i + 1]! - made[3 * v + 1]!, seen[i + 2]! - made[3 * v + 2]!)); moved = Math.max(moved, Math.hypot(seen[i]! - was[i]!, seen[i + 1]! - was[i + 1]!, seen[i + 2]! - was[i + 2]!)); }
      expect(moved, what).toBeGreaterThan(10);
      expect(most, what).toBeLessThan(0.01);
    }, { timeout: 20_000, interval: 50 });
  };
  dragTo([42, -4, 62]); letGo(); await idle();
  await same('as it comes');
  setSoft(1); letGo(); await idle();
  await same('softer');
  const softer = Math.hypot(...state().turn);
  setSoft(0); letGo(); await idle();
  await same('stiffer');
  // Stiff, the arm gets a notch sooner, so it goes back a little, and the panel says so.
  expect(Math.hypot(...state().turn)).toBeLessThan(softer - 0.1);
  expect(state().stopped).toBe('fold');
  await stroke([20.8, -3.7, 46]);
  await same('a part of it stays');
  docStore.undo(); docStore.undo(); await idle();
  await same('after Undo');
}, 60_000);

it('a slider pulled to its end and back in one go gives the pose from before, also when the skin comes later', async () => {
  await click(PLACES.shoulder);
  await click(PLACES.hand);
  await vi.waitFor(() => expect(state().step).toBe('move'), { timeout: 20_000 });
  const { aboutNow, placesNow } = await import('./pose'), lift = (): number => { const t = state().turn; return Math.hypot(...t); }, at = placesNow()!, reach = at.end.map((v, d) => v - at.hinge[d]!), long = Math.hypot(...reach);
  // Out to the side, a good way up.
  dragTo([at.hinge[0]! + Math.sign(reach[0]!) * long, at.hinge[1]! + reach[1]!, at.hinge[2]! - 0.3 * long]);
  letGo(); await idle();
  const before = state().turn, high = lift(), own = aboutNow();
  expect(high).toBeGreaterThan(0.6);
  for (const end of [120, -120]) {
    for (const deg of [0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25].map((k) => k * end)) turnAbout(deg);
    turnAbout(own);
    const flat = state().turn;
    letGo(); await idle();
    expect(state().turn.every((v, d) => Math.abs(v - flat[d]!) < 1e-6), `${end}: ${state().turn} instead of ${flat}, ${state().stopped}, first ${before}`).toBe(true);
    expect(lift()).toBeGreaterThan(high - 0.03);
  }
  // Softness: down to nothing, with the skin that belongs to it, and up again without letting go.
  const held = state().turn;
  setSoft(0);
  await new Promise((ok) => setTimeout(ok, 1500));
  setSoft(1);
  letGo(); await idle();
  expect(state().turn.every((v, d) => Math.abs(v - held[d]!) < 0.02), `${state().turn} instead of ${held}, first ${before}`).toBe(true);
}, 60_000);
