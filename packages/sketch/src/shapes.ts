/**
 * The shapes of a drawing, for someone who thinks in shapes and not in lines (W-63, slice 4): one for
 * each outline with the holes in it, and one for each line that is not a shape yet.
 */
import { pointInPolygon, sketchProfile, type Loop, type Vec2 } from './profile';
import { shapeOf } from './size';
import type { SketchData, SketchEntity, SketchId } from './types';

export interface DrawnShape {
  /** The lines and curves of the outline. */
  outline: SketchId[];
  /** The outline and all that is drawn inside it: they are moved and sized together. */
  ids: ReadonlySet<SketchId>;
  /** `open`: the line has loose ends. `bad`: it cannot be a shape, because lines cross, branch or touch. */
  state: 'closed' | 'open' | 'bad';
  circle: boolean;
  /** Closed ones: the outline as a polygon, and the holes. */
  polygon: Vec2[];
  holes: Array<Pick<DrawnShape, 'outline' | 'ids' | 'circle' | 'polygon'>>;
  /** More than two lines meet at a corner. */
  branching: boolean;
}

const near = (p: { x: number; y: number }, q: Vec2) => p.x === q[0] && p.y === q[1];

/** All shapes of a solved sketch, in the order they were begun. Helper lines are left out. */
export function drawnShapes(s: SketchData): DrawnShape[] {
  const P = new Map(s.points.map((p) => [p.id, p]));
  const parent = new Map(s.points.map((p) => [p.id, p.id]));
  const find = (a: SketchId): SketchId => {
    let r = a;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  const drawn = s.entities.filter((e) => !e.construction);
  for (const c of s.constraints) if (c.kind === 'coincident') parent.set(find(c.a), find(c.b));
  // How many lines meet at each corner; points joined by a rule are one corner.
  const corner = new Map(s.points.map((p) => [p.id, find(p.id)]));
  const meets = new Map<SketchId, number>();
  for (const e of drawn) if (e.kind !== 'circle') for (const p of [e.a, e.b]) meets.set(corner.get(p)!, (meets.get(corner.get(p)!) ?? 0) + 1);
  for (const e of drawn) if (e.kind !== 'circle') parent.set(find(e.a), find(e.b));
  // The middle of a circle or curve can lie on another shape; it does not join the two.
  const groups = new Map<string, SketchEntity[]>();
  for (const e of drawn) {
    const key = e.kind === 'circle' ? `circle ${e.id}` : find(e.a);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const all = [...groups.values()];
  const groupOf = (l: Loop): SketchEntity[] => {
    const g = l.segments[0]!;
    return all.find((list) => list.some((e) => {
      if (g.kind === 'circle') return e.kind === 'circle' && e.r === g.r && near(P.get(e.c)!, g.centre);
      if (e.kind !== g.kind) return false;
      const a = P.get(e.a)!, b = P.get(e.b)!;
      return (near(a, g.from) && near(b, g.to)) || (near(a, g.to) && near(b, g.from));
    }))!;
  };
  const idsOf = (list: SketchEntity[]) => list.map((e) => e.id);
  const loops = sketchProfile(s).regions.flatMap((r, region) => [r.outer, ...r.holes].map((l, i) => ({ region, hole: i > 0, polygon: l.polygon, group: groupOf(l) })));
  /** A loop with everything inside it. */
  const within = (l: (typeof loops)[number]) => new Set(loops.filter((o) => o === l || pointInPolygon(o.polygon[0]!, l.polygon)).flatMap((o) => idsOf(o.group)));
  return all.flatMap((group): DrawnShape[] => {
    const own = (g: SketchEntity[]) => ({ outline: idsOf(g), circle: g.length === 1 && g[0]!.kind === 'circle' }), base = { ...own(group), branching: false };
    const l = loops.find((o) => o.group === group);
    if (l?.hole) return [];
    if (l) return [{ ...base, ids: within(l), state: 'closed', polygon: l.polygon, holes: loops.filter((o) => o.hole && o.region === l.region).map((o) => ({ ...own(o.group), ids: within(o), polygon: o.polygon })) }];
    const counts = group.flatMap((e) => (e.kind === 'circle' ? [] : [e.a, e.b].map((p) => meets.get(corner.get(p)!)!)));
    return [{ ...base, ids: new Set(base.outline), state: counts.includes(1) && counts.every((n) => n <= 2) ? 'open' : 'bad', polygon: [], holes: [], branching: counts.some((n) => n > 2) }];
  });
}

/** What lies under a place inside a shape: the shape with its holes, or in a hole that hole alone. Null outside. */
export function shapeAt(shapes: readonly DrawnShape[], at: Vec2): ReadonlySet<SketchId> | null {
  for (const s of shapes) {
    if (s.state !== 'closed' || !pointInPolygon(at, s.polygon)) continue;
    const hole = s.holes.find((h) => pointInPolygon(at, h.polygon));
    if (!hole) return s.ids;
    // A shape can lie in the hole.
    return shapeAt(shapes.filter((o) => o !== s && o.outline.every((id) => hole.ids.has(id))), at) ?? hole.ids;
  }
  return null;
}

/** The shape of what is chosen: all lines that hang together, and with an outline what is drawn inside it. */
export function wholeShape(s: SketchData, chosen: Iterable<SketchId>, shapes: readonly DrawnShape[] = drawnShapes(s)): Set<SketchId> {
  const ids = shapeOf(s, chosen);
  for (const d of shapes) if (d.outline.some((id) => ids.has(id))) for (const id of d.ids) ids.add(id);
  return ids;
}

/** How far a place is from what is drawn of a line, circle or curve, mm. */
export function distanceToEntity(e: SketchEntity, m: Vec2, P: ReadonlyMap<SketchId, { x: number; y: number }>): number {
  if (e.kind === 'line') {
    const a = P.get(e.a)!, b = P.get(e.b)!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((m[0] - a.x) * dx + (m[1] - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a.x + t * dx - m[0], a.y + t * dy - m[1]);
  }
  const c = P.get(e.c)!;
  if (e.kind === 'arc') {
    // Beside the curve, on the rest of its circle, nothing is drawn.
    const a = P.get(e.a)!, b = P.get(e.b)!, turn = (p: { x: number; y: number }) => { const t = Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(a.y - c.y, a.x - c.x); return t < 0 ? t + 2 * Math.PI : t; };
    if (turn({ x: m[0], y: m[1] }) > (turn(b) || 2 * Math.PI)) return Math.min(Math.hypot(a.x - m[0], a.y - m[1]), Math.hypot(b.x - m[0], b.y - m[1]));
  }
  const r = e.kind === 'circle' ? e.r : Math.hypot(P.get(e.a)!.x - c.x, P.get(e.a)!.y - c.y);
  return Math.abs(Math.hypot(m[0] - c.x, m[1] - c.y) - r);
}
