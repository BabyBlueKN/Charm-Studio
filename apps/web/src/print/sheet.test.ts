import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../export/client', () => ({ sheetAddInWorker: vi.fn(), sheetAwayInWorker: vi.fn(), sheetDropInWorker: vi.fn(), sheetHeldInWorker: vi.fn(), sheetScaleInWorker: vi.fn(), sheetTurnInWorker: vi.fn() }));
const { sheetAddInWorker, sheetAwayInWorker, sheetDropInWorker, sheetHeldInWorker, sheetScaleInWorker } = await import('../export/client');
const { addFiles, addHeld, choose, hexesOf, itemsOf, loseFile, holdParts, NO_SHEET, painted, rearrange, runNames, setHeight, setHow, sortFiles, stay, turnAway, undoArrange, useSheet, waysFor } = await import('./sheet');
const part = (id: string, hexes = ['#FF0000']) => ({ id, name: id, hexes, painted: hexes.length > 1, sizeMm: [10, 10, 10] as [number, number, number], flat: true });
const file = (name: string): File => new File(['x'], name), now = () => useSheet.getState();
vi.mocked(sheetAddInWorker).mockImplementation(({ id, file: f }) => (f.name.startsWith('bad') ? Promise.reject(new Error('This file is damaged or not complete.')) : Promise.resolve({ parts: [part(`${id} 0`), part(`${id} 1`, ['#00FF00', '#FF0000'])], heightMm: 20, guess: true, ignored: false })));
afterEach(() => useSheet.setState(NO_SHEET, true));

describe('the list of parts from several files', () => {
  it('sorts what is dropped: shapes, what belongs to an OBJ, and the rest', () => {
    const names = (list: readonly { name: string }[]): string[] => list.map((f) => f.name), all = ['a.STL', 'b.obj', 'b.mtl', 'b.png', 'c.txt'].map(file), r = sortFiles(all);
    expect([names(r.models), names(r.beside), r.no]).toEqual([['a.STL', 'b.obj'], ['b.mtl', 'b.png'], ['c.txt']]);
    expect(sortFiles([file('a.stl'), file('x.png')]).no).toEqual(['x.png']);
  });
  it('reads several files one after another, and one that is broken does not keep the others out', async () => {
    await addFiles([file('one.stl'), file('bad.stl'), file('two.3mf'), file('note.txt')]);
    expect(now().files.map((f) => f.name)).toEqual(['one.stl', 'two.3mf']);
    expect(now().problems).toEqual(['note.txt: only 3MF, STL, OBJ and GLB files have parts to print.', 'bad.stl: This file is damaged or not complete.']);
    expect(now().on).toBe(true);
    expect(now().reading).toBeNull();
    expect(itemsOf(now())).toHaveLength(4);
    expect(hexesOf(now())).toEqual(['#FF0000', '#00FF00']);
  });
  it('prints copies, leaves out what is printed already, and forgets the places of what is gone', async () => {
    await addFiles([file('one.stl')]);
    const [a, b] = now().files[0]!.parts.map((p) => p.id) as [string, string];
    choose(a, { copies: 3 });
    stay({ [`${a} 1`]: { plate: 0, at: { x: 1, y: 2, spin: 0 } }, [`${a} 3`]: { plate: 1 }, [`${b} 1`]: { plate: 1 } });
    expect(itemsOf(now()).map((i) => [i.id, i.copy, i.stay?.plate])).toEqual([[a, 1, 0], [a, 2, undefined], [a, 3, 1], [b, 1, 1]]);
    choose(a, { copies: 2 });
    expect(Object.keys(now().stays)).toEqual([`${a} 1`, `${b} 1`]);
    choose(b, { done: true });
    expect(Object.keys(now().stays)).toEqual([`${a} 1`]);
    expect(itemsOf(now())).toHaveLength(2);
    expect(hexesOf(now())).toEqual(['#FF0000']);
    choose(a, { copies: 9999 });
    expect(itemsOf(now())).toHaveLength(50);
    loseFile(now().files[0]!.id);
    expect(now()).toMatchObject({ files: [], choices: {}, stays: {} });
    expect(sheetDropInWorker).toHaveBeenLastCalledWith([a, b]);
  });
  it('gives a file another height, and its parts then find a new place', async () => {
    await addFiles([file('one.stl')]);
    const f = now().files[0]!;
    vi.mocked(sheetScaleInWorker).mockResolvedValueOnce(f.parts.map((p) => ({ ...p, sizeMm: [20, 20, 20] })));
    stay({ [`${f.parts[0]!.id} 1`]: { plate: 0 } });
    await setHeight(f.id, 40);
    expect(sheetScaleInWorker).toHaveBeenCalledWith(f.parts.map((p) => p.id), 2);
    expect(now().files[0]).toMatchObject({ heightMm: 40, guess: false, parts: [{ sizeMm: [20, 20, 20] }, {}] });
    expect(now().stays).toEqual({});
  });
  it('turns a part away from what shows, which then finds a new place, and says when no way is better', async () => {
    await addFiles([file('one.stl')]);
    const [a, b] = now().files[0]!.parts, at = { [`${a!.id} 1`]: { plate: 0 }, [`${b!.id} 1`]: { plate: 1 } };
    stay(at);
    vi.mocked(sheetAwayInWorker).mockResolvedValueOnce(null);
    expect(await turnAway(a!.id, true)).toBe(false);
    expect(now().stays).toEqual(at);
    vi.mocked(sheetAwayInWorker).mockResolvedValueOnce({ ...a!, away: true, sizeMm: [10, 5, 20] });
    expect(await turnAway(a!.id, true)).toBe(true);
    expect(now().files[0]!.parts[0]).toMatchObject({ away: true, sizeMm: [10, 5, 20] });
    expect(Object.keys(now().stays)).toEqual([`${b!.id} 1`]);
  });
  it('offers small parts by themselves when there are others, or a finer nozzle', async () => {
    await addFiles([file('one.stl')]);
    expect(waysFor(now(), true)).toContain('small');
    expect(waysFor(now(), false)).not.toContain('small');
    vi.mocked(sheetScaleInWorker).mockResolvedValueOnce([{ ...now().files[0]!.parts[0]!, sizeMm: [40, 40, 40] }]);
    await setHeight(now().files[0]!.id, 80);
    expect(waysFor(now(), false)).toContain('small');
    // Only large ones: there is nothing to set apart.
    choose(now().files[0]!.parts[1]!.id, { done: true });
    expect(waysFor(now(), true)).not.toContain('small');
  });
  it('names each file by the printer and nozzle it is for, where that is not plain', () => {
    const chosen = { printerId: 'N6', nozzleMm: 0.4 }, short = (p: string): string => ({ N6: 'X2D', N2S: 'A1' })[p] ?? p, of = (printerId: string, nozzleMm = 0.4) => ({ printerId, nozzleMm });
    expect(runNames([of('N6')], chosen, short, false)).toEqual(['']);
    expect(runNames([of('N6'), of('N6', 0.2)], chosen, short, false)).toEqual(['0.4 mm nozzle', '0.2 mm nozzle']);
    expect(runNames([of('N6'), of('N2S')], chosen, short, true)).toEqual(['X2D', 'A1']);
    expect(runNames([of('N6'), of('N2S', 0.2)], chosen, short, true)).toEqual(['X2D, 0.4 mm nozzle', 'A1, 0.2 mm nozzle']);
    // One file, and not for what is chosen above.
    expect(runNames([of('N2S')], chosen, short, true)).toEqual(['A1']);
    expect(runNames([of('N6', 0.2)], chosen, short, false)).toEqual(['0.2 mm nozzle']);
  });
  it('takes the parts of the open model with their filaments', async () => {
    vi.mocked(sheetHeldInWorker).mockResolvedValueOnce({ parts: [part('x 0')], heightMm: 0, guess: false, ignored: false });
    expect(await addHeld({ key: '1', plain: true, hexes: ['#FF0000'] }, 'Toy', [{ productId: 'p', colour: 'Red' }])).toBe(true);
    expect(now()).toMatchObject({ on: true, files: [{ name: 'Toy' }], chosen: { '#FF0000': { productId: 'p', colour: 'Red' } } });
    vi.mocked(sheetHeldInWorker).mockResolvedValueOnce(null);
    expect(await addHeld({ key: '0', plain: true, hexes: [] }, 'Gone', [])).toBe(false);
  });
  it('takes another way to arrange, keeps what is held, and goes back with one Undo', async () => {
    await addFiles([file('one.stl')]);
    const [a, b] = now().files[0]!.parts.map((p) => p.id) as [string, string], put = { [`${a} 1`]: { plate: 0 }, [`${b} 1`]: { plate: 1 } };
    stay(put);
    rearrange({ arrange: 'colour' }, new Set([`${a} 1`]));
    expect(now()).toMatchObject({ arrange: 'colour', stays: { [`${a} 1`]: { plate: 0 } } });
    expect(Object.keys(now().stays)).toHaveLength(1);
    undoArrange();
    expect(now()).toMatchObject({ arrange: 'plates', stays: put, before: null });
    undoArrange();
    expect(now().stays).toEqual(put);
    // After another change there is nothing to go back to: the list is not the same any more.
    rearrange({ arrange: 'height' }, new Set());
    choose(a, { copies: 2 });
    expect(now()).toMatchObject({ arrange: 'height', before: null });
    // What was sent to one printer is forgotten with another pair.
    rearrange({ other: 'N2S' }, new Set());
    rearrange({ sent: { [a]: 1 } }, new Set());
    expect(now().sent).toEqual({ [a]: 1 });
    rearrange({ other: 'N1' }, new Set());
    expect(now().sent).toEqual({});
  });
  it('gives back what was held with the same Undo', async () => {
    await addFiles([file('one.stl')]);
    const [a, b] = now().files[0]!.parts.map((p) => `${p.id} 1`) as [string, string];
    rearrange({ other: 'N2S' }, new Set());
    stay({ [a]: { plate: 0, file: 1 }, [b]: { plate: 0 } });
    holdParts([a], true, true);
    holdParts([b], true);
    // Another second printer: nothing stays on the one before.
    rearrange({ other: 'N1' }, new Set([b]));
    expect([[...now().held], [...now().full], Object.keys(now().stays)]).toEqual([[b], [], [b]]);
    undoArrange();
    expect([[...now().held], [...now().full], now().other]).toEqual([[a, b], [a], 'N2S']);
    expect(now().stays[a]).toEqual({ plate: 0, file: 1 });
    holdParts([a], false);
    expect([[...now().held], [...now().full]]).toEqual([[b], []]);
  });
  it('keeps how single parts print, and what was painted on them, when the plates are arranged again', async () => {
    await addFiles([file('one.stl')]);
    const [a, b] = now().files[0]!.parts.map((p) => p.id) as [string, string];
    stay({ [`${a} 1`]: { plate: 1, file: 1 } });
    setHow(a, { support: 'none', walls: 4 });
    setHow(b, { smooth: true });
    painted({ ...now().files[0]!.parts[0]!, support: { here: false, turned: false, times: 1 } });
    // Neither moves a part from its place.
    expect(now().stays).toEqual({ [`${a} 1`]: { plate: 1, file: 1 } });
    rearrange({ arrange: 'colour' }, new Set());
    expect(now().hows).toEqual({ [a]: { support: 'none', walls: 4 }, [b]: { smooth: true } });
    expect(now().files[0]!.parts[0]!.support).toBeDefined();
    setHow(a, { support: undefined });
    setHow(b, { smooth: undefined });
    expect(now().hows).toEqual({ [a]: { walls: 4 } });
    loseFile(now().files[0]!.id);
    expect(now().hows).toEqual({});
  });
  it('offers only ways that give something of their own', async () => {
    await addFiles([file('one.stl')]);
    // All parts are small, and there is one file.
    expect(waysFor(now())).toEqual(['plates', 'colour', 'height', 'fast']);
    vi.mocked(sheetScaleInWorker).mockResolvedValueOnce([{ ...now().files[0]!.parts[0]!, sizeMm: [40, 20, 20] }]);
    await setHeight(now().files[0]!.id, 40);
    await addFiles([file('two.stl')]);
    expect(waysFor(now())).toEqual(['plates', 'colour', 'small', 'height', 'figure', 'fast']);
  });
});
