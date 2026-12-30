import { describe, expect, it } from 'vitest';
import { loadEngine, RULE_SAMPLES, rulePiece, sampleLabel, type RulePart, type RulePiece, type TriMesh } from '../src';
import { CAPITALS, wordWide } from '../src/letters';

const engine = await loadEngine(), piece = rulePiece(engine), solidOf = (m: TriMesh) => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const boxOf = (m: TriMesh) => { const s = solidOf(m), b = s.boundingBox(); s.delete(); return b; };

describe('the test of the limits', () => {
  it('has small samples of one closed piece each, on the plate', () => {
    expect(piece.samples.map((s) => s.number)).toEqual(RULE_SAMPLES.map((_, i) => i + 1));
    const all: (RulePart | (RulePiece['rack'] & { shape?: undefined; number?: undefined }))[] = [...piece.samples, piece.rack];
    for (const s of all) {
      const solid = solidOf(s), box = solid.boundingBox(), name = s.number ? `sample ${s.number}` : 'rack';
      expect(solid.decompose(), name).toHaveLength(1);
      expect(box.min[2]).toBeCloseTo(0);
      expect(box.max[2]).toBeLessThanOrEqual(30);
      expect(s.at, name).toEqual([(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2].map((v) => expect.closeTo(v, 3)));
      if (s.shape === 'tip') expect(solid.slice(0.1).area(), name).toBeCloseTo(s.size, 1);
      solid.delete();
    }
  });
  it('keeps what may fall away from the rest: each tip in a cell by itself, and the others far behind the rack', () => {
    const rack = solidOf(piece.rack), front = boxOf(piece.rack);
    for (const s of piece.samples) {
      const box = boxOf(s);
      if (s.shape !== 'tip') { expect(box.min[1] - front.max[1], `sample ${s.number}`).toBeGreaterThan(74); continue; }
      // Room all round, and a wall on every side of it.
      const inCell = solidOf(s), apart = rack.minGap(inCell, 10);
      expect(apart, `sample ${s.number}`).toBeGreaterThan(3);
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const probe = engine.Manifold.cube([x ? 16 : 0.2, y ? 16 : 0.2, 0.2], true).translate([s.at[0] + 8 * x, s.at[1] + 8 * y, 6]), hit = rack.intersect(probe); expect(hit.isEmpty(), `sample ${s.number}`).toBe(false); probe.delete(); hit.delete(); }
      inCell.delete();
    }
    rack.delete();
  });
  it('has a number and a short label for each, that fit beside each other', () => {
    expect(RULE_SAMPLES.map((s) => sampleLabel(s).join(' '))).toEqual(['TIP 0.8', 'TIP 1.5', 'TIP 3', 'FOOT 0.8', 'LEG 0.6', 'LEG 3', 'NECK', 'NECK CARE', 'POST', 'POST CARE']);
    for (const s of RULE_SAMPLES) for (const w of sampleLabel(s)) expect(wordWide(w, CAPITALS)).toBeLessThan(18);
  });
});
