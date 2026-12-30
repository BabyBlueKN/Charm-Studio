/** After a plan was cut: one part is put right on the plan, and only that is cut again. The app's own code and the model worker's, run here. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { packCoats } from '@charm-studio/mesh';
import type { FilamentCoat } from './handPaint';
import { splitterDefaults } from '@charm-studio/defaults';
import { pairsNow } from './rooms';
import { ballObj } from './testBall';
import type { ModelWorkerApi, PartData } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown, said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
// The skin of the ball is as rough as sand. These tests are about cutting again, so all of it is made smooth, however far that moves it; what may stay rough has tests of its own (evenOut).
Object.assign(splitterDefaults.even, { overMm: 5, mostMm: 5 });
const { chooseTidy, colourAskNow, cutPlan, cutPlanOf, cutRest, dropPlan, fixPlan, modelLibrary, planParts, handOf, recutPlan, redoModel, reopenPlan, resizeModel, setPaint, setPlanItem, stopSplitting, toRecut, undoModel, useModel, workerForTest } = await import('./model');
const { cleanAsk, readRecipe, seamsOf } = await import('./recipe');

type Asked = Record<string, (...a: unknown[]) => unknown>;
beforeEach(() => { vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined }); });
afterEach(() => { vi.unstubAllGlobals(); });

const seen = new Map<string, PartData>();
const corners = (key: string): string => { const { positions, indices } = seen.get(key)!.picture; return Array.from(indices, (i) => positions.subarray(3 * i, 3 * i + 3).join()).join(' '); };
const s = useModel.getState, keys = (): string[] => s().now.parts.map((p) => p.key);
const named = (name: string): string => { const k = keys().find((q) => s().names[q] === name); if (!k) throw new Error(`no ${name} in ${JSON.stringify(s().names)}`); return k; };
/** The hidden faces of a part: the middle and the area of each triangle. */
function hiddenOf(key: string): { at: number[]; mm2: number }[] {
  const { positions: p, indices: x } = seen.get(key)!.picture.cut;
  return Array.from({ length: x.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)) as [Float32Array, Float32Array, Float32Array], u = [0, 1, 2].map((k) => b[k]! - a[k]!), w = [0, 1, 2].map((k) => c[k]! - a[k]!);
    return { at: [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3), mm2: Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2 };
  });
}
/** Every knob has its joint with the body, by which the room behind its seam is made. Of each: its hidden faces, and those of the body across from it. */
function jointsKept(names: readonly string[]): Record<string, { knob: number; body: number }> {
  const all = keys(), body = all.find((k) => !names.some((n) => named(n) === k))!, pairs = pairsNow(all, s().now.seats ?? []), sum = (l: { mm2: number }[]): number => l.reduce((n, f) => n + f.mm2, 0);
  const knobs = names.map((n) => { const faces = hiddenOf(named(n)), mm2 = sum(faces); return { n, mm2, mid: [0, 1, 2].map((k) => faces.reduce((v, f) => v + f.at[k]! * f.mm2, 0) / mm2), of: [] as { mm2: number }[] }; });
  for (const n of names) expect(pairs.some((q) => all[q.goes] === named(n) && all[q.stays] === body), n).toBe(true);
  const far = (a: number[], b: number[]): number => Math.hypot(...a.map((v, k) => v - b[k]!));
  for (const f of hiddenOf(body)) knobs.reduce((a, b) => (far(f.at, b.mid) < far(f.at, a.mid) ? b : a)).of.push(f);
  return Object.fromEntries(knobs.map((k) => [k.n, { knob: k.mm2, body: sum(k.of) }]));
}
/** A part of the plan cut from the body, by the way it looks. */
/** Tidying up and the preview's own calls, which no cut waits for and which may fail without harm. */
const ASIDE = new Set(['forget', 'prepare', 'planPieces', 'planPiecesDone']);
/** `moments`: how many calls the cut waited for. `chosen`: which places of the plan were cut. */
async function cutBall(rows = 60): Promise<{ names: string[]; calls: string[]; moments: number; chosen: number[] }> {
  let moments = 0;
  const real = made.api as Asked, calls: string[] = [], bytes = ballObj(1, rows);
  const desk = Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
    if (s().splitting === 'on' && !ASIDE.has(name)) moments++;
    const r = await real[name]!(...a);
    calls.push(name);
    for (const p of [r, (r as { part?: unknown })?.part, ...((r as { parts?: unknown[] })?.parts ?? [])] as (PartData | undefined)[]) if (p?.picture) seen.set(p.key, p);
    return r;
  }]));
  const info = (await real.open!('ball.obj', bytes)) as { size: number[] };
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, plan: null, problem: null, health: null, rough: null, tallMm: 60, turns: 0, info: info as never, now: { parts: [], cuts: [] }, past: [], future: [], rest: [], hidden: [], names: {}, selected: null });
  workerForTest(desk as never);
  await resizeModel(info.size[2]!, 0);
  await vi.waitFor(() => expect(s().rough).not.toBeNull(), { timeout: 20_000 });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  // The three largest: enough to see that the others stay.
  const { parts } = (await real.planLook!(s().plan!.part, s().plan!.items.map((i) => (i.kind === 'plane' ? '' : i.object)))) as { parts: ({ at: number[] } | null)[] };
  // One of each knob, three of them: enough to see that the others stay.
  const taken: number[] = [];
  parts.forEach((p, k) => { if (p && taken.length < 3 && taken.every((o) => Math.hypot(...parts[o]!.at.map((v, d) => v - p.at[d]!)) > 25)) taken.push(k); });
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: `Knob ${k + 1}`, on: taken.includes(k) }));
  await cutPlan();
  const names = Object.values(s().names).filter((n, i, l) => n.startsWith('Knob') && l.indexOf(n) === i && keys().some((k) => s().names[k] === n));
  expect(s()).toMatchObject({ busy: null, problem: null });
  return { names, calls, moments, chosen: taken };
}

it('cuts only the changed part again, keeps the others to the last corner, and Undo brings all of it back', async () => {
  const { names, calls } = await cutBall(), was = keys(), before = s().now, sides = (n: string): number => { const p = s().now.parts.find((q) => q.key === named(n))!; return p.max.reduce((a, v, k) => a + v - p.min[k]!, 0); }, small = sides(names[0]!);
  expect(names.length).toBeGreaterThanOrEqual(3);
  const hidden = jointsKept(names);
  const [one, ...others] = names as [string, ...string[]], stays = others.map((n) => [n, named(n), corners(named(n))] as const);
  // Opened and left: as it was.
  expect(reopenPlan()).toBe(true);
  expect(keys()).toEqual([s().plan!.part]);
  expect(await toRecut()).toMatchObject({ again: 0 });
  dropPlan();
  expect(keys()).toEqual(was);
  expect(s().now).toBe(before);

  reopenPlan();
  const part = s().plan!.items.findIndex((i) => i.name === one);
  expect(await fixPlan({ kind: 'edge', part, mm: 1 })).toBeTruthy();
  expect(await toRecut()).toMatchObject({ again: 1 });
  calls.length = 0;
  await recutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null, plan: null });
  expect(calls.filter((c) => ['cut', 'cutOut', 'loopCut', 'bandCut'].includes(c)).length).toBeLessThanOrEqual(3);
  expect(calls).toContain('rejoin');
  expect(keys()).toHaveLength(was.length);
  for (const [n, key, look] of stays) { expect(named(n)).toBe(key); expect(corners(key)).toBe(look); }
  // Across from the others the body has the same hidden faces still; across from the changed one as much as that one has, as its taper is new.
  const first = jointsKept(names);
  for (const n of others) expect(Math.abs(first[n]!.body - hidden[n]!.body), n).toBeLessThan(1);
  expect(first[one]!.body).toBeGreaterThan(first[one]!.knob);
  // The changed one is larger, by about its edge: its volume says little, as the taper behind it is worked out anew.
  expect(sides(one) - small).toBeGreaterThan(2);
  // Nothing is lost or there twice: only the play round the parts is missing.
  const sum = (l: typeof before.parts): number => l.reduce((n, p) => n + p.volumeMm3, 0);
  expect(Math.abs(sum(s().now.parts) / sum(before.parts) - 1)).toBeLessThan(0.02);

  // Again, another one: on what was cut again.
  const two = others[0]!, mid = keys(), rest = names.filter((n) => n !== two).map((n) => [n, named(n), corners(named(n))] as const);
  expect(cutPlanOf(s())).not.toBeNull();
  reopenPlan();
  expect(await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === two), mm: 0.8 })).toBeTruthy();
  await recutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null });
  for (const [n, key, look] of rest) { expect(named(n)).toBe(key); expect(corners(key)).toBe(look); }
  expect(Math.abs(sum(s().now.parts) / sum(before.parts) - 1)).toBeLessThan(0.02);
  const second = jointsKept(names);
  for (const n of names) if (n !== two) expect(Math.abs(second[n]!.body - first[n]!.body), n).toBeLessThan(1);
  expect(second[two]!.body).toBeGreaterThan(second[two]!.knob);
  const last = keys();

  // One step back each, and forth.
  await undoModel();
  expect(keys()).toEqual(mid);
  await undoModel();
  expect(keys()).toEqual(was);
  expect(jointsKept(names)).toEqual(hidden);
  expect(cutPlanOf(s())).not.toBeNull();
  await redoModel();
  await redoModel();
  expect(keys()).toEqual(last);
  expect(jointsKept(names)).toEqual(second);

  // Kept and read again, all steps make the same parts.
  const kept = readRecipe(JSON.parse(JSON.stringify({ version: 1, checked: 1, tallMm: s().tallMm, turns: 0, cuts: s().now.cuts })));
  expect(kept?.cuts.some((c) => 'rejoin' in c)).toBe(true);
  const looks = new Map(last.map((k) => [k, corners(k)])), api = made.api as ModelWorkerApi, there = (d: PartData): void => { seen.set(d.key, d); };
  seen.clear();
  await api.open('ball.obj', ballObj());
  api.settle(1, kept!.turns);
  await api.check();
  for (const c of kept!.cuts) {
    if ('object' in c) (await api.cutOut(c.part, c.object, null, undefined, cleanAsk(c), false, undefined, seamsOf(c))).parts.forEach(there);
    else if ('smooth' in c) there((await api.smooth(c.part, c.smooth.spots, c.smooth.keepColours, c.smooth.area, c.smooth.triangles)).part);
    else if ('rejoin' in c) there((await api.rejoin(c.part, c.rejoin.whole, c.rejoin.gaps, c.rejoin.sizes)).part!);
    else throw new Error('another kind of step');
  }
  for (const k of last) expect(corners(k), k).toBe(looks.get(k));
}, 300_000);

it('joins a part with the body: its cut goes, the others stay', async () => {
  const { names } = await cutBall(), was = keys(), [one, ...others] = names as [string, ...string[]], stays = others.map((n) => [named(n), corners(named(n))] as const);
  reopenPlan();
  await fixPlan({ kind: 'join', part: s().plan!.items.findIndex((i) => i.name === one), to: -1 });
  await recutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null });
  expect(keys()).toHaveLength(was.length - 1);
  for (const [key, look] of stays) expect(corners(key)).toBe(look);
}, 300_000);

it('keeps the paint of a part that is cut again, and that of the body, and Undo has it as before', async () => {
  const { names } = await cutBall(), api = made.api as ModelWorkerApi, one = names[0]!, body = keys().find((k) => !names.some((n) => named(n) === k))!, was = keys();
  const spool = (colour: string, hex: string) => ({ productId: 'p', colour, hex }), whole = async (key: string, colour: string, hex: string) => (await api.paintPut(key, { tool: 'part' }, spool(colour, hex), {})) as never;
  setPaint({ hand: { [body]: await whole(body, 'Blue', '#0000cc'), [named(one)]: await whole(named(one), 'Red', '#cc0000') } });
  const on = (key: string): string[] => { const from = handOf()[key]; return (from && api.handOn(key, from)?.coats.map((c) => c.colour)) ?? []; };
  expect([on(body), on(named(one))]).toEqual([['Blue'], ['Red']]);
  reopenPlan();
  expect(await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === one), mm: 1 })).toBeTruthy();
  await recutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null });
  // Its edge goes 1 mm into the body now: that rim was blue.
  expect(on(named(one))).toContain('Red');
  expect(on(keys().find((k) => !names.some((n) => named(n) === k))!)).toEqual(['Blue']);
  await undoModel();
  expect(keys()).toEqual(was);
  expect([on(body), on(named(one))]).toEqual([['Blue'], ['Red']]);
  await redoModel();
  expect(on(named(one))).toContain('Red');
}, 300_000);

it('keeps the border between two paints when a part is cut again and again, though the triangles across it are joined each time', async () => {
  const { names } = await cutBall(24), api = made.api as ModelWorkerApi, one = names[0]!, body = keys().find((k) => !names.some((n) => named(n) === k))!, blue = { productId: 'p', colour: 'Blue', hex: '#0000cc' }, red = { productId: 'p', colour: 'Red', hex: '#cc0000' };
  const share = async (of = '#cc0000'): Promise<number> => (await api.inks(keys(), 12, handOf()))!.filter((i) => i.hex.startsWith(of)).reduce((n, i) => n + i.share, 0), again = async (mm: number): Promise<void> => {
    reopenPlan();
    expect(await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === one), mm })).toBeTruthy();
    await recutPlan();
    expect(s()).toMatchObject({ busy: null, problem: null });
  };
  // The cut goes through triangles: on one side they are red, on the other blue.
  await again(1);
  const now = named(one), rest = keys().find((k) => !names.some((n) => named(n) === k))!;
  expect([now, rest]).not.toEqual([named(one), body]);
  setPaint({ hand: { [rest]: (await api.paintPut(rest, { tool: 'part' }, blue, {})) as never, [now]: (await api.paintPut(now, { tool: 'part' }, red, {})) as never } });
  const was = await share(), both = was + await share('#0000cc'), seenAt: number[] = [];
  for (const mm of [1, 1]) {
    await again(mm);
    seenAt.push(await share() / was);
    // No hole in the paint, and the red ends where it did, but for the coarse triangles at its border.
    expect(await share() + await share('#0000cc')).toBeCloseTo(both, 4);
    expect(Math.abs(seenAt.at(-1)! - 1)).toBeLessThan(0.04);
  }
  await undoModel();
  expect(await share() / was).toBeCloseTo(seenAt[0]!, 6);
  await undoModel();
  expect(await share()).toBeCloseTo(was, 6);
  await redoModel();
  await redoModel();
  expect(await share() / was).toBeCloseTo(seenAt[1]!, 6);
}, 300_000);
it('has the same paint after Stop, Undo and Redo of a plan that is cut, and of one that is cut again', async () => {
  const { names, chosen } = await cutBall(24), api = made.api as ModelWorkerApi, plate = { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 } as const;
  while (s().past.length) await undoModel();
  // Two paints on the whole model, with borders through the body and the knobs.
  const root = keys()[0]!, { triangles } = (await api.paintPut(root, { tool: 'part' }, { productId: 'p', colour: 'Red', hex: '#cc0000' }, {})) as { triangles: number };
  setPaint({ hand: { [root]: packCoats<FilamentCoat>(Uint8Array.from({ length: triangles }, (_, t) => (t % 40 < 20 ? 1 : 2)), [{ productId: 'p', colour: 'Red', hex: '#cc0000' }, { productId: 'p', colour: 'Blue', hex: '#0000cc' }]) } });
  /** The parts, and how much of which paint is on each. */
  const now = async () => ({ keys: keys(), inks: await api.inks(keys(), 12, handOf()) });
  const stopSoon = (): (() => void) => useModel.subscribe((n) => { if (n.splitting === 'on' && Object.keys(n.cutSoFar?.ready ?? {}).length) stopSplitting(); });
  const bare = await now();
  await planParts(8, plate);
  // A plan smooths the seams first, further than 0.3 mm here: no colour of the file shows between the paint.
  const whole = await now(), paint = s().paint, only = (n: typeof whole): void => { expect(n.inks!.map((i) => i.hex.slice(0, 7)).sort()).toEqual(['#0000cc', '#cc0000']); };
  expect(whole.keys).not.toEqual([root]);
  only(whole);
  s().plan!.items.forEach((_, k) => setPlanItem(k, { name: `Knob ${k + 1}`, on: chosen.includes(k) }));
  let off = stopSoon();
  // Stopped, the part that is finished stays, with its paint, and nothing else was painted.
  expect(await cutPlan()).toMatchObject({ stopped: true });
  off();
  expect(keys().length).toBeGreaterThan(1);
  expect(s().paint).toEqual(paint);
  only(await now());
  await cutRest();
  expect(s()).toMatchObject({ busy: null, problem: null, plan: null });
  const cut = await now(), cutPaint = s().paint, steps = s().past.length;
  expect(cut.keys.length).toBeGreaterThan(3);
  only(cut);
  // Undo shows the plan again, on the model that was made smooth for it; one more step back is the model as it was.
  while (keys().length > 1) await undoModel();
  expect(s().plan).not.toBeNull();
  expect(await now()).toEqual(whole);
  await undoModel();
  expect(await now()).toEqual(bare);
  while (s().future.length) await redoModel();
  // The smoothing is a step of its own by now.
  expect(s().past.length).toBe(steps + 1);
  expect(await now()).toEqual(cut);

  // Cut again: stopped, then to the end.
  reopenPlan();
  for (const n of names.slice(0, 2)) expect(await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === n), mm: 0.7 })).toBeTruthy();
  off = stopSoon();
  await recutPlan();
  off();
  expect(s().paint).toEqual(cutPaint);
  expect(await now()).toEqual(cut);
  reopenPlan();
  await recutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null, plan: null });
  const again = await now();
  expect(again).not.toEqual(cut);
  only(again);
  await undoModel();
  expect(await now()).toEqual(cut);
  await redoModel();
  expect(await now()).toEqual(again);
}, 300_000);
it('has the same paint and the same clean colours after the switch, Undo, Redo, Cut again and Stop', async () => {
  const { names } = await cutBall(24), api = made.api as ModelWorkerApi, body = keys().find((k) => !names.some((n) => named(n) === k))!, one = names[0]!;
  // Half of the body and half of a knob are red by hand; the rest shows the colours of the file.
  const half = async (key: string) => { const { triangles } = (await api.paintPut(key, { tool: 'part' }, { productId: 'p', colour: 'Red', hex: '#cc0000' }, {})) as { triangles: number }; return packCoats<FilamentCoat>(Uint8Array.from({ length: triangles }, (_, t) => (t % 40 < 20 ? 1 : 0)), [{ productId: 'p', colour: 'Red', hex: '#cc0000' }]); };
  setPaint({ hand: { [body]: await half(body), [named(one)]: await half(named(one)) } });
  const now = async () => ({ keys: keys(), tidy: s().tidyColours, inks: await api.inks(keys(), 12, handOf(), colourAskNow()) }), red = (n: Awaited<ReturnType<typeof now>>) => n.inks!.filter((i) => i.hex.startsWith('#cc0000'));
  const plain = await now(), paint = s().paint;
  chooseTidy({ on: true, one: [body] });
  const clean = await now();
  // The body has its main colour and the paint, and just as much of the paint as before.
  expect(plain.inks!.filter((i) => (i.parts[body] ?? 0) > 0.0005).length).toBeGreaterThan(2);
  expect(clean.inks!.filter((i) => (i.parts[body] ?? 0) > 0.0005)).toHaveLength(2);
  expect(red(clean).map((i) => i.parts)).toEqual(red(plain).map((i) => i.parts));
  await undoModel();
  expect(await now()).toEqual(plain);
  await redoModel();
  expect(await now()).toEqual(clean);
  chooseTidy({ on: false, one: [] });
  expect(await now()).toEqual(plain);
  chooseTidy({ on: true, one: [body] });
  expect(await now()).toEqual(clean);
  expect(s().paint).toBe(paint);

  const fix = async (): Promise<void> => { reopenPlan(); expect(await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === one), mm: 0.7 })).toBeTruthy(); };
  await fix();
  const off = useModel.subscribe((n) => { if (n.splitting === 'on') stopSplitting(); });
  await recutPlan();
  off();
  expect(await now()).toEqual(clean);
  reopenPlan();
  await recutPlan();
  expect(s()).toMatchObject({ busy: null, problem: null, plan: null });
  const again = await now(), rest = keys().find((k) => !names.some((n) => named(n) === k))!;
  // The body that took its place is of one colour too, with its paint.
  expect(again.keys).not.toEqual(clean.keys);
  expect(again.tidy).toMatchObject({ on: true, one: [rest] });
  expect(again.inks!.filter((i) => (i.parts[rest] ?? 0) > 0.0005)).toHaveLength(2);
  expect(red(again)[0]!.share / red(clean)[0]!.share).toBeCloseTo(1, 1);
  await undoModel();
  expect(await now()).toEqual(clean);
  await redoModel();
  expect(await now()).toEqual(again);
}, 300_000);
it('refuses to cut again what has more filaments painted on it than one part can hold, and changes nothing', async () => {
  const { names, calls } = await cutBall(), api = made.api as ModelWorkerApi, one = named(names[0]!), body = keys().find((k) => !names.some((n) => named(n) === k))!, was = keys();
  const many = async (key: string, from: number, n: number) => { const { triangles } = (await api.paintPut(key, { tool: 'part' }, { productId: 'p', colour: 'x', hex: '#000000' }, {})) as { triangles: number }; return packCoats<FilamentCoat>(Uint8Array.from({ length: triangles }, (_, t) => (t % n) + 1), Array.from({ length: n }, (_, i) => ({ productId: 'p', colour: `Colour ${from + i}`, hex: '#808080' }))); };
  setPaint({ hand: { [body]: await many(body, 0, 128), [one]: await many(one, 128, 127) } });
  const paint = s().paint;
  reopenPlan();
  expect(await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === names[0]), mm: 1 })).toBeTruthy();
  calls.length = 0;
  await recutPlan();
  expect(s().problem).toContain('More than 254 filaments are painted');
  expect(calls).not.toContain('rejoin');
  expect(keys()).toEqual(was);
  expect(s().paint).toBe(paint);
}, 300_000);

it('Stop keeps the parts that are finished, and the rest comes out as if it had never been stopped; stopped while cutting again, the corrections stay', async () => {
  const { quickReady, quickShown } = await import('./quick'), pieces = (): string[] => (quickShown(s())?.pieces ?? []).map((p) => p.id).sort();
  const { names } = await cutBall(), was = keys(), whatWas = was.map(corners).sort();
  /** Stops as soon as the first part is ready. */
  const stopSoon = (): (() => void) => useModel.subscribe((n) => { if (n.splitting === 'on' && Object.keys(n.cutSoFar?.ready ?? {}).length) stopSplitting(); });
  reopenPlan();
  await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === names[0]), mm: 0.7 });
  await fixPlan({ kind: 'edge', part: s().plan!.items.findIndex((i) => i.name === names[1]), mm: 0.7 });
  const fixed = s().plan!.items;
  let off = stopSoon();
  await recutPlan();
  off();
  // The parts are there as before, and the corrections wait: they come when the parts are gone over again.
  expect(s().plan).toBeNull();
  expect(keys()).toEqual(was);
  reopenPlan();
  expect(s().plan).toMatchObject({ cut: true, items: fixed });
  dropPlan();
  expect(keys()).toEqual(was);

  // The same plan cut from the start: as it was before it was cut at all.
  const { before, plan: old } = cutPlanOf(s())!, plan = { ...old }, whole = [plan.part];
  useModel.setState({ now: before, past: [], future: [], names: {}, joined: null, selected: plan.part, plan });
  await quickReady();
  const shown = pieces();
  expect(shown).toEqual([...plan.items.filter((i) => i.on && i.object).map((i) => i.id), 'body'].sort());
  const ready: number[] = [];
  off = useModel.subscribe((n) => { if (n.cutSoFar) { expect(n.quick).not.toBeNull(); ready.push(Object.keys(n.cutSoFar.ready).length); } });
  const stop = stopSoon();
  const cut = await cutPlan();
  stop();
  off();
  expect(Math.max(...ready)).toBe(1);
  expect(s()).toMatchObject({ busy: null, splitting: null, cutSoFar: null, problem: null, plan: null });
  expect(cut).toMatchObject({ stopped: true, rough: true });
  expect(cut!.open!.map((o) => o.why)).toEqual(['stopped', 'stopped']);
  expect(cutPlanOf(s())).toBe(cut);
  expect(keys()).toHaveLength(2);
  await quickReady();
  expect(s().quick).toBeNull();
  // One step back is the whole model, and one forward the part that was finished.
  const first = keys();
  await undoModel();
  expect(keys()).toEqual(whole);
  await redoModel();
  expect(keys()).toEqual(first);
  // The rest, stopped before its first part: nothing changes. Then to its end: every part is what it is without Stop, to the last corner.
  off = useModel.subscribe((n) => { if (n.splitting === 'on') stopSplitting(); });
  expect(await cutRest()).toBeUndefined();
  off();
  expect(keys()).toEqual(first);
  expect(cutPlanOf(s())).toBe(cut);
  await cutRest();
  expect(s()).toMatchObject({ plan: null, quick: null, problem: null, busy: null });
  expect(cutPlanOf(s())!.open).toBeUndefined();
  expect(cutPlanOf(s())!.rough).toBeUndefined();
  expect(keys().map(corners).sort()).toEqual(whatWas);
  expect(Object.values(s().names)).toEqual(expect.arrayContaining(names));
  // The step before is the cut that was stopped.
  await undoModel();
  expect(keys()).toEqual(first);
}, 300_000);

it('cutting a plan is one operation: stopped, failed or closed at any moment, only parts that are finished stay, and Undo has all as it was', async () => {
  const { quickReady } = await import('./quick');
  const { chosen } = await cutBall(24), taken = s().now.parts.map((p) => p.key).sort();
  let seed = 7;
  const dice = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return Math.floor((seed / 0x7fffffff) * n) % n; };
  const real = made.api as Asked, kept: unknown[] = [];
  vi.spyOn(modelLibrary, 'keep').mockImplementation((_, recipe) => { kept.push(structuredClone(recipe)); return Promise.resolve(true as never); });
  // Every call the cut waits for is a moment at which something can happen.
  let calls = 0, at = Infinity, then: () => void = () => undefined;
  workerForTest(Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
    if (s().splitting === 'on' && !ASIDE.has(name) && calls++ === at) then();
    const r = await real[name]!(...a);
    for (const p of [r, (r as { part?: unknown })?.part, ...((r as { parts?: unknown[] })?.parts ?? [])] as (PartData | undefined)[]) if (p?.picture && p.key !== 'body') seen.set(p.key, p);
    return r;
  }])) as never);
  useModel.setState({ id: 'ball' });
  /** All that is there, with what the worker has under each name. */
  const all = async (): Promise<Record<string, unknown>> => {
    const lists = [...s().past, s().now, ...s().future], names = [...new Set(lists.flatMap((l) => l.parts.map((p) => p.key)))].sort(), sizes: Record<string, number> = {};
    for (const k of names) sizes[k] = ((await real.planPieces!(k, [], [], true)) as { pieces: { volumeMm3: number }[] }).pieces[0]!.volumeMm3;
    // Undone and made again, a part of the same name is another one: each step knows its own size of it.
    return { lists: lists.map((l) => l.parts.map((p) => p.key).join()), now: s().past.length, sizes, names: { ...s().names }, held: ((await real.partKeys!()) as string[]).sort() };
  };
  const plate = { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 } as const;
  // All cuts of the plan are one step, and before it the plan is there again.
  await undoModel();
  expect(s().future).toHaveLength(1);
  expect(s().plan!.items.filter((i) => i.on)).toHaveLength(3);
  while (s().past.length) await undoModel();
  // The steps that can be redone, and a plan whose cuts give their parts the same names.
  await planParts(8, plate);
  s().plan!.items.forEach((_, k) => setPlanItem(k, { on: chosen.includes(k) }));
  // The moments of this plan: with something to redo, the model is not made smooth before it is planned, and other seams of it come out rough
  // than in the cut above. Which ones differs from one computer to the next.
  calls = 0;
  await cutPlan();
  const moments = calls;
  expect(moments).toBeGreaterThan(8);
  while (s().past.length) await undoModel();
  await planParts(8, plate);
  s().plan!.items.forEach((_, k) => setPlanItem(k, { on: chosen.includes(k) }));
  // A correction that Undo would take back, and one that Redo would make again.
  const other = (k: number) => s().plan!.items.map((i, o) => (o === chosen[k] ? { ...i, on: false } : i));
  useModel.setState({ plan: { ...s().plan!, back: [other(0)], forth: [other(1)] } });
  let before = await all();
  const plan = s().plan!.items, root = keys(), outcomes: boolean[] = [];
  /** What was changed before is stored by now. */
  const settled = async (): Promise<void> => { do await new Promise((r) => setTimeout(r, 150)); while (s().keeping); };
  /** Back to the plan as it was, for the next round. */
  const again = async (): Promise<void> => {
    await undoModel();
    expect(keys()).toEqual(root);
    while (s().past.length) await undoModel();
    await planParts(8, plate);
    s().plan!.items.forEach((_, k) => setPlanItem(k, { on: chosen.includes(k) }));
    useModel.setState({ problem: null, plan: { ...s().plan!, back: [other(0)], forth: [other(1)] } });
    before = await all();
  };
  // How many calls a cut takes differs by a few, by what was got ready beforehand: a round that came too late is done once more, at the last call there was.
  let late = -1, missed = 0;
  for (let round = 0; round < 5; round++) {
    await settled();
    const how = ['stop', 'fail', 'close'][round % 3]!, stored = JSON.stringify(kept.at(-1)), count = kept.length;
    let during = '';
    calls = 0;
    // The first of all in one round, before any part is finished.
    at = late >= 0 ? late : round === 3 ? 0 : [Math.floor(moments / 2), 4, 6, 0, moments - 2][round]! + dice(2);
    late = -1;
    // Undo or Redo pressed in the middle of the cut does nothing either.
    then = (): void => { void (round % 2 ? undoModel() : redoModel()); if (how === 'fail') throw new Error('Array buffer allocation failed'); if (how === 'close') during = JSON.stringify(kept.at(-1)); stopSplitting(); };
    const cut = await cutPlan();
    if (calls <= at && missed++ < 3) {
      late = calls - 1; at = Infinity;
      await quickReady();
      await settled();
      await again();
      round--;
      continue;
    }
    expect(calls, `${how} at ${at} came to pass`).toBeGreaterThan(at);
    at = Infinity;
    await quickReady();
    await settled();
    // Closed in the middle, what is stored is the model from before; something new is stored only once, at the end.
    if (how === 'close') expect(during).toBe(stored);
    expect(s()).toMatchObject({ busy: null, splitting: null, cutSoFar: null });
    expect(!!s().problem).toBe(how === 'fail');
    outcomes.push(!!cut);
    if (cut) {
      expect(cut, `${how}, round ${round}`).toMatchObject({ stopped: true });
      expect(cut.steps.length + (cut.open ?? []).length).toBe(3);
      expect((cut.open ?? []).map((o) => o.why).filter((w) => w === 'failed')).toHaveLength(how === 'fail' && (cut.open ?? []).length ? 1 : 0);
      expect(kept.length, `${how}, round ${round}`).toBeGreaterThan(count);
      expect((kept.at(-1) as { cuts: { part: string }[] }).cuts).toHaveLength(s().now.cuts.length);
      // Each part that stays is whole, in the worker too, and has its name.
      for (const p of s().now.parts) expect(((await real.planPieces!(p.key, [], [], true)) as { pieces: { volumeMm3: number }[] }).pieces[0]!.volumeMm3 / p.volumeMm3).toBeCloseTo(1, 5);
      expect(s().past.length).toBe(1);
      await again();
      continue;
    }
    expect(kept.slice(count).map((r) => JSON.stringify(r)), `${how}, round ${round}`).toEqual([]);
    expect(s().plan!.items.map((i) => i.on), `${how}, round ${round}`).toEqual(plan.map((i) => i.on));
    expect(s().plan).toMatchObject({ back: [plan.map(() => ({}))], forth: [plan.map(() => ({}))] });
    useModel.setState({ problem: null });
    expect(await all(), `${how}, round ${round}`).toEqual(before);
  }
  // Both came to pass: before the first part was finished, and after.
  expect(new Set(outcomes).size).toBe(2);
  // Cut to its end after all of that, the parts are those of the cut nothing happened to.
  await cutPlan();
  expect(keys()).toHaveLength(taken.length);
  for (const p of s().now.parts) expect(((await real.planPieces!(p.key, [], [], true)) as { pieces: { volumeMm3: number }[] }).pieces[0]!.volumeMm3 / p.volumeMm3).toBeCloseTo(1, 5);
}, 600_000);
