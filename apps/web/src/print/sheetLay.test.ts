import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Lying, Position } from '../export/position';
import type { SheetPartSaid } from '../export/sheetParts';

vi.mock('../split/model', () => ({ LANES: 2 }));
vi.mock('../export/client', () => ({ sheetShapeInWorker: vi.fn(), sheetLayInWorker: vi.fn(), sheetLaidBackInWorker: vi.fn() }));
const found = new Map<string, Position>();
vi.mock('./layRun', async (real) => ({ ...await real<typeof import('./layRun')>(), layRunner: () => ({ stop: () => undefined, look: async (keys: readonly string[], shapeOf: (k: string) => Promise<unknown>) => { const got = new Map<string, Position>(); for (const k of keys) if (await shapeOf(k)) got.set(k, found.get(k)!); return got; } }) }));
const { sheetShapeInWorker, sheetLayInWorker, sheetLaidBackInWorker } = await import('../export/client');
const { choose, NO_SHEET, painted, stay, useSheet } = await import('./sheet');
const { laySheet, laySheetBack, NO_LAY, sheetLaid, useSheetLay } = await import('./sheetLay');
const lying = (down: [number, number, number], stands: Lying['stands'] = 'stands'): Lying => ({ down, stands, why: null, air: [], ceilingMm2: 0, outMm: 0, footMm2: 100, heightMm: 20, low: true, seenMm2: 0, hiddenMm2: 0, costMm3: 1 });
const at = (turned: boolean, stands: Lying['stands'] = 'stands'): Position => ({ now: lying([0, 0, -1], turned ? 'falls' : stands), best: lying(turned ? [1, 0, 0] : [0, 0, -1], stands), turned, cleaner: false, looked: 3 });
const part = (id: string): SheetPartSaid => ({ id, name: id, hexes: ['#FF0000'], painted: false, sizeMm: [10, 10, 10], flat: true });
const start = (...ids: string[]): void => useSheet.setState({ ...NO_SHEET, files: [{ id: 'f', name: 'f.stl', heightMm: 10, guess: false, ignored: false, parts: ids.map(part) }] }, true);
const said = () => sheetLaid(useSheetLay.getState(), useSheet.getState().files).map((p) => [p.key, p.turned, p.lies.stands]);
vi.mocked(sheetShapeInWorker).mockImplementation((async (id: string) => (id === 'fixed' ? null : { positions: new Float32Array(9), indices: Uint32Array.from([0, 1, 2]) })) as typeof sheetShapeInWorker);
vi.mocked(sheetLayInWorker).mockImplementation(async (downs) => Object.keys(downs).map((id) => ({ ...part(id), away: true as const })));
vi.mocked(sheetLaidBackInWorker).mockImplementation(async (ids) => ids.map(part));
afterEach(() => { found.clear(); useSheetLay.setState(NO_LAY, true); });

describe('Position for me in the list of several files', () => {
  it('turns what lies better otherwise, says how each lies, and lays all back with one Undo', async () => {
    start('a', 'b', 'fixed');
    found.set('a', at(true)).set('b', at(false, 'held'));
    await laySheet(['a', 'b', 'fixed']);
    expect(sheetLayInWorker).toHaveBeenLastCalledWith({ a: [1, 0, 0] });
    expect(useSheet.getState().files[0]!.parts.map((p) => !!p.away)).toEqual([true, false, false]);
    expect(said()).toEqual([['a', true, 'stands'], ['b', false, 'held']]);
    // What holds itself on support of ours is not turned: no better side is offered for it again.
    expect(useSheetLay.getState().still).toEqual(['fixed']);
    await laySheetBack(['a', 'b', 'fixed'], true);
    expect(sheetLaidBackInWorker).toHaveBeenLastCalledWith(['a']);
    expect(useSheet.getState().files[0]!.parts.some((p) => p.away)).toBe(false);
    expect(said()).toEqual([]);
  });
  it('keeps what it said of the others when one part is asked for, and says nothing of one that changed since', async () => {
    start('a', 'b');
    found.set('a', at(false)).set('b', at(true));
    await laySheet(['a']);
    await laySheet(['b']);
    expect(said().map(([k]) => k)).toEqual(['a', 'b']);
    painted({ ...part('a'), support: { here: true, turned: false, times: 1 } });
    expect(said().map(([k]) => k)).toEqual(['b']);
    await laySheetBack(['b'], false);
    expect(said()).toEqual([['b', false, 'falls']]);
  });
  it('leaves a part alone that was changed while it was looked at', async () => {
    start('a');
    found.set('a', at(true));
    vi.mocked(sheetShapeInWorker).mockImplementationOnce(async () => { painted({ ...part('a'), sizeMm: [20, 20, 20] }); return { positions: new Float32Array(9), indices: Uint32Array.from([0, 1, 2]) }; });
    vi.mocked(sheetLayInWorker).mockClear();
    await laySheet(['a']);
    expect(sheetLayInWorker).not.toHaveBeenCalled();
    expect(said()).toEqual([]);
  });
  it('lays all back with one Undo, however often it was asked for', async () => {
    for (const again of [['a'], ['a', 'b']]) {
      start('a', 'b');
      useSheetLay.setState(NO_LAY, true);
      found.set('a', at(true)).set('b', at(true));
      await laySheet(['a', 'b']);
      // They lie best now.
      found.set('a', at(false)).set('b', at(false));
      await laySheet(again);
      expect(said().map(([, turned]) => turned)).toEqual([true, true]);
      await laySheetBack(['a', 'b'], true);
      expect(useSheet.getState().files[0]!.parts.some((p) => p.away)).toBe(false);
    }
  });
  it('leaves a part alone with Undo whose place is held, and can still lay it back once it is free', async () => {
    start('a', 'b', 'c');
    found.set('a', at(true)).set('b', at(true)).set('c', at(false));
    await laySheet(['a', 'b', 'c']);
    // The place of b is held now, so it is not among those that Undo is for.
    await laySheetBack(['a', 'c'], true);
    expect(sheetLaidBackInWorker).toHaveBeenLastCalledWith(['a']);
    expect(said()).toEqual([['b', true, 'stands']]);
    await laySheetBack(['a', 'b', 'c'], true);
    expect(sheetLaidBackInWorker).toHaveBeenLastCalledWith(['b']);
    expect(useSheet.getState().files[0]!.parts.some((p) => p.away)).toBe(false);
    expect(said()).toEqual([]);
  });
  it('gives the places by hand back with Undo, but not when something was moved since', async () => {
    const place = (x: number) => ({ plate: 1, by: [x, 0, 0], file: 0 }) as unknown as NonNullable<Parameters<typeof stay>[0][string]>, places = { 'a 1': place(1), 'b 1': place(2), 'c 1': place(3) };
    const run = async (): Promise<void> => { start('a', 'b', 'c'); useSheetLay.setState(NO_LAY, true); stay(places); found.set('a', at(true)).set('b', at(true)).set('c', at(false)); await laySheet(['a', 'b', 'c']); };
    await run();
    expect(useSheet.getState().stays).toEqual({ 'c 1': place(3) });
    // One by itself, then the rest.
    await laySheetBack(['a'], false);
    expect(useSheet.getState().stays).toEqual({ 'a 1': place(1), 'c 1': place(3) });
    await laySheetBack(['a', 'b', 'c'], true);
    expect(useSheet.getState().stays).toEqual(places);
    await run();
    stay({ 'a 1': place(7), 'b 1': place(8), 'c 1': place(9) });
    await laySheetBack(['a', 'b', 'c'], true);
    expect(useSheet.getState().stays).toEqual({ 'c 1': place(9) });
  });
});

it('restores a hand placement after another copy count changes', async () => {
  start('a', 'b');
  const places = { 'a 1': { plate: 0, at: { x: 45, y: 40, spin: 0 } } };
  stay(places);
  found.set('a', at(true));
  await laySheet(['a']);
  choose('b', { copies: 2 });
  await laySheetBack(['a'], true);
  expect(useSheet.getState().stays).toEqual(places);
});
