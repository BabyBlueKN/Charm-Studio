/** Pictures as smooth as ready-made shapes (W-64): fair curves through traced edges, and one edge for footprint and lines. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { bounds, cookieShape, countHoles, defaultContourOptions, difference, importSvgArtwork, narrowGaps, offset, settleFootprint, simplify, thicken, totalArea, traceRaster, union, validateRegions, type Region, type Vec2 } from '../src/index';
import { EdgeIndex } from '../src/fair';
import { BLACK, BROWN, CLEAR, WHITE, box, disk, render, ring } from './fixtures';
import { decodePng } from './png';

const o = defaultContourOptions();
const file = (n: string) => readFileSync(fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url)));
const rings = (rs: Region[]) => rs.flatMap((g) => [g.outer, ...g.holes]);
const turns = (r: Vec2[]) => r.map((b, i) => {
  const a = r[(i + r.length - 1) % r.length]!, c = r[(i + 1) % r.length]!, u: Vec2 = [b[0] - a[0], b[1] - a[1]], v: Vec2 = [c[0] - b[0], c[1] - b[1]];
  return (Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180) / Math.PI;
});
/**
 * Per cm of edge: `wobble`, how far each turn is from the mean of the turns beside it, and `kinks`, the turns of 8° to 35°.
 * Sharper turns are corners of the drawing and are left out with the point on either side.
 */
function roughness(rs: Region[]) {
  let mm = 0, wobble = 0, kinks = 0;
  for (const r of rings(rs)) {
    const t = turns(r), n = r.length;
    t.forEach((x, i) => {
      mm += Math.hypot(r[(i + 1) % n]![0] - r[i]![0], r[(i + 1) % n]![1] - r[i]![1]);
      if (Math.abs(x) > 35) return;
      if (Math.abs(x) > 8) kinks++;
      const p = t[(i + n - 1) % n]!, q = t[(i + 1) % n]!;
      if (Math.abs(p) <= 35 && Math.abs(q) <= 35) wobble += Math.abs(x - (p + q) / 2);
    });
  }
  return { wobble: (wobble / mm) * 10, kinks: (kinks / mm) * 10 };
}
const corners = (r: Vec2[], deg = 35) => turns(r).filter((t) => Math.abs(t) > deg).length;
/** Inside a polygon given in pixels. */
const inside = (p: Vec2[]) => (x: number, y: number) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i]![1] > y !== p[j]![1] > y && x < ((p[j]![0] - p[i]![0]) * (y - p[i]![1])) / (p[j]![1] - p[i]![1]) + p[i]![0]) c = !c;
  return c;
};
const star = (cx: number, cy: number, R: number): Vec2[] => Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / 5 + 0.1, r = i % 2 ? 0.45 * R : R; return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; });
/** Two turns of more than 22° less than 0.35 mm apart: hooks, notches and steps. */
const jogs = (rs: Region[]) => rings(rs).reduce((sum, r) => { const t = turns(r); return sum + r.filter((p, i) => { const q = r[(i + 1) % r.length]!; return Math.abs(t[i]!) > 22 && Math.abs(t[(i + 1) % r.length]!) > 22 && Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.35; }).length; }, 0);
const bar = (x0: number, y0: number, x1: number, y1: number, w: number) => { const l = Math.hypot(x1 - x0, y1 - y0), u = (x1 - x0) / l, v = (y1 - y0) / l; return (x: number, y: number) => { const a = Math.max(0, Math.min(l, (x - x0) * u + (y - y0) * v)); return Math.hypot(x - x0 - a * u, y - y0 - a * v) < w / 2; }; };
const mm = (longestMm: number) => ({ ...o, size: { mode: 'fit' as const, longestMm } });

describe('traced pictures are fair curves', () => {
  it('a circle is round, in even pieces, as smooth as the ready-made one', () => {
    for (const [px, r] of [[640, 300], [200, 90]] as const) {
      const a = traceRaster(render(px, px, CLEAR, [{ color: BLACK, inside: disk(px / 2 + 0.3, px / 2 - 0.2, r) }], 4), mm(60));
      const edge = a.detail[0]!.outer, t = turns(edge);
      expect(roughness(a.detail).wobble).toBeLessThan(2);
      expect(Math.max(...t) - Math.min(...t)).toBeLessThan(1.5);
      const far = edge.map((p) => Math.abs(Math.hypot(p[0], p[1]) - 30));
      expect(Math.max(...far)).toBeLessThan(0.15 * a.scale[0]);
    }
  });

  it('a star keeps its ten corners, sharp and in place, with straight sides of one piece', () => {
    const p = star(320, 320, 300), a = traceRaster(render(640, 640, CLEAR, [{ color: BLACK, inside: inside(p) }], 4), { ...o, size: { mode: 'native' } });
    const edge = a.detail[0]!.outer;
    expect(edge).toHaveLength(10);
    const at = a.pixelOrigin!;
    for (const [x, y] of p) expect(Math.min(...edge.map((q) => Math.hypot(q[0] - (x - at[0]) * a.scale[0], q[1] + (y - at[1]) * a.scale[1])))).toBeLessThan(a.scale[0]);
  });

  it('a slanted straight bar has straight sides and its width', () => {
    // 12 px wide, 11 degrees from the row of pixels.
    const c = Math.cos(0.19), s = Math.sin(0.19), at = (u: number, v: number): Vec2 => [320 + u * c - v * s, 200 + u * s + v * c];
    const a = traceRaster(render(640, 400, CLEAR, [{ color: BLACK, inside: inside([at(-280, -6), at(280, -6), at(280, 6), at(-280, 6)]) }], 6), { ...o, size: { mode: 'native' } });
    expect(a.detail).toHaveLength(1);
    expect(a.detail[0]!.outer).toHaveLength(4);
    expect(totalArea(a.detail) / (560 * 12)).toBeCloseTo(a.scale[0] * a.scale[1], 2);
  });

  it('a corner cut off by a few pixels is one corner', () => {
    // 0.1 mm per pixel; the corner lacks 2 px.
    const plate: Vec2[] = [[20, 20], [620, 20], [620, 418], [618, 420], [20, 420]];
    const image = render(640, 440, CLEAR, [{ color: BLACK, inside: inside(plate) }], 4);
    const [plain, clean] = [0, o.smoothing].map((smoothing) => traceRaster(image, { ...mm(60), smoothing }).detail);
    expect(plain![0]!.outer.length).toBeGreaterThan(6);
    expect(clean).toHaveLength(1);
    expect(corners(clean![0]!.outer)).toBe(4);
    expect(clean![0]!.outer).toHaveLength(4);
  });

  it('two lines 0.6 mm apart stay apart and keep their width, also in a small picture', () => {
    // 65 mm over 1300 or 200 pixels; two rings 0.6 mm wide with 0.6 mm between them.
    for (const px of [1300, 200]) {
      const k = px / 65, m = px / 2, R = 32.5 * k;
      const img = render(px, px, WHITE, [{ color: BLACK, inside: ring(m, m, R - 1.6 * k, R - 1 * k) }, { color: BLACK, inside: ring(m, m, R - 2.8 * k, R - 2.2 * k) }], 4);
      const a = traceRaster(img, { ...o, size: { mode: 'native' } }), trace = traceRaster(img, { ...o, smoothing: 0, size: { mode: 'native' } });
      expect(a.detail).toHaveLength(2);
      const radii = (q: Region[]) => q.map((x) => [x.outer, ...x.holes].map((r) => Math.sqrt(Math.abs(totalArea([{ outer: r, holes: [] }])) / Math.PI))).flat().sort((x, y) => y - x).map((r) => r / a.scale[0] / k);
      // The line and the gap are as wide as traced, to 0.005 mm; the trace itself is good to a fifth of a pixel.
      const g = radii(a.detail), raw = radii(trace.detail);
      for (const [i, j] of [[0, 1], [1, 2], [2, 3]] as const) {
        expect(Math.abs(g[i]! - g[j]! - raw[i]! + raw[j]!)).toBeLessThan(0.005);
        expect(Math.abs(g[i]! - g[j]! - 0.6)).toBeLessThan(0.2 / k);
      }
      expect(roughness(a.detail).kinks).toBe(0);
    }
  });

  it('small round ends and small letters stay what they are', () => {
    // An "e"-like mark 40 px high: a ring with a bar and a gap, drawn 5 px wide.
    const e = (x: number, y: number) => (ring(60, 60, 15, 20)(x, y) && !(y > 62.5 && y < 70 && x > 60)) || box(42, 57.5, 78, 62.5)(x, y);
    const img = render(200, 120, CLEAR, [{ color: BLACK, inside: e }, { color: BLACK, inside: disk(130, 60, 6) }], 6);
    const a = traceRaster(img, { ...o, noiseAreaMm2: 0, size: { mode: 'native' } });
    expect(a.detail).toHaveLength(2);
    expect(countHoles(a.detail)).toBe(1);
    let ink = 0;
    for (let i = 3; i < img.data.length; i += 4) ink += img.data[i]! / 255;
    expect(totalArea(a.detail) / a.scale[0] ** 2 / ink).toBeCloseTo(1, 1);
    expect(validateRegions(a.detail).valid).toBe(true);
  });

  it('a small cross keeps its four round arms, however it is turned', () => {
    for (const by of [0, 0.2, 0.4, 0.6, 0.78]) {
      const [c, s] = [6.5 * Math.cos(by), 6.5 * Math.sin(by)];
      const one = bar(100 - c, 100 - s, 100 + c, 100 + s, 5), two = bar(100 + s, 100 - c, 100 - s, 100 + c, 5);
      // 0.067 mm per pixel: a cross 1.2 mm across, as on a button; the box around it sets the size.
      const img = render(200, 200, CLEAR, [{ color: BLACK, inside: (x, y) => box(10, 10, 190, 190)(x, y) && !box(16, 16, 184, 184)(x, y) }, { color: BLACK, inside: (x, y) => one(x, y) || two(x, y) }], 4);
      const at = mm(12.06), a = traceRaster(img, at), plain = traceRaster(img, { ...at, smoothing: 0 });
      const small = (rs: Region[]) => rs.reduce((m, g) => (totalArea([g]) < totalArea([m]) ? g : m));
      const cross = small(a.detail), drawn = small(plain.detail);
      expect(jogs([cross])).toBe(0);
      // Nothing of an arm lost, and no spike in its place.
      expect(totalArea(difference([drawn], offset([cross], 0.07)))).toBeLessThan(1e-3);
      expect(totalArea(difference([cross], offset([drawn], 0.07)))).toBeLessThan(1e-3);
      expect(Math.abs(totalArea([cross]) / totalArea([drawn]) - 1)).toBeLessThan(0.08);
    }
  });

  it('a line that meets a wall at a flat angle, with loose pixels in the wedge, is widened without hooks or steps', () => {
    for (const angle of [15, 25, 40]) for (const high of [3, 4]) {
      const c = Math.cos((angle * Math.PI) / 180), s = Math.sin((angle * Math.PI) / 180);
      const wall = bar(-20, 200, 420, 200, 20), stub = bar(60, 200, 60 + 420 * c, 200 - 420 * s, 16);
      // A spur eight pixels long on the wall, and a bite beside it.
      const spur = box(120, 190 - high, 128, 191), bite = box(129, 190, 133, 193);
      const img = render(400, 400, CLEAR, [{ color: BLACK, inside: (x, y) => (wall(x, y) && !bite(x, y)) || stub(x, y) || spur(x, y) }], 4);
      const a = traceRaster(img, mm(20));
      expect(jogs(a.detail)).toBe(0);
      const t = thicken(a.detail, { minFeatureWidthMm: 1.1, minGapMm: 0.6, stepMm: 0.1, fair: a.fair }).regions;
      expect(jogs(t)).toBe(0);
      expect(totalArea(difference(a.detail, t))).toBeLessThan(1e-4);
    }
  });

  it('the footprint takes over the outer line instead of crossing it', () => {
    // A brown disc with a dark rim, and a soft shadow round it.
    const img = render(400, 400, WHITE, [{ color: [225, 225, 225, 255], inside: disk(202, 201, 181) }, { color: BLACK, inside: disk(200, 200, 180) }, { color: BROWN, inside: disk(200, 200, 170) }], 4);
    const a = traceRaster(img, mm(60));
    expect(rings(a.detail).some((r) => r.length === a.silhouette[0]!.outer.length)).toBe(true);
    expect(roughness(union(a.silhouette, a.detail)).kinks).toBe(0);
  });
});

describe('SVG', () => {
  const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${body}</svg>`;
  const points = (p: Vec2[]) => p.map((q) => q.map((x) => x.toFixed(2)).join(',')).join(' ');

  it('a drawn polygon keeps every corner: a house, a star, a hexagon, a twelve-sided one', () => {
    const regular = (n: number): Vec2[] => Array.from({ length: n }, (_, i) => [100 + 90 * Math.cos((2 * Math.PI * i) / n), 100 + 90 * Math.sin((2 * Math.PI * i) / n)]);
    const house: Vec2[] = [[20, 190], [20, 90], [100, 10], [140, 50], [140, 20], [160, 20], [160, 70], [180, 90], [180, 190], [120, 190], [120, 130], [80, 130], [80, 190]];
    for (const p of [house, star(100, 100, 90), regular(6), regular(12)]) {
      const a = importSvgArtwork(svg(`<polygon points="${points(p)}"/>`), o), plain = importSvgArtwork(svg(`<polygon points="${points(p)}"/>`), { ...o, smoothing: 0 });
      expect(a.detail).toEqual(plain.detail);
      expect(a.fair).toBeNull();
    }
  });

  it('true curves are the same with and without smoothing', () => {
    const cow = file('cow-face.svg').toString('utf8');
    expect(importSvgArtwork(cow, o).detail).toEqual(importSvgArtwork(cow, { ...o, smoothing: 0 }).detail);
  });

  it('many short straight pieces that stand for a curve become one', () => {
    // An uneven polygon of 60 points on a circle: two long pieces, two short ones, and so on.
    const on = (from: number, turn: number, n: number): Vec2[] => Array.from({ length: n }, (_, i) => { const a = from + ((i + [0, 0.6, 1.2, 0.6][i % 4]!) / 60) * turn; return [100 + 90 * Math.cos(a), 100 + 90 * Math.sin(a)]; });
    const p = on(0, 2 * Math.PI, 60);
    const a = importSvgArtwork(svg(`<polygon points="${points(p)}"/>`), o), plain = importSvgArtwork(svg(`<polygon points="${points(p)}"/>`), { ...o, smoothing: 0 });
    expect(roughness(plain.detail).wobble).toBeGreaterThan(3);
    expect(roughness(a.detail).wobble).toBeLessThan(1);
    expect(totalArea(a.detail) / totalArea(plain.detail)).toBeCloseTo(1, 2);
    // With a bite taken out, its three corners stay.
    const bite = importSvgArtwork(svg(`<polygon points="${points([...on(0.4, 2 * Math.PI - 0.8, 61), [100, 100]])}"/>`), o);
    expect(bite.fair).not.toBeNull();
    expect(corners(bite.detail[0]!.outer)).toBe(3);
  });
});

describe('the goat', () => {
  const png = traceRaster(decodePng(file('goat.png')), o), svg = importSvgArtwork(file('goat.svg').toString('utf8'), o);
  const wide = (a: typeof png) => thicken(a.detail, { minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, stepMm: contourDefaults.thickenStepMm, fair: a.fair });

  it('its outline and lines are nearly as smooth as the ready-made gingerbread', () => {
    const ready = roughness(cookieShape('gingerbread', 56, 65));
    expect(ready.wobble).toBeLessThan(5);
    for (const a of [png, svg]) {
      expect(roughness(a.silhouette).wobble).toBeLessThan(8);
      expect(roughness(a.silhouette).kinks).toBeLessThan(0.1);
      expect(roughness(a.detail).wobble).toBeLessThan(15);
      expect(roughness(a.detail).kinks).toBeLessThan(0.5);
    }
  });

  it('the curves stay within a pixel of the trace, and a fifth of one on average; nothing thin gets thinner', () => {
    // Back in pixels: both are sized by their own footprint.
    const px = (a: typeof png) => rings(a.detail).map((r) => r.map((p): Vec2 => [p[0] / a.scale[0] + a.pixelOrigin![0], -p[1] / a.scale[1] + a.pixelOrigin![1]]));
    const trace = new EdgeIndex(px(traceRaster(decodePng(file('goat.png')), { ...o, smoothing: 0 })), 4);
    const far = px(png).flatMap((r) => { const t = turns(r); return r.filter((_, i) => Math.abs(t[i]!) < 35).map((p) => trace.nearest(p)?.d ?? 4); });
    // Beyond a pixel only where the ragged end of a line became round, on less than one point in a hundred.
    expect(Math.max(...far)).toBeLessThan(contourDefaults.fair.raggedMm / png.scale[0] / 2);
    expect(far.filter((d) => d > 1).length / far.length).toBeLessThan(0.01);
    expect(far.reduce((s, d) => s + d, 0) / far.length).toBeLessThan(0.2);
  });

  it('widening its thin lines keeps the edges fair and the rules: nothing lost, no new narrow gap, no hole closed', () => {
    const t = wide(png);
    expect(roughness(t.regions).kinks).toBeLessThan(0.5);
    expect(totalArea(difference(png.detail, t.regions))).toBeLessThan(1e-4);
    expect(countHoles(t.regions)).toBe(countHoles(png.detail));
    expect(t.regions).toHaveLength(png.detail.length);
    expect(validateRegions(t.regions).valid).toBe(true);
    expect(difference(narrowGaps(t.regions, 0.6), offset(narrowGaps(png.detail, 0.6), 0.005)).filter((g) => totalArea([g]) > 1e-4)).toEqual([]);
    // The edge of the stamp and the cutter's opening, as the set makes them from the footprint.
    const edge = simplify(offset(union(settleFootprint(png, t.regions), t.regions), 2.9, 0.005), 0.001);
    expect(roughness(edge).wobble).toBeLessThan(15);
    expect(roughness(edge).kinks).toBeLessThan(0.5);
    expect(bounds(edge)).not.toBeNull();
  });

  it('at the size of a 65 mm cookie its lines have no notch where they meet, traced and widened', () => {
    const a = traceRaster(decodePng(file('goat.png')), mm(59.37));
    expect(jogs(a.detail)).toBe(0);
    expect(jogs(thicken(a.detail, { minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, stepMm: contourDefaults.thickenStepMm, fair: a.fair }).regions)).toBe(0);
  });
});
