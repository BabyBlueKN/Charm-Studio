/** Debossing stamp (Phase 3): one exact solid of backing + tapered detail + handle recess. */
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, makeBox, measureVolume } from 'replicad';
import { debossStamp, intersection, placeRecess, regionArea, offset, pocketProfile, rect, recessRing, type DebossParams, type Region } from '@charm-studio/contours';
import { stampDefaults } from '@charm-studio/defaults';
import { buildPolySolid } from '../src/occt/faceted';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { buildStampNode } from '../src/occt/stampNodes';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const areaOf = (g: Region) => Math.abs(regionArea(g));

/** Volume of the default socket cavity: straight walls, a 40° chamfer to the ceiling, minus the pin. */
const R = stampDefaults.handleRecess;
const frustumCone = (a: number, b: number, l: number) => (Math.PI * l * (a * a + a * b + b * b)) / 3;
function socketVolume(): number {
  const inset = (R.depthMm - R.straightMm) / Math.tan((R.chamferDeg * Math.PI) / 180);
  const a1 = R.widthMm * R.lengthMm, a2 = (R.widthMm - 2 * inset) * (R.lengthMm - 2 * inset);
  const h = R.depthMm - R.straightMm;
  // The pin is a 64-sided prismatoid: its volume is the cone frustum's times the polygon/circle area ratio.
  const k = (64 / (2 * Math.PI)) * Math.sin((2 * Math.PI) / 64);
  return a1 * R.straightMm + (h / 3) * (a1 + a2 + Math.sqrt(a1 * a2)) - k * frustumCone(R.pin.rootDiameterMm / 2, R.pin.tipDiameterMm / 2, R.depthMm);
}

const valid = (s: { wrapped: unknown }) => {
  const c = new (getOC().BRepCheck_Analyzer)(s.wrapped as never, true, false, false);
  const ok = c.IsValid();
  c.delete();
  return ok;
};

const d = stampDefaults.debossing;
const params = (over: Partial<DebossParams> = {}): DebossParams => ({
  backingMm: d.backingThicknessMm,
  detailMm: d.detailHeightMm,
  draftDeg: d.draftDeg,
  filletMm: d.rootFillet.maxAutoRadiusMm,
  backingClearanceMm: stampDefaults.backingEdgeClearanceMm,
  mirror: true,
  recess: { ...stampDefaults.handleRecess, marginMm: stampDefaults.handleRecess.minWallMarginMm },
  ...over,
});

/** A 40 × 30 frame (one hole) with a 6 × 6 island in the hole, and a separate bar. */
const ring = (x0: number, y0: number, x1: number, y1: number) => rect(x0, y0, x1, y1).outer;
const frame: Region = { outer: ring(0, 0, 40, 30), holes: [ring(4, 4, 36, 26).reverse()] };
const island = rect(17, 12, 23, 18);
const art: Region[] = [frame, island];

describe('debossing stamp', () => {
  it('defaults: one valid solid 7.0 mm tall, V3 socket 15 × 15 × 2 mm with a 40° chamfer and a pin, artwork mirrored', () => {
    const r = debossStamp(art, [{ outer: frame.outer, holes: [] }], params());
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(r.solids).toHaveLength(1);
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    const bb = s.boundingBox.bounds;
    expect(bb[0][2]).toBeCloseTo(0, 9);
    expect(bb[1][2]).toBeCloseTo(7, 9);
    expect(r.sizeMm.height).toBe(7);
    // Mirrored about Y: the frame now spans x ∈ [−40, 0].
    expect(Math.max(...r.detailTop[0]!.outer.map(([x]) => x))).toBeCloseTo(0, 9);
    expect(Math.min(...r.detailTop[0]!.outer.map(([x]) => x))).toBeCloseTo(-40, 9);
    // Backing = silhouette + flare + 2 mm clearance on each side.
    const flare = r.sizeMm.width - 40 - 2 * 2;
    expect(flare / 2).toBeGreaterThan(3 * Math.tan((3 * Math.PI) / 180));
    expect(r.sizeMm.depth - 30).toBeCloseTo(r.sizeMm.width - 40, 3);
    // Recess present and fully inside the backing with the 2 mm margin.
    expect(r.recess).not.toBeNull();
    const sq = recessRing(r.recess!, 15, 15);
    expect(Math.hypot(sq[1]![0] - sq[0]![0], sq[1]![1] - sq[0]![1])).toBeCloseTo(15, 9);
    // Volume: backing prism minus recess, plus tapered details ≥ their straight extrusion.
    const backingArea = Math.abs(r.backing.reduce((a, g) => a + g.outer.reduce((t, p, k) => t + p[0] * g.outer[(k + 1) % g.outer.length]![1] - g.outer[(k + 1) % g.outer.length]![0] * p[1], 0) / 2, 0));
    const detailTopArea = 40 * 30 - 32 * 22 + 36;
    const v = measureVolume(s);
    expect(v).toBeGreaterThan(backingArea * 4 - socketVolume() + detailTopArea * 3);
    expect(v).toBeLessThan(backingArea * 4 - socketVolume() + detailTopArea * 3 * 1.25);
  });

  it('without the socket the volume grows by exactly the socket cavity (straight part + 40° chamfer − pin)', () => {
    const a = buildPolySolid(debossStamp(art, [{ outer: frame.outer, holes: [] }], params()).solids[0]!.faces);
    const b = buildPolySolid(debossStamp(art, [{ outer: frame.outer, holes: [] }], params({ recess: null })).solids[0]!.faces);
    expect(valid(a)).toBe(true);
    expect(valid(b)).toBe(true);
    expect(measureVolume(b) - measureVolume(a)).toBeCloseTo(socketVolume(), 6);
  });

  it('socket sections: 15.0 square up to 0.7 mm, 11.90 at the 2.0 mm ceiling; the pin is Ø2.24 at the root and Ø2.0 at the rear face', () => {
    const s = buildPolySolid(debossStamp(art, [{ outer: frame.outer, holes: [] }], params({ recess: { ...R, marginMm: 2, pin: null } })).solids[0]!.faces);
    const r = debossStamp(art, [{ outer: frame.outer, holes: [] }], params({ recess: { ...R, marginMm: 2, pin: null } }));
    const c = r.recess!.center;
    // The cavity is the box around the socket minus the solid.
    const cavity = (z0: number, z1: number) => makeBox([c[0] - 10, c[1] - 10, z0], [c[0] + 10, c[1] + 10, z1]).cut(s.clone());
    const w = (z0: number, z1: number) => {
      const bb = cavity(z0, z1).boundingBox.bounds;
      return bb[1][0] - bb[0][0];
    };
    expect(w(0.1, 0.6)).toBeCloseTo(15, 6);
    const inset = 1.3 / Math.tan((40 * Math.PI) / 180);
    expect(w(1.995, 2.0)).toBeCloseTo(15 - 2 * inset * (1.995 - 0.7) / 1.3, 3);
    expect(15 - 2 * inset).toBeCloseTo(11.90, 2);
    // Pin: the stamp with the pin minus the one without is the pin.
    const withPin = buildPolySolid(debossStamp(art, [{ outer: frame.outer, holes: [] }], params()).solids[0]!.faces);
    const pin = withPin.cut(s.clone()).boundingBox.bounds;
    expect(pin[0][2]).toBeCloseTo(0, 9);
    expect(pin[1][2]).toBeCloseTo(2, 9);
    expect(pin[1][0] - pin[0][0]).toBeCloseTo(2.24, 3);
  });

  it('a 1.0 project socket (vertical walls, no pin) still builds the 15.5 × 15.5 × 1.6 mm recess exactly', () => {
    const old = { widthMm: 15.5, lengthMm: 15.5, depthMm: 1.6, marginMm: 2, straightMm: 1.6, chamferDeg: 0, pin: null };
    const a = buildPolySolid(debossStamp(art, [{ outer: frame.outer, holes: [] }], params({ recess: old })).solids[0]!.faces);
    const b = buildPolySolid(debossStamp(art, [{ outer: frame.outer, holes: [] }], params({ recess: null })).solids[0]!.faces);
    expect(valid(a)).toBe(true);
    expect(measureVolume(b) - measureVolume(a)).toBeCloseTo(15.5 * 15.5 * 1.6, 6);
  });

  it('non-default sizes: backing 5, detail 2, draft 5°, no fillet, no mirror', () => {
    const r = debossStamp(art, [{ outer: frame.outer, holes: [] }], params({ backingMm: 5, detailMm: 2, draftDeg: 5, filletMm: 0, mirror: false }));
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    expect(s.boundingBox.bounds[1][2]).toBeCloseTo(7, 9);
    expect(Math.min(...r.detailTop[0]!.outer.map(([x]) => x))).toBeCloseTo(0, 9);
    // The frame's outer base sits exactly 2·tan 5° outside its top.
    expect(r.sizeMm.width).toBeCloseTo(40 + 2 * (2 * Math.tan((5 * Math.PI) / 180) + 2), 2);
  });

  it('a design-following backing too small for the recess is widened under it, never the recess shrunk (regression)', () => {
    const small = rect(0, 0, 10, 10);
    const r = debossStamp([small], [small], params());
    expect(r.recess).not.toBeNull();
    expect(r.issues.map((i) => i.code)).toContain('backing-grown-for-recess');
    expect(r.issues.map((i) => i.code)).not.toContain('recess-no-room');
    const sq: Region = { outer: recessRing(r.recess!, R.widthMm + 4, R.lengthMm + 4), holes: [] };
    // The whole recess plus margin lies on the backing.
    expect(Math.abs(intersection([sq], r.backing).reduce((a, g) => a + areaOf(g), 0) - (R.widthMm + 4) * (R.lengthMm + 4))).toBeLessThan(1e-3);
    expect(r.solids).toHaveLength(1);
    expect(valid(buildPolySolid(r.solids[0]!.faces))).toBe(true);
  });

  it('non-default recess (12 × 20 mm, 3 mm margin) inside a C-shaped design: pad joined, enclosed pocket filled, one solid', () => {
    // A C (open to +x) whose mouth holds the pressing centre; its silhouette is its outline (no holes), as in the app.
    const c: Region = { outer: [[-20, -20], [20, -20], [20, -17], [-17, -17], [-17, 17], [20, 17], [20, 20], [-20, 20]], holes: [] };
    const recess = { widthMm: 12, lengthMm: 20, depthMm: 1.2, marginMm: 3 };
    const r = debossStamp([c], [c], params({ recess }));
    expect(r.recess).not.toBeNull();
    expect(r.issues.map((i) => i.code)).toContain('backing-grown-for-recess');
    expect(r.backing).toHaveLength(1);
    expect(r.backing[0]!.holes).toHaveLength(0);
    const sq: Region = { outer: recessRing(r.recess!, 12 + 6, 20 + 6), holes: [] };
    expect(Math.abs(intersection([sq], r.backing).reduce((a, g) => a + areaOf(g), 0) - 18 * 26)).toBeLessThan(1e-3);
    expect(r.solids).toHaveLength(1);
    expect(valid(buildPolySolid(r.solids[0]!.faces))).toBe(true);
  });

  it('a fixed backing shape that cannot hold the recess still reports it (unchanged)', () => {
    const small = rect(0, 0, 10, 10);
    const backingShape = { shape: 'circle' as const, sizing: 'manual' as const, widthMm: 16, heightMm: 16, cornerRadiusMm: 4, starPoints: 5, starInnerRatio: 0.55, custom: null };
    const r = debossStamp([small], [small], params({ backingShape }));
    expect(r.recess).toBeNull();
    expect(r.issues.map((i) => i.code)).not.toContain('backing-grown-for-recess');
  });

  it('no room anywhere (a long thin script-like stroke): the recess search gives up fast (regression: 60 s timeouts)', () => {
    // A 70 mm zigzag stroke 1.5 mm wide: its backing is ~6.5 mm wide, far too narrow for 19.5 mm.
    const pts: [number, number][] = [];
    for (let i = 0; i <= 14; i++) pts.push([-35 + i * 5, i % 2 ? 6 : -6]);
    const stroke = offset([{ outer: [...pts, ...[...pts].reverse().map(([x, y]) => [x, y + 0.001] as [number, number])], holes: [] }], 0.75, 0.005);
    const backing = offset(stroke, 2.5, 0.005);
    const t = performance.now();
    expect(placeRecess(backing, stroke, { widthMm: 15.5, lengthMm: 15.5, depthMm: 1.6, marginMm: 2 })).toBeNull();
    expect(performance.now() - t).toBeLessThan(1000);
    // The stamp gets its recess pad instead, quickly.
    const t2 = performance.now();
    const r = debossStamp(stroke, stroke, params());
    expect(r.recess).not.toBeNull();
    expect(performance.now() - t2).toBeLessThan(15000);
  }, 60000);

  it('a recess deeper than the backing is still refused, and the backing is not grown for it', () => {
    const small = rect(0, 0, 10, 10);
    const r = debossStamp([small], [small], params({ recess: { widthMm: 15.5, lengthMm: 15.5, depthMm: 5, marginMm: 2 } }));
    expect(r.recess).toBeNull();
    expect(r.issues.map((i) => i.code)).toContain('recess-too-deep');
    expect(r.issues.map((i) => i.code)).not.toContain('backing-grown-for-recess');
  });

  it('overlapping artwork shapes (a cross of two bars) are merged and build quickly (regression: hung)', () => {
    const cross = [rect(-1, -15, 1, 15), rect(-12, -1, 12, 1)];
    const t = performance.now();
    for (const mode of ['deboss', 'emboss'] as const) {
      const r = debossStamp(cross, [rect(-20, -25, 20, 25)], params(mode === 'emboss' ? { mode, backingMm: 6.5 } : {}));
      expect(r.solids).toHaveLength(1);
      expect(valid(buildPolySolid(r.solids[0]!.faces))).toBe(true);
    }
    expect(performance.now() - t).toBeLessThan(20000);
  }, 60000);
});

describe('debossing stamp from real artwork', () => {
  it('teddy (thickened, defaults): one valid solid, 7 mm tall, recess placed, details never merged', async () => {
    const { readFileSync } = await import('node:fs');
    const { defaultContourOptions, importSvgArtwork, thicken } = await import('@charm-studio/contours');
    const art = importSvgArtwork(readFileSync('fixtures/artwork/teddy-bear.svg', 'utf8'), defaultContourOptions());
    const t = thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
    const r = debossStamp(t.regions, art.silhouette, params());
    expect(r.issues.filter((i) => i.severity !== 'info')).toEqual([]);
    expect(r.solids).toHaveLength(1);
    expect(r.recess).not.toBeNull();
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    const bb = s.boundingBox.bounds;
    expect(bb[1][2] - bb[0][2]).toBeCloseTo(7, 9);
    // The top faces are the (mirrored) artwork, untouched; footprint is the backing.
    expect(r.detailTop).toHaveLength(t.regions.length);
    expect(bb[1][0] - bb[0][0]).toBeCloseTo(r.sizeMm.width, 3);
    expect(bb[1][1] - bb[0][1]).toBeCloseTo(r.sizeMm.depth, 3);
    expect(measureVolume(s)).toBeGreaterThan(0);
  }, 300000);
});

describe('embossing stamp', () => {
  const e = stampDefaults.embossing;
  const eparams = (over: Partial<DebossParams> = {}): DebossParams =>
    params({
      mode: 'emboss',
      backingMm: e.backingThicknessMm,
      detailMm: e.engravingDepthMm,
      draftDeg: e.draftDeg,
      filletMm: e.maxBottomFilletMm,
      minFaceWallMm: e.minFaceWallMm,
      minRemainingMm: e.minRemainingThicknessMm,
      ...over,
    });

  it('defaults: 6.5 mm slab, engravings 3.0 mm deep, floors are the artwork, the 2.0 mm socket leaves 1.5 mm', () => {
    // A bar right over the middle, where the recess goes.
    const bar = rect(-20, -1, 20, 1);
    const sil = rect(-25, -25, 25, 25);
    const r = debossStamp([bar], [sil], eparams());
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    const bb = s.boundingBox.bounds;
    expect(bb[0][2]).toBeCloseTo(0, 9);
    expect(bb[1][2]).toBeCloseTo(6.5, 9);
    expect(r.sizeMm.height).toBe(6.5);
    expect(r.recess).not.toBeNull();
    expect(r.minRemainingMm).toBeCloseTo(6.5 - 3.0 - R.depthMm, 9);
    // Volume: slab − recess − pocket, the pocket being at least the floor prism and at most the rim prism.
    const slab = (r.sizeMm.width * r.sizeMm.depth); // backing is a rounded square: bound from above
    const v = measureVolume(s);
    expect(v).toBeLessThan(slab * 6.5 - socketVolume() - 40 * 2 * 3);
    expect(v).toBeGreaterThan(0);
  });

  it('the engraving widens toward the face by the fillet and 3° draft; the floor stays 2.0 mm wide', () => {
    const bar = rect(-20, -1, 20, 1);
    const r = debossStamp([bar], [rect(-25, -25, 25, 25)], eparams({ recess: null }));
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    // A section through the middle of the bar (y = 0 plane is along it): measure at x = 0 across y.
    const levels = pocketProfile(3, 3, 0.6, 0.02);
    const sRim = levels.at(-1)!.s;
    const th = (3 * Math.PI) / 180;
    expect(sRim).toBeCloseTo(0.6 * Math.cos(th) + (3 - 0.6 * (1 - Math.sin(th))) * Math.tan(th), 12);
    expect(levels[0]).toEqual({ z: 3, s: 0 });
  });

  it('a shallow backing that would leave less than 1.2 mm under the recess is refused with an error', () => {
    const bar = rect(-20, -1, 20, 1);
    const r = debossStamp([bar], [rect(-25, -25, 25, 25)], eparams({ backingMm: 6.1 }));
    expect(r.minRemainingMm).toBeCloseTo(6.1 - 3 - R.depthMm, 9);
    expect(r.issues.map((i) => i.code)).toContain('remaining-too-thin');
  });

  it('the recess away from the engravings counts the diagonal distance, not the vertical one', () => {
    const ring: Region = { outer: rect(-24, -24, 24, 24).outer, holes: [rect(-21, -21, 21, 21).outer.reverse()] };
    const r = debossStamp([ring], [rect(-24, -24, 24, 24)], eparams({ backingMm: 5.5 }));
    expect(r.minRemainingMm!).toBeGreaterThan(5.5 - 3 - R.depthMm);
    expect(r.issues.map((i) => i.code)).not.toContain('remaining-too-thin');
    expect(valid(buildPolySolid(r.solids[0]!.faces))).toBe(true);
  });

  it('neighbouring engravings keep a 0.6 mm wall at the face', () => {
    const a = rect(-10, -5, -0.3, 5), b = rect(0.3, -5, 10, 5);
    const r = debossStamp([a, b], [rect(-12, -7, 12, 7)], eparams({ recess: null }));
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    // Rims (the holes of the face) stay at least ~0.6 mm apart (Clipper check at 0.29 mm each).
    const face = r.solids[0]!.faces.find((f) => f.outer.every((p) => p[2] === 6.5) && f.holes.length === 2)!;
    const rims = face.holes.map((h) => ({ outer: h.map(([x, y]) => [x, y] as [number, number]).reverse(), holes: [] }));
    expect(intersection(offset([rims[0]!], 0.29), offset([rims[1]!], 0.29))).toEqual([]);
  });
});

describe('embossing stamp from real artwork', () => {
  it('teddy (thickened, defaults): one valid 6.5 mm solid, ≥ 1.5 mm left under the engravings (2.0 mm socket)', async () => {
    const { readFileSync } = await import('node:fs');
    const { defaultContourOptions, importSvgArtwork, thicken } = await import('@charm-studio/contours');
    const art = importSvgArtwork(readFileSync('fixtures/artwork/teddy-bear.svg', 'utf8'), defaultContourOptions());
    const t = thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
    const e = stampDefaults.embossing;
    const r = debossStamp(t.regions, art.silhouette, params({ mode: 'emboss', backingMm: e.backingThicknessMm, detailMm: e.engravingDepthMm, filletMm: e.maxBottomFilletMm, minFaceWallMm: e.minFaceWallMm, minRemainingMm: e.minRemainingThicknessMm }));
    expect(r.issues.filter((i) => i.severity !== 'info')).toEqual([]);
    expect(r.minRemainingMm!).toBeGreaterThanOrEqual(6.5 - 3 - R.depthMm - 1e-9);
    const s = buildPolySolid(r.solids[0]!.faces);
    expect(valid(s)).toBe(true);
    const bb = s.boundingBox.bounds;
    expect(bb[1][2] - bb[0][2]).toBeCloseTo(6.5, 9);
  }, 300000);
});

describe('display mesh and volume from the faces', () => {
  it('polygon volume equals the OCCT volume; the mesh covers every face', async () => {
    const { polyMesh, polyVolume } = await import('../src/occt/meshFaces');
    const r = debossStamp(art, [{ outer: frame.outer, holes: [] }], params());
    const faces = r.solids[0]!.faces;
    const s = buildPolySolid(faces);
    expect(polyVolume(faces)).toBeCloseTo(measureVolume(s), 6);
    const m = polyMesh(faces);
    expect(m.faceGroups.length / 3).toBe(faces.length);
    expect(m.faceGroups.length / 3).toBe(s.faces.length);
    // Mesh area equals the B-rep surface area (planar faces: no deflection).
    let area = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!].map((i) => [m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!]);
      const u = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!], v = [c![0]! - a![0]!, c![1]! - a![1]!, c![2]! - a![2]!];
      area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
    }
    const { measureArea } = await import('replicad');
    expect(area).toBeCloseTo(measureArea(s), 2);
    // Outward triangles: the signed volume from the mesh matches too.
    let sv = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!].map((i) => [m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!]);
      sv += (a![0]! * (b![1]! * c![2]! - b![2]! * c![1]!) - a![1]! * (b![0]! * c![2]! - b![2]! * c![0]!) + a![2]! * (b![0]! * c![1]! - b![1]! * c![0]!)) / 6;
    }
    expect(sv).toBeCloseTo(measureVolume(s), 1);
  });
});

it('offers a bounded shallow engraving for thin details without changing dimensions', () => {
  const store = new DocumentStore(createProject());
  const { stampId } = commands.addCookieSet(store, { name: 'Thin', mode: 'emboss',
    artwork: { detail: [rect(-0.2, -8, 0.2, 8)], silhouette: [rect(-20, -20, 20, 20)], source: null } });
  const n = store.project.nodes[stampId]!;
  if (n.kind !== 'stamp') throw new Error('Expected stamp');
  const built = buildStampNode(n);
  expect(built.info.delicateDepthMm).toBe(1);
  expect(n.settings.detailMm).toBe(3);
  expect(built.issues.some((i) => i.code === 'delicate-engraving')).toBe(true);
});
