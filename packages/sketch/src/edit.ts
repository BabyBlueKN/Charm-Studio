/**
 * Editing helpers for sketches (pure: each returns a new sketch). Used by the sketch editor and
 * by tests; the solver is run by the caller.
 */
import type { Constraint, SketchData, SketchEntity, SketchId, SketchPoint } from './types';

/** Next free id with a prefix (p1, l2, c3…). */
export function nextId(s: SketchData, prefix: string): SketchId {
  const used = new Set([...s.points.map((p) => p.id), ...s.entities.map((e) => e.id), ...s.constraints.map((c) => c.id)]);
  let i = 1;
  while (used.has(`${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

const clone = (s: SketchData): SketchData => structuredClone(s);

export function addPoint(s0: SketchData, x: number, y: number): { sketch: SketchData; id: SketchId } {
  const s = clone(s0);
  const id = nextId(s, 'p');
  s.points.push({ id, x, y });
  return { sketch: s, id };
}

/** A point at (x, y): an existing one within `snap` mm, else a new one. */
export function pointAt(s: SketchData, x: number, y: number, snap: number): { sketch: SketchData; id: SketchId } {
  let best: SketchPoint | null = null;
  let bd = snap;
  for (const p of s.points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= bd) { bd = d; best = p; }
  }
  return best ? { sketch: s, id: best.id } : addPoint(s, x, y);
}

export function addEntity(s0: SketchData, e: DistributiveOmit<SketchEntity, 'id'>): { sketch: SketchData; id: SketchId } {
  const s = clone(s0);
  const prefix = e.kind === 'line' ? 'l' : e.kind === 'arc' ? 'a' : 'c';
  const id = nextId(s, prefix);
  s.entities.push({ ...(e as SketchEntity), id });
  return { sketch: s, id };
}

export function addConstraint(s0: SketchData, c: DistributiveOmit<Constraint, 'id'>): { sketch: SketchData; id: SketchId } {
  const s = clone(s0);
  const id = nextId(s, 'k');
  s.constraints.push({ ...c, id } as Constraint);
  return { sketch: s, id };
}
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
export type NewConstraint = DistributiveOmit<Constraint, 'id'>;

/** Axis-aligned rectangle from two corners: four lines, horizontal and vertical constraints. */
export function addRectangle(s0: SketchData, x0: number, y0: number, x1: number, y1: number): SketchData {
  let s = s0;
  const ids: SketchId[] = [];
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) {
    const r = addPoint(s, x, y);
    s = r.sketch;
    ids.push(r.id);
  }
  const lines: SketchId[] = [];
  for (let i = 0; i < 4; i++) {
    const r = addEntity(s, { kind: 'line', a: ids[i]!, b: ids[(i + 1) % 4]! });
    s = r.sketch;
    lines.push(r.id);
  }
  s = addConstraint(s, { kind: 'horizontal', line: lines[0]! }).sketch;
  s = addConstraint(s, { kind: 'vertical', line: lines[1]! }).sketch;
  s = addConstraint(s, { kind: 'horizontal', line: lines[2]! }).sketch;
  s = addConstraint(s, { kind: 'vertical', line: lines[3]! }).sketch;
  return s;
}

/** The points and entities a constraint is about. */
export const refsOf = (c: Constraint): SketchId[] => Object.entries(c).filter(([k]) => k !== 'id' && k !== 'kind' && k !== 'value' && k !== 'x' && k !== 'y').map(([, v]) => v as SketchId);

/** Remove points and entities; entities using a removed point and constraints on removed items go too. */
export function removeItems(s0: SketchData, ids: Iterable<SketchId>): SketchData {
  const gone = new Set(ids);
  const s = clone(s0);
  s.entities = s.entities.filter((e) => {
    if (gone.has(e.id)) return false;
    const refs = e.kind === 'line' ? [e.a, e.b] : e.kind === 'arc' ? [e.c, e.a, e.b] : [e.c];
    if (refs.some((r) => gone.has(r))) {
      gone.add(e.id);
      return false;
    }
    return true;
  });
  s.points = s.points.filter((p) => !gone.has(p.id));
  // Points no longer used by any entity are dropped too (unless constrained on their own).
  s.constraints = s.constraints.filter((c) => !gone.has(c.id) && !refsOf(c).some((r) => gone.has(r)));
  const used = new Set(s.entities.flatMap((e) => (e.kind === 'line' ? [e.a, e.b] : e.kind === 'arc' ? [e.c, e.a, e.b] : [e.c])));
  // The sharp corner of a rounded one lies on both lines without ending them: it stays.
  const lying = (id: SketchId) => s.constraints.filter((c) => (c.kind === 'pointOnLine' || c.kind === 'pointOnCircle') && c.point === id).length;
  const orphan = s.points.filter((p) => !used.has(p.id) && lying(p.id) < 2).map((p) => p.id);
  if (orphan.length) {
    const o = new Set(orphan);
    s.points = s.points.filter((p) => !o.has(p.id));
    s.constraints = s.constraints.filter((c) => !refsOf(c).some((r) => o.has(r)));
  }
  return s;
}

/** Take away points that nothing uses, of those given: what is left of a line or circle that was begun and not drawn. */
export function dropUnused(s: SketchData, ids: Iterable<SketchId>): SketchData {
  const used = new Set([...s.entities.flatMap((e): SketchId[] => (e.kind === 'line' ? [e.a, e.b] : e.kind === 'arc' ? [e.c, e.a, e.b] : [e.c])), ...s.constraints.flatMap(refsOf)]);
  const gone = new Set([...ids].filter((id) => !used.has(id) && s.points.some((p) => p.id === id)));
  return gone.size ? { ...s, points: s.points.filter((p) => !gone.has(p.id)) } : s;
}

/** Change a dimension's value. */
export function setDimension(s0: SketchData, id: SketchId, value: number): SketchData {
  const s = clone(s0);
  const c = s.constraints.find((k) => k.id === id);
  if (c && 'value' in c) (c as { value: number }).value = value;
  return s;
}

/** Current measured value of a dimension (to create it without moving geometry). */
export function measure(s: SketchData, c: DistributiveOmit<Constraint, 'id' | 'value'>): number | null {
  const P = new Map(s.points.map((p) => [p.id, p]));
  const E = new Map(s.entities.map((e) => [e.id, e]));
  const dir = (l: string) => {
    const e = E.get(l);
    if (!e || e.kind !== 'line') return null;
    const a = P.get(e.a)!, b = P.get(e.b)!;
    return [b.x - a.x, b.y - a.y] as const;
  };
  switch (c.kind) {
    case 'distance': {
      const a = P.get(c.a), b = P.get(c.b);
      return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : null;
    }
    case 'distanceX':
    case 'distanceY': {
      const a = P.get(c.a), b = P.get(c.b);
      return a && b ? (c.kind === 'distanceX' ? b.x - a.x : b.y - a.y) : null;
    }
    case 'radius': {
      const e = E.get(c.entity);
      if (!e) return null;
      if (e.kind === 'circle') return e.r;
      if (e.kind === 'arc') {
        const ce = P.get(e.c)!, a = P.get(e.a)!;
        return Math.hypot(a.x - ce.x, a.y - ce.y);
      }
      return null;
    }
    case 'angle': {
      const d1 = dir(c.l1), d2 = dir(c.l2);
      if (!d1 || !d2) return null;
      let a = (Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]) * 180) / Math.PI;
      if (a < 0) a += 360;
      return a;
    }
    default:
      return null;
  }
}

interface OpenLine { ends: [SketchPoint, SketchPoint]; points: SketchPoint[]; bent: boolean }

/** The connected lines of a sketch that have two loose ends. Lines that branch are left out. */
export function openLines(s: SketchData): OpenLine[] {
  const parent = new Map(s.points.map((p) => [p.id, p.id]));
  const find = (a: SketchId): SketchId => {
    let r = a;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const c of s.constraints) if (c.kind === 'coincident' && parent.has(c.a) && parent.has(c.b)) parent.set(find(c.a), find(c.b));
  const P = new Map(s.points.map((p) => [p.id, p]));
  const at = new Map<SketchId, Array<{ to: SketchId; own: SketchId; bent: boolean }>>();
  const put = (from: SketchId, to: SketchId, bent: boolean) => {
    const v = find(from);
    at.set(v, [...(at.get(v) ?? []), { to: find(to), own: from, bent }]);
  };
  for (const e of s.entities) {
    if (e.construction || e.kind === 'circle') continue;
    put(e.a, e.b, e.kind === 'arc');
    put(e.b, e.a, e.kind === 'arc');
  }
  const seen = new Set<SketchId>();
  const out: OpenLine[] = [];
  for (const start of at.keys()) {
    if (seen.has(start)) continue;
    const group: SketchId[] = [start];
    seen.add(start);
    for (let i = 0; i < group.length; i++) for (const { to } of at.get(group[i]!)!) if (!seen.has(to)) { seen.add(to); group.push(to); }
    const ends = group.filter((v) => at.get(v)!.length === 1);
    if (ends.length !== 2 || group.some((v) => at.get(v)!.length > 2)) continue;
    out.push({ ends: ends.map((v) => P.get(at.get(v)![0]!.own)!) as [SketchPoint, SketchPoint], points: group.map((v) => P.get(v)!), bent: group.some((v) => at.get(v)!.some((e) => e.bent)) });
  }
  return out;
}

const apart = (a: SketchPoint, b: SketchPoint) => Math.hypot(a.x - b.x, a.y - b.y);
/** Whether a straight line between the ends of an open line makes a shape with something inside. */
const closable = (o: OpenLine) => {
  const [a, b] = o.ends;
  if (o.bent) return true;
  const d = apart(a, b);
  return d < 1e-6 ? o.points.length > 2 : o.points.some((p) => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / d > 1e-6);
};

/**
 * Close the open lines of a sketch with straight lines. Each is closed on its own, unless another
 * one ends clearly nearer (a gap in one outline) or it cannot be closed alone. Null when nothing
 * can be closed. `lines` are the new lines.
 */
export function closeShapes(s0: SketchData): { sketch: SketchData; lines: SketchId[] } | null {
  let s = s0;
  const lines: SketchId[] = [];
  let changed = false;
  for (;;) {
    const open = openLines(s);
    const own = open.map((o) => (closable(o) ? apart(...o.ends) : Infinity));
    let best: { a: SketchPoint; b: SketchPoint; d: number } | null = null;
    const offer = (a: SketchPoint, b: SketchPoint, d = apart(a, b)) => { if (d < Infinity && (!best || d < best.d)) best = { a, b, d }; };
    open.forEach((o, i) => {
      if (own[i]! < Infinity) offer(...o.ends);
      for (let j = i + 1; j < open.length; j++)
        for (const a of o.ends) for (const b of open[j]!.ends) if (apart(a, b) <= Math.min(own[i]!, own[j]!) / 4) offer(a, b);
    });
    if (!best) break;
    const { a, b, d } = best as { a: SketchPoint; b: SketchPoint; d: number };
    if (d < 1e-6) s = addConstraint(s, { kind: 'coincident', a: a.id, b: b.id }).sketch;
    else {
      const l = addEntity(s, { kind: 'line', a: a.id, b: b.id });
      s = l.sketch;
      lines.push(l.id);
    }
    changed = true;
  }
  return changed ? { sketch: s, lines } : null;
}
