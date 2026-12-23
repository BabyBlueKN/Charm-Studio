/**
 * Sizes typed on a drawing (W-63, slice 3): the length of a line, the size across a circle or a
 * curve, and how wide and high a shape is. Each function returns a new sketch that is solved, or
 * says that the size cannot be met; a refused size never changes anything.
 */
import { addConstraint, measure, refsOf, setDimension } from './edit';
import { solveSketch } from './solver';
import { DIMENSION_KINDS, type Constraint, type SketchData, type SketchEntity, type SketchId } from './types';

export type Sized =
  | { ok: true; sketch: SketchData }
  /** `clash`: the newest typed size that has to go for this one to be met; null when it is not one size. */
  | { ok: false; clash: SketchId | null };

export interface EntitySize {
  mm: number;
  /** The constraint that keeps it, when it was typed. */
  typed: SketchId | null;
}

export const pointsOf = (e: SketchEntity): SketchId[] => (e.kind === 'line' ? [e.a, e.b] : e.kind === 'arc' ? [e.c, e.a, e.b] : [e.c]);
const without = (s: SketchData, id: SketchId): SketchData => ({ ...s, constraints: s.constraints.filter((c) => c.id !== id) });

/** The length of a line, or the size across a circle or curve. */
export function entitySize(s: SketchData, id: SketchId): EntitySize | null {
  const e = s.entities.find((x) => x.id === id);
  if (!e) return null;
  if (e.kind === 'line') {
    const typed = s.constraints.find((c) => c.kind === 'distance' && ((c.a === e.a && c.b === e.b) || (c.a === e.b && c.b === e.a)));
    return { mm: measure(s, { kind: 'distance', a: e.a, b: e.b })!, typed: typed?.id ?? null };
  }
  const typed = s.constraints.find((c) => c.kind === 'radius' && c.entity === id);
  return { mm: 2 * measure(s, { kind: 'radius', entity: id })!, typed: typed?.id ?? null };
}

/** The value of a typed size as it is written on the drawing: across a circle, not its radius. */
export const writtenSize = (c: Constraint): number => ('value' in c ? (c.kind === 'radius' ? 2 * c.value : Math.abs(c.value)) : 0);

/** Solve with some points and circles kept exactly where they are, if the rules allow it. */
export function solveHeld(s: SketchData, points: Iterable<SketchId>, circles: Iterable<SketchId> = []): ReturnType<typeof solveSketch> {
  const holds: Constraint[] = [];
  for (const id of new Set(points)) {
    const p = s.points.find((q) => q.id === id)!;
    holds.push({ id: `\u0000hold${holds.length}`, kind: 'fixed', point: id, x: p.x, y: p.y });
  }
  for (const id of new Set(circles)) holds.push({ id: `\u0000hold${holds.length}`, kind: 'radius', entity: id, value: (s.entities.find((e) => e.id === id) as { r: number }).r });
  const r = solveSketch({ ...s, constraints: [...s.constraints, ...holds] }, { skipAnalysis: true });
  return { ...r, sketch: { ...r.sketch, constraints: s.constraints }, failing: r.failing.filter((id) => !id.startsWith('\u0000')) };
}

/** The end that stays when a size between two points changes: the left one, or the lower one of a steep line. */
function stayingEnd(s: SketchData, a: SketchId, b: SketchId): SketchId {
  const p = s.points.find((q) => q.id === a)!, q = s.points.find((r) => r.id === b)!;
  const dx = q.x - p.x, dy = q.y - p.y;
  return (Math.abs(dx) >= Math.abs(dy) ? dx : dy) >= 0 ? a : b;
}

/** Solve for a changed size: with its near end (or its middle) held, else as the rules allow. */
function solveSize(s: SketchData, id: SketchId): ReturnType<typeof solveSketch> {
  const c = s.constraints.find((k) => k.id === id)!;
  const e = c.kind === 'radius' ? s.entities.find((x) => x.id === c.entity)! : null;
  const stay = c.kind === 'distance' || c.kind === 'distanceX' || c.kind === 'distanceY' ? stayingEnd(s, c.a, c.b) : e ? pointsOf(e)[0]! : null;
  if (stay) {
    const r = solveHeld(s, [stay]);
    if (r.status === 'ok') return r;
  }
  return solveSketch(s, { skipAnalysis: true });
}

/** At most this many typed sizes are tried when looking for the one in the way. */
const TRIES = 24;

/** The newest typed size without which `fits` is true; those the solver could not meet are tried first. */
function clashing(s: SketchData, own: SketchId | null, failing: readonly SketchId[], fits: (s: SketchData) => boolean): SketchId | null {
  const off = new Set(failing);
  const sizes = s.constraints.filter((c) => DIMENSION_KINDS.has(c.kind) && c.id !== own).map((c) => c.id).reverse();
  const order = [...sizes.filter((id) => off.has(id)), ...sizes.filter((id) => !off.has(id))].slice(0, TRIES);
  return order.find((id) => fits(without(s, id))) ?? null;
}

/** Change a typed size. */
export function changeSize(s: SketchData, id: SketchId, value: number): Sized {
  const next = setDimension(s, id, value);
  const r = solveSize(next, id);
  if (r.status === 'ok') return { ok: true, sketch: r.sketch };
  return { ok: false, clash: clashing(next, id, r.failing, (t) => solveSize(t, id).status === 'ok') };
}

/** Give a line its length, or a circle or curve its size across, and keep it. */
export function setEntitySize(s: SketchData, id: SketchId, mm: number): Sized {
  const e = s.entities.find((x) => x.id === id), now = entitySize(s, id);
  if (!e || !now || !(mm > 0)) return { ok: false, clash: null };
  const value = e.kind === 'line' ? mm : mm / 2;
  if (now.typed) return changeSize(s, now.typed, value);
  const c = addConstraint(s, e.kind === 'line' ? { kind: 'distance', a: e.a, b: e.b, value } : { kind: 'radius', entity: id, value });
  // The size it already has because of the others: keeping it twice would only be in the way later.
  const same = Math.abs(mm - now.mm) < 1e-6;
  if (same && solveSketch(c.sketch).dof === solveSketch(s).dof) return { ok: true, sketch: s };
  const r = changeSize(c.sketch, c.id, value);
  // The number on the screen is rounded: typing it again is not a clash.
  return !r.ok && Math.abs(mm - now.mm) < 0.0051 ? { ok: true, sketch: s } : r;
}

/** The lines and curves that hang together with the given points or entities. */
export function shapeOf(s: SketchData, ids: Iterable<SketchId>): Set<SketchId> {
  const parent = new Map(s.points.map((p) => [p.id, p.id]));
  const find = (a: SketchId): SketchId => {
    let r = a;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const e of s.entities) for (const p of pointsOf(e)) parent.set(find(p), find(pointsOf(e)[0]!));
  for (const c of s.constraints) if (c.kind === 'coincident') parent.set(find(c.a), find(c.b));
  const chosen = new Set<SketchId>();
  for (const id of ids) {
    const e = s.entities.find((x) => x.id === id);
    if (e || parent.has(id)) chosen.add(find(e ? pointsOf(e)[0]! : id));
  }
  return new Set(s.entities.filter((e) => chosen.has(find(pointsOf(e)[0]!))).map((e) => e.id));
}

export interface Extent {
  min: [number, number];
  max: [number, number];
}

/** How far the given lines and curves reach (all of them without `ids`). Helper lines count only when there is nothing else. */
export function sketchExtent(s: SketchData, ids?: ReadonlySet<SketchId>): Extent | null {
  const P = new Map(s.points.map((p) => [p.id, p]));
  const all = ids ? s.entities.filter((e) => ids.has(e.id)) : s.entities;
  const drawn = all.filter((e) => !e.construction);
  const xs: number[] = [], ys: number[] = [];
  const put = (x: number, y: number) => { xs.push(x); ys.push(y); };
  for (const e of drawn.length ? drawn : all) {
    if (e.kind === 'line') {
      for (const id of [e.a, e.b]) put(P.get(id)!.x, P.get(id)!.y);
      continue;
    }
    const c = P.get(e.c)!;
    if (e.kind === 'circle') {
      put(c.x - e.r, c.y - e.r);
      put(c.x + e.r, c.y + e.r);
      continue;
    }
    const a = P.get(e.a)!, b = P.get(e.b)!;
    put(a.x, a.y);
    put(b.x, b.y);
    const r = Math.hypot(a.x - c.x, a.y - c.y), from = Math.atan2(a.y - c.y, a.x - c.x), turn = 2 * Math.PI;
    const upTo = (angle: number) => (((angle - from) % turn) + turn) % turn;
    const sweep = upTo(Math.atan2(b.y - c.y, b.x - c.x)) || turn;
    for (const [i, [x, y]] of ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).entries()) if (upTo((i * Math.PI) / 2) < sweep) put(c.x + r * x, c.y + r * y);
  }
  return xs.length ? { min: [Math.min(...xs), Math.min(...ys)], max: [Math.max(...xs), Math.max(...ys)] } : null;
}

/** Curves and circles stay round, so a shape that has one can only grow evenly. */
export const isRound = (s: SketchData, ids?: ReadonlySet<SketchId>): boolean => s.entities.some((e) => e.kind !== 'line' && (!ids || ids.has(e.id)));

const clean = (v: number) => Number(v.toPrecision(12));

/**
 * Stretch the given lines and curves (all without `ids`) from their lower left corner, or from a
 * point that is pinned. Typed sizes within them are stretched too; rules, angles and pins stay as
 * they are. The result is not solved. Different factors are for shapes of straight lines only.
 */
export function scaleSketch(s: SketchData, fx: number, fy: number, ids?: ReadonlySet<SketchId>): SketchData {
  const box = sketchExtent(s, ids);
  if (!box) return s;
  const mine = (e: SketchEntity) => !ids || ids.has(e.id);
  const pts = new Set(ids ? s.entities.filter(mine).flatMap(pointsOf) : s.points.map((p) => p.id));
  const pin = s.constraints.find((c) => c.kind === 'fixed' && pts.has(c.point)) as Extract<Constraint, { kind: 'fixed' }> | undefined;
  const [ox, oy] = pin ? [pin.x, pin.y] : box.min;
  const out: SketchData = {
    points: s.points.map((p) => (pts.has(p.id) ? { ...p, x: ox + (p.x - ox) * fx, y: oy + (p.y - oy) * fy } : p)),
    entities: s.entities.map((e) => (e.kind === 'circle' && mine(e) ? { ...e, r: e.r * fx } : e)),
    constraints: s.constraints,
  };
  const inside = new Set([...pts, ...s.entities.filter(mine).map((e) => e.id)]);
  out.constraints = s.constraints.map((c): Constraint => {
    if (!('value' in c) || c.kind === 'angle' || !refsOf(c).every((r) => inside.has(r))) return c;
    const f = c.kind === 'distanceY' ? fy : c.kind === 'distance' && fx !== fy ? measure(out, c)! / measure(s, c)! : fx;
    return { ...c, value: clean(c.value * f) };
  });
  return out;
}

/**
 * Make a shape (or the whole drawing) as wide or as high as asked. With `even` the other side
 * follows. What other shapes share with it by a rule follows as well.
 */
export function resizeShape(s: SketchData, side: 'wide' | 'high', mm: number, even: boolean, ids?: ReadonlySet<SketchId>): Sized {
  const box = sketchExtent(s, ids), i = side === 'wide' ? 0 : 1;
  const now = box ? box.max[i] - box.min[i] : 0;
  if (!box || !(now > 1e-6) || !(mm > 0)) return { ok: false, clash: null };
  const f = mm / now, uniform = even || isRound(s, ids);
  const fx = uniform || side === 'wide' ? f : 1, fy = uniform || side === 'high' ? f : 1;
  const want = [(box.max[0] - box.min[0]) * fx, (box.max[1] - box.min[1]) * fy];
  const attempt = (t: SketchData) => {
    const scaled = scaleSketch(t, fx, fy, ids);
    // What rules share with the rest is held, so the rest moves and not this shape.
    const mine = s.entities.filter((e) => ids?.has(e.id)), own = new Map(mine.map((e) => [e.id, e])), pts = new Set(mine.flatMap(pointsOf));
    const shared = ids ? t.constraints.map(refsOf).filter((refs) => refs.some((r) => !own.has(r) && !pts.has(r))).flat() : [];
    const r = solveHeld(scaled, shared.flatMap((id) => (pts.has(id) ? [id] : own.has(id) ? pointsOf(own.get(id)!) : [])), shared.filter((id) => own.get(id)?.kind === 'circle'));
    const got = r.status === 'ok' ? sketchExtent(r.sketch, ids) : null;
    return { r, ok: !!got && [0, 1].every((k) => Math.abs(got.max[k]! - got.min[k]! - want[k]!) < 1e-5) };
  };
  const { r, ok } = attempt(s);
  return ok ? { ok: true, sketch: r.sketch } : { ok: false, clash: clashing(s, null, r.failing, (t) => attempt(t).ok) };
}

/** Let go of a typed size. */
export const letGo = without;
