import { describe, expect, it } from 'vitest';
import { loadEngine, RULE_SAMPLES, rulePiece } from '../src';

describe('the test of the limits', () => {
  it('has small samples of one closed piece each, on the plate', async () => {
    const engine = await loadEngine(), all = rulePiece(engine);
    expect(all.map((s) => s.number)).toEqual(RULE_SAMPLES.map((_, i) => i + 1));
    for (const s of all) {
      const solid = new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: s.positions, triVerts: s.indices })), box = solid.boundingBox();
      expect(solid.decompose(), `sample ${s.number}`).toHaveLength(1);
      expect(box.min[2]).toBeCloseTo(0);
      expect(box.max[2]).toBeLessThanOrEqual(30);
      if (s.shape === 'tip') expect(solid.slice(0.1).area(), `sample ${s.number}`).toBeCloseTo(s.size, 1);
      solid.delete();
    }
  });
});
