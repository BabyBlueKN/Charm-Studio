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
      // Teeth: so many reach up to the sample, in turn on every strand, each about as long as the slicer keeps; all the rest of the wall stays a layer below. Lifted by half the gap, only the teeth are in the sample.
      if (s.way === 'teeth') { const lifted = b.translate([0, 0, D.wall.gapMm / 2]), tips = lifted.intersect(a), each = tips.decompose(), pitch = 2 * D.strands.radiusMm - D.strands.overlapMm; expect(each).toHaveLength(D.wall.teeth); expect(new Set(each.map((t) => Math.round(((t.boundingBox().min[1] + t.boundingBox().max[1]) / 2 - D.strands.radiusMm) / pitch))).size).toBe(D.strands.count); for (const t of each) { const q = t.boundingBox(); expect(Math.hypot(q.max[0] - q.min[0], q.max[1] - q.min[1])).toBeGreaterThan(D.wall.toothLongMm - 0.3); } for (const t of [lifted, tips, ...each]) t.delete(); }
      const gap = D.highMm - high(s.below!);
      // A tooth goes a little up the side of its strand, as wide as it is.
      if (s.way === 'touch') expect(gap).toBeCloseTo(0);
      else if (s.way === 'teeth') { expect(gap).toBeLessThanOrEqual(0); expect(gap).toBeGreaterThan(-D.strands.radiusMm / 4); }
      else if (s.way === 'wave') {
        // The wave goes up between the strands, but keeps its room everywhere: upward, and sideways below a round strand.
        const meets = (dy: number, dz: number): number => { const m = b.translate([0, dy, dz]), c = m.intersect(a), v = c.volume(); m.delete(); c.delete(); return v; };
        expect(meets(0, D.wall.gapMm - 0.01)).toBeLessThan(0.001);
        expect(meets(0, D.wall.gapMm + 0.03)).toBeGreaterThan(0.001);
        for (const dy of [-1, 1]) expect(meets(dy * (D.wall.sideMm - 0.03), D.wall.gapMm - 0.01)).toBeLessThan(0.001);
      } else expect(gap).toBeCloseTo(D.wall.gapMm);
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
