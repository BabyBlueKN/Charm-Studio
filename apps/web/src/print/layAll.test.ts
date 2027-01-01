/** The button that lays all parts: which it looks at, that it lays them in one step, and that nothing changed meanwhile is written over. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lying, Position } from '../export/position';

type Vec3 = [number, number, number];
const run = vi.hoisted(() => ({ state: {} as Record<string, unknown>, laid: [] as unknown[], asked: [] as { key: string; now: unknown; known: unknown; layers?: unknown }[], answer: (_: string): unknown => null, wait: null as Promise<void> | null, ended: 0, bySize: {} as Record<number, string> }));
vi.mock('comlink', () => ({ transfer: <T>(v: T) => v, wrap: () => ({ position: async (part: { hidden: Uint8Array }, now: unknown, known: unknown, layers: unknown) => { const key = run.bySize[part.hidden.length]!; run.asked.push({ key, now, known, ...(layers !== null && { layers }) }); if (run.wait) await run.wait; const a = run.answer(key); if (a instanceof Error) throw a; return a; } }) }));
vi.mock('../split/model', () => ({
  LANES: 2, useModel: { getState: () => run.state },
  askModel: async (f: (a: { laidPart: (key: string) => unknown }) => unknown) => f({ laidPart: (key) => { const n = Number(Object.entries(run.bySize).find(([, k]) => k === key)![0]); return { positions: new Float32Array(9), indices: new Uint32Array(3 * n), hidden: new Uint8Array(n) }; } }),
  downOf: (_: unknown, key: string) => ({ down: key === 'c' ? [0, 1, 0] : undefined }),
  laidByHand: (_: unknown, key: string) => key === 'hand', waysNow: () => ({ parts: { a: { best: { down: [1, 0, 0] } } } }),
  setPartsDown: (down: unknown, found?: boolean, ...foot: unknown[]) => { run.laid.push([down, found, ...foot]); run.state = { ...run.state, lay: { on: true, down } }; },
}));
vi.stubGlobal('Worker', class { onerror = null; terminate(): void { run.ended++; } });
const { finsWanted, layAll, layBack, saidNow, stopLaying, tiltIt, useLayAll } = await import('./layAll');

const lying = (down: Vec3, stands: Lying['stands'] = 'stands'): Lying => ({ down, stands, why: null, air: [], ceilingMm2: 0, outMm: 0, footMm2: 50, heightMm: 10, low: true, seenMm2: 0, hiddenMm2: 0, costMm3: 0 });
const stays = (): Position => { const now = lying([0, 0, -1]); return { now, best: now, turned: false, cleaner: false, looked: 1 }; }, turns = (down: Vec3): Position => ({ now: lying([0, 0, -1], 'falls'), best: lying(down), turned: true, cleaner: true, looked: 3 });
const SIZES: Record<number, string> = { 10: 'a', 30: 'b', 20: 'c', 40: 'hand' };
beforeEach(() => {
  Object.assign(run, { laid: [], asked: [], wait: null, ended: 0, bySize: SIZES, answer: (key: string) => (key === 'b' ? turns([0, 0, 1]) : key === 'hand' ? turns([1, 0, 0]) : stays()) });
  run.state = { now: { parts: Object.entries(SIZES).map(([n, key]) => ({ key, shape: { indices: { length: 3 * Number(n) } } })) }, lay: { on: true }, joined: null };
  useLayAll.setState({ busy: null, said: null, problem: null });
});
const now = () => run.state as unknown as Parameters<typeof saidNow>[1], ALL = ['a', 'b', 'c', 'hand'];

describe('laying all parts', () => {
  it('looks at the largest first, from how each lies and how the app would lay it, and lays them in one step', async () => {
    expect(await layAll({ keys: ALL, whole: true })).toBe(true);
    expect(run.asked).toEqual([{ key: 'b', now: [0, 0, -1], known: [] }, { key: 'c', now: [0, 1, 0], known: [] }, { key: 'a', now: [0, 0, -1], known: [[1, 0, 0]] }]);
    expect(run.laid).toEqual([[{ b: [0, 0, 1] }, true]]);
    const said = saidNow(useLayAll.getState(), now())!;
    expect(said.parts.map((p) => [p.key, p.turned, p.was.stands, p.lies.stands])).toEqual([['a', false, 'stands', 'stands'], ['b', true, 'falls', 'stands'], ['c', false, 'stands', 'stands']]);
    expect(said.byHand).toEqual(['hand']);
    expect(useLayAll.getState().busy).toBeNull();
    expect(run.ended).toBe(2);
  });
  it('lays what lies by hand only when it is asked for: all of them, or the one that was clicked', async () => {
    await layAll({ keys: ALL, whole: true, also: true });
    expect(run.laid).toEqual([[{ hand: [1, 0, 0], b: [0, 0, 1] }, true]]);
    expect(useLayAll.getState().said!.byHand).toEqual([]);
    run.laid = [];
    await layAll({ keys: ['hand'], whole: false });
    expect(run.laid).toEqual([[{ hand: [1, 0, 0] }, true]]);
  });
  it('makes no step to undo when every part stays', async () => {
    await layAll({ keys: ['a', 'c'], whole: true });
    expect(run.laid).toEqual([]);
    expect(useLayAll.getState().said!.parts).toHaveLength(2);
  });
  it('lays one part back as it lay, as chosen by a person, and still says the rest', async () => {
    await layAll({ keys: ALL, whole: true });
    layBack('b');
    expect(run.laid.at(-1)).toEqual([{ b: [0, 0, -1] }, undefined]);
    const said = saidNow(useLayAll.getState(), now())!;
    expect(said.parts.map((p) => [p.key, p.turned, p.cleaner, p.lies.stands])).toEqual([['a', false, false, 'stands'], ['b', false, false, 'falls'], ['c', false, false, 'stands']]);
    layBack('hand');
    expect(run.laid, 'nothing was said of that one').toHaveLength(2);
  });
  it('looks for a tilt only where it is told the layers, tilts only when that is asked for, and stands it up again', async () => {
    const layers = { usualMm: 0.2, nozzleMm: 0.4, gapMm: 0.2 }, tilt = { down: [0, 0.4, -0.9] as Vec3, deg: 25, way: 'back' as const, now: { face: 160, all: 300 }, then: { face: 40, all: 200 }, reachMm: 8, lever: 2.3 }, tilted = (): unknown => saidNow(useLayAll.getState(), now())!.parts[0]!.tilt;
    run.answer = () => ({ ...stays(), tilt });
    await layAll({ keys: ['a'], whole: true, tilting: layers });
    expect(run.asked[0]!.layers).toEqual(layers);
    expect([run.laid, tilted()]).toEqual([[], { ...tilt, on: false }]);
    tiltIt('a', true);
    expect([run.laid.at(-1), tilted()]).toEqual([[{ a: tilt.down }, false, { key: 'a', value: '1' }], { ...tilt, on: true }]);
    tiltIt('a', false);
    expect([run.laid.at(-1), tilted()]).toEqual([[{ a: [0, 0, -1] }, false, { key: 'a', value: null }], { ...tilt, on: false }]);
    run.answer = () => ({ ...stays(), tilt: null });
    await layAll({ keys: ['a'], whole: true, tilting: layers });
    expect(tilted()).toBeUndefined();
    tiltIt('a', true);
    expect(run.laid).toHaveLength(2);
  });
  it('says nothing any more once a part lies otherwise', async () => {
    await layAll({ keys: ALL, whole: true });
    run.state = { ...run.state, lay: { on: true, down: {} } };
    expect(saidNow(useLayAll.getState(), now())).toBeNull();
  });
  it('lays nothing when it is stopped, or something else was changed meanwhile', async () => {
    for (const meanwhile of [stopLaying, () => { run.state = { ...run.state, lay: { on: false } }; }]) {
      let go = (): void => {};
      run.wait = new Promise((yes) => { go = yes; });
      const going = layAll({ keys: ALL, whole: true });
      await vi.waitFor(() => expect(run.asked.length).toBeGreaterThan(0));
      expect(useLayAll.getState().busy).toEqual({ done: 0, all: 3 });
      meanwhile();
      go();
      expect(await going).toBe(false);
      expect([run.laid, useLayAll.getState().busy, useLayAll.getState().said]).toEqual([[], null, null]);
    }
  });
  it('says what went wrong and leaves all as it was', async () => {
    run.answer = () => new Error('No room left.');
    expect(await layAll({ keys: ALL, whole: true })).toBe(false);
    expect(useLayAll.getState()).toMatchObject({ busy: null, said: null, problem: 'No room left.' });
    expect(run.laid).toEqual([]);
  });
});

it('names the parts that were laid on their edge for fins, of those that were asked for', async () => {
  run.answer = (key: string) => (key === 'b' || key === 'c' ? { now: lying([0, 0, -1], 'held'), best: { ...lying([1, 0, 0], 'fins'), fins: { count: 2, mm3: 2000 } }, turned: true, cleaner: false, looked: 2 } : stays());
  expect(finsWanted(ALL)).toEqual([]);
  expect(await layAll({ keys: ALL, whole: true })).toBe(true);
  expect(finsWanted(ALL)).toEqual(['b', 'c']);
  expect(finsWanted(['c'])).toEqual(['c']);
  expect(finsWanted(['a'])).toEqual([]);
});
