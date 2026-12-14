/**
 * Snapping for 2D placement (the start of the shared snapping engine): a moved box snaps its
 * edges and centre to other boxes' edges and centres (smart guides), and otherwise its centre to
 * the grid. Pure maths in millimetres; the view draws the returned guides.
 */
export type XY = [number, number];
export interface Box {
  min: XY;
  max: XY;
}

export interface SnapOptions {
  /** Grid step in mm, or null when grid snapping is off. */
  gridMm: number | null;
  /** Boxes to align with (other pieces, the cookie outline). */
  targets: readonly Box[];
  /** How close (mm) an edge or centre must be to a target line to snap to it. */
  toleranceMm: number;
}

export interface SnapResult {
  /** The move to apply, mm. */
  dx: number;
  dy: number;
  /** Guide lines to show: a vertical line at x, a horizontal line at y (artwork mm). */
  guideX: number | null;
  guideY: number | null;
}

const lines = (b: Box, axis: 0 | 1): [number, number, number] => [b.min[axis], (b.min[axis] + b.max[axis]) / 2, b.max[axis]];

function snapAxis(box: Box, d: number, axis: 0 | 1, o: SnapOptions): { d: number; guide: number | null } {
  let best: { d: number; guide: number; gap: number } | null = null;
  const own = lines(box, axis);
  for (const t of o.targets) {
    for (const target of lines(t, axis)) {
      for (const v of own) {
        const gap = Math.abs(v + d - target);
        if (gap <= o.toleranceMm && (!best || gap < best.gap)) best = { d: target - v, guide: target, gap };
      }
    }
  }
  if (best) return { d: best.d, guide: best.guide };
  if (o.gridMm && o.gridMm > 0) {
    const c = own[1];
    return { d: Math.round((c + d) / o.gridMm) * o.gridMm - c, guide: null };
  }
  return { d, guide: null };
}

/** Snap a move (dx, dy) of `box`. Guides win over the grid; with neither, the move is unchanged. */
export function snapMove(box: Box, dx: number, dy: number, o: SnapOptions): SnapResult {
  const x = snapAxis(box, dx, 0, o), y = snapAxis(box, dy, 1, o);
  return { dx: x.d, dy: y.d, guideX: x.guide, guideY: y.guide };
}

/** Whether two boxes overlap (touching counts). */
export function boxesTouch(a: Box, b: Box): boolean {
  return a.min[0] <= b.max[0] && b.min[0] <= a.max[0] && a.min[1] <= b.max[1] && b.min[1] <= a.max[1];
}
