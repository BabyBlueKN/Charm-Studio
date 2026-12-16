import { describe, expect, it } from 'vitest';
import { checkMesh, type MeshIssueKind, type TriMesh } from '../src/index';
import { box, invert, join, ring, soup, sphere, table } from './shapes';

const kinds = (m: TriMesh): MeshIssueKind[] => checkMesh(m).issues.map((i) => i.kind);

describe('checkMesh', () => {
  it('finds nothing wrong with clean models', () => {
    for (const m of [box(10, 20, 30), ring(), sphere(10), table(), soup(ring()), join(box(5, 5, 5), box(5, 5, 5, 20))]) {
      expect(checkMesh(m)).toMatchObject({ ready: true, issues: [] });
    }
    expect(checkMesh(box(10, 20, 30)).volumeMm3).toBeCloseTo(6000, 3);
    expect(checkMesh(join(box(5, 5, 5), box(5, 5, 5, 20))).shells).toBe(2);
  });

  it('accepts a hollow model and subtracts the hollow', () => {
    const h = checkMesh(join(sphere(10), invert(sphere(8))));
    expect(h.issues).toEqual([]);
    expect(h.volumeMm3).toBeCloseTo(checkMesh(sphere(10)).volumeMm3 - checkMesh(sphere(8)).volumeMm3, 1);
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
      const h = checkMesh(m);
      expect(h.issues.map((i) => i.kind), kind).toContain(kind);
      expect(h.ready, kind).toBe(false);
    }
  });

  it('reports a shell that passes through itself without refusing it', () => {
    const m = sphere(10);
    m.positions.set([1.3, 0.7, 15], 0); // bottom tip pulled out through the top
    expect(kinds(m)).toEqual(['self-intersecting']);
    expect(checkMesh(m).ready).toBe(true);
  });

  it('refuses an empty model', () => {
    expect(checkMesh({ positions: new Float32Array(), indices: new Uint32Array() }).ready).toBe(false);
  });
});
