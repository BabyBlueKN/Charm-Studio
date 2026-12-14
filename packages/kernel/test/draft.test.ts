/** Tapered raised detail with root fillet (Phase 3): exact facet solids. */
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, measureVolume } from 'replicad';
import { boundaryGrid, draftProfile, draftRegion, intersection, offset, rect } from '@charm-studio/contours';
import { buildFacetSolid } from '../src/occt/faceted';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

function valid(s: { wrapped: unknown }): boolean {
  const oc = getOC();
  const c = new oc.BRepCheck_Analyzer(s.wrapped as never, true, false, false);
  const ok = c.IsValid();
  c.delete();
  return ok;
}

describe('tapered detail', () => {
  it('1 mm top, 3 mm high, 3° draft: base width 1 + 6·tan 3° = 1.31445 mm (spec regression)', () => {
    const top = rect(-0.5, -10, 0.5, 10);
    const levels = draftProfile(3, 3, 0);
    const d = draftRegion(top, levels, null, { fanTolMm: 0.005, gapMarginMm: 0.05 });
    const solid = buildFacetSolid(d.walls, d.top, 3, d.base, 0);
    expect(valid(solid)).toBe(true);
    const bb = solid.boundingBox.bounds;
    // Width at the base along X (the long Y ends add round fans, so measure the straight part).
    const xs = d.base.outer.filter(([, y]) => Math.abs(y) <= 10 + 1e-9).map(([x]) => x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1 + 6 * Math.tan((3 * Math.PI) / 180), 9);
    expect(1 + 6 * Math.tan((3 * Math.PI) / 180)).toBeCloseTo(1.31445, 5);
    expect(bb[1][2]).toBeCloseTo(3, 9);
    // Volume of a frustum-like bar: top 1 × 20, sides drafted outward; volume between top-only prism and base prism.
    const v = measureVolume(solid);
    expect(v).toBeGreaterThan(1 * 20 * 3);
    expect(v).toBeLessThan(1.31445 * 20.31445 * 3);
  });

  it('root fillet adds rings tangent to the base; the solid stays valid', () => {
    const top = rect(-2, -2, 2, 2);
    const levels = draftProfile(3, 3, 0.6);
    expect(levels.length).toBeGreaterThan(3);
    expect(levels.at(-1)!.z).toBe(0);
    const d = draftRegion(top, levels, null, { fanTolMm: 0.005, gapMarginMm: 0.05 });
    const solid = buildFacetSolid(d.walls, d.top, 3, d.base, 0);
    expect(valid(solid)).toBe(true);
    expect(d.maxFlareMm).toBeCloseTo(levels.at(-1)!.s, 9);
  });

  it('two details 0.4 mm apart: flares are clamped so the bases never touch', () => {
    const a = rect(0, 0, 5, 5), b = rect(5.4, 0, 10.4, 5);
    const grid = boundaryGrid([a, b]);
    const levels = draftProfile(3, 3, 0.6);
    const da = draftRegion(a, levels, { grid, index: 0 }, { fanTolMm: 0.005, gapMarginMm: 0.05 });
    const db = draftRegion(b, levels, { grid, index: 1 }, { fanTolMm: 0.005, gapMarginMm: 0.05 });
    // The two bases never touch: each flare point is nearer its own detail by the 0.05 mm margin,
    // which keeps the bases at least ~0.05 mm apart (checked on Clipper geometry, 0.04 mm).
    expect(intersection(offset([da.base], 0.02), offset([db.base], 0.02))).toEqual([]);
    expect(Math.min(...db.base.outer.map(([x]) => x)) - Math.max(...da.base.outer.map(([x]) => x))).toBeGreaterThan(0);
    expect(da.clampedFraction).toBeGreaterThan(0);
    expect(valid(buildFacetSolid(da.walls, da.top, 3, da.base, 0))).toBe(true);
  });
});

describe('tapered detail on real artwork', () => {
  it('every thickened teddy region drafts into a valid closed solid (fillet 0.6 mm)', async () => {
    const { readFileSync } = await import('node:fs');
    const { defaultContourOptions, importSvgArtwork, thicken } = await import('@charm-studio/contours');
    const art = importSvgArtwork(readFileSync('fixtures/artwork/teddy-bear.svg', 'utf8'), defaultContourOptions());
    const t = thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
    const grid = boundaryGrid(t.regions);
    const levels = draftProfile(3, 3, 0.6, 0.02);
    t.regions.forEach((r, i) => {
      const d = draftRegion(r, levels, { grid, index: i }, { fanTolMm: 0.005, gapMarginMm: 0.05 });
      const s = buildFacetSolid(d.walls, d.top, 3, d.base, 0);
      expect(valid(s), `region ${i}`).toBe(true);
      const v = measureVolume(s);
      // Never less than the straight extrusion of the top, never more than the flare allows.
      const area = Math.abs(r.outer.reduce((a, p, k) => a + p[0] * r.outer[(k + 1) % r.outer.length]![1] - r.outer[(k + 1) % r.outer.length]![0] * p[1], 0) / 2)
        - r.holes.reduce((h, ring) => h + Math.abs(ring.reduce((a, p, k) => a + p[0] * ring[(k + 1) % ring.length]![1] - ring[(k + 1) % ring.length]![0] * p[1], 0) / 2), 0);
      expect(v, `region ${i}`).toBeGreaterThan(area * 3 - 1e-6);
      s.delete();
    });
  }, 300000);
});
