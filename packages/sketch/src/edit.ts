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
    if (d <= bd) (bd = d), (best = p);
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
  const refsOf = (c: Constraint): SketchId[] => Object.entries(c).filter(([k]) => k !== 'id' && k !== 'kind' && k !== 'value' && k !== 'x' && k !== 'y').map(([, v]) => v as SketchId);
  s.constraints = s.constraints.filter((c) => !gone.has(c.id) && !refsOf(c).some((r) => gone.has(r)));
  const used = new Set(s.entities.flatMap((e) => (e.kind === 'line' ? [e.a, e.b] : e.kind === 'arc' ? [e.c, e.a, e.b] : [e.c])));
  const orphan = s.points.filter((p) => !used.has(p.id)).map((p) => p.id);
  if (orphan.length) {
    const o = new Set(orphan);
    s.points = s.points.filter((p) => !o.has(p.id));
    s.constraints = s.constraints.filter((c) => !refsOf(c).some((r) => o.has(r)));
  }
  return s;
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
