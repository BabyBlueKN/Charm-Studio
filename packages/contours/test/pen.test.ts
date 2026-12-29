/** Thin lines drawn with one pen: equally thick all along, with room made between them. */
import { readFileSync } from 'node:fs';
import { contourDefaults as d } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { bounds, checkWidened, countHoles, defaultContourOptions, traceRaster, narrowGaps, opening, regionArea, totalArea, usualFair, widen, type Artwork, type Raster } from '../src/index';
import { EdgeIndex } from '../src/fair';
import { inkAtLeast, penned, type Tried } from '../src/pen';
import { pointInRing } from '../src/stamp';
import type { Region, Vec2 } from '../src/types';
import { drawn, least, toLine, toRing } from './drawnLines';
import { decodePng } from './png';

const png = (name: string) => decodePng(readFileSync(new URL(`../../../fixtures/artwork/${name}.png`, import.meta.url)));
const art = (img: Raster, mm = 60): Artwork => traceRaster(img, { ...defaultContourOptions(), stickerBorder: 'leave-out', redraw: true, size: { mode: 'fit', longestMm: mm } });
const wide = (a: Artwork) => widen(a.detail, { minFeatureWidthMm: d.minFeatureWidthMm, minGapMm: d.minGapMm, stepMm: d.thickenStepMm, fair: a.fair!, pen: a.drawing }).regions;
const PEN = d.minFeatureWidthMm + d.thickenCentreLineMarginMm;
const frame: [Vec2, Vec2][] = [[[60, 60], [640, 60]], [[640, 60], [640, 640]], [[640, 640], [60, 640]], [[60, 640], [60, 60]]];
const box = frame.map(([a, b]) => toLine(a, b));
const cross = (c: Vec2, r: number, turn = 0.6) => [0, Math.PI / 2].map((t) => { const x = r * Math.cos(t + turn), y = r * Math.sin(t + turn); return toLine([c[0] - x, c[1] - y], [c[0] + x, c[1] + y]); });
const middle = (g: Region): Vec2 => { const x = g.outer.map((p) => p[0]), y = g.outer.map((p) => p[1]); return [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2]; };
/** Nothing too thin and nothing too close, by the check that follows every import. */
const fits = (r: Region[]) => { const { analysis } = checkWidened(r, { minFeatureWidthMm: d.minFeatureWidthMm, minGapMm: d.minGapMm, fair: usualFair() }); expect([analysis.thin.length, analysis.narrowGaps.length]).toEqual([0, 0]); };
/** Least and most thickness of a line round a middle. */
const round = (g: Region) => { const c = middle(g), r = (ring: Vec2[]) => ring.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])), o = r(g.outer), i = r(g.holes[0]!); return [Math.min(...o) - Math.max(...i), Math.max(...o) - Math.min(...i)] as const; };
const ringSize = (h: readonly Vec2[]) => regionArea({ outer: [...h], holes: [] });
/** Points at most 0.1 mm apart along a ring. */
const edgePoints = (h: readonly Vec2[]) => h.flatMap((a, i) => { const b = h[(i + 1) % h.length]!, n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1); return Array.from({ length: n }, (_, k): Vec2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
const smallRings = (rs: Region[]) => rs.filter((g) => g.holes.length === 1 && regionArea(g) < 12);

describe('thin lines drawn with one pen', () => {
  it('buttons with a cross are all alike, equally thick, and the cross keeps its arms', () => {
    const at: Vec2[] = [[200, 200], [500, 200], [350, 480]];
    const a = art(drawn(700, 3, least(...box, ...at.flatMap((c, i) => [toRing(c, 22 + 0.4 * i), ...cross(c, 7, 0.4 + 0.5 * i)])))), r = wide(a), rings = smallRings(r), crosses = r.filter((g) => !g.holes.length);
    expect([r.length, rings.length, crosses.length]).toEqual([7, 3, 3]);
    for (const g of rings) { const [from, to] = round(g); expect(from).toBeGreaterThan(PEN - 0.02); expect(to).toBeLessThan(PEN + 0.02); }
    for (const set of [rings, crosses]) { const area = set.map(regionArea); expect(Math.max(...area) / Math.min(...area)).toBeLessThan(1.03); }
    // Arms that can be told apart: much less ink than the round patch they reach across.
    for (const g of crosses) { const c = middle(g), reach = Math.max(...g.outer.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))); expect(regionArea(g)).toBeLessThan(0.62 * Math.PI * reach ** 2); }
    fits(r);
  });

  it('two lines that are too near part, and the outer edge stays where it is', () => {
    const a = art(drawn(700, 3, least(...box, toLine([71, 200], [71, 500]))), 60), was = a.detail, p = penned(was, a.drawing!, a.fair!, d.minFeatureWidthMm, d.minGapMm)!;
    expect(p.regions.length).toBe(2);
    expect(narrowGaps(p.regions, d.minGapMm, 0.02)).toEqual([]);
    const outer = (rs: Region[]) => rs.reduce((m, g) => (regionArea({ outer: g.outer, holes: [] }) > regionArea({ outer: m.outer, holes: [] }) ? g : m)).outer, e = new EdgeIndex([outer(was)], 0.5), by = (PEN - 0.258) / 2;
    // Thicker by the same all round, and not moved.
    const off = outer(p.regions).map((q) => e.nearest(q)!.d);
    expect(Math.max(...off)).toBeLessThan(by + 0.07);
    expect(Math.max(...p.moved)).toBeLessThan(1);
  });

  it('two lines that part at a narrow angle run as one line and then fork, without a long blot', () => {
    const a = art(drawn(700, 3, least(...box, toLine([250, 160], [250, 560]), toLine([250, 160], [320, 560]), toLine([150, 560], [320, 560]), toLine([150, 160], [250, 160]), toLine([150, 160], [150, 560])), 0.2)), r = wide(a);
    expect([r.length, countHoles(r)]).toEqual([2, 3]);
    // What is thicker than one and a half lines is only a spot.
    const inner = r.filter((g) => regionArea(g) < 100);
    expect(totalArea(opening(inner, 0.75 * PEN))).toBeLessThan(1.6);
    const open = [...inner[0]!.holes].sort((g, h) => Math.max(...h.map((p) => p[0])) - Math.max(...g.map((p) => p[0])))[0]!.map((p) => p[1]);
    expect(Math.max(...open) - Math.min(...open)).toBeGreaterThan((2 / 3) * (400 / 583) * 60);
  });

  it('a faint line joins two ends where the picture has one, and nothing is added where it has none', () => {
    const ends = [toLine([150, 200], [320, 200]), toLine([380, 200], [550, 200])];
    const bits = (img: Raster) => art(img).detail.length - 1;
    expect(bits(drawn(700, 3, least(...box, ...ends), 0.2))).toBe(2);
    expect(bits(drawn(700, 3, least(...box, ...ends), 0.2, { away: toLine([320, 200], [380, 200]), dark: 0.4 }))).toBe(1);
  });

  it('where the lines do not fit, an attempt that begins like an earlier one is not made again', () => {
    // Seven lines side by side in a frame, far too near to each other, and no cross or ring that a further attempt could change.
    const a = art(drawn(700, 3, least(...box, ...[0, 1, 2, 3, 4, 5, 6].map((i) => toLine([330 + 7 * i, 62], [330 + 7 * i, 638]))), 0.2), 47), tried: Tried[] = [];
    expect(penned(a.detail, a.drawing!, a.fair!, d.minFeatureWidthMm, d.minGapMm, tried)).toBeNull();
    expect(tried.length).toBeGreaterThan(1);
    expect(new Set(tried).size).toBe(new Set(tried.map((t) => t.pen)).size);
  });

  it('where the outer edge will be is known before the lines are drawn', () => {
    const a = art(drawn(700, 3, least(...box, toLine([71, 200], [71, 500])))), size = (rs: Region[]) => { const b = bounds(rs)!; return b.max[0] - b.min[0]; };
    expect(Math.abs(size(inkAtLeast(a.drawing!, d.minFeatureWidthMm)) - size(wide(a)))).toBeLessThan(0.02);
    expect(size(a.detail)).toBeLessThan(size(wide(a)) - 0.2);
  });

  it('a drawing with thick lines is left to the steps', () => {
    expect(art(png('goat'), 75).drawing).toBeUndefined();
  });

  it('the jumpsuit has one thickness, keeps the least gap and every part', () => {
    // 58.92 mm: the drawing of a stamp of the usual 65 mm.
    for (const mm of [58.92, 75]) {
      const pen = mm < 60 ? d.minFeatureWidthMm : PEN, a = art(png('jumpsuit-decoded'), mm), r = wide(a);
      expect([r.length, countHoles(r)]).toEqual([a.detail.length, countHoles(a.detail)]);
      fits(r);
      // The strap in front keeps its straight edge beside the one that comes out from behind it (places measured in the picture).
      const at = (x: number, y: number): Vec2 => [((x - 616.6) / 11.1) * (mm / 75), ((605.4 - y) / 11.1) * (mm / 75)], [p, q] = [at(506, 199), at(533.7, 319)], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const strap = r.flatMap((g) => g.holes).filter((h) => pointInRing(at(488, 268), h)).sort((g, h) => ringSize(g) - ringSize(h))[0]!;
      const off = edgePoints(strap).map((v) => ({ t: ((v[0] - p[0]) * (q[0] - p[0]) + (v[1] - p[1]) * (q[1] - p[1])) / l, d: ((v[0] - p[0]) * (q[1] - p[1]) - (v[1] - p[1]) * (q[0] - p[0])) / l })).filter((x) => x.t > 0.15 * l && x.t < 0.95 * l && Math.abs(x.d) < 1.5).sort((x, y) => x.t - y.t);
      const u = off[0]!, v = off.at(-1)!, bow = Math.max(...off.map((x) => Math.abs(x.d - u.d - ((v.d - u.d) * (x.t - u.t)) / (v.t - u.t))));
      expect(bow).toBeLessThan(0.15);
      const rings = smallRings(r).map(round);
      expect(rings.length).toBe(11);
      for (const [from, to] of rings) { expect(from).toBeGreaterThan(pen - 0.03); expect(to).toBeLessThan(pen + 0.03); }
    }
  }, 120_000);
});
