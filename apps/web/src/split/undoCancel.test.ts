/** Undo after the cut of a plan shows the plan again; Cancel on it must leave the cut for Redo. The app's own code and the model worker's, run here. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { ballObj } from './testBall';
import type { PartData } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown, said: [] as string[] }));
vi.mock('../state/app', () => ({ toast: (t: string) => { made.said.push(t); } }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
// The skin of the ball is as rough as sand. These tests are about cutting again, so all of it is made smooth, however far that moves it; what may stay rough has tests of its own (evenOut).
Object.assign(splitterDefaults.even, { overMm: 5, mostMm: 5 });
const { cutPlan, dropPlan, planParts, resizeModel, setPlanItem, redoModel, undoModel, useModel, workerForTest } = await import('./model');

type Asked = Record<string, (...a: unknown[]) => unknown>;
beforeEach(() => { vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined }); });
afterEach(() => { vi.unstubAllGlobals(); });

const seen = new Map<string, PartData>();
const s = useModel.getState, keys = (): string[] => s().now.parts.map((p) => p.key);
/** What the worker does in the place of a cut, by the name of the part that is being cut off. */
let instead: (name: string, own: () => unknown) => unknown = (_, own) => own();
/** A ball with knobs, and a plan that takes three of them off: their names. */
async function planBall(rows = 24): Promise<string[]> {
  const real = made.api as Asked, bytes = ballObj(1, rows);
  const desk = Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
    const of = /Cutting off (Knob \d+)/.exec(s().busy ?? '')?.[1], own = (): unknown => real[name]!(...a), r = await (name === 'cutOut' && of ? instead(of, own) : own());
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
  return taken.map((k) => `Knob ${k + 1}`);
}
afterEach(() => { instead = (_, own) => own(); });
const free = (): void => expect(s()).toMatchObject({ busy: null, splitting: null, cutSoFar: null, plan: null });

it("Undo after the cut, then Cancel on the plan: Redo still has the cut", async () => {
  await planBall();
  await cutPlan(); free();
  const cut = keys();
  await undoModel();
  dropPlan();
  await redoModel();
  expect(keys()).toEqual(cut);
}, 240_000);
