/** Offline image conversion: geometric correction, colour segmentation and layer conversion. */
import { describe, expect, it } from 'vitest';
import type { Raster, Vec2 } from '@charm-studio/contours';
import { reliefTargets } from '@charm-studio/defaults';
import { validateRelief } from '@charm-studio/document';
import { applyHomography, homography, naturalSize, orient, rectify } from './geometry';
import { defaultSegmentOptions, deltaE, labelMask, mergeLabels, rgbToLab, segmentColours } from './segment';
import { convertLayers } from './layers';
import { buildReliefTree, selectSameColour } from '../editor/artworkTree';

function paint(w: number, h: number, colour: (x: number, y: number) => [number, number, number, number]): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(colour(x + 0.5, y + 0.5), (y * w + x) * 4);
  return { width: w, height: h, data };
}
const same = (a: Raster, b: Raster) => a.width === b.width && a.height === b.height && a.data.every((v, i) => v === b.data[i]);

describe('geometric correction', () => {
  const img = paint(7, 4, (x, y) => [x * 30, y * 60, (x * y) % 255, 255]);

  it('quarter turns and mirroring are exact and invertible', () => {
    expect(same(orient(orient(orient(orient(img, 1), 1), 1), 1), img)).toBe(true);
    expect(same(orient(orient(img, 0, true), 0, true), img)).toBe(true);
    const r = orient(img, 1);
    expect([r.width, r.height]).toEqual([4, 7]);
    // Clockwise: the top-left source pixel lands top-right.
    expect([...r.data.slice((0 * 4 + 3) * 4, (0 * 4 + 3) * 4 + 4)]).toEqual([...img.data.slice(0, 4)]);
    expect(same(orient(img, -1), orient(img, 3))).toBe(true);
  });

  it('solves a homography that maps all four corners', () => {
    const from: Vec2[] = [[12, 9], [180, 30], [170, 140], [5, 120]], to: Vec2[] = [[0, 0], [100, 0], [100, 80], [0, 80]];
    const h = homography(from, to);
    from.forEach((p, i) => { const q = applyHomography(h, p); expect(q[0]).toBeCloseTo(to[i]![0], 6); expect(q[1]).toBeCloseTo(to[i]![1], 6); });
    expect(() => homography([[0, 0], [1, 1], [2, 2], [3, 3]], to)).toThrow(/quadrilateral/);
  });

  it('rectifies a photographed plane back to its true appearance', () => {
    // The true artwork: a smooth gradient on a 120 × 80 plane. The "photo" sees it through a perspective.
    const W = 120, H = 80, truth = (u: number, v: number): [number, number, number, number] => [u * 2, v * 3, 100, 255];
    const corners: Vec2[] = [[30, 20], [170, 35], [180, 150], [15, 130]];
    const planeToPhoto = homography([[0, 0], [W, 0], [W, H], [0, H]], corners);
    const photoToPlane = homography(corners, [[0, 0], [W, 0], [W, H], [0, H]]);
    const photo = paint(200, 170, (x, y) => {
      const [u, v] = applyHomography(photoToPlane, [x, y]);
      return u >= 0 && v >= 0 && u <= W && v <= H ? truth(u, v) : [255, 255, 255, 255];
    });
    expect(applyHomography(planeToPhoto, [W, H])[0]).toBeCloseTo(180, 6);
    const out = rectify(photo, corners, W, H);
    let err = 0, n = 0;
    for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
      const t = truth(x + 0.5, y + 0.5), i = (y * W + x) * 4;
      err += Math.abs(out.data[i]! - t[0]) + Math.abs(out.data[i + 1]! - t[1]); n += 2;
    }
    expect(err / n).toBeLessThan(1.5);
    expect(naturalSize(corners).width).toBeGreaterThan(140);
    expect(() => rectify(photo, [[0, 0], [10, 10], [10, 0], [0, 10]], 10, 10)).toThrow(/convex/);
  });
});

// White background; a red frame with a counter, two blue buttons inside it, a near-red patch.
const RED: [number, number, number, number] = [200, 40, 40, 255], NEAR: [number, number, number, number] = [205, 44, 42, 255];
const BLUE: [number, number, number, number] = [40, 70, 200, 255], WHITE: [number, number, number, number] = [255, 255, 255, 255];
const art = paint(160, 100, (x, y) => {
  if ((x - 60) ** 2 + (y - 50) ** 2 < 64 || (x - 90) ** 2 + (y - 50) ** 2 < 64) return BLUE;
  if (x > 140 && x < 150 && y > 10 && y < 20) return NEAR;
  const inFrame = x > 20 && x < 130 && y > 10 && y < 90, inCounter = x > 30 && x < 120 && y > 20 && y < 80;
  return inFrame && !inCounter ? RED : WHITE;
});

describe('colour segmentation', () => {
  it('finds the artwork colours, drops the border background and is deterministic', () => {
    const s = segmentColours(art, { ...defaultSegmentOptions(), colours: 4 });
    expect(s.palette).toHaveLength(2); // near-red merged with red; white is background
    expect(deltaE(s.palette[0]!.lab, rgbToLab(200, 40, 40))).toBeLessThan(2);
    expect(deltaE(s.palette[1]!.lab, rgbToLab(40, 70, 200))).toBeLessThan(1);
    expect(s.labels[0]).toBe(-1);
    const again = segmentColours(art, { ...defaultSegmentOptions(), colours: 4 });
    expect(again.labels).toEqual(s.labels);
    expect(again.palette.map((e) => e.hex)).toEqual(s.palette.map((e) => e.hex));
  });

  it('keeps near colours apart when asked and merges them on request', () => {
    const s = segmentColours(art, { ...defaultSegmentOptions(), colours: 4, mergeDeltaE: 0.5 });
    expect(s.palette).toHaveLength(3);
    const near = s.palette.find((e) => e.pixels < 200)!;
    const m = mergeLabels(s, [near.label], 0);
    expect(m.palette).toHaveLength(2);
    expect(m.palette[0]!.pixels).toBe(s.palette[0]!.pixels + near.pixels);
    expect([...m.labels].includes(near.label)).toBe(false);
  });

  it('folds anti-aliased edge shades into the real colours', () => {
    // A blue disc and a red square with 4×4 supersampled edges on white: many in-between shades.
    const aa = paint(120, 80, (x, y) => {
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const u = x - 0.5 + (i + 0.5) / 4, v = y - 0.5 + (j + 0.5) / 4;
        const c = (u - 35) ** 2 + (v - 40) ** 2 < 400 ? BLUE : u > 70.3 && u < 105.7 && v > 20.3 && v < 60.6 ? RED : WHITE;
        r += c[0] / 16; g += c[1] / 16; b += c[2] / 16;
      }
      return [r, g, b, 255];
    });
    const s = segmentColours(aa, { ...defaultSegmentOptions(), colours: 6 });
    expect(s.palette).toHaveLength(2);
    expect(s.palette.map((e) => e.hex)).toEqual([expect.stringMatching(/^#/), expect.stringMatching(/^#/)]);
    expect(Math.min(...s.palette.map((e) => Math.min(deltaE(e.lab, rgbToLab(200, 40, 40)), deltaE(e.lab, rgbToLab(40, 70, 200)))))).toBeLessThan(6);
  });

  it('keeps a real blend-like colour that fills an area (pink cheek between red and white)', () => {
    const PINK: [number, number, number, number] = [228, 148, 148, 255];
    const img = paint(120, 80, (x, y) => ((x - 30) ** 2 + (y - 40) ** 2 < 100 ? PINK : x > 60 && x < 110 && y > 15 && y < 65 ? RED : WHITE));
    const s = segmentColours(img, { ...defaultSegmentOptions(), colours: 4 });
    expect(s.palette).toHaveLength(2);
    expect(s.palette.some((e) => deltaE(e.lab, rgbToLab(228, 148, 148)) < 2)).toBe(true);
  });

  it('treats transparency as background in alpha mode', () => {
    const t = paint(20, 20, (x, y) => (x > 5 && x < 15 && y > 5 && y < 15 ? BLUE : [0, 0, 0, 0]));
    const s = segmentColours(t, { ...defaultSegmentOptions(), background: 'alpha', colours: 3 });
    expect(s.palette).toHaveLength(1);
    expect(s.palette[0]!.pixels).toBe(100);
    expect([...labelMask(s, [0]).data.slice(0, 4)]).toEqual([255, 255, 255, 255]);
  });
});

describe('layer conversion to a relief draft', () => {
  const s = segmentColours(art, { ...defaultSegmentOptions(), colours: 4 });
  const red = s.palette[0]!.label, blue = s.palette[1]!.label;
  const r = convertLayers(s, [{ label: red, role: 'primary', name: 'outline' }, { label: blue, role: 'transfer', name: 'button' }],
    { longestMm: 65, smoothing: 0, simplifyMm: 0.02, noiseAreaMm2: 0.5 });

  it('produces a valid draft with treatments from the shared defaults', () => {
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const a = r.artwork!;
    expect(validateRelief(a)).toEqual([]);
    expect(a.treatments.map((t) => [t.mode, t.heightMm])).toEqual([['raised', reliefTargets.primaryMm], ['hollow', reliefTargets.transferMm]]);
    expect(a.treatments[1]!.transfer).toEqual({ floorMm: 0, fillThicknessMm: reliefTargets.transferMm,
      colour: s.palette.find(c => c.label === blue)!.hex });
    expect(a.treatments[0]!.transfer).toBeUndefined();
    expect(r.entitiesByLabel.get(red)).toHaveLength(2); // frame + near-red patch
    expect(r.entitiesByLabel.get(blue)).toHaveLength(2);
    const frame = a.entities.find((e) => e.holes.length === 1)!;
    expect(frame.source).toEqual({ origin: 'trace', colour: s.palette[0]!.hex, label: 'outline' });
  });

  it('keeps layers registered in one millimetre frame', () => {
    const a = r.artwork!;
    // The converted extent is x 20..150 px (130 px → 65 mm); buttons centred at px 60 and 90, y = 50 → mm y ≈ 0.
    expect(r.mmPerPx).toBeCloseTo(0.5, 2);
    const centre = (id: string) => { const e = a.entities.find((x) => x.id === id)!, p = e.outer.segments.map((g) => g.start);
      return [p.reduce((t, q) => t + q[0], 0) / p.length, p.reduce((t, q) => t + q[1], 0) / p.length]; };
    const [b1, b2] = r.entitiesByLabel.get(blue)!.map(centre).sort((p, q) => p[0]! - q[0]!);
    expect(b1![0]).toBeCloseTo((60 - 85) * 0.5, 0);
    expect(b2![0]).toBeCloseTo((90 - 85) * 0.5, 0);
    expect(b1![1]).toBeCloseTo(0, 0); // frame spans y 10..90 px, centre 50 = button row
    expect(b2![0]! - b1![0]!).toBeCloseTo(15, 1);
  });

  it('marks excluded layers and supports colour-based selection on the result', () => {
    const ex = convertLayers(s, [{ label: red, role: 'primary' }, { label: blue, role: 'excluded' }]);
    expect(ex.artwork!.entities.filter((e) => e.excluded).length).toBe(2);
    const tree = buildReliefTree(r.artwork!);
    const b = r.entitiesByLabel.get(blue)!;
    expect(selectSameColour(tree, b[0]!).keys).toEqual(b);
    expect(convertLayers(s, [{ label: red, role: 'skip' }]).artwork).toBeNull();
  });
});
