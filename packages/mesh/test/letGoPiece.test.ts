import { describe, expect, it } from 'vitest';
import { LET_GO, letGoPiece, loadEngine } from '../src';

describe('the test of supports that let go', () => {
  it('has small samples of one piece, each with faces that hang', async () => {
    const engine = await loadEngine(), all = letGoPiece(engine);
    expect(all.map((s) => s.number)).toEqual(LET_GO.map((_, i) => i + 1));
    for (const s of all) {
      const solid = new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: s.positions, triVerts: s.indices })), box = solid.boundingBox();
      expect(solid.decompose()).toHaveLength(1);
      expect(box.min[2]).toBeCloseTo(0);
      expect(Math.max(...[0, 1, 2].map((k) => box.max[k]! - box.min[k]!))).toBeLessThan(33);
      expect(s.hidden).toHaveLength(s.indices.length / 3);
      expect(s.hidden).toContain(1);
      solid.delete();
    }
  });
});
