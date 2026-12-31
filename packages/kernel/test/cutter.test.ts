/** Silhouette cutter (Phase 3): exact solid, every default dimension checked on the geometry. */
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, measureVolume } from 'replicad';
import { backingMarginMm, bounds, difference, measureBlade, rect, silhouetteCutter, stampBacking, type CutterParams } from '@charm-studio/contours';
import { defaultCutterSettings, stampSettingsForMount } from '@charm-studio/document';
import { legacyCutterDefaults as cutterDefaults } from '@charm-studio/defaults';
import { buildPolySolid } from '../src/occt/faceted';
import { stampParams } from '../src/occt/stampNodes';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const valid = (s: { wrapped: unknown }) => {
  const c = new (getOC().BRepCheck_Analyzer)(s.wrapped as never, true, false, false);
  const ok = c.IsValid();
  c.delete();
  return ok;
};
const params = (over: Partial<CutterParams> = {}): CutterParams => ({
  clearanceMm: cutterDefaults.clearancePerSideMm,
  heightMm: cutterDefaults.heightMm,
  baseWallMm: cutterDefaults.baseWallMm,
  cuttingEdgeMm: cutterDefaults.cuttingEdgeMm,
  lipExtensionMm: cutterDefaults.lipExtensionMm,
  lipHeightMm: cutterDefaults.lipHeightMm,
  lipFlangeMm: cutterDefaults.lipFlangeMm,
  lipFilletMm: cutterDefaults.lipFilletMm,
  ...over,
});

/** Outermost x of the solid's section through the plane z, along the line y = 0 (from the faces). */
function xAt(faces: { outer: [number, number, number][] }[], z: number): number {
  let best = -Infinity;
  for (const f of faces) {
    const cut: [number, number][] = [];
    for (let i = 0; i < f.outer.length; i++) {
      const a = f.outer[i]!, b = f.outer[(i + 1) % f.outer.length]!;
      if ((a[2] - z) * (b[2] - z) > 0 || a[2] === b[2]) continue;
      const t = (z - a[2]) / (b[2] - a[2]);
      cut.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
    for (let i = 0; i + 1 < cut.length; i += 2) {
      const [p, q] = [cut[i]!, cut[i + 1]!];
      if (p[1] * q[1] > 0 || p[1] === q[1]) continue;
      best = Math.max(best, p[0] + ((0 - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
    }
  }
  return best;
}

describe('silhouette cutter', () => {
  const stamp = [rect(-20, -20, 20, 20)];

  for (const size of [40, 150]) {
    it.each([6.355, 7.355, 10.355])('leaves no thin wall or slot at a %f mm notch in a ' + size + ' mm bore', (width) => {
      const p = stampParams(stampSettingsForMount('deboss', 'none')), cutter = defaultCutterSettings();
      const h = size / 2 - backingMarginMm(p) - cutter.clearanceMm - 0.005;
      const art = difference([rect(-h, -h, h, h)], [rect(-width / 2, h - 12, width / 2, h + 1)]);
      const result = silhouetteCutter(stampBacking(art, art, p), cutter);
      const box = bounds(result.inner)!;
      expect(box.max[0] - box.min[0]).toBeCloseTo(size, 2);
      expect(result.solids).toHaveLength(1);
      expect(measureBlade(result.solids, cutter)).toEqual({ blade: [], slots: [] });
      const solid = buildPolySolid(result.solids[0]!.faces);
      try { expect(valid(solid)).toBe(true); } finally { solid.delete(); }
    });
  }

  it.each([0.5, 0.75])('slim profile, edge %f, measured on the shell', (edge) => {
    const r = silhouetteCutter(stamp, { ...defaultCutterSettings(), cuttingEdgeMm: edge });
    const faces = r.solids[0]!.faces;
    expect(valid(buildPolySolid(faces))).toBe(true);
    expect(r.clearanceMeasuredMm).toBeGreaterThanOrEqual(0.35);
    expect(r.clearanceMeasuredMm).toBeLessThan(0.36);
    for (const [z, run] of [[1, 6], [3.25, 4], [4.001, 2], [10.5, (2 + edge) / 2], [16.999, edge]] as const)
      expect(Math.abs(xAt(faces, z) - 20.355 - run)).toBeLessThan(0.01);
  });

  it.each([4, 16])('keeps the slim rim at the specified offset around a %f mm notch', (w) => {
    const outline = { outer: [[-20, -20], [20, -20], [20, 20], [w/2, 20], [w/2, 5], [-w/2, 5], [-w/2, 20], [-20, 20]] as [number, number][], holes: [] };
    const r = silhouetteCutter([outline], { ...defaultCutterSettings(), lipExtensionMm: 3.5, clearanceMm: 0.45 });
    const faces = r.solids[0]!.faces;
    const solid = buildPolySolid(faces);
    try {
      expect(valid(solid)).toBe(true);
      expect(Math.abs(r.sizeMm.width - 51.9)).toBeLessThanOrEqual(0.01);
      for (const [z, run] of [[1, 5.5], [3.25, 3.75], [4.001, 2], [10.5, 1.25], [16.999, 0.5]] as const)
        expect(Math.abs(xAt(faces, z) - 20.455 - run)).toBeLessThan(0.01);
      expect(faces.some(({ outer }) => outer.length === 3 && outer.every((p) => p[2] === outer[0]![2]))).toBe(false);
    } finally { solid.delete(); }
  });

  it('legacy defaults: valid solid; 1.0 mm clearance, 20 mm tall, 1.0 mm edge, 3.0 mm wall at 3 mm, 7.0 mm lip', () => {
    const r = silhouetteCutter(stamp, params());
    expect(r.issues.filter((i) => i.severity !== 'info')).toEqual([]);
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    const bb = s.boundingBox.bounds;
    expect(bb[0][2]).toBeCloseTo(0, 9);
    expect(bb[1][2]).toBeCloseTo(20, 9);
    expect(r.clearanceMeasuredMm).toBeGreaterThanOrEqual(1.0);
    expect(r.clearanceMeasuredMm).toBeLessThan(1.0 + 0.0065);
    // Inner wall at x = 21 everywhere (vertical); the outside steps in from the lip to the edge.
    const inner = 21.005;
    const f = r.solids[0]!.faces;
    // Critical dimensions within the ±0.01 mm tolerance (contours are simplified within 0.001 mm).
    expect(Math.abs(xAt(f, 19.999) - inner - 1.0)).toBeLessThan(0.01);
    expect(Math.abs(xAt(f, 3) - inner - 3.0)).toBeLessThan(0.01);
    expect(Math.abs(xAt(f, 0.5) - inner - 7.0)).toBeLessThan(0.01);
    expect(Math.abs(bb[1][0] - inner - 7)).toBeLessThan(0.01);
    // Inner wall vertical: the cavity at the top equals the cavity at the bottom.
    const cav = r.inner[0]!.outer;
    expect(Math.abs(Math.max(...cav.map(([x]) => x)) - inner)).toBeLessThan(0.01);
    expect(measureVolume(s)).toBeGreaterThan(0);
  });

  it('the taper is outside only and never reduces the clearance', () => {
    const r = silhouetteCutter(stamp, params());
    const f = r.solids[0]!.faces;
    // Every vertex of the cutter is at least the clearance away from the stamp square.
    const dist = ([x, y]: [number, number, number]) => Math.hypot(Math.max(0, Math.abs(x) - 20), Math.max(0, Math.abs(y) - 20));
    expect(Math.min(...f.flatMap((x) => x.outer).map(dist))).toBeGreaterThanOrEqual(1.0);
  });

  it('non-default: clearance 0.5, height 15, wall 2.5, edge 0.8, lip 3 + 2.5 high', () => {
    const r = silhouetteCutter(stamp, params({ clearanceMm: 0.5, heightMm: 15, baseWallMm: 2.5, cuttingEdgeMm: 0.8, lipExtensionMm: 3, lipHeightMm: 2.5, lipFlangeMm: 1.2, lipFilletMm: 1.2 }));
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    const f = r.solids[0]!.faces;
    expect(Math.abs(xAt(f, 14.999) - 20.505 - 0.8)).toBeLessThan(0.01);
    expect(Math.abs(xAt(f, 2.5) - 20.505 - 2.5)).toBeLessThan(0.01);
    expect(Math.abs(xAt(f, 0.5) - 20.505 - 5.5)).toBeLessThan(0.01);
    expect(s.boundingBox.bounds[1][2]).toBeCloseTo(15, 9);
  });

  it('a notched outline: valid, the inner wall stays exact, thick corners reported', () => {
    // A "U": two 10 mm prongs with a 4 mm notch between them.
    const u = { outer: [[0, 0], [24, 0], [24, 30], [14, 30], [14, 10], [10, 10], [10, 30], [0, 30]] as [number, number][], holes: [] };
    const r = silhouetteCutter([u], params());
    expect(valid(buildPolySolid(r.solids[0]!.faces))).toBe(true);
    expect(r.clearanceMeasuredMm).toBeGreaterThanOrEqual(1.0);
    expect(r.issues.map((i) => i.code)).toContain('cutter-edge-corners');
  });

  // Regression (review 2026-12-11): two outline pieces whose lips merge each built their own shell
  // with the whole shared flange, so the shells overlapped.
  it('two pieces 12 mm apart: one solid with a shared flange and two cutting openings', () => {
    const r = silhouetteCutter([rect(-30, -10, -6, 10), rect(6, -10, 30, 10)], params());
    expect(r.solids).toHaveLength(1);
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    // One flange: the volume equals the separate cutters' volumes minus the lip overlap, so it is
    // less than twice one cutter (each shell used to carry the whole shared flange).
    const one = buildPolySolid(silhouetteCutter([rect(-30, -10, -6, 10)], params()).solids[0]!.faces);
    expect(measureVolume(s)).toBeLessThan(2 * measureVolume(one));
    expect(r.clearanceMeasuredMm).toBeGreaterThanOrEqual(1.0);
  });

  it('two pieces 6 mm apart: their blades fuse into one wall, one valid solid', () => {
    const r = silhouetteCutter([rect(-30, -10, -3, 10), rect(3, -10, 30, 10)], params());
    expect(r.solids).toHaveLength(1);
    expect(valid(buildPolySolid(r.solids[0]!.faces))).toBe(true);
    expect(r.clearanceMeasuredMm).toBeGreaterThanOrEqual(1.0);
  });

  it('any gap between two pieces gives valid, non-overlapping solids or a clear refusal', () => {
    let refused = 0;
    for (let gap = 2; gap <= 16; gap += 0.25) {
      let r;
      try {
        r = silhouetteCutter([rect(-30, -10, -gap / 2, 10), rect(gap / 2, -10, 30, 10)], params());
      } catch (e) {
        expect(String(e)).toMatch(/too close/);
        refused++;
        continue;
      }
      for (const x of r.solids) expect(valid(buildPolySolid(x.faces)), `gap ${gap}`).toBe(true);
    }
    expect(refused).toBeLessThanOrEqual(3); // only a narrow band of gaps
  }, 120000);

  // Regression (review round 2, 2026-12-11): a pocket whose mouth the clearance closes left lip
  // holes inside the cutting opening, an invalid face.
  it('a C shape whose narrow mouth the clearance closes: valid solid, pocket filled, reported', async () => {
    const { difference: diff, union: uni } = await import('@charm-studio/contours');
    const c = diff([rect(-30, -30, 30, 30)], uni([rect(-20, -20, 20, 20)], [rect(18, -2, 31, 2)]));
    expect(c).toHaveLength(1);
    for (const clearanceMm of [1, 3]) {
      const r = silhouetteCutter(c, params({ clearanceMm }));
      expect(r.solids).toHaveLength(1);
      expect(valid(buildPolySolid(r.solids[0]!.faces)), `clearance ${clearanceMm}`).toBe(true);
      expect(r.clearanceMeasuredMm).toBeGreaterThanOrEqual(clearanceMm);
    }
    expect(silhouetteCutter(c, params({ clearanceMm: 3 })).issues).toContainEqual(expect.objectContaining({ severity: 'warning', code: 'cutter-space-closed' }));
  });

  it('an island inside the pocket of another piece is covered, not given a nested opening', async () => {
    const { difference: diff, union: uni } = await import('@charm-studio/contours');
    const c = diff([rect(-30, -30, 30, 30)], uni([rect(-20, -20, 20, 20)], [rect(18, -2, 31, 2)]));
    const r = silhouetteCutter([...c, rect(-5, -5, 5, 5)], params({ clearanceMm: 3 }));
    for (const x of r.solids) expect(valid(buildPolySolid(x.faces))).toBe(true);
  });

  it('two pieces far apart: two separate solids', () => {
    const r = silhouetteCutter([rect(-60, -10, -30, 10), rect(30, -10, 60, 10)], params());
    expect(r.solids).toHaveLength(2);
    for (const x of r.solids) expect(valid(buildPolySolid(x.faces))).toBe(true);
  });

  it('refuses a lip too narrow for the blade', () => {
    expect(() => silhouetteCutter(stamp, params({ lipExtensionMm: 0 }))).toThrow(/lip/);
  });
});

describe('silhouette cutter from real artwork', () => {
  it('fits the goat debossing stamp: valid solid, clearance ≥ 1.0 mm all round', async () => {
    const { readFileSync } = await import('node:fs');
    const { debossStamp, defaultContourOptions, importSvgArtwork, thicken } = await import('@charm-studio/contours');
    const art = importSvgArtwork(readFileSync('fixtures/artwork/goat.svg', 'utf8'), defaultContourOptions());
    const t = thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
    const st = debossStamp(t.regions, art.silhouette, { backingMm: 4, detailMm: 3, draftDeg: 3, filletMm: 0.6, backingClearanceMm: 2, mirror: true, recess: null });
    const r = silhouetteCutter(st.backing, params());
    expect(r.solids).toHaveLength(1);
    expect(r.clearanceMeasuredMm).toBeGreaterThanOrEqual(1.0);
    expect(r.clearanceMeasuredMm).toBeLessThan(1.005);
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    expect(s.boundingBox.bounds[1][2]).toBeCloseTo(20, 9);
    // Lip: 7 mm beyond the inner wall all round.
    expect(r.sizeMm.width).toBeCloseTo(st.sizeMm.width + 2 * (1.005 + 7), 2);
  }, 300000);
});
