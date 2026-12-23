/** Bending a line into a curve and back (W-63, slice 6). */
import { cornerAt, cornerOfArc, roundCorner, roundedCorners } from './corners';
import { addPoint, refsOf } from './edit';
import { pointsOf, solveDrawing, solveHeld } from './size';
import type { ArcEntity, Constraint, ConstraintKind, LineEntity, SketchData, SketchId } from './types';

export interface Bent {
  sketch: SketchData;
  /** Rules that only a straight line, or only a curve, can have, and that were taken off. */
  lost: ConstraintKind[];
}

/** The middle of a line or curve, where it is pulled. */
export function middleOf(s: SketchData, id: SketchId): [number, number] | null {
  const e = s.entities.find((x) => x.id === id);
  if (!e || e.kind === 'circle') return null;
  const at = (p: SketchId) => s.points.find((q) => q.id === p)!, a = at(e.a), b = at(e.b);
  if (e.kind === 'line') return [(a.x + b.x) / 2, (a.y + b.y) / 2];
  const c = at(e.c), from = Math.atan2(a.y - c.y, a.x - c.x);
  let to = Math.atan2(b.y - c.y, b.x - c.x);
  if (to <= from) to += 2 * Math.PI;
  const r = Math.hypot(a.x - c.x, a.y - c.y), mid = (from + to) / 2;
  return [c.x + r * Math.cos(mid), c.y + r * Math.sin(mid)];
}

/** A level or upright line keeps that as a curve: its ends stay at one height, or above each other. */
function keptRule(c: Constraint, e: LineEntity | ArcEntity, straight: boolean): Constraint | null {
  if (straight) {
    if ((c.kind === 'distanceX' || c.kind === 'distanceY') && c.value === 0 && ((c.a === e.a && c.b === e.b) || (c.a === e.b && c.b === e.a))) return { id: c.id, kind: c.kind === 'distanceX' ? 'vertical' : 'horizontal', line: e.id };
    return refsOf(c).includes(e.id) ? null : c;
  }
  if (c.kind === 'horizontal' && c.line === e.id) return { id: c.id, kind: 'distanceY', a: e.a, b: e.b, value: 0 };
  if (c.kind === 'vertical' && c.line === e.id) return { id: c.id, kind: 'distanceX', a: e.a, b: e.b, value: 0 };
  return refsOf(c).includes(e.id) ? null : c;
}

/**
 * Make a line or curve go from its one end to the other through `through`. Closer than `flatMm` to the
 * straight way it is a straight line. Its ends stay. Null when a typed size or a rule does not allow it.
 */
export function bendThrough(s0: SketchData, id: SketchId, through: readonly [number, number], flatMm: number): Bent | null {
  if (cornerOfArc(s0, id)) return null;
  // Rounded ends are made sharp first, and rounded again afterwards.
  const round = roundedCorners(s0).filter((c) => c.on.includes(id)).map((c) => ({ point: c.point, r: (() => { const o = s0.points.find((p) => p.id === c.centre)!, t = s0.points.find((p) => p.id === c.ends[0])!; return Math.hypot(o.x - t.x, o.y - t.y); })() }));
  let s = structuredClone(s0);
  for (const c of round) {
    const r = roundCorner(s, c.point, 0);
    if (!r.ok) return null;
    s = structuredClone(r.sketch);
  }
  const i = s.entities.findIndex((e) => e.id === id), e = s.entities[i];
  if (!e || e.kind === 'circle') return null;
  const at = (p: SketchId) => s.points.find((q) => q.id === p)!, a = at(e.a), b = at(e.b);
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
  if (L < 1e-9) return null;
  const px = through[0] - a.x, py = through[1] - a.y, along = (px * dx + py * dy) / L, off = (dx * py - dy * px) / L;
  const straight = Math.abs(off) <= Math.max(flatMm, 1e-6), was = e.kind === 'line', lost: ConstraintKind[] = [];
  if (straight && was) return { sketch: s0, lost };
  if (straight !== was) {
    s.constraints = s.constraints.flatMap((c) => {
      const k = keptRule(c, e, straight);
      if (!k) lost.push(c.kind);
      return k ? [k] : [];
    });
  }
  let next: LineEntity | ArcEntity;
  if (straight) next = { id, kind: 'line', a: e.a, b: e.b };
  else {
    // The middle of the circle through both ends and the place: on the line halfway between the ends.
    const h = (off * off + along * along - along * L) / (2 * off);
    const x = a.x + dx / 2 - (dy / L) * h, y = a.y + dy / 2 + (dx / L) * h;
    // Curves go counter-clockwise: seen from their start they bulge to the right.
    const [from, to] = off > 0 ? [e.b, e.a] : [e.a, e.b];
    const own = e.kind === 'arc' && !s.entities.some((o) => o.id !== id && pointsOf(o).includes(e.c));
    let c: SketchId;
    if (own) {
      c = e.c;
      s.points = s.points.map((p) => (p.id === c ? { ...p, x, y } : p));
    } else ({ sketch: s, id: c } = addPoint(s, x, y));
    next = { id, kind: 'arc', c, a: from, b: to };
  }
  if (e.construction) next.construction = true;
  s.entities[i] = next;
  if (straight && e.kind === 'arc' && !s.entities.some((o) => pointsOf(o).includes(e.c)) && !s.constraints.some((c) => refsOf(c).includes(e.c))) s.points = s.points.filter((p) => p.id !== e.c);
  for (const c of round) {
    const r = roundCorner(s, c.point, c.r);
    if (!r.ok) return null;
    s = r.sketch;
  }
  const r = solveHeld(s, pointsOf(s.entities.find((o) => o.id === id)!));
  if (r.status !== 'ok') return null;
  const done = solveDrawing(r.sketch, { skipAnalysis: true });
  return done.status === 'ok' ? { sketch: done.sketch, lost } : null;
}
