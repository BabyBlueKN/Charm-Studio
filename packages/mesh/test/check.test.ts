import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, faultyEdges, loadEngine, type Engine, type MeshIssueKind, type TriMesh } from '../src/index';
import { box, invert, join, ring, soup, sphere, table } from './shapes';

let engine: Engine;
beforeAll(async () => {
  engine = await loadEngine();
});
const kinds = (m: TriMesh): MeshIssueKind[] => checkMesh(engine, m).issues.map((i) => i.kind);

describe('checkMesh', () => {
  it('finds nothing wrong with clean models', () => {
    for (const m of [box(10, 20, 30), ring(), sphere(10), table(), soup(ring()), join(box(5, 5, 5), box(5, 5, 5, 20))]) {
      expect(checkMesh(engine, m)).toMatchObject({ ready: true, issues: [] });
    }
    expect(checkMesh(engine, box(10, 20, 30)).volumeMm3).toBeCloseTo(6000, 3);
    expect(checkMesh(engine, join(box(5, 5, 5), box(5, 5, 5, 20))).shells).toBe(2);
  });

  it('accepts a hollow model and subtracts the hollow', () => {
    const h = checkMesh(engine, join(sphere(10), invert(sphere(8))));
    expect(h.issues).toEqual([]);
    expect(h.volumeMm3).toBeCloseTo(checkMesh(engine, sphere(10)).volumeMm3 - checkMesh(engine, sphere(8)).volumeMm3, 1);
  });

  it('names each planted fault and refuses the model', () => {
    const hole = sphere(10);
    const flipped = sphere(10);
    flipped.indices.set([flipped.indices[1]!, flipped.indices[0]!]);
    const doubled = box(10, 10, 10);
    const nan = box(10, 10, 10);
    nan.positions[4] = NaN;
    const range = box(10, 10, 10);
    range.indices[4] = 99;
    const cases: [TriMesh, MeshIssueKind][] = [
      [{ ...hole, indices: hole.indices.slice(3) }, 'open'],
      [flipped, 'flipped'],
      [{ ...doubled, indices: Uint32Array.from([...doubled.indices, ...doubled.indices.slice(0, 3)]) }, 'duplicates'],
      [soup(join(box(10, 10, 10), box(10, 10, 10, 10, 10))), 'non-manifold'], // two boxes sharing one edge, without saying which is which
      [invert(sphere(10)), 'inside-out'],
      [join(sphere(10), sphere(10, 48, [7, 1, 2])), 'overlapping-shells'],
      [join(sphere(10), sphere(4)), 'overlapping-shells'], // one wholly inside the other
      [nan, 'bad-numbers'],
      [range, 'bad-numbers'],
    ];
    for (const [m, kind] of cases) {
      const h = checkMesh(engine, m);
      expect(h.issues.map((i) => i.kind), kind).toContain(kind);
      expect(h.ready, kind).toBe(false);
    }
  });

  it('reports a shell that passes through itself without refusing it', () => {
    const m = sphere(10);
    m.positions.set([1.3, 0.7, 15], 0); // bottom tip pulled out through the top
    expect(kinds(m)).toEqual(['self-intersecting']);
    expect(checkMesh(engine, m).ready).toBe(true);
  });

  it('refuses an empty model', () => {
    expect(checkMesh(engine, { positions: new Float32Array(), indices: new Uint32Array() }).ready).toBe(false);
  });

  it('draws two holes in one mesh and counts both when sampled', () => {
    const b = box(10, 10, 10), open = { ...b, indices: b.indices.slice(3) };
    const pair = join(open, { ...open, positions: open.positions.map((v) => v + 50) });
    for (const limit of [6, 1]) {
      const marks = faultyEdges(pair, 0.1, limit);
      expect(marks).toHaveLength(1);
      expect(marks[0]).toMatchObject({ places: 2, sampled: limit < 6 });
      expect(marks[0]!.indices).toHaveLength(36 * limit);
    }
  });

  it('draws every faulty edge, those that hang together as one place', () => {
    const b = box(10, 10, 10), rods = (m: TriMesh): number => m.indices.length / 36, open = { ...b, indices: b.indices.slice(3) }, at = faultyEdges(open, 0.1, 100);
    expect(faultyEdges(b, 0.1, 100)).toEqual([]);
    // The three sides of the triangle that is gone; a rod lies along each, closed by itself.
    expect(at.map(rods)).toEqual([3]);
    expect(checkMesh(engine, { positions: at[0]!.positions, indices: at[0]!.indices.slice(0, 36) })).toMatchObject({ ready: true, issues: [] });
    const gone = [0, 1, 2].map((c) => [0, 1, 2].map((k) => b.positions[3 * b.indices[c]! + k]!)), p = at[0]!.positions;
    for (let r = 0; r < 3; r++) { const mid = [0, 1, 2].map((k) => { let s = 0; for (let i = 0; i < 8; i++) s += p[24 * r + 3 * i + k]! / 8; return s; }); expect(gone.some((c, i) => Math.hypot(...c.map((v, k) => (v + gone[(i + 1) % 3]![k]!) / 2 - mid[k]!)) < 1e-4)).toBe(true); }
    expect(faultyEdges(open, 0.1, 2).reduce((n, m) => n + rods(m), 0)).toBe(2);
    const twice = { ...b, indices: Uint32Array.from([...b.indices, ...b.indices.slice(0, 3)]) };
    expect(faultyEdges(twice, 0.1, 100).reduce((n, m) => n + rods(m), 0)).toBe(checkMesh(engine, twice).issues.find((q) => q.kind === 'non-manifold')!.count);
  });
});
