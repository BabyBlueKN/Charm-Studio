import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOW_KEYS, withoutKeys } from '@charm-studio/printopt';
import type { SheetJob } from '../export/worker';

vi.mock('../export/client', () => ({ sheetAddInWorker: vi.fn(), sheetDrawnInWorker: vi.fn(), sheetDropInWorker: vi.fn(), sheetHeldInWorker: vi.fn(), sheetScaleInWorker: vi.fn(), sheetTurnInWorker: vi.fn() }));
const { sheetAddInWorker, sheetDrawnInWorker, sheetDropInWorker, sheetHeldInWorker, sheetScaleInWorker } = await import('../export/client');
const { addFiles, addHeld, asMade, changeOwns, choose, hexesOf, itemName, itemsOf, loseFile, holdParts, NO_SHEET, ownsOf, painted, namesIn, partNames, rearrange, runNames, setDesigned, setHeight, setHow, setOwns, setSize, setSupport, setThinTops, sortFiles, stay, undoArrange, useSheet, waysFor, withOwns } = await import('./sheet');
const part = (id: string, hexes = ['#FF0000']) => ({ id, name: id, hexes, painted: hexes.length > 1, sizeMm: [10, 10, 10] as [number, number, number], flat: true });
const file = (name: string): File => new File(['x'], name), now = () => useSheet.getState();
vi.mocked(sheetAddInWorker).mockImplementation(({ id, file: f }) => (f.name.startsWith('bad') ? Promise.reject(new Error('This file is damaged or not complete.')) : Promise.resolve({ parts: [part(`${id} 0`), part(`${id} 1`, ['#00FF00', '#FF0000'])], heightMm: 20, guess: true, ignored: false })));
afterEach(() => useSheet.setState(NO_SHEET, true));

describe('the list of parts from several files', () => {
  it('keeps the layers and the filling of all parts and of single ones, beside their walls', async () => {
    await addFiles([file('one.stl')]);
    const id = now().files[0]!.parts[0]!.id;
    setHow(id, { walls: 4 });
    changeOwns(null, 'follow_layers', '1');
    changeOwns(id, 'sparse_infill_density', '40%');
    // A level takes the place of the number.
    changeOwns(id, 'fill_places', 'strong');
    expect(ownsOf(now())).toEqual({ all: { follow_layers: '1' }, parts: { [id]: { fill_places: 'strong' } } });
    expect(now().hows[id]).toEqual({ walls: 4, own: { fill_places: 'strong' } });
    changeOwns(id, 'fill_places', null);
    expect(now().hows[id]).toEqual({ walls: 4 });
    setOwns({ all: {}, parts: { [id]: { print_turn: '2' } } });
    expect([now().all, now().hows[id]]).toEqual([{}, { walls: 4, own: { print_turn: '2' } }]);
    setOwns({ all: {}, parts: {} });
    expect(now().hows).toEqual({ [id]: { walls: 4 } });
  });
  it('takes along what was chosen on the page of a model, each part with its own before that of all', async () => {
    vi.mocked(sheetHeldInWorker).mockResolvedValueOnce({ parts: [{ ...part('held 0'), own: { fill_places: 'light' } }, part('held 1')], heightMm: 0, guess: false, ignored: false });
    await addHeld({ key: '1', plain: true, hexes: [] }, 'Toy', [], { sparse_infill_density: '30%', follow_layers: '2', layer_height: '0.12' });
    expect(now().hows).toEqual({ 'held 0': { own: { follow_layers: '2', layer_height: '0.12', fill_places: 'light' } }, 'held 1': { own: { sparse_infill_density: '30%', follow_layers: '2', layer_height: '0.12' } } });
  });
  describe('a file that prints as its designer set it', () => {
    const thin = { own: { layer_height: '0.12', wall_loops: '4', brim_type: 'outer_only' }, support: true }, bare = { own: { layer_height: '0.12' }, support: false };
    const made = (): void => void vi.mocked(sheetAddInWorker).mockImplementationOnce(({ id }) => Promise.resolve({ parts: [{ ...part(`${id} 0`), file: thin }, { ...part(`${id} 1`), file: bare }], heightMm: 20, guess: false, ignored: true, notTaken: '' }));
    const how = (file: number, k: number) => now().hows[now().files[file]!.parts[k]!.id];
    it('brings its settings and its support, and no support to other files', async () => {
      await addFiles([file('one.stl')]);
      made();
      await addFiles([file('two.3mf')]);
      await addFiles([file('three.stl')]);
      expect(now().support).toBe(true);
      expect([how(1, 0), how(1, 1)]).toEqual([{ walls: 4, own: { layer_height: '0.12', brim_type: 'outer_only' } }, { own: { layer_height: '0.12' }, support: 'none' }]);
      expect([how(0, 0), how(0, 1), how(2, 0), how(2, 1)]).toEqual(Array(4).fill({ support: 'none' }));
    });
    it('prints as all others once that is unticked, and the support goes too', async () => {
      await addFiles([file('one.stl')]);
      setHow(now().files[0]!.parts[1]!.id, { support: 'none', walls: 3 });
      made();
      await addFiles([file('two.3mf')]);
      const id = now().files[1]!.id;
      asMade(id, false);
      expect([now().support, now().hows]).toEqual([false, { [now().files[0]!.parts[1]!.id]: { support: 'none', walls: 3 } }]);
      asMade(id, true);
      loseFile(id);
      expect([now().support, Object.keys(now().hows)]).toEqual([false, [now().files[0]!.parts[1]!.id]]);
    });
    it('leaves support alone that a person turned on', async () => {
      await addFiles([file('one.stl')]);
      setSupport(true);
      made();
      await addFiles([file('two.3mf')]);
      expect(how(0, 0)).toBeUndefined();
      asMade(now().files[1]!.id, false);
      expect(now().support).toBe(true);
    });
    it('gives no support of one file to another that is unticked, and ticks it again as it was', async () => {
      made();
      await addFiles([file('one.3mf')]);
      vi.mocked(sheetAddInWorker).mockImplementationOnce(({ id }) => Promise.resolve({ parts: [{ ...part(`${id} 0`), file: bare }], heightMm: 20, guess: false, ignored: true, notTaken: '' }));
      await addFiles([file('two.3mf')]);
      const id = now().files[1]!.id, as = { own: { layer_height: '0.12' }, support: 'none' };
      expect(how(1, 0)).toEqual(as);
      asMade(id, false);
      expect([now().support, how(1, 0)]).toEqual([true, { support: 'none' }]);
      asMade(id, true);
      expect(how(1, 0)).toEqual(as);
      // One that asks itself has its support back.
      const first = now().files[0]!.id;
      made();
      await addFiles([file('three.3mf')]);
      asMade(first, false);
      expect([how(0, 0), how(0, 1)]).toEqual([{ support: 'none' }, { support: 'none' }]);
      asMade(first, true);
      expect([how(0, 0)!.support, how(0, 1)!.support]).toEqual([undefined, 'none']);
    });
    it('gives all parts the support that a person turns on, but for where none was chosen', async () => {
      await addFiles([file('one.stl')]);
      made();
      await addFiles([file('two.3mf')]);
      setHow(now().files[0]!.parts[1]!.id, { support: 'none' });
      setSupport(false);
      setSupport(true);
      expect([how(0, 0), how(0, 1), how(1, 1)?.support]).toEqual([undefined, { support: 'none' }, 'none']);
      loseFile(now().files[1]!.id);
      expect([now().support, how(0, 0)]).toEqual([true, undefined]);
    });
    it('makes all of its parts larger or smaller by one ratio, also by the height of the finished figure', async () => {
      made();
      await addFiles([file('one.3mf')]);
      const { id, parts } = now().files[0]!, ids = parts.map((p) => p.id), sizes = () => vi.mocked(sheetScaleInWorker).mock.calls.filter(([of]) => of[0] === ids[0]).map(([of, by]) => [of.length, by]);
      vi.mocked(sheetScaleInWorker).mockResolvedValue([...parts]);
      await setSize(id, 0.5);
      setDesigned(id, 144);
      expect(now().files[0]!.maker).toMatchObject({ on: true, size: 0.5, tallMm: 144 });
      // From the file's own size, not from what it was made before.
      await setSize(id, 120 / 144);
      await setSize(id, 120 / 144);
      await setSize(id, 0);
      expect(sizes()).toEqual([[2, 0.5], [2, expect.closeTo(120 / 144 / 0.5, 9)]]);
      expect(now().files[0]!.maker!.size).toBeCloseTo(0.8333, 3);
      vi.mocked(sheetScaleInWorker).mockReset();
    });
    it('puts on the support that its designer painted, and takes it off again', async () => {
      vi.mocked(sheetAddInWorker).mockImplementationOnce(({ id }) => Promise.resolve({ parts: [{ ...part(`${id} 0`), file: { ...thin, drawn: true } }, { ...part(`${id} 1`), file: bare }], heightMm: 20, guess: false, ignored: true, notTaken: '' }));
      const support = { here: true, turned: false, times: 1 };
      vi.mocked(sheetDrawnInWorker).mockImplementation((ids, on) => Promise.resolve(ids.map((id) => ({ ...part(id), file: { ...thin, drawn: true as const }, ...(on && { support }) }))));
      await addFiles([file('one.3mf')]);
      const { id } = now().files[0]!, said = () => now().files[0]!.parts.map((p) => p.support);
      await vi.waitFor(() => expect(said()).toEqual([support, undefined]));
      asMade(id, false);
      await vi.waitFor(() => expect(said()).toEqual([undefined, undefined]));
      expect(vi.mocked(sheetDrawnInWorker).mock.calls).toEqual([[[`${id} 0`], true], [[`${id} 0`], false]]);
    });
    it('keeps what a person chose for a part of it', async () => {
      made();
      await addFiles([file('one.3mf')]);
      const { id, parts } = now().files[0]!;
      changeOwns(parts[0]!.id, 'sparse_infill_density', '40%');
      asMade(id, false);
      expect(how(0, 0)).toEqual({ own: { sparse_infill_density: '40%' } });
      asMade(id, true);
      expect(how(0, 0)).toEqual({ walls: 4, own: { layer_height: '0.12', brim_type: 'outer_only', sparse_infill_density: '40%' } });
    });
  });
  it('gives thin layers to rounded tops only, and moves them when the part gets another size', async () => {
    await addFiles([file('one.stl')]);
    const { id, parts } = now().files[0]!, [head, arm] = parts as [typeof parts[number], typeof parts[number]];
    useSheet.setState({ files: [{ ...now().files[0]!, parts: [{ ...head, roundTop: 50 }, arm] }] });
    changeOwns(head.id, 'layer_height', '0.16');
    setThinTops(id, true);
    expect(now().hows).toEqual({ [head.id]: { own: { layer_height: '0.16', fine_from: '50' } } });
    vi.mocked(sheetScaleInWorker).mockResolvedValueOnce([{ ...head, roundTop: 25 }, arm]);
    await setHeight(id, 10);
    expect(now().hows[head.id]!.own).toEqual({ layer_height: '0.16', fine_from: '25' });
    setThinTops(id, false);
    expect(now().hows).toEqual({ [head.id]: { own: { layer_height: '0.16' } } });
    // A height that a person set stays.
    changeOwns(head.id, 'fine_from', '30');
    setThinTops(id, true);
    setThinTops(id, false);
    expect(now().hows[head.id]!.own!.fine_from).toBe('30');
  });
  it('names the file of a part only where two files have one of that name', () => {
    const files = [['a', 'Robot.obj', ['arm', 'head']], ['b', 'House.3mf', ['arm', 'arm', 'door']]].map(([id, name, parts]) => ({ id: id as string, name: name as string, heightMm: 0, guess: false, ignored: false, parts: (parts as string[]).map((n, i) => ({ ...part(`${id as string} ${i}`), name: n })) }));
    const names = partNames(files);
    expect([...names.values()]).toEqual(['arm (Robot)', 'head', 'arm (House)', 'arm (House)', 'door']);
    // Two with one name that measure otherwise have their size behind it; twice the same one does not.
    const sized = (...list: [number, number, number][]) => namesIn({ parts: list.map((sizeMm, i) => ({ ...part(`c ${i}`), name: 'Column', sizeMm })) });
    expect(sized([12, 12, 31.2], [71, 12, 12], [12, 12, 31.1])).toEqual(['Column, 31 mm', 'Column, 71 mm', 'Column, 31 mm']);
    expect(sized([12, 20, 31], [12, 14, 31])).toEqual(['Column, 31 × 20 × 12 mm', 'Column, 31 × 14 × 12 mm']);
    expect([itemName(names, { id: 'a 0', copy: 1 }), itemName(names, { id: 'b 2', copy: 3 })]).toEqual(['arm (Robot)', 'door 3']);
  });
  it('sorts what is dropped: shapes, what belongs to an OBJ, and the rest', () => {
    const names = (list: readonly { name: string }[]): string[] => list.map((f) => f.name), all = ['a.STL', 'b.obj', 'b.mtl', 'b.png', 'c.txt'].map(file), r = sortFiles(all);
    expect([names(r.models), names(r.beside), r.no]).toEqual([['a.STL', 'b.obj'], ['b.mtl', 'b.png'], ['c.txt']]);
    expect(sortFiles([file('a.stl'), file('x.png')]).no).toEqual(['x.png']);
  });
  it('reads several files one after another, and one that is broken does not keep the others out', async () => {
    await addFiles([file('one.stl'), file('bad.stl'), file('two.3mf'), file('note.txt')]);
    expect(now().files.map((f) => f.name)).toEqual(['one.stl', 'two.3mf']);
    expect(now().problems).toEqual(['note.txt: only 3MF, STL, OBJ, GLB and Charm Studio files have parts to print.', 'bad.stl: This file is damaged or not complete.']);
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
    // A plate that was closed with it takes other parts again, also after Undo.
    stay({ [a]: { plate: 0, full: true } });
    holdParts([a], true, true);
    rearrange({ arrange: 'height' }, new Set([a, b]));
    holdParts([a], false);
    expect(now().stays[a]).toEqual({ plate: 0 });
    undoArrange();
    expect(now().stays[a]).toEqual({ plate: 0 });
    // Let go after another way to arrange: Undo does not hold it again.
    rearrange({ arrange: 'height' }, new Set([b]));
    holdParts([b], false);
    undoArrange();
    expect([[...now().held], now().arrange]).toEqual([[], 'plates']);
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

describe('the same job with other choices', () => {
  const job = { title: 'Several files', items: [{ id: 'a 0', copy: 1 }, { id: 'a 0', copy: 2 }, { id: 'b 0', copy: 1 }], own: { follow_layers: '1' }, hows: { 'a 0': { walls: 4, own: { fill_range: '2-4:60%', free_edge: '1' } }, 'b 0': { own: { fill_places: 'strong' } } } } as unknown as SheetJob;

  it('asks for the same job without what is chosen for how each part prints, and keeps the rest', () => {
    const before = withOwns(job, (v) => withoutKeys(v, HOW_KEYS));
    expect(before.own).toBeUndefined();
    expect(before.hows).toEqual({ 'a 0': { walls: 4, own: { free_edge: '1' } } });
    expect(before.items).toBe(job.items);
  });
  it('asks for variable layers of all, or of a part that has nothing of its own yet', () => {
    const on = (which: string | null): SheetJob => withOwns({ ...job, own: {}, hows: {} }, (v, id) => (id === which ? { ...v, follow_layers: '1' } : v));
    expect([on(null).own, on(null).hows]).toEqual([{ follow_layers: '1' }, undefined]);
    expect([on('b 0').own, on('b 0').hows]).toEqual([undefined, { 'b 0': { own: { follow_layers: '1' } } }]);
  });
});

it('forgets a filament only when its last file leaves', async () => {
  await addFiles([file('a.stl'), file('b.stl')]);
  const [a, b] = now().files, red = { productId: '1', colour: 'Red' };
  useSheet.setState({ chosen: { '#FF0000': red } });
  choose(b!.parts[0]!.id, { done: true });
  loseFile(a!.id);
  expect(now().chosen['#FF0000']).toEqual(red);
  loseFile(b!.id);
  expect(now().chosen).toEqual({});
});
