import { describe, expect, it } from 'vitest';
import { bounds, countHoles, crowdedGaps, difference, linePlan, linesAt, outerRing, quickLinesAt, quickPlan, smoothLines, thickestRing, thinLines, totalArea, type Region, type Ring } from '../src';

const o = { minWidthMm: 0.5, minGapMm: 0.6 };
const box = (x0: number, y0: number, x1: number, y1: number): Ring => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const one = (outer: Ring, ...holes: Ring[]): Region => ({ outer, holes });
const disc = (x: number, y: number, r: number, n = 64): Ring => Array.from({ length: n }, (_, i) => [x + r * Math.cos((2 * Math.PI * i) / n), y + r * Math.sin((2 * Math.PI * i) / n)]);
const back = (r: Ring): Ring => [...r].reverse();
const area = (rs: Region[]) => totalArea(rs);
/** Area that differs between two pictures. */
const apart = (a: Region[], b: Region[]) => area(difference(a, b)) + area(difference(b, a));

describe('line thickness (W-66)', () => {
  it('measures the usual line, and says when the lines differ much', () => {
    const p = linePlan([one(box(0, 0, 20, 1)), one(box(0, 5, 20, 6))], o);
    expect(p.widthMm).toBeCloseTo(1, 1);
    expect(p.varied).toBe(false);
    expect(linePlan([one(box(0, 0, 20, 0.6)), one(box(0, 5, 20, 6.4))], o).varied).toBe(true);
  });

  it('gives the old points at nothing, and half the change on each side', () => {
    const body = [one(box(0, 0, 20, 1))], p = linePlan(body, o);
    expect(linesAt(p, 0)).toBe(body);
    for (const by of [-0.2, 0.3]) {
      const b = bounds(linesAt(p, by))!;
      expect(b.max[1] - b.min[1]).toBeCloseTo(1 + 2 * by, 1);
    }
  });

  it('never makes a line thinner than allowed, and keeps it in one piece', () => {
    const wedge = [one([[0, 0], [20, 0], [20, 1.4], [0, 0.55]])];
    const now = linesAt(linePlan(wedge, o), -0.4);
    expect(now).toHaveLength(1);
    expect(area(thinLines(now, 0.5))).toBeLessThan(0.01);
    expect(area(now)).toBeLessThan(area(wedge) - 3);
  });

  it('keeps the smallest gap between two lines, and every hole open', () => {
    const pair = [one(box(0, 0, 20, 1)), one(box(0, 1.9, 20, 2.9))];
    const wide = linesAt(linePlan(pair, o), 0.5);
    expect(wide).toHaveLength(2);
    expect(area(crowdedGaps(wide, 0.58))).toBeLessThan(0.02);
    expect(area(wide)).toBeGreaterThan(area(pair) + 15);
    const ring = [one(disc(0, 0, 2.2), back(disc(0, 0, 1.2)))];
    expect(countHoles(linesAt(linePlan(ring, o), 0.7))).toBe(1);
  });

  it('leaves filled areas as they are', () => {
    const eye = one(disc(0, 0, 3), back(disc(-1, 1, 0.7))), line = one(box(-8, -8, 8, -7));
    const p = linePlan([eye, line], o);
    expect(p.widthMm).toBeCloseTo(1, 1);
    for (const by of [-0.2, 0.3]) expect(apart(linesAt(p, by).filter((g) => g.holes.length), [eye])).toBeLessThan(0.02);
    expect(linePlan([eye], o).widthMm).toBeNull();
  });

  it('draws nearly the same while a slider moves', () => {
    const p = linePlan([one(box(0, 0, 20, 1)), one(box(0, 3, 20, 4))], o);
    for (const by of [-0.2, 0.3]) expect(apart(quickLinesAt(quickPlan(p), by), linesAt(p, by))).toBeLessThan(0.3);
  });
});

describe('smooth lines (W-66)', () => {
  const smooth = (rs: Region[], amount: number) => smoothLines(rs, { ...o, amount });
  /** A line 1 mm thick with a wobble of 0.08 mm on its upper edge. */
  const wobbly = (() => {
    const top: Ring = Array.from({ length: 201 }, (_, i) => [20 - i / 10, 1 + 0.08 * Math.sin((i / 10) * 2 * Math.PI * 0.8)]);
    return [one([[0, 0], [20, 0], ...top])];
  })();
  const rough = (rs: Region[]) => rs[0]!.outer.filter((q) => q[0] > 3 && q[0] < 17 && q[1] > 0.5).reduce((m, q) => Math.max(m, Math.abs(q[1] - 1)), 0);

  it('gives the same shapes at 0, and takes a wobble out by degrees', () => {
    expect(smooth(wobbly, 0)).toBe(wobbly);
    expect(rough(smooth(wobbly, 1))).toBeLessThan(0.03);
    expect(rough(smooth(wobbly, 0.3))).toBeLessThanOrEqual(rough(wobbly) + 1e-6);
  });

  it('leaves real corners sharp', () => {
    const star: Ring = Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 5 : 11; return [r * Math.cos(a), r * Math.sin(a)]; });
    const now = smooth([one(star)], 1)[0]!.outer;
    for (const c of star) expect(Math.min(...now.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])))).toBeLessThan(0.05);
  });

  it('keeps thin lines thick enough, and every piece, hole and gap', () => {
    const wavy = (y: number): Region => {
      const xs = Array.from({ length: 101 }, (_, i) => i / 5), at = (x: number) => y + 0.12 * Math.sin(x * 4);
      return one([...xs.map((x): [number, number] => [x, at(x)]), ...[...xs].reverse().map((x): [number, number] => [x, at(x) + 0.55])]);
    };
    const was = [wavy(0), wavy(1.25), one(disc(10, 10, 4), back(disc(10, 10, 3.3)))];
    for (const amount of [0.5, 1]) {
      const now = smooth(was, amount);
      expect(now).toHaveLength(3);
      expect(countHoles(now)).toBe(1);
      expect(area(difference(thinLines(now, 0.5), thinLines(was, 0.55)))).toBeLessThan(0.02);
      expect(area(crowdedGaps(now, 0.6))).toBeLessThan(area(crowdedGaps(was, 0.6)) + 0.05);
    }
  });
});

describe('hollow parts (W-66)', () => {
  it('leaves a ring of the asked thickness along the outer edge', () => {
    const eye = one(disc(0, 0, 3), back(disc(-1, 1, 0.7))), ring = outerRing(eye, 0.8, 0.6);
    expect(ring.outer).toBe(eye.outer);
    expect(ring.holes).toHaveLength(1);
    expect(area([ring])).toBeCloseTo(Math.PI * (9 - 2.2 ** 2), 0);
    expect(area(thinLines([ring], 0.78))).toBeLessThan(0.01);
  });

  it('knows the thickest ring that still leaves the middle open', () => {
    expect(thickestRing(one(disc(0, 0, 3)), 0.6)).toBeCloseTo(2.7, 1);
    expect(thickestRing(one(box(0, 0, 10, 1)), 0.6)).toBeLessThan(0.5);
  });
});
