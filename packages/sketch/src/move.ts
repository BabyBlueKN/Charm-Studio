/** Dragging a line or a whole shape (W-63, slice 4), with every size and rule of the drawing kept. */
import { refsOf } from './edit';
import { solveSketch } from './solver';
import { pointsOf, solveHeld } from './size';
import type { SketchData, SketchId } from './types';

/**
 * Move lines and curves by (dx, dy) mm. What hangs on them follows as the rules ask. When they cannot
 * go there, they go only across or only up. A whole shape (`whole`) never changes its form; a line may
 * turn or stretch when that is the only way. Null when the rules let nothing move.
 */
export function moveLines(s: SketchData, ids: ReadonlySet<SketchId>, dx: number, dy: number, whole: boolean): SketchData | null {
  if (!dx && !dy) return s;
  const mine = s.entities.filter((e) => ids.has(e.id));
  const pts = new Set(mine.flatMap(pointsOf)), circles = new Set(mine.flatMap((e) => (e.kind === 'circle' ? [e.id] : [])));
  const moved = (x: number, y: number): SketchData => ({ ...s, points: s.points.map((p) => (pts.has(p.id) ? { ...p, x: p.x + x, y: p.y + y } : p)) });
  const pinned = s.constraints.some((c) => c.kind === 'fixed' && pts.has(c.point));
  // Rules within the shape hold wherever it is. Only what ties it to the rest has to be solved.
  const ties = s.constraints.map(refsOf).filter((refs) => refs.some((r) => pts.has(r) || ids.has(r)) && refs.some((r) => !pts.has(r) && !ids.has(r))).flat();
  const attempt = (x: number, y: number): SketchData | null => {
    if (whole && !ties.length) return moved(x, y);
    const held = whole ? ties.flatMap((id) => (pts.has(id) ? [id] : ids.has(id) ? pointsOf(s.entities.find((e) => e.id === id)!) : [])) : pts;
    const r = solveHeld(moved(x, y), held, whole ? ties.filter((id) => circles.has(id)) : circles);
    return r.status === 'ok' ? r.sketch : null;
  };
  if (whole && pinned) return null;
  const straight = attempt(dx, dy) ?? (dx && dy ? (attempt(dx, 0) ?? attempt(0, dy)) : null);
  if (straight || whole) return straight;
  const r = solveSketch(moved(dx, dy), { skipAnalysis: true });
  return r.status === 'ok' ? r.sketch : null;
}
