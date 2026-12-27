/** The test piece for how our own support holds a part (W-65): that each block has the contact it is meant to compare, looked at on its solids. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { contactTestDefaults, propDefaults, shellWayDefaults } from '../../defaults/src/index';
import { checkMesh, contactPiece, loadEngine, type ContactBlock, type Engine, type TriMesh } from '../src';

let engine: Engine, blocks: ContactBlock[];
const props = { ...propDefaults.sizes, ...propDefaults.filaments.PLA };
beforeAll(async () => { engine = await loadEngine(); blocks = contactPiece(engine, props, { ...contactTestDefaults, wallMm: shellWayDefaults.wallMm, crestMm: shellWayDefaults.crestMm }); });
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }));
const lowest = (m: TriMesh): number => m.positions.reduce((a, v, i) => (i % 3 === 2 ? Math.min(a, v) : a), Infinity);

describe('the test piece for the contact of support', () => {
  it('has seven blocks with a letter each, closed and flat on the plate', () => {
    expect(blocks.map((b) => [b.letter, b.slope, b.contact])).toEqual([['A', true, 'grown'], ['B', true, 'touch'], ['C', true, 'press'], ['D', false, 'grown'], ['E', false, 'touch'], ['F', false, 'gap'], ['G', true, 'touch']]);
    for (const b of blocks) for (const m of [b.part, ...(b.support ? [b.support] : [])]) {
      expect(checkMesh(engine, m), b.letter).toMatchObject({ ready: true, shells: 1 });
      expect(lowest(m), b.letter).toBeCloseTo(0, 6);
    }
  });
  it('differs only in the contact: one with the part, ending at its face, a tenth inside it, or an empty layer below it', () => {
    const of = (l: string): ContactBlock => blocks.find((b) => b.letter === l)!;
    expect(['A', 'D'].map((l) => of(l).support)).toEqual([null, null]);
    for (const l of ['B', 'C', 'E', 'F', 'G']) {
      const b = of(l), part = solidOf(b.part), support = solidOf(b.support!), inside = part.intersect(support).volume(), nearer = (mm: number): boolean => part.intersect(support.translate(b.slope ? [0, -mm, 0] : [0, 0, mm])).volume() > 1e-3;
      if (l === 'C') expect(inside).toBeGreaterThan(8 * props.neckMm * 0.6 * contactTestDefaults.pressMm * 0.8);
      else expect(inside, l).toBeLessThan(1e-3);
      if (l === 'B' || l === 'E' || l === 'G') expect(nearer(0.02), l).toBe(true);
      if (l === 'F') expect([nearer(props.gapLayers * props.layerMm - 0.02), nearer(props.gapLayers * props.layerMm + 0.02)]).toEqual([false, true]);
      // The same blocks without what holds them.
      const twin = solidOf(of(b.slope ? 'B' : 'E').part);
      expect(part.volume() / twin.volume(), l).toBeCloseTo(1, 2);
    }
  });
});
