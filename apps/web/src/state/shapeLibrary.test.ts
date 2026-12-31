import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { totalArea, type Region } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore } from '@charm-studio/document';
import { ShapeShelf, ShapesBlockedError, ShapesFullError } from '@charm-studio/persistence';
import { libraryLoops } from './cookieLibrary';
import { centred, deleteShape, openCookieShape, parseLibrary, refreshShapes, renameShape, saveCookieShape, saveShape, setShelf, SHAPE_LIBRARY_KEY, shapeProblem, shapeSvg, useShapeLibrary } from './shapeLibrary';
import { piecesRegions } from './designOps';

const store = new Map<string, string>();
let n = 0, db = '';
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  db = `my-shapes-${n++}`;
  setShelf(new ShapeShelf(db));
});
afterEach(() => { vi.restoreAllMocks(); });
const sq = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const solid = (x: number, y: number, s: number): Region => ({ outer: sq(x, y, s), holes: [] });
const now = () => useShapeLibrary.getState();
const pieces = (name: string) => now().shapes.find((s) => s.name === name)!;
const old = (name: string, s: number, savedAt = 1_700_000_000_000 + s) => ({ name, regions: [solid(-s / 2, -s / 2, s)], savedAt });

describe('outlines in my shapes', () => {
  it('are kept at real size, centered; a taken name gets a number; one can be deleted and put back', async () => {
    expect((await saveShape('  Button ', [{ outer: sq(10, 20, 4), holes: [sq(11, 21, 2).reverse()] }])).name).toBe('Button');
    expect(pieces('Button').regions[0]!.outer.map((q) => q[0])).toEqual(expect.arrayContaining([-2, 2]));
    expect(totalArea(pieces('Button').regions)).toBeCloseTo(12, 9);
    expect((await saveShape('Button', [solid(0, 0, 6)])).name).toBe('Button 2');
    expect(totalArea(pieces('Button').regions)).toBeCloseTo(12, 9);
    const back = (await deleteShape(pieces('Button').id!))!;
    expect(now().shapes.map((s) => s.name)).toEqual(['Button 2']);
    await back();
    expect(now().cards!.map((c) => c.name).sort()).toEqual(['Button', 'Button 2']);
    await expect(saveShape('   ', [solid(0, 0, 1)])).rejects.toThrow('name');
    await expect(saveShape('x', [])).rejects.toThrow('nothing');
  });

  it('are merged where they overlap', async () => {
    await saveShape('Two', [solid(0, 0, 2), solid(1, 0, 2)]);
    expect(pieces('Two').regions).toHaveLength(1);
    expect(totalArea(pieces('Two').regions)).toBeCloseTo(6, 9);
    expect(centred([solid(4, 4, 2)])[0]!.outer).toEqual(sq(-1, -1, 2));
  });

  it('are the chosen pieces as they are raised: lines at their width, hidden pieces left out', () => {
    const d = designFromOutlines([solid(0, 0, 4), solid(10, 0, 4)], { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
    d.entities.push({ id: 'ln', kind: 'stroke', treatmentId: d.treatments[0]!.id, widthMm: 1, cap: 'butt', path: { id: 'p', closed: false, points: [{ id: 'a', at: [20, 0] }, { id: 'b', at: [30, 0] }] } });
    d.entities[1]!.excluded = true;
    const rs = piecesRegions(d, d.entities.map((e) => e.id));
    expect(totalArea(rs)).toBeCloseTo(16 + 10, 6);
  });
});

describe('a cookie in my shapes', () => {
  it('is kept whole, renamed, and its lines can go on a stamp like a ready-made shape', async () => {
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'Goat', handle: false, artwork: { detail: [{ outer: sq(-20, -10, 40), holes: [sq(-18, -8, 36).reverse()] }, solid(2, 3, 5)], silhouette: [solid(-20, -10, 40)], source: null } });
    const card = await saveCookieShape(s.project, stampId, 'Goat');
    expect(await renameShape(card.id, 'Kid')).toMatchObject({ name: 'Kid', kind: 'cookie' });
    expect(now().shapes).toEqual([]);
    expect(Object.values((await openCookieShape(card.id)).nodes).map((x) => x.kind)).toEqual(['stamp', 'cutter']);
    const { name, svg } = await shapeSvg(card.id);
    expect(name).toBe('Kid');
    expect(svg).toContain('width="40mm" height="40mm"');
    expect(libraryLoops(svg)).toHaveLength(3);
    await deleteShape(card.id);
    await expect(openCookieShape(card.id)).rejects.toThrow('another window');
  });
});

describe('shapes saved before 2026-12-22', () => {
  it('are taken over once, with their size, name and date, by two windows that start together', async () => {
    store.set(SHAPE_LIBRARY_KEY, JSON.stringify([old('Arrow', 3), old('Button', 7)]));
    await saveShape('Arrow', [solid(0, 0, 1)]);
    setShelf(new ShapeShelf(db));
    await refreshShapes();
    expect(now().shapes.map((s) => s.name)).toEqual(['Arrow', 'Arrow 2', 'Button']);
    expect(pieces('Button')).toMatchObject({ regions: old('Button', 7).regions, savedAt: old('Button', 7).savedAt });
    expect(store.has(SHAPE_LIBRARY_KEY)).toBe(false);
    // The other window had read the old list before it was cleared.
    store.set(SHAPE_LIBRARY_KEY, JSON.stringify([old('Arrow', 3), old('Button', 7)]));
    await refreshShapes();
    expect(now().shapes).toHaveLength(3);
  });

  it('that cannot be read stay where they are, and a deleted one does not come back', async () => {
    const bad = { name: 'x', regions: [{ outer: [[0, 0], [1, 'a'], [1, 1]], holes: [] }], savedAt: 1 };
    store.set(SHAPE_LIBRARY_KEY, JSON.stringify([bad, old('Good', 4), old('Odd date', 4, 1e300)]));
    await refreshShapes();
    expect(now().shapes.map((s) => s.name)).toEqual(['Good', 'Odd date']);
    expect(JSON.parse(store.get(SHAPE_LIBRARY_KEY)!)).toEqual([bad]);
    await deleteShape(pieces('Good').id!);
    expect(now().shapes.map((s) => s.name)).toEqual(['Odd date']);
    store.set(SHAPE_LIBRARY_KEY, 'not json');
    await refreshShapes();
    expect(store.get(SHAPE_LIBRARY_KEY)).toBe('not json');
    expect(parseLibrary('not json')).toEqual([]);
  });

  it('stay there, and can still be used, when there is no room or no storage', async () => {
    const raw = JSON.stringify([old('Arrow', 3)]);
    store.set(SHAPE_LIBRARY_KEY, raw);
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    await refreshShapes();
    expect(store.get(SHAPE_LIBRARY_KEY)).toBe(raw);
    expect(now().shapes.map((s) => s.name)).toEqual(['Arrow']);
    expect(now().problem).toContain('nothing is lost');
    vi.restoreAllMocks();
    const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    setShelf(new ShapeShelf(`${db}-blocked`));
    await refreshShapes();
    expect(now()).toMatchObject({ cards: [], shapes: [{ name: 'Arrow' }] });
    expect(now().problem).toContain('private window');
    open.mockRestore();
    await refreshShapes();
    expect(now()).toMatchObject({ problem: null, cards: [{ name: 'Arrow' }] });
  });
});

it('says what is wrong and what to do', () => {
  expect(shapeProblem('Not saved.', new DOMException('x', 'QuotaExceededError'))).toContain('Save your shapes to a file first');
  expect(shapeProblem('Not saved.', new ShapesFullError())).toContain('My shapes is full');
  expect(shapeProblem('Not saved.', new ShapesBlockedError('x'))).toContain('normal window');
});
