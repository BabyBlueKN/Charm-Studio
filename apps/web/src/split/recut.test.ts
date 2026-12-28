/** After a plan was cut: one part is put right on the plan, and only that is cut again. The app's own code and the model worker's, run here. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { packCoats } from '@charm-studio/mesh';
import type { FilamentCoat } from './handPaint';
import { ballObj } from './testBall';
import type { ModelWorkerApi, PartData } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown, said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
const { cutPlan, cutPlanOf, dropPlan, fixPlan, planParts, handOf, recutPlan, redoModel, reopenPlan, resizeModel, setPaint, setPlanItem, toRecut, undoModel, useModel, workerForTest } = await import('./model');
const { cleanAsk, readRecipe, seamsOf } = await import('./recipe');

type Asked = Record<string, (...a: unknown[]) => unknown>;
beforeEach(() => { vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined }); });
afterEach(() => { vi.unstubAllGlobals(); });

const seen = new Map<string, PartData>();
const corners = (key: string): string => { const { positions, indices } = seen.get(key)!.picture; return Array.from(indices, (i) => positions.subarray(3 * i, 3 * i + 3).join()).join(' '); };
const s = useModel.getState, keys = (): string[] => s().now.parts.map((p) => p.key);
const named = (name: string): string => { const k = keys().find((q) => s().names[q] === name); if (!k) throw new Error(`no ${name} in ${JSON.stringify(s().names)}`); return k; };
/** A part of the plan cut from the body, by the way it looks. */
async function cutBall(rows = 60): Promise<{ names: string[]; calls: string[] }> {
  const real = made.api as Asked, calls: string[] = [], bytes = ballObj(1, rows);
  const desk = Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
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
  return { names, calls };
}

it('cuts only the changed part again, keeps the others to the last corner, and Undo brings all of it back', async () => {
  const { names, calls } = await cutBall(), was = keys(), before = s().now, sides = (n: string): number => { const p = s().now.parts.find((q) => q.key === named(n))!; return p.max.reduce((a, v, k) => a + v - p.min[k]!, 0); }, small = sides(names[0]!);
  expect(names.length).toBeGreaterThanOrEqual(3);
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
  const last = keys();

  // One step back each, and forth.
  await undoModel();
  expect(keys()).toEqual(mid);
  await undoModel();
  expect(keys()).toEqual(was);
  expect(cutPlanOf(s())).not.toBeNull();
  await redoModel();
  await redoModel();
  expect(keys()).toEqual(last);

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
