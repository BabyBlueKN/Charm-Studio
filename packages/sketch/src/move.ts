/** Dragging a point, a line or a whole shape (W-63, slices 4 and 6), with every size and rule of the drawing kept. */
import { roundedCorners, sharpEnds } from './corners';
import { refsOf } from './edit';
import { pointsOf, pointsWith, solveDrawing, solveHeld, solveSteady } from './size';
import type { SketchData, SketchId } from './types';

/** Curves of which one end was moved keep their bend: they are turned and stretched, not bent. */
function keepBends(before: SketchData, s: SketchData): SketchData {
  const was = new Map(before.points.map((p) => [p.id, p])), now = new Map(s.points.map((p) => [p.id, p]));
  const still = (id: SketchId) => { const p = was.get(id)!, q = now.get(id)!; return p.x === q.x && p.y === q.y; };
  const uses = new Map<SketchId, number>();
  for (const e of s.entities) for (const p of pointsOf(e)) uses.set(p, (uses.get(p) ?? 0) + 1);
  const to = new Map<SketchId, { x: number; y: number }>();
  for (const e of s.entities) {
    if (e.kind !== 'arc' || !still(e.c) || (still(e.a) && still(e.b)) || uses.get(e.c)! > 1) continue;
    const a = was.get(e.a)!, b = was.get(e.b)!, c = was.get(e.c)!, p = now.get(e.a)!, q = now.get(e.b)!;
    const dx = b.x - a.x, dy = b.y - a.y, n = dx * dx + dy * dy;
    if (n < 1e-12) continue;
    // Where the middle lies as seen from the ends stays the same.
    const u = ((c.x - a.x) * dx + (c.y - a.y) * dy) / n, v = ((c.y - a.y) * dx - (c.x - a.x) * dy) / n, ex = q.x - p.x, ey = q.y - p.y;
    to.set(e.c, { x: p.x + u * ex - v * ey, y: p.y + u * ey + v * ex });
  }
  return to.size ? { ...s, points: s.points.map((p) => ({ ...p, ...to.get(p.id) })) } : s;
}

/** Move a point. The solver's own way spreads the change; next to curves and rounded corners the rest stays where it can. */
export function movePoint(s: SketchData, id: SketchId, x: number, y: number): SketchData | null {
  const arcs = s.entities.filter((e) => e.kind === 'arc');
  if (arcs.length && !arcs.some((e) => e.c === id)) {
    const joined = new Set([id]);
    for (let n = 0; n < joined.size; ) {
      n = joined.size;
      for (const c of s.constraints) if (c.kind === 'coincident' && (joined.has(c.a) || joined.has(c.b))) joined.add(c.a).add(c.b);
    }
    if (!s.constraints.some((c) => c.kind === 'fixed' && joined.has(c.point))) {
      const r = solveSteady(keepBends(s, { ...s, points: s.points.map((p) => (joined.has(p.id) ? { ...p, x, y } : p)) }), joined);
      if (r.status === 'ok') return r.sketch;
    }
  }
  const r = solveDrawing(s, { drag: { point: id, x, y }, skipAnalysis: true });
  return r.status === 'ok' ? r.sketch : null;
}

/** Move several points by (dx, dy) mm, one after the other. Null when the rules do not let every one of them go there. */
export function movePoints(s: SketchData, ids: readonly SketchId[], dx: number, dy: number): SketchData | null {
  const to = s.points.filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, x: p.x + dx, y: p.y + dy }));
  let next: SketchData | null = s;
  for (const p of to) next = next && movePoint(next, p.id, p.x, p.y);
  const at = new Map(next?.points.map((p) => [p.id, p]));
  return next && to.every((p) => Math.hypot(at.get(p.id)!.x - p.x, at.get(p.id)!.y - p.y) < 1e-6) ? next : null;
}

/**
 * Move lines and curves by (dx, dy) mm. What hangs on them follows as the rules ask. When they cannot
 * go there, they go only across or only up. A whole shape (`whole`) never changes its form; a line may
 * turn or stretch when that is the only way. Null when the rules let nothing move.
 */
export function moveLines(s: SketchData, ids: ReadonlySet<SketchId>, dx: number, dy: number, whole: boolean): SketchData | null {
  if (!dx && !dy) return s;
  const mine = s.entities.filter((e) => ids.has(e.id)), rounded = roundedCorners(s);
  // A line goes with its sharp corners; their roundings follow from them.
  const pts = whole ? pointsWith(s, ids) : new Set(mine.flatMap((e) => (e.kind === 'circle' ? [e.c] : [...Object.values(sharpEnds(e, rounded)), ...(e.kind === 'arc' ? [e.c] : [])])));
  const circles = new Set(mine.flatMap((e) => (e.kind === 'circle' ? [e.id] : [])));
  const moved = (x: number, y: number): SketchData => {
    const next = { ...s, points: s.points.map((p) => (pts.has(p.id) ? { ...p, x: p.x + x, y: p.y + y } : p)) };
    return whole ? next : keepBends(s, next);
  };
  const pinned = s.constraints.some((c) => c.kind === 'fixed' && pts.has(c.point));
  // Rules within the shape hold wherever it is. Only what ties it to the rest has to be solved.
  const ties = s.constraints.map(refsOf).filter((refs) => refs.some((r) => pts.has(r) || ids.has(r)) && refs.some((r) => !pts.has(r) && !ids.has(r))).flat();
  const attempt = (x: number, y: number): SketchData | null => {
    if (whole && !ties.length) return moved(x, y);
    const held = whole ? ties.flatMap((id) => (pts.has(id) ? [id] : ids.has(id) ? pointsOf(s.entities.find((e) => e.id === id)!) : [])) : pts;
    const r = (whole ? solveHeld : solveSteady)(moved(x, y), held, whole ? ties.filter((id) => circles.has(id)) : circles);
    return r.status === 'ok' ? r.sketch : null;
  };
  if (whole && pinned) return null;
  const straight = attempt(dx, dy) ?? (dx && dy ? (attempt(dx, 0) ?? attempt(0, dy)) : null);
  if (straight || whole) return straight;
  const r = solveDrawing(moved(dx, dy), { skipAnalysis: true });
  return r.status === 'ok' ? r.sketch : null;
}
