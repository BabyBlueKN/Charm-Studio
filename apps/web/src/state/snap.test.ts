import { describe, expect, it } from 'vitest';
import { boxesTouch, snapMove, type Box } from './snap';

const box = (x0: number, y0: number, x1: number, y1: number): Box => ({ min: [x0, y0], max: [x1, y1] });

describe('snapMove', () => {
  it('leaves the move alone with no grid and no targets', () => {
    expect(snapMove(box(0, 0, 4, 2), 1.234, -0.567, { gridMm: null, targets: [], toleranceMm: 0.5 })).toEqual({ dx: 1.234, dy: -0.567, guideX: null, guideY: null });
  });

  it('snaps the centre to the grid (non-default 0.25 mm step)', () => {
    // Centre starts at (2.1, 1.3); moved by (1.03, 0.4) → (3.13, 1.7) → grid (3.25, 1.75).
    const r = snapMove(box(0.1, 0.3, 4.1, 2.3), 1.03, 0.4, { gridMm: 0.25, targets: [], toleranceMm: 0.5 });
    expect(2.1 + r.dx).toBeCloseTo(3.25, 12);
    expect(1.3 + r.dy).toBeCloseTo(1.75, 12);
    expect(r.guideX).toBeNull();
  });

  it('prefers a guide over the grid and reports where it is', () => {
    // Left edge at 0 moved by 9.8 lands 0.2 from a target's left edge at 10.
    const r = snapMove(box(0, 0, 4, 2), 9.8, 0, { gridMm: 1, targets: [box(10, 20, 30, 40)], toleranceMm: 0.5 });
    expect(r.dx).toBeCloseTo(10, 12);
    expect(r.guideX).toBe(10);
    // Y has no target in reach: centre 1 stays on the 1 mm grid.
    expect(r.dy).toBeCloseTo(0, 12);
    expect(r.guideY).toBeNull();
  });

  it('aligns centres and picks the nearest candidate', () => {
    const r = snapMove(box(0, 0, 4, 2), 17.9, 28.95, { gridMm: null, targets: [box(10, 20, 30, 40)], toleranceMm: 0.3 });
    expect(2 + r.dx).toBeCloseTo(20, 12); // centre to centre
    expect(1 + r.dy).toBeCloseTo(30, 12);
    expect(r.guideX).toBe(20);
    expect(r.guideY).toBe(30);
  });

  it('ignores targets outside the tolerance', () => {
    const r = snapMove(box(0, 0, 4, 2), 9, 0, { gridMm: null, targets: [box(10, 0, 30, 2)], toleranceMm: 0.5 });
    expect(r.dx).toBe(9);
    expect(r.guideX).toBeNull();
  });
});

describe('boxesTouch', () => {
  it('detects overlap and separation', () => {
    expect(boxesTouch(box(0, 0, 2, 2), box(1, 1, 3, 3))).toBe(true);
    expect(boxesTouch(box(0, 0, 2, 2), box(2, 2, 3, 3))).toBe(true);
    expect(boxesTouch(box(0, 0, 2, 2), box(2.01, 0, 3, 2))).toBe(false);
  });
});
