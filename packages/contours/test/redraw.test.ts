/** Lines of a picture drawn anew: even, smooth and where they were; everything else stays as it was traced. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countHoles, defaultContourOptions, sizeRaster, tracePixels, type Artwork, type Raster } from '../src/index';
import { EdgeIndex } from '../src/fair';
import { drawingOf, redrawn } from '../src/redraw';
import type { Ring, Vec2 } from '../src/types';
import { spots } from './fixtures';
import { decodePng } from './png';

const png = (name: string) => decodePng(readFileSync(new URL(`../../../fixtures/artwork/${name}.png`, import.meta.url)));
const art = (img: Raster, mm = 60): Artwork => { const o = { ...defaultContourOptions(), noiseAreaMm2: 0.05, size: { mode: 'fit' as const, longestMm: mm } }; return sizeRaster(tracePixels(img, o), o); };

/** Dark lines on white, `width` pixels wide, with uneven edges; `lines`: distance of a point from the nearest middle. */
function drawn(size: number, width: number, away: (p: Vec2) => number, rough = 0.35): Raster {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const noise = rough * Math.sin(x * 1.7 + y * 0.9) * Math.cos(y * 1.3 - x * 0.7);
    data.set([...Array(3).fill(255 * Math.max(0, Math.min(1, away([x, y]) - width / 2 + noise + 0.5))), 255], (y * size + x) * 4);
  }
  return { width: size, height: size, data };
}
const toLine = (a: Vec2, b: Vec2) => (p: Vec2) => { const u = [b[0] - a[0], b[1] - a[1]] as const, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / (u[0] ** 2 + u[1] ** 2))); return Math.hypot(p[0] - a[0] - t * u[0], p[1] - a[1] - t * u[1]); };
const toRing = (c: Vec2, r: number) => (p: Vec2) => Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1]) - r);
const least = (...f: ((p: Vec2) => number)[]) => (p: Vec2) => Math.min(...f.map((g) => g(p)));
const farthest = (a: Ring[], b: Ring[]) => { const e = new EdgeIndex(b, 0.5); return Math.max(...a.flat().map((p) => e.nearest(p)?.d ?? Infinity)); };
const rings = (a: Artwork['detail']) => a.flatMap((g) => [g.outer, ...g.holes]);

describe('lines drawn anew', () => {
  it('a rough ring becomes a circle of one thickness, a rough square keeps its corners', () => {
    const box: [Vec2, Vec2][] = [[[60, 60], [440, 60]], [[440, 60], [440, 440]], [[440, 440], [60, 440]], [[60, 440], [60, 60]]];
    const a = art(drawn(500, 4, least(toRing([250, 250], 100), ...box.map(([p, q]) => toLine(p, q))))), g = a.fair!.grainMm;
    const { regions, kept } = redrawn(a.detail, a.fair!);
    expect(kept).toEqual([]);
    expect([regions.length, countHoles(regions)]).toEqual([2, 2]);
    const ring = regions.find((r) => Math.max(...r.outer.map((p) => p[0])) < 20)!, c = ring.outer.reduce((s, p) => [s[0] + p[0] / ring.outer.length, s[1] + p[1] / ring.outer.length] as Vec2, [0, 0] as Vec2);
    for (const r of [ring.outer, ring.holes[0]!]) { const d = r.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])); expect(Math.max(...d) - Math.min(...d)).toBeLessThan(0.02); }
    // Its sides are straight within a pixel (the edges drawn above sway by 0.7 from side to side), and its corners pointed.
    const frame = regions.find((r) => r !== ring)!, xs = frame.outer.map((p) => p[0]);
    for (const p of frame.outer) expect(Math.min(Math.abs(Math.abs(p[0]) - Math.max(...xs)), Math.abs(Math.abs(p[1]) - Math.max(...xs)))).toBeLessThan(g);
    expect(farthest(rings(regions), rings(a.detail))).toBeLessThan(1.5 * g);
  });

  it('a line that tapers keeps its taper, and two lines that cross still cross', () => {
    const taper = (p: Vec2) => toLine([60, 420], [440, 420])(p) + Math.max(0, (p[0] - 60) / 380) * 1.6;
    const a = art(drawn(500, 6, least(toLine([60, 60], [440, 300]), toLine([440, 60], [60, 300]), taper), 0.3)), d = drawingOf(a.detail, a.fair!)!;
    const { regions, kept } = redrawn(a.detail, a.fair!);
    expect([kept.length, regions.length, countHoles(regions)]).toEqual([0, 2, 0]);
    expect(d.strokes.filter((s) => s.even).length).toBeGreaterThanOrEqual(2);
    const t = d.strokes.find((s) => !s.even)!, h = t.p.map((p, i) => [p[0], t.half[i]!] as const).sort((x, y) => x[0] - y[0]);
    expect(h[0]![1] - h[h.length - 1]![1]).toBeGreaterThan(0.6 * a.fair!.grainMm);
  });

  it('thick lines, spots and photos stay exactly as they were traced', () => {
    for (const img of [png('goat'), spots(900, 900, 24, 7)]) {
      const a = art(img, 75), r = redrawn(a.detail, a.fair!);
      const same = r.regions === a.detail || farthest(rings(r.regions), rings(a.detail)) < a.fair!.grainMm;
      expect(same).toBe(true);
    }
  });

  it('the jumpsuit keeps every part and every space, and nothing moves by more than a pixel or so', () => {
    const o = { ...defaultContourOptions(), stickerBorder: 'leave-out' as const, size: { mode: 'fit' as const, longestMm: 75 } }, px = tracePixels(png('jumpsuit-decoded'), o);
    const was = sizeRaster(px, o), now = sizeRaster(px, { ...o, redraw: true });
    expect([now.detail.length, countHoles(now.detail)]).toEqual([was.detail.length, countHoles(was.detail)]);
    expect(now.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(Math.max(now.widthMm, now.heightMm)).toBeCloseTo(75, 6);
    const e = new EdgeIndex(rings(was.detail), 0.5), off = rings(now.detail).flat().map((p) => e.nearest(p)?.d ?? 1).sort((a, b) => a - b);
    expect(off[Math.floor(off.length * 0.95)]).toBeLessThan(now.fair!.grainMm);
  });
});
