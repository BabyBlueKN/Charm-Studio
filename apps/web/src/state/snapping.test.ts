import { describe, expect, it } from 'vitest';
import { featurePoints, gridPoint, NOTHING_HELD, outlineClearance, snapMove, snapPart, snapScale, snapSize, snapTurn, sortPoints, type Box, type Held, type PartBox, type PartOptions, type PartScene, type SnapKinds, type SnapOptions, type SnapScene, type XY, type XYZ } from './snapping';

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

describe('holding on', () => {
  // Two left edges 0.6 apart, both in reach of the pointer between them (reach 0.5).
  const s = scene({ boxes: [box(10, 50, 30, 52), box(10.6, 60, 40, 62)] });
  const run = (xs: number[], held: Held = NOTHING_HELD) => xs.map((x) => {
    const r = snapMove(box(0, 0, 4, 2), [], x, 0, s, opts({ edges: true }, { held }));
    held = r.held ?? NOTHING_HELD;
    return r.dx;
  });

  it('a hand shaking in the middle of two targets stays on the first', () => {
    // The middle is 10.3. Without holding on, every other step would jump.
    expect(run([10.1, 10.28, 10.32, 10.28, 10.33, 10.29])).toEqual([10, 10, 10, 10, 10, 10]);
    expect([10.28, 10.32].map((x) => snapMove(box(0, 0, 4, 2), [], x, 0, s, opts({ edges: true })).dx)).toEqual([10, 10.6]);
    // Clearly past the middle it goes over, and then stays there.
    expect(run([10.1, 10.4, 10.28])).toEqual([10, 10.6, 10.6]);
  });

  it('at the end of the reach it does not come and go, and nothing is pulled further than the reach', () => {
    // Caught within 0.375, kept up to 0.5.
    expect(run([9.55, 9.64, 9.55, 9.51, 9.49, 9.51, 9.6])).toEqual([9.55, 10, 10, 10, 9.49, 9.51, 9.6]);
  });

  it('holds a point on a point and a resize too', () => {
    const p = scene({ points: sortPoints([[10, 0], [10.6, 0]]) });
    let held: Held = NOTHING_HELD;
    const xs = [10.1, 10.32, 10.28].map((x) => {
      const r = snapMove({ min: [x, 0], max: [x, 0] }, [], 0, 0, p, opts({ points: true }, { held }));
      held = r.held ?? NOTHING_HELD;
      return x + r.dx;
    });
    xs.forEach((x) => expect(x).toBeCloseTo(10, 12));
    const first = snapScale(box(0, 0, 4, 2), [0, 0], 2.51, s, opts({ edges: true }, { held: NOTHING_HELD }));
    expect(first.k).toBe(2.5);
    expect(snapScale(box(0, 0, 4, 2), [0, 0], 2.58, s, opts({ edges: true }, { held: first.held })).k).toBe(2.5);
    expect(snapScale(box(0, 0, 4, 2), [0, 0], 2.58, s, opts({ edges: true })).k).toBeCloseTo(2.65, 12);
  });
});

// ---- the 3D view

const part = (min: XYZ, max: XYZ): PartBox => ({ min, max });
const PLATE = part([-128, -128, 0], [128, 128, 0]);
const parts = (boxes: PartBox[], plates: PartBox[] = []): PartScene => ({ boxes, plates });
const partOpts = (kinds: Partial<SnapKinds>, o: Partial<PartOptions> = {}): PartOptions => ({ kinds: { ...NONE, ...kinds }, gridMm: null, gridFrom: [0, 0, 0], axes: [true, true, false], toleranceMm: [0.5, 0.5, 0.5], gapMm: null, nearest: 16, ...o });
/** 4 wide, 2 deep, 6 high, standing on the plate at the origin. */
const BLOCK = part([0, 0, 0], [4, 2, 6]);

describe('snapPart: edges and middles', () => {
  const o = partOpts({ edges: true });
  const other = part([20.3, 30.7, 0], [30.3, 40.7, 25]);

  it('lines up edge with edge, middle with middle, and side against side', () => {
    expect(snapPart(BLOCK, [20.1, 0, 0], parts([other]), o)).toMatchObject({ d: [20.3, 0, 0], guides: [20.3, null, null] });
    // Middle of the other: 25.3; of the block: 2.
    const m = snapPart(BLOCK, [23.6, 0, 0], parts([other]), o);
    expect(m.d[0]).toBeCloseTo(23.3, 12);
    expect(m.guides[0]).toBeCloseTo(25.3, 12);
    // Its right side (4) against the left side of the other (20.3).
    expect(snapPart(BLOCK, [16.1, 0, 0], parts([other]), o).d[0]).toBeCloseTo(16.3, 12);
  });

  it('lines up with the middle and the edges of the plate, the one it is over', () => {
    expect(snapPart(BLOCK, [-2.3, -1.2, 0], parts([], [PLATE]), o).d).toEqual([-2, -1, 0]);
    const second = part([172, -128, 0], [428, 128, 0]);
    // Middle of the second plate: x = 300.
    expect(snapPart(BLOCK, [298.3, 50, 0], parts([], [PLATE, second]), o)).toMatchObject({ d: [298, 50, 0], guides: [300, null, null] });
    expect(snapPart(BLOCK, [123.8, 50, 0], parts([], [PLATE, second]), o).d[0]).toBe(124);
  });

  it('stands on top of a part, level with its top, or on the plate; never half sunk in it', () => {
    const z = partOpts({ edges: true }, { axes: [false, false, true] });
    expect(snapPart(BLOCK, [0, 0, 24.7], parts([other], [PLATE]), z)).toMatchObject({ d: [0, 0, 25], guides: [null, null, 25] });
    expect(snapPart(BLOCK, [0, 0, 19.2], parts([other], [PLATE]), z).d[2]).toBe(19);
    expect(snapPart(BLOCK, [0, 0, 0.3], parts([], [PLATE]), z).d[2]).toBe(0);
    // Its middle (3) on the plate, or on the top of the other, is no place to be.
    expect(snapPart(BLOCK, [0, 0, -2.9], parts([], [PLATE]), z).d[2]).toBe(-2.9);
    expect(snapPart(BLOCK, [0, 0, 21.9], parts([other], [PLATE]), z).d[2]).toBe(21.9);
  });

  it('never moves in a direction that is not dragged, however near a target is', () => {
    const near = part([10.1, 0.2, 0.1], [14.1, 2.2, 6.1]);
    const all = { edges: true, points: true, spacing: true };
    expect(snapPart(BLOCK, [9.9, 0, 0], parts([near], [PLATE]), partOpts(all, { axes: [true, false, false], gridMm: 1, gridFrom: [0, 0.4, 0.4] })).d).toEqual([10.1, 0, 0]);
    expect(snapPart(BLOCK, [0, 0, 0.15], parts([near], [PLATE]), partOpts(all, { axes: [false, false, true] })).d.slice(0, 2)).toEqual([0, 0]);
  });

  it('has a reach of its own in each direction: as far as the screen shows it', () => {
    // Zoomed out 0.5 mm per px and 6 px: 3 mm. Seen at a slant the same 6 px cover more.
    const far = partOpts({ edges: true }, { toleranceMm: [3, 6, 0.1] });
    // Right side 18.1 to 20.3 is 2.2, back 25.2 to 30.7 is 5.5: both in reach.
    expect(snapPart(BLOCK, [14.1, 23.2, 0], parts([other]), far).d).toEqual([16.3, 28.7, 0].map((v) => expect.closeTo(v, 12)));
    // Zoomed in to 0.02 mm per px the reach is 0.12 mm and the same drag stays free.
    expect(snapPart(BLOCK, [20.1, 30.5, 0], parts([other]), partOpts({ edges: true }, { toleranceMm: [0.12, 0.12, 0.12] })).d).toEqual([20.1, 30.5, 0]);
  });

  it('looks only at the nearest parts', () => {
    const far = part([20.3, 100, 0], [30.3, 110, 5]), near = part([-20, 5, 0], [-10, 9, 5]);
    expect(snapPart(BLOCK, [20.1, 0, 0], parts([far, near]), partOpts({ edges: true }, { nearest: 1 })).d[0]).toBe(20.1);
    expect(snapPart(BLOCK, [20.1, 0, 0], parts([far, near]), partOpts({ edges: true }, { nearest: 2 })).d[0]).toBe(20.3);
  });
});

describe('snapPart: grid, corners, Alt and holding on', () => {
  it('puts the point it is measured from on the grid, not its edge, and only in reach', () => {
    const o = partOpts({}, { gridMm: 1, gridFrom: [2.4, 1, 0] });
    const r = snapPart(BLOCK, [7.3, 0.2, 0], parts([]), o);
    expect(2.4 + r.d[0]).toBeCloseTo(10, 12);
    expect(r.d[1]).toBe(0);
    expect(snapPart(BLOCK, [3.3, 0, 0], parts([]), partOpts({}, { gridMm: 10 })).d[0]).toBe(3.3);
  });

  it('a line wins over the grid, and the grid serves the other direction', () => {
    expect(snapPart(BLOCK, [20.1, 5.2, 0], parts([part([20.3, 30, 0], [30, 40, 5])]), partOpts({ edges: true }, { gridMm: 1 })).d).toEqual([20.3, 5, 0]);
  });

  it('corner on corner needs all directions, also the ones that are not dragged', () => {
    const o = partOpts({ points: true }), b = part([20.3, 30.7, 0], [30.3, 40.7, 25]);
    expect(snapPart(BLOCK, [20.1, 30.6, 0], parts([b]), o)).toMatchObject({ d: [20.3, 30.7, 0], point: [20.3, 30.7, 0] });
    // Only x fits: not a corner.
    expect(snapPart(BLOCK, [20.1, 5, 0], parts([b]), o)).toMatchObject({ d: [20.1, 5, 0], point: null });
    // Same place on the plate, but the other part floats 1 mm above it.
    expect(snapPart(BLOCK, [20.1, 30.6, 0], parts([part([20.3, 30.7, 1], [30.3, 40.7, 30])]), o).point).toBeNull();
  });

  it('Alt leaves the move alone', () => {
    const o = partOpts({ edges: true, points: true, spacing: true }, { gridMm: 1, gapMm: 5, off: true });
    expect(snapPart(BLOCK, [20.1, 30.6, 0], parts([part([20.3, 30.7, 0], [30.3, 40.7, 25])], [PLATE]), o)).toEqual({ d: [20.1, 30.6, 0], guides: [null, null, null], point: null, gaps: [] });
  });

  it('does not jump between two parts whose edges are close together', () => {
    const s = parts([part([10, 50, 0], [30, 52, 5]), part([10.6, 60, 0], [40, 62, 5])]);
    let held: Held = NOTHING_HELD;
    const xs = [10.1, 10.28, 10.32, 10.28, 10.4, 10.28].map((x) => {
      const r = snapPart(BLOCK, [x, 0, 0], s, partOpts({ edges: true }, { held }));
      held = r.held ?? NOTHING_HELD;
      return r.d[0];
    });
    expect(xs).toEqual([10, 10, 10, 10, 10.6, 10.6]);
  });
});

describe('snapPart: gaps', () => {
  const left = part([0, 0, 0], [5, 5, 10]), right = part([20.5, 0, 0], [25, 5, 3]);
  it('stands in the middle between two parts, with both gaps the same', () => {
    // Room 5 to 20.5, block 4: gaps of 5.75.
    const r = snapPart(BLOCK, [10.6, 1, 0], parts([left, right]), partOpts({ spacing: true }));
    expect(r.d[0]).toBeCloseTo(10.75, 12);
    expect(r.gaps.map((g) => [g.axis, g.from, g.to])).toEqual([[0, 5, 10.75], [0, 14.75, 20.5]]);
  });

  it('goes on with a row in the same step', () => {
    const r = snapPart(BLOCK, [40.2, 1, 0], parts([left, right]), partOpts({ spacing: true }));
    // The gap 5 to 20.5 is 15.5: the next part begins at 25 + 15.5.
    expect(r.d[0]).toBeCloseTo(40.5, 12);
    expect(r.gaps).toHaveLength(2);
  });

  it('keeps a clean gap beside one part, on either side, and shows it', () => {
    const o = partOpts({ spacing: true }, { gapMm: 5 });
    const r = snapPart(BLOCK, [9.8, 1, 0], parts([left]), o);
    expect(r).toMatchObject({ d: [10, 1, 0], gaps: [{ axis: 0, from: 5, to: 10 }] });
    expect(snapPart(BLOCK, [-9.2, 1, 0], parts([left]), o)).toMatchObject({ d: [-9, 1, 0], gaps: [{ axis: 0, from: -5, to: 0 }] });
    // Not beside it (y 20), not above it, and not where another part stands.
    expect(snapPart(BLOCK, [9.8, 20, 0], parts([left]), o).d[0]).toBe(9.8);
    expect(snapPart(BLOCK, [0, 0, 14.8], parts([left]), { ...o, axes: [false, false, true] }).d[2]).toBe(14.8);
    expect(snapPart(BLOCK, [9.8, 1, 0], parts([left, part([12, 0, 0], [18, 5, 5])]), o).d[0]).toBe(9.8);
  });

  it('parts above one another make no row along the plate', () => {
    const above = [left, right].map((b) => part([b.min[0], b.min[1], 20], [b.max[0], b.max[1], 30]));
    expect(snapPart(BLOCK, [10.6, 1, 0], parts(above), partOpts({ spacing: true }, { gapMm: 5 }))).toMatchObject({ d: [10.6, 1, 0], gaps: [] });
  });
});

describe('snapTurn', () => {
  const o = { stepDeg: 15, parallel: [], toleranceDeg: 4 };
  it('turns in even steps from where it began', () => {
    expect([7.4, 7.6, -22, 97].map((d) => snapTurn(d, o).deg)).toEqual([0, 15, -15, 90]);
    expect(snapTurn(7.4, { ...o, stepDeg: 1 }).deg).toBe(7);
  });

  it('stops parallel to a neighbour, a quarter turn further too, and every step stays in reach', () => {
    // The neighbour stands at 20 degrees.
    const p = { ...o, parallel: [20] };
    expect(snapTurn(19, p)).toMatchObject({ deg: 20, parallel: 0 });
    expect(snapTurn(111.5, p)).toMatchObject({ deg: 110, parallel: 0 });
    expect(snapTurn(-69, p)).toMatchObject({ deg: -70, parallel: 0 });
    expect(snapTurn(16, p)).toMatchObject({ deg: 15, parallel: null });
    expect(snapTurn(29, p)).toMatchObject({ deg: 30, parallel: null });
  });

  it('without steps only a parallel turn in reach holds, and Alt frees everything', () => {
    expect(snapTurn(17, { ...o, stepDeg: null, parallel: [20] }).deg).toBe(20);
    expect(snapTurn(15, { ...o, stepDeg: null, parallel: [20] }).deg).toBe(15);
    expect(snapTurn(19, { ...o, parallel: [20], off: true })).toEqual({ deg: 19, parallel: null });
  });

  it('does not flicker half way between two steps', () => {
    let held: Held = NOTHING_HELD;
    const at = [7, 7.7, 7.3, 8.4, 9, 7.3].map((d) => {
      const r = snapTurn(d, { ...o, held });
      held = r.held ?? NOTHING_HELD;
      return r.deg;
    });
    expect(at).toEqual([0, 0, 0, 15, 15, 15]);
  });
});

describe('snapSize', () => {
  const o = { gridMm: 1, toleranceMm: 0.6 };
  it('takes the size of a neighbour, else a round one, else what the pointer says', () => {
    expect(snapSize(30.1, [30.25, 12], o)).toMatchObject({ size: 30.25, same: 0 });
    expect(snapSize(33.2, [30.25, 12], o)).toMatchObject({ size: 33, same: null });
    expect(snapSize(33.2, [], { gridMm: 10, toleranceMm: 0.6 })).toMatchObject({ size: 33.2, same: null });
    expect(snapSize(0.3, [], { gridMm: 1, toleranceMm: 5 }).size).toBe(1);
    expect(snapSize(30.1, [30.25], { ...o, off: true })).toEqual({ size: 30.1, same: null });
  });
});
