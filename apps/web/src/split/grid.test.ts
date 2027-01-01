/** A part larger than the printer cut into a grid: how it is asked for, what is said and joined, and that it is kept. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GridCounts } from '@charm-studio/mesh';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../state/app', () => ({ toast }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { cutGrid, setGrid, togglePlace, undoModel, useModel, workerForTest } from './model';
import { stepAt } from './newSize';
import { gridAsk, jointKey, readRecipe, withSeams, type CutStep } from './recipe';
import type { GridCutData, PartData } from './worker';

const data = (key: string): PartData => ({ key, volumeMm3: 1000, min: [0, 0, 0], max: [300, 200, 100], picture: {} as PartData['picture'] });
const now = () => useModel.getState(), PLATE = { name: 'a plate', widthMm: 256, depthMm: 256, heightMm: 250 };
/** A worker that cuts a grid of 2 x 2 x 1 in four pieces: two of the joints have a rail. */
function open(joints: GridCutData['joints'], fails = false, caught: GridCutData['caught'] = []): unknown[] {
  const asked: unknown[] = [], cells: GridCounts[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]];
  workerForTest({
    gridPlaces: (_: string, counts: GridCounts) => { asked.push(counts); return [{ id: 0 }]; },
    gridCut: async (key: string, grid: unknown, fix: number) => {
      asked.push([key, grid, fix]);
      if (fails) throw new Error('Choose another number of pieces, so that the cuts lie elsewhere.');
      return { parts: cells.map((cell, i) => ({ ...data(`${key}.${i + 1}`), side: 0, cell })), places: [], at: null, movedMm: 0, joints, joined: 0, caught };
    },
    forget: async () => undefined, noPegs: async () => undefined, holdParts: async () => undefined, letParts: async () => undefined, prepare: async () => undefined,
  } as never);
  const part = { ...data('0'), number: 0, way: [0, 0, 0], shape: {} };
  useModel.setState({ phase: 'open', busy: null, problem: null, health: { ready: true } as never, now: { parts: [part], cuts: [] } as never, past: [], future: [], selected: '0', pegs: { on: false, gapMm: 0.15 }, names: {}, locks: {}, hidden: [] });
  return asked;
}
const J = (a: string, b: string, rails: number, level = false): GridCutData['joints'][number] => ({ parts: [a, b], rails, level });
beforeEach(() => { toast.mockClear(); vi.stubGlobal('window', globalThis); vi.useFakeTimers(); return () => { vi.useRealTimers(); vi.unstubAllGlobals(); }; });

describe('cutting a part into a grid', () => {
  it('shows where it would cut, changes nothing, and leaves no single place out', async () => {
    const asked = open([]);
    setGrid([1, 1, 1], true);
    await vi.runAllTimersAsync();
    expect(asked).toEqual([]);
    setGrid([2, 2, 1], false);
    await vi.runAllTimersAsync();
    expect([asked, now().places?.length, now().now.cuts.length]).toEqual([[[2, 2, 1]], 1, 0]);
    togglePlace(0);
    expect(now().kept).toEqual([]);
  });
  it('makes one step, apart by their places in the grid, with no peg in the way of a rail', async () => {
    const joints = [J('0.1', '0.2', 1), J('0.3', '0.4', 0), J('0.1', '0.3', 1), J('0.2', '0.4', 0)], asked = open(joints);
    setGrid([2, 2, 1], true);
    await cutGrid(PLATE);
    expect(asked.at(-1)).toEqual(['0', gridAsk([2, 2, 1], PLATE), expect.any(Number)]);
    const { now: { parts, cuts }, pegs, problem } = now();
    expect([problem, parts.map((p) => p.key), cuts.length]).toEqual([null, ['0.1', '0.2', '0.3', '0.4'], 1]);
    expect(parts.map((p) => p.way.map(Math.sign))).toEqual([[-1, -1, 0], [1, -1, 0], [-1, 1, 0], [1, 1, 0]]);
    // The last joint has no rail, but both of its pieces go onto rails of others.
    expect(Object.keys(pegs.joints ?? {}).sort()).toEqual(joints.map((j) => jointKey(...j.parts)).sort());
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('2 joints have no room for a rail'), 'warning', undefined);
    undoModel();
    expect([now().now.parts.map((p) => p.key), now().pegs.on]).toEqual([['0'], false]);
  });
  it('holds layers, and two pieces without any rail, with pegs', async () => {
    open([J('0.1', '0.2', 0), J('0.3', '0.4', 1), J('0.1', '0.3', 0, true), { ...J('0.2', '0.3', 0, true), bare: true }]);
    setGrid([2, 1, 2], true);
    await cutGrid(PLATE);
    expect([now().pegs.on, Object.keys(now().pegs.joints ?? {})]).toEqual([true, [jointKey('0.3', '0.4'), jointKey('0.2', '0.3')]]);
  });
  it('says which piece goes in together with the one around it', async () => {
    open([J('0.1', '0.2', 1)], false, [['0.4', '0.2']]);
    setGrid([2, 2, 1], true);
    await cutGrid(PLATE);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Part \d+ inside Part \d+: put in both together\.$/), 'warning', undefined);
  });
  it('says why when it cannot, and leaves the part whole', async () => {
    open([], true);
    setGrid([2, 2, 1], true);
    await cutGrid(PLATE);
    expect([now().problem, now().busy, now().now.parts.length, now().now.cuts]).toEqual(['Choose another number of pieces, so that the cuts lie elsewhere.', null, 1, []]);
  });
});

describe('a grid that is kept', () => {
  const step = withSeams({ part: '0', grid: gridAsk([3, 1, 2], PLATE) }), read = (grid: unknown) => readRecipe({ version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', grid }], names: {} });
  it('is read back as it was, with the sizes it was made with', () => {
    const r = { version: 1, tallMm: 100, turns: 0, cuts: [step], names: {} };
    expect(readRecipe(JSON.parse(JSON.stringify(r)))).toEqual(r);
    const older = structuredClone(step) as Extract<CutStep, { grid: unknown }>;
    older.grid.sizes.wallMm = 3;
    expect((readRecipe({ ...r, cuts: [older] })!.cuts[0] as typeof older).grid.sizes.wallMm).toBe(3);
  });
  it('is refused when it is damaged', () => {
    const g = gridAsk([3, 1, 2], PLATE);
    for (const bad of [null, {}, { ...g, counts: [1, 1, 1] }, { ...g, counts: [2, 1] }, { ...g, counts: [2, 1.5, 1] }, { ...g, counts: [2, 1, 99] }, { ...g, gapMm: -1 }, { ...g, mostMm: undefined }, { ...g, mostMm: [200, 200, 0] }, { ...g, sizes: undefined }, { ...g, sizes: { ...g.sizes, wallMm: 'x' } }, { ...g, sizes: { ...g.sizes, rails: [{ rootMm: 6, headMm: 3, deepMm: 4 }] } }]) expect(read(bad)).toBeNull();
    expect(read(g)).not.toBeNull();
  });
  it('keeps its rails and its number of pieces when the model is made larger: the planes go with the part', () => expect(stepAt(step, 2)).toEqual(step));
});
