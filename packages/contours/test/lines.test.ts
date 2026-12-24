import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bounds, countHoles, crowdedGaps, difference, intersection, linePlan, linesAt, outerRing, quickLinesAt, quickPlan, smoothLines, thickestRing, thinLines, totalArea, type Region, type Ring } from '../src';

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
  const seam = JSON.parse(readFileSync('packages/contours/test/roughSeam.json', 'utf8')) as Region[];
  /** Both edges wobble on their own, and the line ends in a club. */
  const lumpy = (() => {
    const xs = Array.from({ length: 251 }, (_, i) => i / 10), up = (x: number) => 0.45 + 0.12 * Math.sin(x * 3.1) + 0.06 * Math.sin(x * 7.3) + (x > 24 ? 0.3 : 0), down = (x: number) => -0.45 + 0.11 * Math.sin(x * 2.3 + 1) - (x > 24 ? 0.3 : 0);
    return [one([...xs.map((x): [number, number] => [x, down(x)]), ...[...xs].reverse().map((x): [number, number] => [x, up(x)])])];
  })();
  /** How much the outlines turn along each 1.2 mm of them (radians), and where. */
  const turning = (rs: Region[]) => rs.flatMap((g) => [g.outer, ...g.holes]).flatMap((r) => {
    const p: [number, number][] = [], h = 0.1;
    let left = 0;
    r.forEach((a, i) => { const b = r[(i + 1) % r.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); let t = left; for (; t < l; t += h) p.push([a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l]); left = t - l; });
    const n = p.length, turn = p.map((q, i) => { const a = p[(i + n - 1) % n]!, c = p[(i + 1) % n]!, ux = q[0] - a[0], uy = q[1] - a[1], vx = c[0] - q[0], vy = c[1] - q[1]; return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)); });
    return p.map((at, i) => ({ at, turn: turn[i]!, near: Array.from({ length: 12 }, (_, k) => turn[(i + k + n - 6) % n]!).reduce((a, b) => a + b, 0) }));
  });
  const perMm = (rs: Region[]) => { const t = turning(rs); return t.reduce((a, q) => a + q.turn, 0) / (t.length * 0.1); };

  it('gives the same shapes at 0', () => expect(smooth(seam, 0)).toBe(seam));

  it.each([['a rough seam from a picture', seam, 0.85], ['a lumpy line', lumpy, 0.4]] as const)('takes wobbles and lumps out by degrees, and makes no place rougher: %s', (_, was, least) => {
    const half = smooth(was as Region[], 0.5), all = smooth(was as Region[], 1), [a, b, c] = [was as Region[], half, all].map(perMm) as [number, number, number];
    expect(b).toBeLessThan(0.93 * a);
    expect(c).toBeLessThan(0.99 * b);
    expect(c).toBeLessThan(least * a);
    const before = turning(was as Region[]);
    for (const now of [half, all]) {
      expect(now).toHaveLength(was.length);
      expect(countHoles(now)).toBe(countHoles(was as Region[]));
      // The seam is cut out of a picture at the top. Elsewhere there is no new nick: what turns there turned about as much before, close by.
      const nicks = turning(now).filter((q) => q.near > 0.6 && !(was === seam && q.at[1] > -12.9) && q.near > 0.15 + before.reduce((m, o) => (Math.hypot(o.at[0] - q.at[0], o.at[1] - q.at[1]) < 0.9 ? Math.max(m, o.near) : m), 0));
      expect(nicks.map((q) => q.at)).toEqual([]);
    }
  });

  it('makes a rough line plainly even', () => {
    // The outer line of the seam, without the buttons and the crossing beside it.
    const only = (rs: Region[]) => { const t = turning(rs).filter((q) => q.at[0] < -3.9 && q.at[1] > -23.5 && q.at[1] < -12.8); return t.reduce((a, q) => a + q.turn, 0) / (t.length * 0.1); };
    const [a, b, c] = [0, 0.5, 1].map((x) => only(smooth(seam, x))) as [number, number, number];
    expect(b).toBeLessThan(0.6 * a);
    expect(c).toBeLessThan(0.45 * a);
  });

  it('ends a club-shaped line as thick as it runs', () => {
    const b = bounds(smooth(lumpy, 1).flatMap((g) => intersection([g], [one(box(24.2, -3, 26, 3))])))!;
    expect(b.max[1] - b.min[1]).toBeLessThan(1.15);
    expect(b.max[0]).toBeGreaterThan(24.7);
  });

  it('moves the middle of a line at its thinnest and keeps its thickness', () => {
    const xs = Array.from({ length: 101 }, (_, i) => i / 5), y = (x: number) => 0.12 * Math.sin(x * 3);
    const was = [one([...xs.map((x): [number, number] => [x, y(x) - 0.26]), ...[...xs].reverse().map((x): [number, number] => [x, y(x) + 0.26])])], now = smooth(was, 1);
    expect(perMm(now)).toBeLessThan(0.5 * perMm(was));
    expect(area(thinLines(now, 0.49))).toBeLessThan(0.02);
  });

  it('leaves an even picture alone', () => {
    const even = [one(disc(0, 0, 8), back(disc(0, 0, 7.2))), one(disc(0, 0, 3), back(disc(-1, 1, 0.7))), one(box(-8, -12, 8, -11))];
    expect(smooth(even, 1)).toBe(even);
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
