import { describe, expect, it } from 'vitest';
import { BACKING_SHAPES, bounds, mapRegions, connectBacking, difference, fitBacking, rect, regionArea, shapeOutline, validateRegions, type BackingSpec, type Region } from '../src';

const spec = (o: Partial<BackingSpec> = {}): BackingSpec => ({ shape: 'rectangle', sizing: 'auto', widthMm: 0, heightMm: 0, cornerRadiusMm: 4, starPoints: 5, starInnerRatio: 0.55, custom: null, ...o });
const size = (rs: Region[]) => {
  const b = bounds(rs)!;
  return [b.max[0] - b.min[0], b.max[1] - b.min[1]];
};
const outsideArea = (design: Region[], shape: Region[]) => difference(design, shape).reduce((a, g) => a + Math.abs(regionArea(g)), 0);
const design = [rect(-30, -6, 30, 6)]; // 60 × 12, like a line of text grown by its clearance

describe('backing shapes', () => {
  it('every shape has exactly the requested bounding box (square and circle: the smaller side) and is a valid region', () => {
    for (const shape of BACKING_SHAPES) {
      if (shape === 'auto') continue;
      const s = spec({ shape, custom: shape === 'custom' ? [rect(0, 0, 10, 20)] : null });
      const out = shapeOutline(s, 50, 30);
      expect(validateRegions(out).valid, shape).toBe(true);
      const [w, h] = size(out);
      if (shape === 'square' || shape === 'circle') {
        expect(w, shape).toBeCloseTo(30, 3);
        expect(h, shape).toBeCloseTo(30, 3);
      } else if (shape === 'custom') {
        expect(h).toBeCloseTo(30, 3); // uniform scale of a 10 × 20 outline
        expect(w).toBeCloseTo(15, 3);
      } else {
        expect(w, shape).toBeCloseTo(50, 3);
        expect(h, shape).toBeCloseTo(30, 3);
      }
    }
  });

  it('the cloud has a flat-ish base and uneven lobes, unlike a rounded star', () => {
    const c = shapeOutline(spec({ shape: 'cloud' }), 60, 36)[0]!.outer;
    const minY = Math.min(...c.map((p) => p[1]));
    const base = c.filter((p) => p[1] < minY + 1);
    const baseWidth = Math.max(...base.map((p) => p[0])) - Math.min(...base.map((p) => p[0]));
    expect(baseWidth).toBeGreaterThan(25); // a broad flat bottom
    // Not symmetric left/right (a star is): the mirror image differs by more than 3 % of the area.
    const shape = [{ outer: c, holes: [] }];
    const mirrored = mapRegions(shape, ([x, y]) => [-x, y], true);
    const total = regionArea(shape[0]!);
    expect(outsideArea(shape, mirrored) / total).toBeGreaterThan(0.03);
  });

  it('auto fit holds the design without scaling it: rectangle exact, circle through the farthest point, others minimal', () => {
    const r = fitBacking(design, spec({ shape: 'rectangle' }));
    expect(size(r.backing)[0]).toBeCloseTo(60, 6);
    expect(size(r.backing)[1]).toBeCloseTo(12, 6);
    const c = fitBacking(design, spec({ shape: 'circle' }));
    expect(c.widthMm).toBeCloseTo(2 * Math.hypot(30, 6), 2);
    for (const shape of ['pill', 'roundedRect', 'ellipse', 'square', 'star', 'heart', 'cloud'] as const) {
      const f = fitBacking(design, spec({ shape }));
      expect(outsideArea(design, f.backing), shape).toBeLessThan(1e-3);
      // Minimal: 2 % smaller no longer holds the design.
      const smaller = shapeOutline(spec({ shape }), f.widthMm * 0.98, f.heightMm * 0.98);
      expect(outsideArea(design, smaller), shape).toBeGreaterThan(1e-3);
      expect(f.issues).toEqual([]);
    }
  });

  it('fits are centered on the design, wherever it is', () => {
    const off = [rect(100, 50, 140, 60)];
    const f = fitBacking(off, spec({ shape: 'ellipse' }));
    const b = bounds(f.backing)!;
    expect((b.min[0] + b.max[0]) / 2).toBeCloseTo(120, 6);
    expect((b.min[1] + b.max[1]) / 2).toBeCloseTo(55, 6);
  });

  it('manual size: kept as given; too small is an error naming the minimum size', () => {
    const ok = fitBacking(design, spec({ shape: 'roundedRect', sizing: 'manual', widthMm: 80, heightMm: 30 }));
    expect(size(ok.backing)[0]).toBeCloseTo(80, 6);
    expect(ok.issues).toEqual([]);
    const small = fitBacking(design, spec({ shape: 'ellipse', sizing: 'manual', widthMm: 62, heightMm: 14 }));
    expect(small.issues[0]!.code).toBe('backing-too-small');
    expect(small.issues[0]!.severity).toBe('error');
    expect(small.issues[0]!.message).toContain(small.minWidthMm.toFixed(1));
  });

  it('auto fit grows the backing until an extra condition (the handle recess) is met', () => {
    let calls = 0;
    const f = fitBacking(design, spec({ shape: 'pill' }), (bk) => {
      calls++;
      return size(bk)[1]! >= 20;
    });
    expect(f.heightMm).toBeGreaterThanOrEqual(20);
    expect(f.heightMm).toBeLessThan(20 * 1.04);
    expect(calls).toBeGreaterThan(1);
    expect(f.issues[0]!.code).toBe('backing-grown-for-recess');
  });

  it('the automatic backing is one piece: separate islands are bridged', () => {
    const two = [rect(0, 0, 10, 10), rect(16, 0, 26, 10)];
    const c = connectBacking(two);
    expect(c.backing.length).toBe(1);
    expect(c.bridgedMm).toBeGreaterThan(3);
    expect(outsideArea(two, c.backing)).toBeLessThan(1e-6);
  });
});

// 2026-12-11, owner request: the backing should grow only as much as the handle recess needs.
describe('room for the handle recess', () => {
  // Stands in for the recess check: the backing must be at least 19 mm tall at its centre.
  const tallEnough = (bk: Region[]) => size(bk)[1]! >= 19 - 1e-9;
  it('a pill, rectangle or ellipse grows only in height when that is enough, and still holds the design', () => {
    for (const shape of ['pill', 'rectangle', 'ellipse', 'roundedRect'] as const) {
      const plain = fitBacking(design, spec({ shape }));
      const grown = fitBacking(design, spec({ shape }), tallEnough);
      expect(grown.heightMm, shape).toBeGreaterThanOrEqual(19);
      expect(grown.widthMm, shape).toBeCloseTo(plain.widthMm, 6);
      expect(outsideArea(design, grown.backing), shape).toBeLessThan(1e-3);
      expect(grown.issues.find((i) => i.code === 'backing-grown-for-recess')!.message, shape).toMatch(/made taller/);
    }
  });

  it('shapes with fixed proportions grow evenly', () => {
    const grown = fitBacking(design, spec({ shape: 'heart' }), (bk) => size(bk)[0]! >= 80);
    expect(grown.widthMm).toBeCloseTo(grown.heightMm, 6);
    expect(grown.widthMm).toBeGreaterThanOrEqual(80);
  });

  it('a manual size is kept and the message gives a size that holds the recess', () => {
    const r = fitBacking(design, spec({ shape: 'pill', sizing: 'manual', widthMm: 80, heightMm: 16 }), tallEnough);
    expect([r.widthMm, r.heightMm]).toEqual([80, 16]);
    const msg = r.issues.find((i) => i.code === 'backing-recess-size')!.message;
    expect(msg).toMatch(/A 80 × 19(\.\d)? mm backing holds it/);
  });
});
