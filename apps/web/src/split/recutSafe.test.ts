/** Cutting again is all or nothing: what is shown, what is stored and what is saved as files are the same parts, whatever goes wrong. The app's own code and the model worker's. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { partTints } from './apart';
import { ballObj } from './testBall';
import type { ModelWorkerApi, PartData } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown, desk: null as unknown, said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => made.desk }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
// The skin of the ball is as rough as sand. These tests are about cutting again, so all of it is made smooth, however far that moves it; what may stay rough has tests of its own (evenOut).
Object.assign(splitterDefaults.even, { overMm: 5, mostMm: 5 });
/** Leaving a model waits until its last change is kept, for a while. Here that has passed, and the question that comes then is answered with yes. */
const { keepWaitMs } = splitterDefaults;
const noLongerWaits = (): void => { Object.assign(splitterDefaults, { keepWaitMs: 0 }); vi.stubGlobal('confirm', () => true); };
afterEach(() => { Object.assign(splitterDefaults, { keepWaitMs }); });
const { chooseJoints, closeModel, cutPlan, cutPlanOf, dropPlan, editPlanItem, finishedBox, fixPlan, jointKey, lockAsked, lockPart, unlockParts, lockPlanItem, modelLibrary, openModelFile, partsOf, pauseCorrecting, planFixed, planParts, recutPlan, redoModel, renamePart, reopenPlan, resizeModel, setPlanItem, stepPlan, undoModel, useModel, whileGoingOver, setPlane, showOnPlate, startDots, toRecut, workerForTest, holdsBeforeCut, openKeptModel, partNamed, shownObjects, stopSplitting } = await import('./model');
const { inOneColour } = await import('./partColour');
const { cleanAsk, readRecipe, seamsOf } = await import('./recipe');

type Job = (...a: unknown[]) => unknown;
type Asked = Record<string, Job>;
const s = useModel.getState, real = made.api as Asked, api = made.api as ModelWorkerApi;
/** What takes the place of a job of the worker, given the job itself. */
let instead: Record<string, (own: Job, ...a: unknown[]) => unknown> = {}, calls: string[] = [];
const stored: { cuts: { part: string }[]; names: Record<string, string> }[] = [];
beforeEach(() => {
  instead = {};
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
  vi.spyOn(modelLibrary, 'keep').mockImplementation(async (_, recipe) => { stored.push(JSON.parse(JSON.stringify(recipe)) as never); return true; });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const at = (name: string): number => s().plan!.items.findIndex((i) => i.name === name), id = (name: string): string => s().plan!.items[at(name)]!.id;
const at0 = (items: readonly { name: string }[], name: string): number => items.findIndex((i) => i.name === name);
/** The ball with three of its knobs cut off. */
const jobs = (): Asked => Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => { calls.push(name); return instead[name] ? instead[name](real[name]!, ...a) : real[name]!(...a); }]));
async function cutBall(): Promise<string[]> {
  workerForTest(jobs() as never);
  const info = (await real.open!('ball.obj', ballObj())) as { size: number[] };
  useModel.setState({ id: 'ball', phase: 'open', inView: true, busy: null, finding: null, plan: null, problem: null, health: null, rough: null, tallMm: 60, turns: 0, info: info as never, now: { parts: [], cuts: [] }, past: [], future: [], rest: [], hidden: [], names: {}, selected: null });
  await resizeModel(info.size[2]!, 0);
  return cutKnobs();
}
async function cutKnobs(): Promise<string[]> {
  await vi.waitFor(() => expect(s().rough).not.toBeNull(), { timeout: 20_000 });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  const { parts } = await api.planLook(s().plan!.part, s().plan!.items.map((i) => (i.kind === 'plane' ? '' : i.object))), taken: number[] = [];
  parts.forEach((p, k) => { if (p && taken.length < 4 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > 25)) taken.push(k); });
  // One of each knob: three are cut off, the fourth is one that can be asked for later.
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: k === taken[3] ? 'Fourth' : `Knob ${k + 1}`, on: taken.slice(0, 3).includes(k) }));
  await cutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null });
  return taken.slice(0, 3).map((k) => `Knob ${k + 1}`);
}
/** Each part as it is drawn, skin and cut faces, and as its file has it: its triangles corner by corner, in any order. */
type Shape = PartData['picture'];
const corners = (positions: Float32Array, indices: Uint32Array): string[] => Array.from({ length: indices.length / 3 }, (_, t) => [0, 1, 2].map((k) => positions.subarray(3 * indices[3 * t + k]!, 3 * indices[3 * t + k]! + 3).join()).join(' '));
const drawn = (shape: Shape): string => [...corners(shape.positions, shape.indices), ...corners(shape.cut.positions, shape.cut.indices)].sort().join('\n');
async function inFile(key: string): Promise<string> {
  const { bytes } = await api.save([{ key, name: 'one' } as never], 'one', false), view = new DataView(bytes.buffer, bytes.byteOffset), out: string[] = [];
  for (let t = 0; t < view.getUint32(80, true); t++) out.push([0, 1, 2].map((k) => Float32Array.from([0, 1, 2], (c) => view.getFloat32(84 + 50 * t + 12 + 12 * k + 4 * c, true)).join()).join(' '));
  return out.sort().join('\n');
}
const looks = (): string[] => s().now.parts.map((p) => `${p.key} ${drawn(p.shape)}`);
/** Shown, stored and saved: the same. */
async function agrees(): Promise<void> {
  // Each part has a colour of its own, also one that was cut again beside others.
  expect(new Set(partTints(s().now.parts).values()).size).toBe(s().now.parts.length);
  for (const p of s().now.parts) expect((await inFile(p.key)) === drawn(p.shape), `the file of ${p.key} is what is shown`).toBe(true);
  await vi.waitFor(() => expect(s().keeping).toBe(false));
  expect(stored.at(-1)!.cuts.map((c) => JSON.stringify(c))).toEqual(s().now.cuts.map((c) => JSON.stringify(c)));
}
const wider = async (name: string, mm = 1): Promise<void> => { expect(await fixPlan({ kind: 'edge', part: at(name), mm })).toBeTruthy(); };

describe('cutting again', () => {
  it('when the model goes to another tab the cut parts are there, and the corrections wait', async () => {
    const [first] = await cutBall(), was = looks();
    reopenPlan();
    await wider(first!);
    expect(looks()).not.toEqual(was);
    pauseCorrecting();
    expect(s().plan).toBeNull();
    expect(looks()).toEqual(was);
    renamePart(s().now.parts[0]!.key, 'Named after');
    await agrees();
    reopenPlan();
    expect(await toRecut()).toMatchObject({ again: 1 });
    dropPlan();
    expect(looks()).toEqual(was);
  }, 120_000);
  it('stores nothing until all of it is cut, and Undo gives the parts back as they were, also after all was cut anew', async () => {
    const [one] = await cutBall(), was = looks();
    await agrees();
    instead.rejoin = (own, ...a) => ((a[2] as unknown[]).length ? { part: null, why: 'unsound' } : own(...a));
    reopenPlan();
    await wider(one!);
    const before = stored.length;
    let during = 0;
    instead.cutOut = (own, ...a) => { during = Math.max(during, stored.length - before); return own(...a); };
    made.said.length = 0;
    await recutPlan();
    expect(s()).toMatchObject({ busy: null, problem: null });
    expect(during).toBe(0);
    // One message, not one for each cut.
    expect(made.said).toEqual(['Cut again from the start, as the other parts could not be left as they are.']);
    expect(looks()).not.toEqual(was);
    await agrees();
    undoModel();
    expect(looks()).toEqual(was);
    await agrees();
    redoModel();
    await agrees();
  }, 300_000);

  it('leaves everything as it was when it fails, says why, and keeps the corrections', async () => {
    const [one, two] = await cutBall(), was = looks();
    await agrees();
    const store = stored.length;
    // A fault in the program is not a reason to cut all of it anew.
    instead.rejoin = () => { throw new TypeError('Cannot read properties of undefined'); };
    reopenPlan();
    await wider(one!);
    calls = [];
    await recutPlan();
    expect(calls).not.toContain('cutOut');
    expect(s().problem).toContain('Cannot read properties');
    expect(looks()).toEqual(was);
    expect(s().now.cuts).toHaveLength(stored.at(-1)!.cuts.length);
    expect(stored).toHaveLength(store);
    await agrees();

    // The corrections are still there. A locked part is not cut again because of another.
    reopenPlan();
    expect(s().plan!.back).toHaveLength(1);
    lockPlanItem(id(two!), true);
    instead.rejoin = () => ({ part: null, why: 'unsound' });
    calls = [];
    await recutPlan();
    expect(calls).not.toContain('cutOut');
    expect(s().problem).toContain(`“${two}” is locked`);
    expect(looks()).toEqual(was);

    // A new part that does not come off is not said to be cut.
    instead = { cutOut: (own, ...a) => { if (s().busy?.includes('Fourth')) throw new Error('It is held in.'); return own(...a); } };
    reopenPlan();
    lockPlanItem(id(two!), false);
    setPlanItem(at('Fourth'), { on: true });
    await recutPlan();
    expect(s().problem).toContain('Fourth');
    expect(looks()).toEqual(was);
    await agrees();
    dropPlan();
  }, 300_000);

  it('is of the parts in view only: another model whose parts are called the same has no plan of this one', async () => {
    await cutBall();
    expect(cutPlanOf(s())).not.toBeNull();
    useModel.setState({ now: { ...s().now, parts: s().now.parts.map((p) => ({ ...p })) } });
    expect(cutPlanOf(s())).toBeNull();
  }, 120_000);
});

describe('the first cut of a plan', () => {
  const plate = { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 } as const;
  it('shows no preview but that of what is cut, also when an older one is ready only then', async () => {
    const { quickReady, quickShown } = await import('./quick');
    await cutBall();
    while (s().past.length) undoModel();
    await planParts(8, plate);
    await quickReady();
    expect(quickShown(s())).not.toBeNull();
    let letGo!: () => void, asked = 0;
    const late = new Promise<void>((r) => { letGo = r; });
    instead.planPieces = async (own, ...a) => { asked++; const r = await own(...a); await late; return r; };
    // One is unticked, and its preview is asked for; then another, and the plan is cut at once.
    const on = s().plan!.items.flatMap((i, k) => (i.on ? [k] : []));
    setPlanItem(on[0]!, { on: false });
    await vi.waitFor(() => expect(asked).toBe(1));
    setPlanItem(on[1]!, { on: false });
    const accepted = shownObjects(s().plan!), wrong: string[] = [];
    const off = useModel.subscribe((n) => { const q = quickShown(n); if (n.splitting && q && q.masks.join() !== accepted.join()) wrong.push(q.masks.map((m) => (m ? 'x' : '-')).join('')); });
    let cuts = 0;
    instead.cutOut = async (own, ...a) => { if (!cuts++) { letGo(); await new Promise((r) => setTimeout(r, 50)); } return own(...a); };
    await cutPlan();
    off();
    expect(s()).toMatchObject({ busy: null, problem: null });
    expect(cuts).toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  }, 300_000);

  it('closed meanwhile, nothing holds the model from before any longer', async () => {
    await cutBall();
    while (s().past.length) undoModel();
    await planParts(8, plate);
    let held = false;
    noLongerWaits();
    instead.cutOut = async (own, ...a) => { held = holdsBeforeCut(); useModel.setState({ unsaved: false }); await closeModel(); return own(...a); };
    await cutPlan();
    expect(held).toBe(true);
    expect(s().phase).toBe('none');
    expect(holdsBeforeCut()).toBe(false);
  }, 300_000);
});

it('cutting again that is stopped or fails keeps what could be redone, with its parts', async () => {
  const [one] = await cutBall();
  const files = async (): Promise<string[]> => Promise.all(s().now.parts.map(async (p) => `${p.key} ${await inFile(p.key)}`));
  reopenPlan();
  await wider(one!);
  await recutPlan();
  const again = looks(), saved = await files();
  undoModel();
  const was = looks();
  expect(again).not.toEqual(was);
  for (const how of ['stop', 'fail']) {
    reopenPlan();
    await wider(one!, 0.6);
    let cuts = 0;
    instead.cutOut = async (own, ...a) => { cuts++; const r = await own(...a); if (how === 'stop') { stopSplitting(); return r; } throw new Error('Array buffer allocation failed'); };
    await recutPlan();
    instead = {};
    expect(cuts, how).toBeGreaterThan(0);
    expect(looks(), how).toEqual(was);
    expect(s().future, how).toHaveLength(1);
    await agrees();
    redoModel();
    expect(looks(), how).toEqual(again);
    expect((await files()).join() === saved.join(), `${how}: what is made again is saved as it was`).toBe(true);
    undoModel();
  }
}, 300_000);

describe('a model that is put away or opened again', () => {
  it('has the numbers and colours it had, also after Undo and Redo', async () => {
    vi.stubGlobal('Worker', class { terminate(): void { /* nothing runs */ } });
    await cutBall();
    // One without a name is called by its number.
    renamePart(s().now.parts.find((p) => s().names[p.key]?.startsWith('Knob'))!.key, '');
    const tell = (): string[] => { const tints = partTints(s().now.parts); return s().now.parts.map((p) => `${p.key} ${partNamed(s(), p)} ${p.number} ${tints.get(p.key)}`); };
    // Undo shows the plan of a cut again, but not after the model was opened again: that step is left out.
    const steps = (): string[][] => { const all = [tell()]; while (s().past.length) { undoModel(); if (!s().plan) all.push(tell()); } while (s().future.length) redoModel(); return all; };
    const all = steps();
    // The name was a step of its own. Opened again, the name is there and that step is not, as with every choice that is no cut.
    expect(all[1]![0]).toContain('Knob');
    expect(all[0]![0]).not.toContain('Knob');
    const was = all.filter((_, i) => i !== 1);
    await vi.waitFor(() => expect(s().keeping).toBe(false));
    const recipe = stored.at(-1)!;
    vi.spyOn(modelLibrary, 'open').mockResolvedValue({ data: ballObj(), fileName: 'ball.obj', card: { name: 'ball' }, recipe } as never);
    made.desk = jobs();
    await openKeptModel('ball');
    expect(s()).toMatchObject({ busy: null, problem: null });
    expect(tell()).toEqual(was[0]);
    expect(steps()).toEqual(was);
    expect(tell()).toEqual(was[0]);
    // Undo and Redo store too: only once that is done is the stand-in for the list taken away.
    await vi.waitFor(() => expect(s().keeping).toBe(false));
  }, 300_000);

  it('closed before its file was written, it is stored with the parts it had, not with some that are half cut', async () => {
    let written!: (id: string) => void;
    vi.stubGlobal('Worker', class { terminate(): void { /* nothing runs */ } });
    vi.spyOn(modelLibrary, 'add').mockReturnValue(new Promise((r) => { written = r; }));
    made.desk = jobs();
    await openModelFile(new File([ballObj()], 'ball.obj'));
    const [one] = await cutKnobs(), had = s().now.cuts.map((c) => JSON.stringify(c)), shown = s().now.parts.length;
    reopenPlan();
    await wider(one!);
    // Closed while the parts are cut again.
    noLongerWaits();
    instead.cutOut = async (own, ...a) => { await closeModel(); return own(...a); };
    await recutPlan();
    expect(s().phase).toBe('none');
    const kept = () => vi.mocked(modelLibrary.keep).mock.calls.filter(([id]) => id === 'later');
    written('later');
    await vi.waitFor(() => expect(kept()).not.toHaveLength(0));
    expect(kept()).toHaveLength(1);
    const [, recipe, about] = kept()[0]! as unknown as [string, { cuts: object[] }, { about: string }];
    expect(recipe.cuts.map((c) => JSON.stringify(c))).toEqual(had);
    expect(about.about).toBe(`${shown} parts`);
  }, 300_000);
  it('that comes back because another file did not open knows how its keeping ended meanwhile', async () => {
    vi.stubGlobal('Worker', class { terminate(): void { /* nothing runs */ } });
    vi.spyOn(modelLibrary, 'add').mockResolvedValue('first');
    made.desk = jobs();
    await openModelFile(new File([ballObj()], 'ball.obj'));
    await vi.waitFor(() => expect(s()).toMatchObject({ id: 'first', keeping: false }), { timeout: 20_000 });
    noLongerWaits();
    for (const works of [true, false]) {
      let end!: () => void;
      vi.mocked(modelLibrary.keep).mockImplementationOnce(() => new Promise((yes, no) => { end = () => (works ? yes(true) : no(new Error('No room.'))); }));
      renamePart(s().now.parts[0]!.key, `Name ${works}`);
      expect(s().keeping).toBe(true);
      await vi.waitFor(() => expect(end).toBeTypeOf('function'));
      // The other file is refused only after the keeping has ended.
      instead.open = async () => { end(); await new Promise((r) => setTimeout(r, 100)); throw new Error('Not a model.'); };
      await openModelFile(new File(['nothing'], 'broken.obj'));
      expect(s()).toMatchObject({ phase: 'open', id: 'first', keeping: false, unsaved: !works });
    }
    // The last name is in no store: closing asks.
    const asked = vi.fn(() => true);
    vi.stubGlobal('confirm', asked);
    closeModel();
    expect(asked).toHaveBeenCalledTimes(1);
  }, 60_000);
  it('refuses a split whose parts were joined without all its sizes, which no released version ever made', async () => {
    const [one] = await cutBall();
    reopenPlan();
    await wider(one!);
    await recutPlan();
    await agrees();
    const last = () => JSON.parse(JSON.stringify(stored.at(-1))) as { cuts: { rejoin?: { sizes?: { edgeMm?: number } } }[] }, whole = last(), none = last(), older = last();
    expect(readRecipe(whole)!.cuts.find((c) => 'rejoin' in c)).toMatchObject({ rejoin: { sizes: splitterDefaults.planFix.rejoin } });
    for (const c of none.cuts) if (c.rejoin) delete c.rejoin.sizes;
    for (const c of older.cuts) if (c.rejoin) delete c.rejoin.sizes!.edgeMm;
    expect([readRecipe(none), readRecipe(older)]).toEqual([null, null]);
  }, 300_000);
});

describe('names, connectors and locks', () => {
  it('knows a part from what was cut out of it, and gives each its own name', () => {
    const step = (id: string, at: string, pieces: string[], left: string[]) => ({ id, at, pieces, left }), part = (key: string, volumeMm3: number) => ({ key, volumeMm3 }) as never;
    // A face, and an eye cut out of it: the eye is the first part that is left of it.
    const steps = [step('face', '0', ['0.1'], ['0.2']), step('eye', '0.1', ['0.1.1'], ['0.1.2'])], parts = [part('0.1.1', 5), part('0.1.2', 50), part('0.2', 900)];
    expect(steps.map((q) => partsOf(steps, q, parts).map((p) => p.key))).toEqual([['0.1.2'], ['0.1.1']]);
  });
  it('keeps the names given to corrections that wait, but for a part renamed since', async () => {
    const [one, two, three] = await cutBall();
    reopenPlan();
    await wider(one!);
    setPlanItem(at(one!), { name: 'Nose' });
    setPlanItem(at(two!), { name: 'Hand' });
    instead.rejoin = () => { throw new TypeError('A fault.'); };
    await recutPlan();
    expect(s().problem).toContain('A fault');
    const other = s().now.parts.find((p) => s().names[p.key] === two)!;
    renamePart(other.key, 'Paw');
    reopenPlan();
    expect(s().plan!.items.filter((i) => i.on).map((i) => i.name).sort()).toEqual(['Nose', 'Paw', three!].sort());
    dropPlan();
  }, 300_000);
  it('does not cut a part again that was locked after it was cut', async () => {
    const [one] = await cutBall(), was = looks(), key = Object.entries(s().names).find(([, n]) => n === one)![0];
    await lockPart(key, true);
    expect(Object.keys(s().locks)).toEqual([key]);
    reopenPlan();
    expect(s().plan!.items[at(one!)]!.locked).toBe(true);
    // The plan lets it be changed only once it is let go there; and the part itself is still locked.
    lockPlanItem(id(one!), false);
    await wider(one!);
    await recutPlan();
    expect(s().problem).toContain('is locked, so nothing was changed.');
    expect(lockAsked(s())).toEqual([key]);
    expect(looks()).toEqual(was);
    unlockParts([key]);
    reopenPlan();
    await recutPlan();
    expect(s()).toMatchObject({ busy: null, problem: null, locks: {} });
    expect(looks()).not.toEqual(was);
  }, 120_000);
  it('does not let a locked part come out otherwise, whatever the way, and changes nothing then', async () => {
    const [one, two] = await cutBall(), was = looks();
    reopenPlan();
    // Put right itself, and locked after that.
    await wider(one!);
    lockPlanItem(id(one!), true);
    calls = [];
    await recutPlan();
    expect(s().problem).toContain(`“${one}” is locked`);
    expect(calls).not.toContain('cutOut');
    expect(looks()).toEqual(was);
    // Another part that is locked comes out otherwise by a fault that nothing before saw: the last look finds it.
    reopenPlan();
    lockPlanItem(id(one!), false);
    lockPlanItem(id(two!), true);
    let asked = 0;
    instead.prints = async (own, ...a) => { const r = { ...((await own(...a)) as Record<string, string>) }; if (++asked === 2) for (const k of Object.keys(r)) r[k] += '.'; return r; };
    await recutPlan();
    expect(asked).toBe(2);
    expect(s().problem).toContain(`“${two}” is locked`);
    expect(looks()).toEqual(was);
    await agrees();
    // Without the fault it goes, and the locked part is the very same.
    instead = {};
    const old = s().now.parts.find((p) => s().names[p.key] === two)!;
    reopenPlan();
    await recutPlan();
    expect(s().problem).toBeNull();
    expect(s().now.parts.find((p) => s().names[p.key] === two)).toBe(old);
    await agrees();
  }, 400_000);
  it('a part that was loose already is locked and named like any other', async () => {
    const [one, two] = await cutBall(), cut = cutPlanOf(s())!, key = s().now.parts.find((p) => s().names[p.key] === two)!.key, was = looks();
    // As the plan has it when a cut beside it set the part free: its own piece.
    const loose = cut.steps.findIndex((q) => q.pieces.some((k) => key === k || key.startsWith(`${k}.`)));
    const own = cut.steps[loose]!, room = (job: Job, ...a: unknown[]): unknown => job(a[0], a[1], (a[2] as string[][]).map((g) => (g[0] === key ? [own.at, ...own.left] : g)), a[3]);
    cut.steps[loose] = { id: own.id, at: key, pieces: [key], left: [] };
    // It did come off in a cut of its own, whose room is asked for as that cut left it.
    instead.rejoin = room;
    expect(partsOf(cut.steps, cut.steps[loose]!, s().now.parts).map((p) => p.key)).toEqual([key]);
    renamePart(key, 'Paw');
    reopenPlan();
    expect(s().plan!.items.find((i) => i.id === cut.steps[loose]!.id)!.name).toBe('Paw');
    lockPlanItem(id('Paw'), true);
    await wider(one!);
    let asked = 0;
    instead.prints = async (own, ...a) => { const r = { ...((await own(...a)) as Record<string, string>) }; if (++asked === 2) r[key] += '.'; return r; };
    await recutPlan();
    expect(asked).toBe(2);
    expect(s().problem).toContain('“Paw” is locked');
    expect(looks()).toEqual(was);
    // Nothing to compare is no proof that it stayed.
    instead = { rejoin: room };
    cut.steps[loose]!.pieces = [];
    reopenPlan();
    await recutPlan();
    expect(s().problem).toContain('“Paw” is locked');
    expect(looks()).toEqual(was);
  }, 300_000);
  it('keeps what was chosen by hand for a joint when one of its parts is cut again', async () => {
    const [one] = await cutBall(), key = (name: string) => s().now.parts.find((p) => s().names[p.key] === name)!.key, before = jointKey(key(one!), key('Body'));
    chooseJoints({ [before]: { mode: 'pin', widthMm: 3.5 } });
    reopenPlan();
    await wider(one!);
    await recutPlan();
    const after = jointKey(key(one!), key('Body'));
    expect(after).not.toBe(before);
    expect(s().pegs.joints![after]).toMatchObject({ mode: 'pin', widthMm: 3.5 });
  }, 300_000);
  it('gives one colour chosen by hand on to the part that takes the place of the old one, and to no other; Undo and Stop bring back what was', async () => {
    const [one, two] = await cutBall(), key = (name: string): string => s().now.parts.find((p) => s().names[p.key] === name)!.key, chosen = (): string[] => s().now.parts.filter((p) => inOneColour(s().tidyColours, p.key)).map((p) => s().names[p.key]!).sort(), places = [{ at: [1, 2, 3] as [number, number, number], hex: '#1e1d21', mm2: 41 }], was = { on: false, one: [key(one!), key('Body')], places };
    useModel.setState({ tidyColours: was });
    // It fails on the way: as it was.
    reopenPlan();
    await wider(one!);
    instead.cutOut = () => { throw new Error('no'); };
    await recutPlan();
    expect(s().problem).toContain('as they were before');
    expect(s().tidyColours).toBe(was);
    instead = {};
    // The body was chosen, a new part that comes off it was not.
    reopenPlan();
    setPlanItem(at('Fourth'), { on: true });
    await recutPlan();
    expect(s()).toMatchObject({ busy: null, problem: null });
    expect(key('Fourth')).toBeTruthy();
    expect(chosen()).toEqual(['Body', one].sort());
    const after = s().tidyColours;
    // A place cleaned by hand is kept by where it lies: it holds for the new parts as it is.
    expect(after.places).toEqual(places);
    undoModel();
    expect(s().tidyColours).toBe(was);
    redoModel();
    expect(s().tidyColours).toBe(after);
    expect(chosen()).toEqual(['Body', one].sort());
    // Both are made anew: the chosen one still is, the other still is not.
    const old = [key(one!), key(two!)];
    reopenPlan();
    await wider(one!);
    await wider(two!);
    await recutPlan();
    expect(s()).toMatchObject({ busy: null, problem: null });
    expect([key(one!), key(two!)].some((k) => old.includes(k))).toBe(false);
    expect(chosen()).toEqual(['Body', one].sort());
  }, 300_000);
  it('measures a part with the pin that stands out of it', () => {
    const p = { key: '0.1', min: [0, 0, 0], max: [1, 1, 1] } as never, box = { min: [0, 0, -4], max: [1, 1, 1] };
    expect(finishedBox({ boxes: { '0.1': box } } as never, p)).toBe(box);
    expect(finishedBox(null, p)).toBe(p);
  });
});

describe('a plan that is put right', () => {
  it('Undo takes back a lock that was set after the correction first, and the correction after it', async () => {
    const [one] = await cutBall();
    reopenPlan();
    await wider(one!);
    const wide = s().plan!.items[at(one!)]!.object;
    lockPlanItem(id(one!), true);
    expect(stepPlan('back')).toBe(true);
    expect(s().plan!.items[at(one!)]!.object).toBe(wide);
    expect(s().plan!.items[at(one!)]!.locked).toBeUndefined();
    stepPlan('back');
    expect(s().plan!.items[at(one!)]!.object).not.toBe(wide);
    // Made again in the same order.
    stepPlan('forth');
    expect(s().plan!.items[at(one!)]!.object).toBe(wide);
    expect(s().plan!.items[at(one!)]!.locked).toBeUndefined();
    stepPlan('forth');
    expect(s().plan!.items[at(one!)]).toMatchObject({ object: wide, locked: true });
    dropPlan();
  }, 120_000);
  it('nothing else changes the model meanwhile, and the ordinary cut does not take its place', async () => {
    const [one] = await cutBall(), was = looks();
    reopenPlan();
    await wider(one!);
    const plan = s().plan!, { tallMm } = s();
    for (const other of [() => resizeModel(30, 0), () => resizeModel(60, 1), () => cutPlan(), () => planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 }), () => startDots(), () => setPlane({ normal: [0, 0, 1], point: [0, 0, 0] }), () => showOnPlate(true)]) {
      useModel.setState({ problem: null });
      await other();
      expect(s().problem).toContain('being gone over');
      expect(s().plan!.items).toBe(plan.items);
    }
    expect(s().tallMm).toBe(tallMm);
    // The assistant neither, but for the plan itself.
    for (const step of ['plan_cut', 'plan_cancel', 'cut', 'undo']) expect(whileGoingOver(step), step).toContain('going over the parts');
    expect(whileGoingOver('plan_change')).toBeNull();
    // Should something take the plan away all the same, the parts are back, and are stored again.
    useModel.setState({ plan: null });
    expect(looks()).toEqual(was);
    expect(cutPlanOf(s())!.draft!.items[at0(plan.items, one!)]!.object).toBe(plan.items[at0(plan.items, one!)]!.object);
    expect(whileGoingOver('plan_cut')).toBeNull();
    renamePart(s().now.parts[0]!.key, 'Stored');
    await agrees();
    expect(Object.values(stored.at(-1)!.names)).toContain('Stored');
  }, 300_000);
  it('a locked rim stays when its shell would go', async () => {
    await cutBall();
    reopenPlan();
    const [first, second] = s().plan!.items;
    useModel.setState({ plan: { ...s().plan!, items: [{ ...first!, on: true }, { ...second!, name: 'Rim', on: true, locked: true, band: { loop: [], way: [0, 0, 1], round: first!.object } }] } });
    setPlanItem(0, { on: false });
    expect(s().plan!.items.map((i) => i.on)).toEqual([true, true]);
    expect(s().problem).toContain('“Rim” is locked');
    dropPlan();
  }, 120_000);
  it('Undo during a stroke takes back that stroke only, and a lock set meanwhile stays', async () => {
    const [one, two] = await cutBall();
    reopenPlan();
    await wider(one!);
    const items = s().plan!.items.map((i) => i.object), slow = fixPlan({ kind: 'edge', part: at(two!), mm: 1 });
    await Promise.resolve();
    expect(stepPlan('back')).toBe(true);
    expect(await slow).toBeNull();
    expect(s().plan!.items.map((i) => i.object)).toEqual(items);
    expect(s().plan!.back).toHaveLength(1);

    const other = fixPlan({ kind: 'edge', part: at(two!), mm: 0.5 });
    await Promise.resolve();
    lockPlanItem(id(one!), true);
    expect(await other).toBeTruthy();
    expect(s().plan!.items[at(one!)]!.locked).toBe(true);
    expect(s().plan!.items[at(two!)]!.object).not.toBe(items[at(two!)]);
    // Undo and redo leave the lock too.
    stepPlan('back');
    stepPlan('forth');
    expect(s().plan!.items[at(one!)]!.locked).toBe(true);
  }, 120_000);

  it('a locked part keeps its connector, its seam and its area from everywhere, and can be renamed', async () => {
    const [one] = await cutBall();
    reopenPlan();
    lockPlanItem(id(one!), true);
    const was = s().plan!.items[at(one!)]!, k = at(one!);
    setPlanItem(k, { connector: 'pin' });
    setPlanItem(k, { tune: { gapMm: 0.3 } });
    setPlanItem(k, { on: false });
    expect(s().plan!.items[k]).toBe(was);
    expect(() => editPlanItem(k)).toThrow(/locked/);
    setPlanItem(k, { name: 'Nose' });
    expect(s().plan!.items[k]).toMatchObject({ name: 'Nose', locked: true, object: was.object });
  }, 120_000);
});

it('whatever is done, in any order: shown, stored and saved parts are the same', async () => {
  const names = await cutBall();
  let seed = 20261227;
  const dice = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); }, done: string[] = [];
  /** While the plan is open, the parts are put aside. */
  let cuts = 0, forced = 0, was = s().now.parts;
  // The first time the parts that stay cannot be kept apart: all of it is cut anew, and each old part is there again after Undo, to the last triangle.
  instead.rejoin = (own, ...a) => { if (forced || !(a[2] as unknown[]).length) return own(...a); forced++; return { part: null, why: 'unsound' }; };
  let saved: string[] = [];
  const files = async (): Promise<string[]> => Promise.all(s().now.parts.map(async (p) => `${p.key} ${await inFile(p.key)}`));
  for (let n = 0; n < 240 && cuts < 3; n++) {
    if (!s().plan) {
      was = s().now.parts;
      saved = await files();
      const what = dice(4);
      if (what === 0 && s().past.length > 4) { undoModel(); done.push('undo'); }
      else if (what === 1 && s().future.length) { redoModel(); done.push('redo'); }
      else if (reopenPlan()) done.push('open');
      else { redoModel(); done.push('redo, no plan'); }
    } else {
      const on = s().plan!.items.filter((i) => i.on), one = on[dice(on.length)], what = dice(8);
      if (!one) stepPlan('back');
      else if (what < 3) { await fixPlan({ kind: 'edge', part: at(one.name), mm: [0.6, -0.4, 1][dice(3)]! }); done.push(`edge ${one.name}`); }
      else if (what === 3) { lockPlanItem(one.id, !one.locked); done.push(`lock ${one.name}`); }
      else if (what === 4) { stepPlan('back'); done.push('back'); }
      else if (what === 5) { stepPlan('forth'); done.push('forth'); }
      else if (what === 6 && on.length > 2) { await fixPlan({ kind: 'join', part: at(one.name), to: -1 }); done.push(`join ${one.name}`); }
      else {
        await planFixed();
        await recutPlan();
        if (s().now.parts !== was) cuts++;
        done.push(`cut again: ${s().problem ?? 'yes'}`);
        dropPlan();
        if (s().now.parts !== was) {
          await agrees();
          undoModel();
          expect(s().now.parts).toBe(was);
          expect((await files()).join() === saved.join(), 'each part from before is saved as it was').toBe(true);
          done.push('undo');
          // The first time it goes on from the parts as they were.
          if (cuts > 1) { await agrees(); redoModel(); done.push('redo'); }
        }
      }
    }
    expect(s().busy, done.join(' > ')).toBeNull();
    if (!s().plan) await agrees();
  }
  expect(cuts, done.join(' > ')).toBe(3);
  expect(forced).toBe(1);
  if (s().plan) dropPlan();
  expect(names).toHaveLength(3);
  // Read again and made from the start, it is what is shown.
  const shown = new Map(s().now.parts.map((p) => [p.key, drawn(p.shape)])), kept = readRecipe(stored.at(-1))!, again = new Map<string, PartData>(), there = (d: PartData): void => { again.set(d.key, d); };
  await api.open('ball.obj', ballObj());
  api.settle(1, 0);
  await api.check();
  for (const c of kept.cuts) {
    if ('object' in c) (await api.cutOut(c.part, c.object, null, undefined, cleanAsk(c), false, undefined, seamsOf(c))).parts.forEach(there);
    else if ('smooth' in c) there((await api.smooth(c.part, c.smooth.spots, c.smooth.keepColours, c.smooth.area, c.smooth.triangles)).part);
    else if ('rejoin' in c) there((await api.rejoin(c.part, c.rejoin.whole, c.rejoin.gaps, c.rejoin.sizes)).part!);
    else throw new Error('another kind of step');
  }
  for (const [key, look] of shown) expect(drawn(again.get(key)!.picture) === look, `${key} after ${done.join(' > ')}`).toBe(true);
}, 600_000);
