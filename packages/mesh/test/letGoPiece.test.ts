import { describe, expect, it } from 'vitest';
import { letGoDefaults } from '@charm-studio/defaults';
import { LET_GO, letGoPiece, loadEngine, type TriMesh } from '../src';

const D = letGoDefaults, high = (m: TriMesh): number => m.positions.reduce((h, v, i) => (i % 3 === 2 ? Math.max(h, v) : h), 0);
describe('the test of supports that let go', () => {
  it('has small samples of one piece, each with faces that hang', async () => {
    const engine = await loadEngine(), all = letGoPiece(engine, D);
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
  it('makes what stands below a sample only where the way asks for it', async () => {
    const engine = await loadEngine(), all = letGoPiece(engine, D), made = all.filter((s) => s.below);
    expect(made.map((s) => s.way)).toEqual(['teeth', 'wave', 'touch', 'bridge', 'lid']);
    for (const s of made) {
      const solid = (m: TriMesh) => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices })), a = solid(s), b = solid(s.below!), both = a.intersect(b);
      // In one piece, so that it comes off whole, and never in the sample: it would cut its lines there.
      expect(b.decompose(), s.way).toHaveLength(1);
      expect(b.boundingBox().min[2]).toBeCloseTo(0);
      expect(both.volume(), s.way).toBeLessThan(0.001);
      if (s.way === 'teeth') { const tips = b.trimByPlane([0, 0, 1], D.highMm - D.wall.gapMm / 2), each = tips.decompose(); expect(each).toHaveLength(D.wall.teeth); expect(new Set(each.map((t) => t.boundingBox().min[1].toFixed(1))).size).toBe(D.strands.count); for (const t of [tips, ...each]) t.delete(); }
      const gap = D.highMm - high(s.below!);
      if (s.way === 'touch' || s.way === 'teeth') expect(gap).toBeCloseTo(0);
      else expect(gap).toBeCloseTo(D.wall.gapMm);
      for (const m of [a, b, both]) m.delete();
    }
  });
  it('is as high as whole layers, so that the empty layer is exactly one', () => {
    const layers = (mm: number): number => Math.round((mm - 0.2) / D.layerMm - 0.5 + 0.5);
    expect((D.highMm - 0.2) / D.layerMm).toBeCloseTo(layers(D.highMm));
    // A layer is printed where its middle lies in the body: the last one of the wall ends one layer below the sample.
    const last = Math.floor((D.highMm - D.wall.gapMm - 0.2) / D.layerMm + 0.5) * D.layerMm + 0.2;
    expect(D.highMm - last).toBeCloseTo(D.layerMm);
  });
});
