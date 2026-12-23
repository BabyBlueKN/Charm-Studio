/**
 * Rules offered for what is chosen (W-63, slice 5), and the rules a drawing has, as someone who draws
 * would name them. Only what makes sense is offered: at most three, never one that is already so, and
 * never one that does not go with the sizes and rules already there.
 */
import { joinedWith, roundedCorners, sharpEnds, type RoundedCorner } from './corners';
import { addConstraint, type NewConstraint } from './edit';
import { sketchProfile } from './profile';
import { clashOf, isLevelRule, pointsOf, sketchExtent, solveDrawing, solveSteady, type Sized } from './size';
import { solveSketch, type SolveResult } from './solver';
import type { Constraint, SketchData, SketchEntity, SketchId } from './types';

export type RuleName = 'sameLength' | 'sameSize' | 'sideBySide' | 'squareCorner' | 'level' | 'upright' | 'sameMiddle' | 'mirror' | 'smooth' | 'onLine' | 'onCircle' | 'join' | 'pin';

export interface Offer {
  name: RuleName;
  rules: NewConstraint[];
  /** The drawing with it, solved. */
  sketch: SketchData;
}

/** At most this many are offered. */
export const MOST_OFFERS = 3;
/** A line nearer than this to level or upright could be meant so, degrees. */
const NEAR_AXIS = 25;
/** Two lines nearer than this to one direction could be meant so; further apart, a square corner could. */
const NEAR_SAME = 40;

type XY = readonly [number, number];
type Line = Extract<SketchEntity, { kind: 'line' }>;
type Round = Exclude<SketchEntity, Line>;

/** The rules that make a rounding: they are not for taking away one by one. */
export function roundingRules(s: SketchData, rounded: readonly RoundedCorner[] = roundedCorners(s)): Set<SketchId> {
  return new Set(s.constraints.filter((c) => rounded.some((r) => ((c.kind === 'pointOnLine' || c.kind === 'pointOnCircle') && c.point === r.point) || ((c.kind === 'tangent' || c.kind === 'radius') && c.entity === r.arc))).map((c) => c.id));
}

/**
 * Add rules. The things in `stay` keep their place when that is possible, and the others keep their
 * length. When it cannot be, nothing changes and the size or rule in the way is named.
 */
export function addRules(s: SketchData, rules: readonly NewConstraint[], stay: Iterable<SketchId> = [], free: Iterable<SketchId> = []): Sized {
  const next = rules.reduce((t, c) => addConstraint(t, c).sketch, s), own = new Set(next.constraints.slice(s.constraints.length).map((c) => c.id));
  const E = new Map(s.entities.map((e) => [e.id, e])), rounded = roundedCorners(s), points = new Set(s.points.map((p) => p.id));
  const all = (ids: Iterable<SketchId>) => [...ids].flatMap((id) => { const e = E.get(id); return e ? [...pointsOf(e), ...(e.kind === 'circle' ? [] : Object.values(sharpEnds(e, rounded)))] : points.has(id) ? [id] : []; });
  const held = all(stay), circles = [...stay].filter((id) => E.get(id)?.kind === 'circle'), others = [...free], loose = all(others);
  const P = new Map(s.points.map((p) => [p.id, p]));
  const lengths = others.flatMap((id): NewConstraint[] => {
    const e = E.get(id);
    if (e?.kind === 'circle') return [{ kind: 'radius', entity: id, value: e.r }];
    if (e?.kind !== 'line') return [];
    const { a, b } = sharpEnds(e, rounded), p = P.get(a)!, q = P.get(b)!;
    return [{ kind: 'distance', a, b, value: Math.hypot(q.x - p.x, q.y - p.y) }];
  });
  const good = (r: SolveResult) => r.status === 'ok' && !isSqueezed(s, r.sketch);
  const solve = (t: SketchData) => {
    const r = from(t);
    if (good(r)) return r;
    const u = from(turned(t, rules));
    return good(u) ? u : r;
  };
  const from = (t: SketchData) => {
    const long = solveSteady(lengths.reduce((u, c) => addConstraint(u, c).sketch, t), held, circles, loose);
    if (good(long)) return { ...long, sketch: { ...long.sketch, constraints: t.constraints } };
    const near = solveSteady(t, held, circles, loose);
    return good(near) ? near : solveDrawing(t, { skipAnalysis: true });
  };
  const r = solve(next);
  return good(r) ? { ok: true, sketch: r.sketch } : { ok: false, ...clashOf(next, own, r.failing, (t) => good(solve(t))) };
}

/** Lines that have to turn far, turned already: from square to where it should be the solver finds no way round by itself. */
function turned(s: SketchData, rules: readonly NewConstraint[]): SketchData {
  const P = new Map(s.points.map((p) => [p.id, { ...p }]));
  const way = (id: SketchId): [Line, XY, number] => { const e = s.entities.find((x) => x.id === id) as Line, p = P.get(e.a)!, q = P.get(e.b)!, n = Math.hypot(q.x - p.x, q.y - p.y) || 1; return [e, [(q.x - p.x) / n, (q.y - p.y) / n], n]; };
  for (const c of rules) {
    if (c.kind !== 'horizontal' && c.kind !== 'vertical' && c.kind !== 'parallel' && c.kind !== 'perpendicular') continue;
    const [e, u, n] = way('line' in c ? c.line : c.l2), v = 'line' in c ? null : way(c.l1)[1];
    const to: XY = c.kind === 'horizontal' ? [1, 0] : c.kind === 'vertical' ? [0, 1] : c.kind === 'parallel' ? v! : [-v![1], v![0]];
    const along = u[0] * to[0] + u[1] * to[1], k = along < 0 ? -n : n;
    if (Math.abs(along) < 0.5) Object.assign(P.get(e.b)!, { x: P.get(e.a)!.x + k * to[0], y: P.get(e.a)!.y + k * to[1] });
  }
  return { ...s, points: [...P.values()] };
}

const lengthOf = (s: SketchData, e: SketchEntity): number => {
  if (e.kind === 'circle') return e.r;
  const p = s.points.find((q) => q.id === e.a)!, q = s.points.find((k) => k.id === e.b)!;
  return Math.hypot(q.x - p.x, q.y - p.y);
};

/** A line that is to be both level and upright can be so with no length at all: that is not what anybody wants. */
export const isSqueezed = (before: SketchData, after: SketchData): boolean =>
  after.entities.some((e, i) => lengthOf(after, e) < Math.min(0.1, 0.5 * lengthOf(before, before.entities[i]!)));

/** Whether the drawing is this way already, by a rule or by itself. */
function isSo(s: SketchData, rules: readonly NewConstraint[]): boolean {
  // A line with a round corner is measured to where the corner would be.
  const round = roundingRules(s), only = rules.reduce((t, c) => addConstraint(t, c).sketch, { ...s, constraints: s.constraints.filter((c) => round.has(c.id)) });
  return solveSketch(only, { maxIterations: 0, skipAnalysis: true }).maxResidual < 1e-6;
}

/** A rule can be met by squeezing a line to nothing or folding a shape: that is not what anybody wants. */
function stillGood(before: SketchData, after: SketchData): boolean {
  if (after.entities.some((e, i) => lengthOf(after, e) < Math.max(0.1, 0.2 * lengthOf(before, before.entities[i]!)))) return false;
  const a = sketchExtent(before)!, b = sketchExtent(after)!, span = (x: typeof a) => Math.hypot(x.max[0] - x.min[0], x.max[1] - x.min[1]);
  if (span(b) > 3 * span(a)) return false;
  const p = sketchProfile(before), q = sketchProfile(after);
  return q.regions.length >= p.regions.length && q.issues.length <= p.issues.length;
}

const flat = (a: SketchId, b: SketchId, kind: 'distanceX' | 'distanceY'): NewConstraint => ({ kind, a, b, value: 0 });

/** What makes two lines mirror images, left and right of an upright middle or above and below a level one. Null when they are far from it. */
function mirrorRules(s: SketchData, l: Line, m: Line): NewConstraint[] | null {
  const rounded = roundedCorners(s), P = new Map(s.points.map((p) => [p.id, p]));
  const at = (id: SketchId): XY => { const p = P.get(id)!; return [p.x, p.y]; };
  const u = sharpEnds(l, rounded), v = sharpEnds(m, rounded), long = (lengthOf(s, l) + lengthOf(s, m)) / 2;
  let best: { off: number; rules: NewConstraint[] } | null = null;
  for (const [c, d] of [[v.a, v.b], [v.b, v.a]] as const) {
    // A corner they share is its own mirror image.
    const same = [joinedWith(s, u.a).has(c), joinedWith(s, u.b).has(d)];
    if ((joinedWith(s, u.a).has(d) || joinedWith(s, u.b).has(c)) && !same[0] && !same[1]) continue;
    const e = [at(u.b)[0] - at(u.a)[0], at(u.b)[1] - at(u.a)[1]], f = [at(d)[0] - at(c)[0], at(d)[1] - at(c)[1]];
    for (const [across, along, kind] of [[0, 1, 'distanceY'], [1, 0, 'distanceX']] as const) {
      // Leaning opposite ways, clearly.
      if (!(e[across]! * f[across]! < -0.04 * long * long) || e[along]! * f[along]! < -1e-9) continue;
      const off = Math.abs(at(u.a)[along] - at(c)[along]) + Math.abs(at(u.b)[along] - at(d)[along]) + Math.abs(lengthOf(s, l) - lengthOf(s, m));
      if (off > 0.6 * long || (best && best.off <= off)) continue;
      best = { off, rules: [{ kind: 'equal', e1: l.id, e2: m.id }, ...(same[0] ? [] : [flat(u.a, c, kind)]), ...(same[1] ? [] : [flat(u.b, d, kind)])] };
    }
  }
  if (!best) return null;
  // Ends that are level because of other rules need none of their own.
  const next = best.rules.reduce((t, c) => addConstraint(t, c).sketch, s), fresh = next.constraints.slice(s.constraints.length);
  const r = solveDrawing(next);
  const rules = r.status === 'ok' ? best.rules.filter((_, i) => i === 0 || !r.redundant.includes(fresh[i]!.id)) : best.rules;
  return rules.length > 1 ? rules : null;
}

type Idea = { name: RuleName; rules: NewConstraint[] };

function ideas(s: SketchData, chosen: readonly SketchId[]): Idea[] {
  const P = new Map(s.points.map((p) => [p.id, p])), E = new Map(s.entities.map((e) => [e.id, e])), rounded = roundedCorners(s);
  const roundings = new Set(rounded.map((c) => c.arc));
  const points = chosen.filter((id) => P.has(id)), things = chosen.map((id) => E.get(id)).filter((e): e is SketchEntity => !!e && !roundings.has(e.id));
  if (points.length + things.length !== chosen.length || chosen.length < 2) return [];
  const lines = things.filter((e): e is Line => e.kind === 'line'), rounds = things.filter((e): e is Round => e.kind !== 'line');
  const ends = (e: SketchEntity) => (e.kind === 'circle' ? [] : Object.values(sharpEnds(e, rounded)) as SketchId[]);
  const meet = (e: SketchEntity, f: SketchEntity) => ends(e).some((p) => ends(f).some((q) => joinedWith(s, p).has(q)));

  if (lines.length === chosen.length) {
    const [l, m] = lines as [Line, Line];
    // From level, 0 to 90 degrees.
    const steep = lines.map((e) => { const p = P.get(e.a)!, q = P.get(e.b)!; return (Math.atan2(Math.abs(q.y - p.y), Math.abs(q.x - p.x)) * 180) / Math.PI; });
    const turn = (e: Line, f: Line) => {
      const [p, q, r, t] = [P.get(e.a)!, P.get(e.b)!, P.get(f.a)!, P.get(f.b)!];
      return (Math.atan2(Math.abs((q.x - p.x) * (t.y - r.y) - (q.y - p.y) * (t.x - r.x)), Math.abs((q.x - p.x) * (t.x - r.x) + (q.y - p.y) * (t.y - r.y))) * 180) / Math.PI;
    };
    const rest = lines.slice(1), out: Idea[] = [], corner = lines.length === 2 && meet(l, m);
    const mirror = lines.length === 2 ? mirrorRules(s, l, m) : null;
    const length: Idea = { name: 'sameLength', rules: rest.map((e) => ({ kind: 'equal', e1: l.id, e2: e.id })) };
    const square: Idea[] = lines.length === 2 && turn(l, m) > 90 - NEAR_SAME ? [{ name: 'squareCorner', rules: [{ kind: 'perpendicular', l1: l.id, l2: m.id }] }] : [];
    if (corner) out.push(...square);
    out.push(length);
    if (mirror) out.push({ name: 'mirror', rules: mirror });
    if (steep.every((a) => a < NEAR_AXIS)) out.push({ name: 'level', rules: lines.filter((_, i) => steep[i]! > 1e-6).map((e) => ({ kind: 'horizontal', line: e.id })) });
    if (steep.every((a) => a > 90 - NEAR_AXIS)) out.push({ name: 'upright', rules: lines.filter((_, i) => steep[i]! < 90 - 1e-6).map((e) => ({ kind: 'vertical', line: e.id })) });
    if (!corner && rest.every((e) => turn(l, e) < NEAR_SAME)) out.push({ name: 'sideBySide', rules: rest.map((e) => ({ kind: 'parallel', l1: l.id, l2: e.id })) });
    if (!corner) out.push(...square);
    return out;
  }
  /** Level or upright with each other, the nearer one first. */
  const inRow = (ids: readonly SketchId[]): Idea[] => {
    const spread = (k: 'x' | 'y') => { const v = ids.map((id) => P.get(id)![k]); return Math.max(...v) - Math.min(...v); };
    const between = (kind: 'distanceX' | 'distanceY') => ids.slice(1).map((id): NewConstraint => {
      const line = ids.length === 2 ? s.entities.find((e) => e.kind === 'line' && ends(e).includes(id) && ends(e).includes(ids[0]!)) : null;
      return line ? { kind: kind === 'distanceY' ? 'horizontal' : 'vertical', line: line.id } : flat(ids[0]!, id, kind);
    });
    const both: Idea[] = [{ name: 'level', rules: between('distanceY') }, { name: 'upright', rules: between('distanceX') }];
    return spread('y') <= spread('x') ? both : both.reverse();
  };
  if (points.length === chosen.length) {
    const used = (id: SketchId) => s.entities.filter((e) => e.kind !== 'circle' && joinedWith(s, id).size === 1 && (e.a === id || e.b === id));
    const [a, b] = points.map(used);
    const join: Idea[] = points.length === 2 && a!.length === 1 && b!.length === 1 && a![0] !== b![0] ? [{ name: 'join', rules: [{ kind: 'coincident', a: points[0]!, b: points[1]! }] }] : [];
    return [...join, ...inRow(points)];
  }
  if (rounds.length === chosen.length) {
    const [c, d] = rounds as [Round, Round];
    const size: Idea = { name: 'sameSize', rules: rounds.slice(1).map((e) => ({ kind: 'equal', e1: c.id, e2: e.id })) };
    if (rounds.some((e) => e.kind === 'arc')) return [size];
    const p = P.get(c.c)!, q = P.get(d.c)!;
    // One around the other: the same middle is likelier than side by side.
    if (rounds.length === 2 && c.c !== d.c && Math.hypot(p.x - q.x, p.y - q.y) < Math.max(lengthOf(s, c), lengthOf(s, d))) return [{ name: 'sameMiddle', rules: [{ kind: 'coincident', a: c.c, b: d.c }] }, size, ...inRow([c.c, d.c])];
    return new Set(rounds.map((e) => e.c)).size === rounds.length ? [size, ...inRow(rounds.map((e) => e.c))] : [size];
  }
  if (chosen.length !== 2) return [];
  const [point] = points, [line] = lines, [round] = rounds;
  if (point && line) return ends(line).some((p) => joinedWith(s, p).has(point)) ? [] : [{ name: 'onLine', rules: [{ kind: 'pointOnLine', point, line: line.id }] }];
  if (point && round) return round.c === point || ends(round).some((p) => joinedWith(s, p).has(point)) ? [] : [{ name: 'onCircle', rules: [{ kind: 'pointOnCircle', point, entity: round.id }] }];
  return line && round ? [{ name: 'smooth', rules: [{ kind: 'tangent', line: line.id, entity: round.id }] }] : [];
}

/** What to offer for the chosen lines, circles, curves or points. The one chosen first stays where it is. */
export function offersFor(s: SketchData, chosen: readonly SketchId[]): Offer[] {
  const out: Offer[] = [];
  for (const { name, rules } of ideas(s, chosen)) {
    if (out.length === MOST_OFFERS) break;
    if (!rules.length || isSo(s, rules)) continue;
    const r = addRules(s, rules, chosen.slice(0, 1), chosen.slice(1));
    if (r.ok && stillGood(s, r.sketch)) out.push({ name, rules, sketch: r.sketch });
  }
  return out;
}

export interface DrawnRule {
  name: RuleName;
  /** The constraints that make it: they are taken away together. */
  ids: SketchId[];
  /** The lines, circles and points it is about. */
  of: SketchId[];
}

/** The rules of a drawing, without its typed sizes and without what only makes a corner round. */
export function drawnRules(s: SketchData): DrawnRule[] {
  const rounded = roundedCorners(s), skip = roundingRules(s, rounded), out: DrawnRule[] = [];
  const E = new Map(s.entities.map((e) => [e.id, e])), centres = new Map(s.entities.flatMap((e) => (e.kind === 'circle' ? [[e.c, e.id] as const] : [])));
  const level = s.constraints.filter((c): c is Extract<Constraint, { kind: 'distanceX' | 'distanceY' }> => isLevelRule(c));
  for (const c of s.constraints) {
    if (c.kind !== 'equal' || E.get(c.e1)?.kind !== 'line') continue;
    const [u, v] = [c.e1, c.e2].map((id) => Object.values(sharpEnds(E.get(id) as Line, rounded)) as SketchId[]) as [SketchId[], SketchId[]];
    const own = level.filter((k) => !skip.has(k.id) && ((u.includes(k.a) && v.includes(k.b)) || (u.includes(k.b) && v.includes(k.a))));
    if (!own.length) continue;
    const ids = [c.id, ...own.map((k) => k.id)];
    out.push({ name: 'mirror', ids, of: [c.e1, c.e2] });
    for (const id of ids) skip.add(id);
  }
  const put = (c: Constraint, name: RuleName, ...of: SketchId[]) => out.push({ name, ids: [c.id], of });
  for (const c of s.constraints) {
    if (skip.has(c.id)) continue;
    if (c.kind === 'horizontal' || c.kind === 'vertical') put(c, c.kind === 'horizontal' ? 'level' : 'upright', c.line);
    else if (c.kind === 'equal') put(c, E.get(c.e1)?.kind === 'line' ? 'sameLength' : 'sameSize', c.e1, c.e2);
    else if (c.kind === 'parallel' || c.kind === 'perpendicular') put(c, c.kind === 'parallel' ? 'sideBySide' : 'squareCorner', c.l1, c.l2);
    else if (c.kind === 'tangent') put(c, 'smooth', c.line, c.entity);
    else if (c.kind === 'pointOnLine') put(c, 'onLine', c.point, c.line);
    else if (c.kind === 'pointOnCircle') put(c, 'onCircle', c.point, c.entity);
    else if (c.kind === 'fixed') put(c, 'pin', c.point);
    else if (c.kind === 'coincident' || ((c.kind === 'distanceX' || c.kind === 'distanceY') && isLevelRule(c))) {
      const [a, b] = [centres.get(c.a), centres.get(c.b)], arc = s.entities.find((e) => e.kind === 'arc' && [e.a, e.b].includes(c.a) && [e.a, e.b].includes(c.b));
      const name = c.kind === 'coincident' ? (a && b ? 'sameMiddle' : 'join') : c.kind === 'distanceY' ? 'level' : 'upright';
      put(c, name, ...(arc && c.kind !== 'coincident' ? [arc.id] : [c.a, c.b, ...(a && b ? [a, b] : [])]));
    }
  }
  return out;
}

/** Take a rule away. */
export const dropRule = (s: SketchData, ids: readonly SketchId[]): SketchData => ({ ...s, constraints: s.constraints.filter((c) => !ids.includes(c.id)) });
