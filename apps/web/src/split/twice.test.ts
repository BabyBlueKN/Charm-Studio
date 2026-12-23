/**
 * The same model with the same choices gives the same parts, however busy the computer is (CX-63): the plan and its cuts by the app's
 * own code and the model worker's, run here one after the other. Once everything is found before the plan is asked for; once the plan
 * is asked for the moment the model has opened, every answer of the worker comes late, and the clock runs a hundred times as fast.
 */
import { afterEach, expect, it, vi } from 'vitest';
import type { PartData } from './worker';

const made = vi.hoisted(() => ({ api: null as unknown }));
vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.mock('comlink', () => ({ expose: (a: unknown) => { made.api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');
const { cutPlan, planParts, resizeModel, useModel, workerForTest } = await import('./model');

type Asked = Record<string, (...a: unknown[]) => unknown>;
const now = performance.now.bind(performance), wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** A blue ball of 30 mm with a red spot on its front, and rough skin across the edge of the spot, as an AI model can leave it. */
function ballObj(): string {
  const rows = 60, cols = 120, v: string[] = [], f: string[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j < cols; j++) {
    const a = (Math.PI * i) / rows, b = (2 * Math.PI * j) / cols, d = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)] as const;
    const rough = Math.hypot(d[0] - 0.4, d[1] + 0.9, d[2]) * 30 < 9, r = 30 + (rough ? 0.4 * Math.sin(12.9898 * i + 78.233 * j) * Math.cos(4.1 * i * j) : 0);
    v.push(`v ${d.map((c) => (r * c).toFixed(4)).join(' ')} ${Math.hypot(d[0], d[1] + 1, d[2]) * 30 < 12 ? '0.9 0.1 0.1' : '0.1 0.2 0.8'}`);
  }
  const at = (i: number, j: number): number => (i === 0 ? 1 : i === rows ? rows * cols + 1 : i * cols + (j % cols) + 1);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    if (i > 0) f.push(`f ${at(i, j)} ${at(i + 1, j)} ${at(i, j + 1)}`);
    if (i < rows - 1) f.push(`f ${at(i, j + 1)} ${at(i + 1, j)} ${at(i + 1, j + 1)}`);
  }
  return [...v, ...f].join('\n');
}

/** Opens the ball, plans it and cuts it: every part as it came out, to the last corner. */
async function split(bytes: ArrayBuffer, slow: boolean): Promise<{ steps: string[]; parts: { key: string; triangles: number; volumeMm3: number; corners: string }[] }> {
  const real = made.api as Asked, seen = new Map<string, PartData>();
  const keep = (d: unknown): void => { for (const p of [d, (d as { part?: unknown })?.part, ...((d as { parts?: unknown[] })?.parts ?? [])] as (PartData | undefined)[]) if (p?.picture) seen.set(p.key, p); };
  const desk = Object.fromEntries(Object.keys(real).map((name) => [name, async (...a: unknown[]) => {
    const r = await real[name]!(...a);
    if (slow) await wait(name === 'rough' ? 300 : 5);
    keep(r);
    return r;
  }]));
  if (slow) vi.spyOn(performance, 'now').mockImplementation(() => 100 * now());
  const info = (await real.open!('ball.obj', bytes.slice(0))) as { size: number[] };
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, plan: null, problem: null, health: null, rough: null, tallMm: 60, turns: 0, info: info as never, now: { parts: [], cuts: [] }, past: [], future: [], rest: [], hidden: [], names: {}, selected: null });
  workerForTest(desk as never);
  await resizeModel(info.size[2]!, 0);
  if (!slow) await vi.waitFor(() => expect(useModel.getState().rough).not.toBeNull(), { timeout: 20_000 });
  await planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
  await cutPlan();
  vi.restoreAllMocks();
  const s = useModel.getState();
  expect(s).toMatchObject({ busy: null, problem: null });
  return {
    steps: s.now.cuts.map((c) => JSON.stringify(c)),
    parts: s.now.parts.map(({ key, volumeMm3 }) => { const { positions, indices } = seen.get(key)!.picture; return { key, triangles: indices.length / 3, volumeMm3, corners: Array.from(indices, (i) => positions.subarray(3 * i, 3 * i + 3).join()).join(' ') }; }),
  };
}

it('gives the same parts when all is found at once and when the computer is slow', async () => {
  // Keeping the model and placing pegs are put off for later by the page, and are no part of this.
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
  const bytes = new TextEncoder().encode(ballObj()).buffer as ArrayBuffer, quick = await split(bytes, false), slow = await split(bytes, true);
  expect(quick.parts).toHaveLength(2);
  // The rough skin is made smooth before the plan, or there would be nothing here to come out in two ways.
  expect(quick.steps[0]).toContain('"smooth"');
  expect(slow.steps).toEqual(quick.steps);
  expect(slow.parts.map(({ corners: _, ...p }) => p)).toEqual(quick.parts.map(({ corners: _, ...p }) => p));
  expect(slow.parts.every((p, i) => p.corners === quick.parts[i]!.corners)).toBe(true);
}, 120_000);
