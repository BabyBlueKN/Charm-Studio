/** A part larger than the printer cut into a grid: how it is asked for, what is said and joined, and that it is kept. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { evenCuts, type GridCounts, type GridCuts, type GridSpan, type Vec3 } from '@charm-studio/mesh';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../state/app', () => ({ toast }));
vi.mock('comlink', async (original) => ({ ...(await original<typeof import('comlink')>()), proxy: <T>(v: T) => v }));

import { besideCut, largest, moveCut } from './gridPlan';
import { cutGrid, dragGridCut, placeGridCut, setGrid, togglePlace, undoModel, useModel, workerForTest } from './model';
import { stepAt } from './newSize';
import { gridAsk, gridRoom, jointKey, readRecipe, withSeams, type CutStep } from './recipe';
import type { GridCutData, PartData } from './worker';

const data = (key: string): PartData => ({ key, volumeMm3: 1000, min: [0, 0, 0], max: [300, 200, 100], picture: {} as PartData['picture'] });
const now = () => useModel.getState(), PLATE = { name: 'a plate', widthMm: 256, depthMm: 256, heightMm: 250 }, ROOM = gridRoom(PLATE);
/** As wide as its box all the way up. */
const SPAN: GridSpan = { rows: 2, at: Float32Array.from([0, 300, 0, 200, 0, 300, 0, 200]) };
/** A worker that cuts a grid of 2 x 2 x 1 in four pieces: two of the joints have a rail. */
function open(joints: GridCutData['joints'], fails = false, caught: GridCutData['caught'] = [], face: number[] = []): unknown[] {
  const asked: unknown[] = [], cells: GridCounts[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]];
  workerForTest({
    gridChoose: async (_: string, want: GridCounts | null) => { asked.push(want); return { cuts: evenCuts(want ?? [2, 1, 1]), span: SPAN }; },
    gridPlaces: async (_: string, cuts: GridCuts) => { asked.push(cuts); return { places: [{ id: 0, positions: Float32Array.from([150, 0, 0]) }], face }; },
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
    setGrid([1, 1, 1], true, ROOM);
    await vi.runAllTimersAsync();
    expect(asked).toEqual([]);
    setGrid([2, 2, 1], false, ROOM);
    await vi.runAllTimersAsync();
    expect([asked, now().places?.length, now().now.cuts.length]).toEqual([[[2, 2, 1], evenCuts([2, 2, 1])], 1, 0]);
    togglePlace(0);
    expect(now().kept).toEqual([]);
  });
  it('makes one step, apart by their places in the grid, with no peg in the way of a rail', async () => {
    const joints = [J('0.1', '0.2', 1), J('0.3', '0.4', 0), J('0.1', '0.3', 1), J('0.2', '0.4', 0)], asked = open(joints);
    setGrid([2, 2, 1], false, ROOM);
    await vi.runAllTimersAsync();
    await cutGrid(PLATE);
    expect(asked.at(-1)).toEqual(['0', gridAsk(evenCuts([2, 2, 1]), PLATE), expect.any(Number)]);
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
    setGrid([2, 2, 1], false, ROOM);
    await vi.runAllTimersAsync();
    await cutGrid(PLATE);
    expect([now().pegs.on, Object.keys(now().pegs.joints ?? {})]).toEqual([true, [jointKey('0.3', '0.4'), jointKey('0.2', '0.3')]]);
  });
  it('says which piece goes in together with the one around it', async () => {
    open([J('0.1', '0.2', 1)], false, [['0.4', '0.2']]);
    setGrid([2, 2, 1], false, ROOM);
    await vi.runAllTimersAsync();
    await cutGrid(PLATE);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Part \d+ inside Part \d+: put in both together\.$/), 'warning', undefined);
  });
  it('says why when it cannot, and leaves the part whole', async () => {
    open([], true);
    setGrid([2, 2, 1], false, ROOM);
    await vi.runAllTimersAsync();
    await cutGrid(PLATE);
    expect([now().problem, now().busy, now().now.parts.length, now().now.cuts]).toEqual(['Choose another number of pieces, so that the cuts lie elsewhere.', null, 1, []]);
  });
});

describe('where the cuts lie', () => {
  const size: Vec3 = [300, 200, 100], part = { min: [0, 0, 0] as Vec3, max: size };
  it('takes as many pieces as the printer needs, and says which cut goes through the face', async () => {
    const asked = open([], false, [], [0]);
    setGrid([2, 1, 1], true, ROOM);
    await vi.runAllTimersAsync();
    expect([asked[0], now().dividing?.grid?.counts, now().dividing?.grid?.face]).toEqual([null, [2, 1, 1], [0]]);
  });
  it('goes along with the hand, is looked at when it stays still, and is cut there, in one step', async () => {
    const asked = open([J('0.1', '0.2', 1)]), share = () => now().dividing!.grid!.cuts!.layers[0]!.x[0]!;
    setGrid([2, 1, 1], false, ROOM);
    await vi.runAllTimersAsync();
    dragGridCut(0, [30, 99, 99], false);
    expect([share(), now().places![0]!.positions[0]]).toEqual([0.6, 180]);
    // Each time from where it was taken hold of.
    dragGridCut(0, [60, 0, 0], false);
    dragGridCut(0, [-30, 0, 0], true);
    expect([share(), now().dividing?.grid?.moved, now().dividing?.grid?.picked]).toEqual([0.4, true, 0]);
    await vi.runAllTimersAsync();
    expect(asked.at(-1)).toEqual({ up: [], layers: [{ x: [0.4], y: [] }] });
    await cutGrid(PLATE);
    expect([(asked.at(-1) as [string, { cuts: GridCuts }])[1].cuts.layers[0]!.x, now().now.cuts.length]).toEqual([[0.4], 1]);
    undoModel();
    expect(now().now.parts.map((p) => p.key)).toEqual(['0']);
  });
  it('is chosen by a click, and moved by a number', async () => {
    open([]);
    setGrid([2, 1, 1], false, ROOM);
    await vi.runAllTimersAsync();
    togglePlace(0);
    expect([now().dividing?.grid?.picked, now().dividing?.grid?.moved]).toEqual([0, false]);
    placeGridCut(0, 0.25);
    expect(now().dividing?.grid?.cuts?.layers[0]!.x).toEqual([0.25]);
  });
  it('stays clear of the next cut and of the ends', () => {
    const cuts = evenCuts([3, 1, 2]), x = (share: number): number => moveCut(cuts, 1, share, size, 15).layers[0]!.x[0]!;
    expect([x(-1), x(0.5), x(2)].map((v) => +v.toFixed(4))).toEqual([0.05, 0.5, 0.6167]);
    expect(moveCut(cuts, 0, 0.3, size, 15)).toEqual({ ...cuts, up: [0.3] });
    expect(moveCut(cuts, 3, 0.4, size, 15).layers[0]).toEqual(cuts.layers[0]);
    // A small part, where each piece could not be as large as that, can still be cut elsewhere than in the middle.
    expect(moveCut(evenCuts([2, 1, 1]), 0, 0, [20, 20, 40], 10).layers[0]!.x).toEqual([0.25]);
  });
  it('counts both possible rails after a cut is moved', () => {
    const cuts = moveCut(evenCuts([3, 1, 2]), 1, 0.1, size, 10);
    const grid = { cuts, span: SPAN, room: [170, 200, 50] as Vec3 };
    expect(besideCut(grid, part, 1).map((p) => p.mm)).toEqual([34.5, 179]);
    expect(largest(grid, part)).toEqual({ size: [179, 200, 50], fits: false });
  });
  it('measures the pieces beside it by the part itself, and says when one is too large', () => {
    // The upper half is only 100 mm wide.
    const span: GridSpan = { rows: 2, at: Float32Array.from([0, 300, 0, 200, 100, 200, 50, 150]) }, cuts = { up: [0.5], layers: [{ x: [0.2], y: [] }, { x: [0.5], y: [] }] };
    expect([0, 1, 2].map((id) => besideCut({ cuts, span }, part, id).map((q) => Math.round(q.mm)))).toEqual([[50, 50], [65, 245], [55, 55]]);
    const big = (room: Vec3) => largest({ cuts, span, room }, part);
    expect(big([250, 250, 250]).size.map(Math.round)).toEqual([245, 200, 50]);
    expect([big([250, 200, 50]), big([200, 250, 50]), big([239, 239, 50]), big([250, 250, 49])].map((q) => q.fits)).toEqual([true, true, false, false]);
  });
});

describe('a grid that is kept', () => {
  const step = withSeams({ part: '0', grid: gridAsk(evenCuts([3, 1, 2]), PLATE) }), read = (grid: unknown) => readRecipe({ version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', grid }], names: {} });
  it('is read back as it was, with the sizes it was made with', () => {
    const r = { version: 1, tallMm: 100, turns: 0, cuts: [step], names: {} };
    expect(readRecipe(JSON.parse(JSON.stringify(r)))).toEqual(r);
    const older = structuredClone(step) as Extract<CutStep, { grid: unknown }>;
    older.grid.sizes.wallMm = 3;
    expect((readRecipe({ ...r, cuts: [older] })!.cuts[0] as typeof older).grid.sizes.wallMm).toBe(3);
  });
  it('is refused when it is damaged', () => {
    const g = gridAsk(evenCuts([3, 1, 2]), PLATE), cuts = (change: (c: GridCuts) => void) => { const c = structuredClone(g.cuts); change(c); return { ...g, cuts: c }; };
    for (const bad of [null, {}, { ...g, cuts: undefined }, { ...g, cuts: evenCuts([1, 1, 1]) }, { ...g, cuts: evenCuts([9, 1, 1]) }, cuts((c) => { c.up = []; }), cuts((c) => { c.layers[0]!.x = [0.7, 0.3]; }), cuts((c) => { c.layers[1]!.y = [1]; }), cuts((c) => { c.layers[1]!.y = ['x' as never]; }), cuts((c) => { c.layers[1] = null as never; }), { ...g, gapMm: -1 }, { ...g, mostMm: undefined }, { ...g, mostMm: [200, 200, 0] }, { ...g, sizes: undefined }, { ...g, sizes: { ...g.sizes, wallMm: 'x' } }, { ...g, sizes: { ...g.sizes, rails: [{ rootMm: 6, headMm: 3, deepMm: 4 }] } }]) expect(read(bad)).toBeNull();
    expect(read(g)).not.toBeNull();
  });
  it('keeps its rails and its number of pieces when the model is made larger: the planes go with the part', () => expect(stepAt(step, 2)).toEqual(step));
});
