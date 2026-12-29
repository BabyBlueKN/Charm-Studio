/** A second worker makes the next try of a cut ahead (`Ahead`): what comes out is the same, whatever becomes of that worker. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadEngine, MeshError } from '@charm-studio/mesh';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import { roomAhead } from './ahead';
import { cleanAsk, planTries, readRecipe, WAITS, type MayWait, type ObjectStep } from './recipe';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
/** What each worker did, told apart by its cutting library. */
const did: { by: unknown; what: 'pull' | 'edge' }[] = [], count = (what: string, by?: unknown): number => did.filter((d) => d.what === what && (by === undefined || d.by === by)).length;
/** What becomes of a cut that comes straight off, and whether the second worker breaks. */
let comesOff = false, breaks = false, first: unknown = null;
vi.mock('comlink', async () => {
  const real = await vi.importActual<typeof import('comlink')>('comlink');
  return { expose: (a: ModelWorkerApi, port?: MessagePort) => { if (port) real.expose(a, port); else api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: real.wrap };
});
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('@charm-studio/mesh', async (load) => {
  const real = await load<typeof import('@charm-studio/mesh')>();
  const cutObject: typeof real.cutObject = (engine, ...a) => {
    did.push({ by: engine, what: 'edge' });
    if (breaks && engine !== first) throw new Error('memory access out of bounds');
    return real.cutObject(engine, ...a);
  };
  const cutPull: typeof real.cutPull = (engine, ...a) => {
    first ??= engine;
    did.push({ by: engine, what: 'pull' });
    if (!comesOff) throw new MeshError('falls-apart', 'made up');
    const cut = real.cutObject(engine, a[0] as Parameters<typeof real.cutObject>[1], a[1]);
    return { ...cut, way: [0, 0, 1], wrongMm2: 0, pegs: [], flat: true } as unknown as ReturnType<typeof real.cutPull>;
  };
  return { ...real, cutObject, cutPull };
});
await import('./worker');
const model = api;

const kept = readRecipe(JSON.parse(readFileSync(new URL('./fixtures/planned-no-cleanup.json', import.meta.url), 'utf8')))!, strip = kept.cuts[0] as ObjectStep;
const ask = planTries(strip.part, strip.object as string, 'auto', 0.15)[0]!;
/** All that a cut gave, each list of numbers by its fingerprint. */
const printOf = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_, q: unknown) => (ArrayBuffer.isView(q) ? `${q.byteLength} ${createHash('md5').update(new Uint8Array(q.buffer, q.byteOffset, q.byteLength)).digest('hex')}` : q)));
/** `tidy`: with the rest made whole and a connector, which takes most of the time. */
const cut = async (mayWait: MayWait, tidy = false): Promise<unknown> => {
  did.length = 0;
  try {
    return printOf(await model.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk(ask)!, ...(!tidy && { fill: false, kind: 'none' }) }, false, undefined, 0, mayWait));
  } catch (e) {
    return (e as Error).message;
  }
};
const big = { deviceMemory: 32, hardwareConcurrency: 16 };
let ends = 0, starts = 0, port: MessagePort | null = null, second!: ModelWorkerApi;
const end = (): void => { if (port) ends++; port?.close(); port = null; };

beforeAll(async () => {
  const bytes = new TextEncoder().encode(paintedFigure(await loadEngine(), 2, 'limbs')).buffer as ArrayBuffer, o = await model.open('figure.obj', bytes);
  model.settle(kept.tallMm / o.size[1]!, kept.turns);
  await model.check();
  // Another worker: the same code, with nothing of the first one in it.
  vi.resetModules();
  await import('./worker');
  second = api;
}, 120_000);
beforeEach(() => {
  [comesOff, breaks, ends, starts] = [false, false, 0, 0];
  vi.stubGlobal('navigator', big);
  model.aheadBy({ end, start: async () => { end(); starts++; const { port1, port2 } = new MessageChannel(); second.listen(port1); return (port = port2); } });
});
afterEach(() => { end(); model.aheadLost(); vi.unstubAllGlobals(); });
/** The same cut with no room for a second worker. */
const alone = async (mayWait: MayWait, tidy = false): Promise<unknown> => { vi.stubGlobal('navigator', {}); const made = await cut(mayWait, tidy); vi.stubGlobal('navigator', big); return made; };

describe('the cut along the edge, made while the ways straight off are tried', () => {
  it('is the same, and is not made again', async () => {
    const plain = await alone(false, true);
    expect([starts, count('edge')]).toEqual([0, 1]);
    const made = await cut(false, true);
    expect(made).toEqual(plain);
    expect([starts, count('edge'), count('edge', first)]).toEqual([1, 1, 0]);
  }, 120_000);
  it('is stopped as soon as the part comes straight off', async () => {
    comesOff = true;
    const plain = await alone(false), made = await cut(false);
    expect(made).toEqual(plain);
    expect([starts, ends, count('edge')]).toEqual([1, 1, 0]);
  }, 120_000);
  it('is made here when that worker breaks, or never answers', async () => {
    const plain = await alone(false);
    breaks = true;
    expect(await cut(false)).toEqual(plain);
    expect([ends, count('edge', first)]).toEqual([1, 1]);
    const { startMs } = splitterDefaults.ahead;
    try {
      (splitterDefaults.ahead as { startMs: number }).startMs = 20;
      model.aheadBy({ end, start: () => new Promise(() => undefined) });
      expect(await cut(false)).toEqual(plain);
      expect(count('edge', first)).toBe(1);
    } finally { (splitterDefaults.ahead as { startMs: number }).startMs = startMs; }
  }, 120_000);
});

it('a part that may wait has its second line tried there, and says the same', async () => {
  expect(await alone(true)).toBe(WAITS);
  expect(count('pull', first)).toBe(2);
  expect(await cut(true)).toBe(WAITS);
  expect([count('pull'), count('pull', first), count('edge')]).toEqual([2, 1, 0]);
  // With small pieces going along: each line by itself, in the order it would have here.
  await alone('along');
  expect(count('pull', first)).toBe(4);
  expect(await cut('along')).toBe(WAITS);
  expect([count('pull'), count('pull', first), count('edge')]).toEqual([4, 2, 0]);
}, 120_000);

it('there is room only where the browser says that the computer has it, and for no very large model', () => {
  const most = splitterDefaults.ahead;
  expect(roomAhead(400_000, 0, big)).toBe(true);
  expect(roomAhead(400_000, 0, {})).toBe(false);
  expect(roomAhead(400_000, 0, { ...big, deviceMemory: 4 })).toBe(false);
  expect(roomAhead(400_000, 0, { ...big, hardwareConcurrency: 4 })).toBe(false);
  expect(roomAhead(400_000, 0, { ...big, userAgentData: { mobile: true } })).toBe(false);
  expect(roomAhead(most.mostTriangles + 1, 0, big)).toBe(false);
  expect(roomAhead(400_000, most.mostHeldBytes + 1, big)).toBe(false);
});
