import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Lying, Position } from '../export/position';
import type { SheetPartSaid } from '../export/sheetParts';

vi.mock('../split/model', () => ({ LANES: 2 }));
vi.mock('../export/client', () => ({ sheetShapeInWorker: vi.fn(), sheetLayInWorker: vi.fn(), sheetLaidBackInWorker: vi.fn() }));
const found = new Map<string, Position>();
vi.mock('./layRun', async (real) => ({ ...await real<typeof import('./layRun')>(), layRunner: () => ({ stop: () => undefined, look: async (keys: readonly string[], shapeOf: (k: string) => Promise<unknown>) => { const got = new Map<string, Position>(); for (const k of keys) if (await shapeOf(k)) got.set(k, found.get(k)!); return got; } }) }));
const { sheetShapeInWorker, sheetLayInWorker, sheetLaidBackInWorker } = await import('../export/client');
const { NO_SHEET, painted, useSheet } = await import('./sheet');
const { laySheet, laySheetBack, sheetLaid, useSheetLay } = await import('./sheetLay');
const lying = (down: [number, number, number], stands: Lying['stands'] = 'stands'): Lying => ({ down, stands, why: null, air: [], ceilingMm2: 0, footMm2: 100, heightMm: 20, low: true, seenMm2: 0, hiddenMm2: 0, costMm3: 1 });
const at = (turned: boolean, stands: Lying['stands'] = 'stands'): Position => ({ now: lying([0, 0, -1], turned ? 'falls' : stands), best: lying(turned ? [1, 0, 0] : [0, 0, -1], stands), turned, cleaner: false, looked: 3 });
const part = (id: string): SheetPartSaid => ({ id, name: id, hexes: ['#FF0000'], painted: false, sizeMm: [10, 10, 10], flat: true });
const start = (...ids: string[]): void => useSheet.setState({ ...NO_SHEET, files: [{ id: 'f', name: 'f.stl', heightMm: 10, guess: false, ignored: false, parts: ids.map(part) }] }, true);
const said = () => sheetLaid(useSheetLay.getState(), useSheet.getState().files).map((p) => [p.key, p.turned, p.lies.stands]);
vi.mocked(sheetShapeInWorker).mockImplementation((async (id: string) => (id === 'fixed' ? null : { positions: new Float32Array(9), indices: Uint32Array.from([0, 1, 2]) })) as typeof sheetShapeInWorker);
vi.mocked(sheetLayInWorker).mockImplementation(async (downs) => Object.keys(downs).map((id) => ({ ...part(id), away: true as const })));
vi.mocked(sheetLaidBackInWorker).mockImplementation(async (ids) => ids.map(part));
afterEach(() => { found.clear(); useSheetLay.setState({ busy: null, problem: null, parts: [], of: {}, still: [] }); });

describe('Position for me in the list of several files', () => {
  it('turns what lies better otherwise, says how each lies, and lays all back with one Undo', async () => {
    start('a', 'b', 'fixed');
    found.set('a', at(true)).set('b', at(false, 'held'));
    await laySheet(['a', 'b', 'fixed'], true);
    expect(sheetLayInWorker).toHaveBeenLastCalledWith({ a: [1, 0, 0] });
    expect(useSheet.getState().files[0]!.parts.map((p) => !!p.away)).toEqual([true, false, false]);
    expect(said()).toEqual([['a', true, 'stands'], ['b', false, 'held']]);
    // What holds itself on support of ours is not turned: no better side is offered for it again.
    expect(useSheetLay.getState().still).toEqual(['fixed']);
    await laySheetBack();
    expect(sheetLaidBackInWorker).toHaveBeenLastCalledWith(['a']);
    expect(useSheet.getState().files[0]!.parts.some((p) => p.away)).toBe(false);
    expect(said()).toEqual([]);
  });
  it('keeps what it said of the others when one part is asked for, and says nothing of one that changed since', async () => {
    start('a', 'b');
    found.set('a', at(false)).set('b', at(true));
    await laySheet(['a'], false);
    await laySheet(['b'], false);
    expect(said().map(([k]) => k)).toEqual(['a', 'b']);
    painted({ ...part('a'), support: { here: true, turned: false, times: 1 } });
    expect(said().map(([k]) => k)).toEqual(['b']);
    await laySheetBack(['b']);
    expect(said()).toEqual([['b', false, 'falls']]);
  });
  it('leaves a part alone that was changed while it was looked at', async () => {
    start('a');
    found.set('a', at(true));
    vi.mocked(sheetShapeInWorker).mockImplementationOnce(async () => { painted({ ...part('a'), sizeMm: [20, 20, 20] }); return { positions: new Float32Array(9), indices: Uint32Array.from([0, 1, 2]) }; });
    vi.mocked(sheetLayInWorker).mockClear();
    await laySheet(['a'], true);
    expect(sheetLayInWorker).not.toHaveBeenCalled();
    expect(said()).toEqual([]);
  });
});
