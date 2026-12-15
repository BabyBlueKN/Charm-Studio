import { beforeEach, describe, expect, it } from 'vitest';
import { totalArea } from '@charm-studio/contours';
import { designFromOutlines } from '@charm-studio/document';
import { centred, deleteShape, parseLibrary, saveShape, SHAPE_LIBRARY_KEY, useShapeLibrary } from './shapeLibrary';
import { piecesRegions } from './designOps';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  useShapeLibrary.setState({ shapes: [] });
});
const sq = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

describe('shape library', () => {
  it('saves at real size centred on the origin, replaces by name, deletes, and persists', () => {
    const s = saveShape('  Button ', [{ outer: sq(10, 20, 4), holes: [sq(11, 21, 2).reverse()] }]);
    expect(s.name).toBe('Button');
    expect(s.regions[0]!.outer.map((q) => q[0])).toEqual(expect.arrayContaining([-2, 2]));
    expect(totalArea(s.regions)).toBeCloseTo(12, 9);
    saveShape('Button', [{ outer: sq(0, 0, 6), holes: [] }]);
    saveShape('Arrow', [{ outer: sq(0, 0, 1), holes: [] }]);
    expect(useShapeLibrary.getState().shapes.map((x) => x.name)).toEqual(['Arrow', 'Button']);
    expect(totalArea(useShapeLibrary.getState().shapes[1]!.regions)).toBeCloseTo(36, 9);
    expect(parseLibrary(store.get(SHAPE_LIBRARY_KEY))).toHaveLength(2);
    deleteShape('Arrow');
    expect(parseLibrary(store.get(SHAPE_LIBRARY_KEY)).map((x) => x.name)).toEqual(['Button']);
    expect(() => saveShape('   ', [{ outer: sq(0, 0, 1), holes: [] }])).toThrow('name');
  });

  it('merges overlapping parts and ignores malformed stored data', () => {
    const s = saveShape('Two', [{ outer: sq(0, 0, 2), holes: [] }, { outer: sq(1, 0, 2), holes: [] }]);
    expect(s.regions).toHaveLength(1);
    expect(totalArea(s.regions)).toBeCloseTo(6, 9);
    expect(parseLibrary('not json')).toEqual([]);
    expect(parseLibrary(JSON.stringify([{ name: 'x', regions: [{ outer: [[0, 0], [1, 'a'], [1, 1]], holes: [] }], savedAt: 1 }]))).toEqual([]);
    expect(centred([{ outer: sq(4, 4, 2), holes: [] }])[0]!.outer).toEqual(sq(-1, -1, 2));
  });

  it('saves chosen pieces as they are raised: lines at their width, hidden pieces left out', () => {
    const d = designFromOutlines([{ outer: sq(0, 0, 4), holes: [] }, { outer: sq(10, 0, 4), holes: [] }], { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
    d.entities.push({ id: 'ln', kind: 'stroke', treatmentId: d.treatments[0]!.id, widthMm: 1, cap: 'butt', path: { id: 'p', closed: false, points: [{ id: 'a', at: [20, 0] }, { id: 'b', at: [30, 0] }] } });
    d.entities[1]!.excluded = true;
    const rs = piecesRegions(d, d.entities.map((e) => e.id));
    expect(totalArea(rs)).toBeCloseTo(16 + 10, 6);
  });
});
