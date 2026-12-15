import { describe, expect, it } from 'vitest';
import { featurePoints, gridPoint, outlineClearance, snapMove, snapScale, sortPoints, type Box, type SnapKinds, type SnapOptions, type SnapScene, type XY } from './snapping';

const box = (x0: number, y0: number, x1: number, y1: number): Box => ({ min: [x0, y0], max: [x1, y1] });
const scene = (s: Partial<SnapScene> = {}): SnapScene => ({ boxes: [], frame: null, points: [], outline: [], ...s });
const NONE: SnapKinds = { edges: false, points: false, spacing: false, inset: false };
const opts = (kinds: Partial<SnapKinds>, o: Partial<SnapOptions> = {}): SnapOptions => ({ kinds: { ...NONE, ...kinds }, gridMm: null, insetMm: 2, toleranceMm: 0.5, ...o });
const circle = (r: number, n = 96): XY[] => Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]);
const square = (a: number): XY[] => [[-a, -a], [a, -a], [a, a], [-a, a]];
const moved = (b: Box, r: { dx: number; dy: number }): Box => box(b.min[0] + r.dx, b.min[1] + r.dy, b.max[0] + r.dx, b.max[1] + r.dy);

describe('snapMove: grid', () => {
  it('leaves the move alone with nothing to snap to', () => {
    expect(snapMove(box(0, 0, 4, 2), [], 1.234, -0.567, scene(), opts({}))).toEqual({ dx: 1.234, dy: -0.567, guideX: null, guideY: null, point: null, gaps: [], inset: false });
  });

  it('puts the centre on a non-default 0.25 mm grid', () => {
    // Centre (2.1, 1.3) moved by (1.03, 0.4) is at (3.13, 1.7): the grid point is (3.25, 1.75).
    const r = snapMove(box(0.1, 0.3, 4.1, 2.3), [], 1.03, 0.4, scene(), opts({}, { gridMm: 0.25 }));
    expect(2.1 + r.dx).toBeCloseTo(3.25, 12);
    expect(1.3 + r.dy).toBeCloseTo(1.75, 12);
  });

  it('does not pull further than the radius: between wide grid lines the piece moves freely', () => {
    const o = opts({}, { gridMm: 10 });
    expect(snapMove(box(-1, -1, 1, 1), [], 3.3, 9.6, scene(), o)).toMatchObject({ dx: 3.3, dy: 10 });
  });

  it('rounds a point', () => {
    expect(gridPoint([1.26, -0.74], 0.5)).toEqual([1.5, -0.5]);
  });
});

describe('snapMove: edges and centres', () => {
  const o = opts({ edges: true }, { gridMm: 1 });

  it('prefers a line over the grid and reports where it is', () => {
    // The left edge at 9.8 is 0.2 from the other piece's left edge at 10.03.
    const r = snapMove(box(0, 0, 4, 2), [], 9.8, 0, scene({ boxes: [box(10.03, 20, 30, 40)] }), o);
    expect(r.dx).toBe(10.03);
    expect(r.guideX).toBe(10.03);
    // Nothing in reach on y: the centre (1) is already on the grid.
    expect(r.dy).toBe(0);
    expect(r.guideY).toBeNull();
  });

  it('aligns centres, and the nearest candidate wins', () => {
    const r = snapMove(box(0, 0, 4, 2), [], 17.9, 28.95, scene({ boxes: [box(10, 20, 30, 40), box(18.3, 0, 19, 1)] }), o);
    expect(r).toMatchObject({ dx: 18, dy: 29, guideX: 20, guideY: 30 });
  });

  it('puts a corner on a corner and lines up with the outline frame', () => {
    const r = snapMove(box(0, 0, 4, 2), [], 9.9, -2.1, scene({ boxes: [box(10, 0, 12, 5)], frame: box(-40, -40, 40, 40) }), o);
    expect(r).toMatchObject({ dx: 10, dy: -2, guideX: 10, guideY: 0 });
    expect(snapMove(box(0, 0, 4, 2), [], 35.8, 3.5, scene({ frame: box(-40, -40, 40, 40) }), o)).toMatchObject({ dx: 36, guideX: 40 });
  });

  it('respects the radius on both sides', () => {
    const s = scene({ boxes: [box(10, 50, 30, 52)] });
    const free = opts({ edges: true });
    expect(snapMove(box(0, 0, 4, 2), [], 9.51, 0, s, free).dx).toBe(10);
    expect(snapMove(box(0, 0, 4, 2), [], 9.49, 0, s, free)).toMatchObject({ dx: 9.49, guideX: null });
  });
});

describe('Alt', () => {
  it('returns the move and the resize unchanged whatever is in reach', () => {
    const s = scene({ boxes: [box(10, 0, 12, 5)], points: [[10, 0]], outline: [square(20)], frame: box(-20, -20, 20, 20) });
    const o = opts({ edges: true, points: true, spacing: true, inset: true }, { gridMm: 1, off: true });
    expect(snapMove(box(0, 0, 4, 2), [], 9.9, 0.1, s, o)).toEqual({ dx: 9.9, dy: 0.1, guideX: null, guideY: null, point: null, gaps: [], inset: false });
    expect(snapScale(box(0, 0, 4, 2), [0, 0], 2.49, s, o)).toMatchObject({ k: 2.49, guideX: null });
  });
});

describe('path corners and midpoints', () => {
  it('finds corners, straight midpoints and open ends, and none on a drawn curve', () => {
    expect(featurePoints(circle(5, 48), true, 25)).toEqual([]);
    const tri = featurePoints([[0, 0], [6, 0], [6, 8]], true, 25);
    expect(tri).toEqual([[0, 0], [6, 0], [6, 8], [3, 0], [6, 4], [3, 4]]);
    // An extra point on a straight side is not a corner and does not move the midpoint.
    expect(featurePoints([[0, 0], [2, 0], [6, 0], [6, 8]], true, 25)).toEqual(tri);
    // Open: both ends count; the bent run has no midpoint.
    expect(featurePoints([[0, 0], [4, 0.6], [8, 0]], false, 25)).toEqual([[0, 0], [8, 0]]);
    // A repeated closing point is ignored.
    expect(featurePoints([[0, 0], [6, 0], [6, 8], [0, 0]], true, 25)).toEqual(tri);
  });

  const s = scene({ points: sortPoints(featurePoints([[30.07, 1.03], [36.07, 1.03], [36.07, 9.03]], true, 25)) });

  it('lands the box centre on a corner and its own path point on a midpoint', () => {
    const r = snapMove(box(-1, -1, 1, 1), [], 30.3, 0.9, s, opts({ points: true }, { gridMm: 1 }));
    expect([r.dx, r.dy]).toEqual([30.07, 1.03]);
    expect(r.point).toEqual([30.07, 1.03]);
    // (0.4, 0.7) is a point of the moved path; the target is the hypotenuse's midpoint (33.07, 5.03).
    const q = snapMove(box(-1, -1, 1, 1), [[0.4, 0.7]], 32.8, 4.2, s, opts({ points: true }));
    expect(q.point![0]).toBeCloseTo(33.07, 12);
    expect(0.4 + q.dx).toBeCloseTo(33.07, 12);
    expect(0.7 + q.dy).toBeCloseTo(5.03, 12);
  });

  it('needs the point itself in reach, not just its row or column', () => {
    expect(snapMove(box(-1, -1, 1, 1), [], 30.3, 12.4, s, opts({ points: true }))).toMatchObject({ dx: 30.3, dy: 12.4, point: null });
    // Within 0.5 on each axis but 0.57 away.
    expect(snapMove(box(0, 0, 0, 0), [], 30.47, 1.43, s, opts({ points: true })).point).toBeNull();
  });

  it('gives way to two alignments that together are a smaller pull', () => {
    const both = scene({ points: [[10.4, 0]], boxes: [box(10, 0.1, 10.02, 20)] });
    expect(snapMove(box(0, 0, 0, 0), [], 10.03, 0.08, both, opts({ points: true, edges: true }))).toMatchObject({ dx: 10.02, dy: 0.1, point: null });
  });
});

describe('equal spacing', () => {
  const o = opts({ spacing: true });
  // Two pieces in a row with a 3.3 mm gap.
  const pair = scene({ boxes: [box(0, 0, 5, 5), box(8.3, 1, 12.3, 6)] });

  it('centres a piece between two others', () => {
    const r = snapMove(box(0, 0, 2, 4), [], 8.8, 0.2, scene({ boxes: [box(0, 0, 5, 5), box(15.5, 0, 20, 5)] }), o);
    expect(r.dx).toBeCloseTo(9.25, 12);
    expect(r.gaps.map((g) => [g.from, g.to])).toEqual([[5, 9.25], [11.25, 15.5]]);
    expect(r.gaps[0]).toMatchObject({ axis: 0, at: 2.2 });
  });

  it('repeats a gap after and before the pair, and shows both gaps', () => {
    const after = snapMove(box(0, 0, 2, 4), [], 15.9, 0.2, pair, o);
    expect(after.dx).toBeCloseTo(15.6, 12);
    expect(after.gaps).toHaveLength(2);
    for (const g of after.gaps) expect(g.to - g.from).toBeCloseTo(3.3, 12);
    const before = snapMove(box(0, 0, 2, 4), [], -5.1, 0.2, pair, o);
    expect(2 + before.dx).toBeCloseTo(-3.3, 12);
    expect(before.gaps).toHaveLength(2);
  });

  it('works down a column too', () => {
    const r = snapMove(box(0, 0, 4, 2), [], 0.2, 15.9, scene({ boxes: [box(0, 0, 5, 5), box(1, 8.3, 6, 12.3)] }), o);
    expect(r.dy).toBeCloseTo(15.6, 12);
    expect(r.gaps.every((g) => g.axis === 1)).toBe(true);
  });

  it('ignores pieces out of line, the background around the piece, and details inside its neighbours', () => {
    expect(snapMove(box(0, 0, 2, 4), [], 15.9, 30, pair, o)).toMatchObject({ dx: 15.9, gaps: [] });
    const busy = scene({ boxes: [...pair.boxes, box(-50, -50, 50, 50), box(1, 1, 2, 2), box(9, 2, 10, 3)] });
    // The background drops out; the details are part of the pieces around them.
    expect(snapMove(box(0, 0, 2, 4), [], 15.9, 0.2, busy, o).dx).toBeCloseTo(15.6, 12);
  });

  it('does not offer a place another piece already takes', () => {
    const taken = scene({ boxes: [...pair.boxes, box(16, 0, 30, 5)] });
    expect(snapMove(box(0, 0, 2, 4), [], 15.9, 0.2, taken, o).dx).toBe(15.9);
  });
});

describe('outline margin', () => {
  const o = opts({ inset: true }, { insetMm: 1.75 });

  it('rests a side, or a corner, on the margin of a straight outline', () => {
    const s = scene({ outline: [square(20)] });
    const r = snapMove(box(-2, -1, 2, 1), [], 16.5, 3.21, s, o);
    expect(r).toMatchObject({ dy: 3.21, inset: true });
    expect(2 + r.dx).toBeCloseTo(18.25, 12);
    const c = snapMove(box(-2, -1, 2, 1), [], -16.1, -17.5, s, o);
    expect(-2 + c.dx).toBeCloseTo(-18.25, 8);
    expect(-1 + c.dy).toBeCloseTo(-18.25, 8);
  });

  it('keeps exactly the margin from a round outline, with the grid on the other axis', () => {
    const b = box(-2, -1, 2, 1);
    const s = scene({ outline: [circle(30)] });
    // The corner (2 + dx, 1 + 3) reaches the 28.25 mm circle near x = 27.96.
    const r = snapMove(b, [], 25.8, 3.1, s, { ...o, gridMm: 1 });
    expect(r.inset).toBe(true);
    expect(r.dy).toBe(3);
    expect(2 + r.dx).toBeCloseTo(Math.sqrt(28.25 ** 2 - 16), 1);
    // Checked with an independent distance calculation.
    expect(outlineClearance(moved(b, r), s.outline)).toBeCloseTo(1.75, 8);
    // Upwards and to the left as well.
    const u = snapMove(b, [], -3.07, 26.9, s, o);
    expect(u.inset).toBe(true);
    expect(outlineClearance(moved(b, u), s.outline)).toBeCloseTo(1.75, 8);
  });

  it('does nothing away from the margin, or when it is off', () => {
    const s = scene({ outline: [circle(30)] });
    expect(snapMove(box(-2, -1, 2, 1), [], 10, 3, s, o)).toMatchObject({ dx: 10, dy: 3, inset: false });
    expect(snapMove(box(-2, -1, 2, 1), [], 23.3, 12.1, s, opts({}))).toMatchObject({ dx: 23.3, inset: false });
  });
});

describe('snapScale', () => {
  const b = box(0, 0, 4, 2);
  const right = (k: number) => 4 * k;

  it('brings a moving side to another piece, keeping the proportions', () => {
    const r = snapScale(b, [0, 0], 2.45, scene({ boxes: [box(10.03, 50, 12, 60)] }), opts({ edges: true }));
    expect(right(r.k)).toBeCloseTo(10.03, 12);
    expect(r.guideX).toBe(10.03);
    expect(r.guideY).toBeNull();
  });

  it('works from any corner and shows both lines when both sides land', () => {
    // Anchored at the top right corner, growing down and left.
    const r = snapScale(b, [4, 2], 1.95, scene({ boxes: [box(-4, -2, -3, -1)] }), opts({ edges: true }));
    expect(r.k).toBeCloseTo(2, 12);
    expect([r.guideX, r.guideY]).toEqual([-4, -2]);
  });

  it('uses the grid only when nothing else is in reach, and never past the radius', () => {
    expect(snapScale(b, [0, 0], 2.45, scene(), opts({}, { gridMm: 0.5 })).k).toBeCloseTo(2.5, 12);
    expect(snapScale(b, [0, 0], 1.3, scene(), opts({}, { gridMm: 10 })).k).toBe(1.3);
  });

  it('makes the gap ahead equal to the gap behind', () => {
    // 3 mm behind (−5..−3), 15 mm wide gap ahead: the right side stops 3 mm short of 13.
    const r = snapScale(b, [0, 0], 2.45, scene({ boxes: [box(-5, 0, -3, 2), box(13, 0, 15, 2)] }), opts({ spacing: true }));
    expect(right(r.k)).toBeCloseTo(10, 12);
    expect(r.gaps).toHaveLength(2);
  });

  it('stops at the outline margin', () => {
    const s = scene({ outline: [circle(30)] });
    const r = snapScale(b, [0, 0], 6.35, s, opts({ inset: true }, { insetMm: 1.5 }));
    expect(r.inset).toBe(true);
    expect(outlineClearance(box(0, 0, 4 * r.k, 2 * r.k), s.outline)).toBeCloseTo(1.5, 9);
  });

  it('lines the moving corner up with a path corner close to it', () => {
    const r = snapScale(b, [0, 0], 2.45, scene({ points: [[9.9, 5.02]] }), opts({ points: true }));
    expect([4 * r.k, 2 * r.k].some((v, i) => Math.abs(v - [9.9, 5.02][i]!) < 1e-12)).toBe(true);
  });
});
