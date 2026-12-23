/**
 * Rounded corners (W-63, slice 6). The sharp corner stays in the drawing as a point that lies on both
 * lines, so sizes typed to it keep their meaning and 0 brings it back. The rounding itself is a curve
 * between the two lines with a typed radius. A sketch made in any other way has none of these.
 */
import { addPoint, nextId, refsOf } from './edit';
import type { ArcEntity, Constraint, LineEntity, SketchData, SketchEntity, SketchId } from './types';

type Curve = LineEntity | ArcEntity;
type XY = readonly [number, number];
type Side = 'a' | 'b';

export interface RoundedCorner {
  /** The sharp corner. */
  point: SketchId;
  arc: SketchId;
  centre: SketchId;
  /** The two lines or curves, and where the rounding meets each of them. */
  on: [SketchId, SketchId];
  ends: [SketchId, SketchId];
}

const other = (k: Side): Side => (k === 'a' ? 'b' : 'a');
const isCurve = (e: SketchEntity | undefined): e is Curve => !!e && e.kind !== 'circle';

/** Points joined to this one by a rule, itself included. */
export function joinedWith(s: SketchData, id: SketchId): Set<SketchId> {
  const out = new Set([id]);
  for (let n = 0; n < out.size; ) {
    n = out.size;
    for (const c of s.constraints) if (c.kind === 'coincident' && (out.has(c.a) || out.has(c.b))) out.add(c.a).add(c.b);
  }
  return out;
}

export function roundedCorners(s: SketchData): RoundedCorner[] {
  const lying = new Map<SketchId, SketchId[]>();
  for (const c of s.constraints) if (c.kind === 'pointOnLine' || c.kind === 'pointOnCircle') lying.set(c.point, [...(lying.get(c.point) ?? []), c.kind === 'pointOnLine' ? c.line : c.entity]);
  if (![...lying.values()].some((l) => l.length > 1)) return [];
  const E = new Map(s.entities.map((e) => [e.id, e]));
  const out: RoundedCorner[] = [];
  for (const [point, on] of lying) {
    if (on.length < 2) continue;
    const e = on.map((id) => E.get(id)).filter(isCurve);
    if (e.some((x) => x.a === point || x.b === point)) continue;
    for (const f of s.entities) {
      if (f.kind !== 'arc') continue;
      const at = (p: SketchId) => e.find((x) => x.id !== f.id && (x.a === p || x.b === p));
      const e1 = at(f.a), e2 = at(f.b);
      if (!e1 || !e2 || e1 === e2) continue;
      out.push({ point, arc: f.id, centre: f.c, on: [e1.id, e2.id], ends: [f.a, f.b] });
      break;
    }
  }
  return out;
}

/** The points that only make a rounding: they follow from the corner and its size. */
export const roundingPoints = (rounded: readonly RoundedCorner[]): Set<SketchId> => new Set(rounded.flatMap((c) => [...c.ends, c.centre]));

/** The ends of a line or curve, with the sharp corner in place of an end that is rounded. */
export function sharpEnds(e: Curve, rounded: readonly RoundedCorner[]): { a: SketchId; b: SketchId } {
  const sharp = (p: SketchId) => rounded.find((c) => c.on.some((id, i) => id === e.id && c.ends[i] === p))?.point ?? p;
  return { a: sharp(e.a), b: sharp(e.b) };
}

// ---------------------------------------------------------------- geometry

const TURN = 2 * Math.PI;
const upTo = (x: number) => ((x % TURN) + TURN) % TURN;

/** A line or curve as it leaves the corner. `len`: how far it goes; `turn`: which way a curve goes round. */
type Way = { u: XY; len: number } & ({ line: true } | { line: false; c: XY; r: number; turn: 1 | -1 });

function wayOf(e: Curve, from: XY, to: XY, side: Side, P: ReadonlyMap<SketchId, { x: number; y: number }>): Way {
  if (e.kind === 'line') {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1e-12;
    return { line: true, u: [(to[0] - from[0]) / len, (to[1] - from[1]) / len], len };
  }
  const q = P.get(e.c)!, c: XY = [q.x, q.y], turn = side === 'a' ? 1 : -1, r = Math.hypot(from[0] - c[0], from[1] - c[1]);
  const u: XY = [(-turn * (from[1] - c[1])) / r, (turn * (from[0] - c[0])) / r];
  return { line: false, c, r, turn, u, len: r * upTo(turn * (Math.atan2(to[1] - c[1], to[0] - c[0]) - Math.atan2(from[1] - c[1], from[0] - c[0]))) };
}

const cross = (a: XY, b: XY) => a[0] * b[1] - a[1] * b[0];
/** Below this the lines go on smoothly, or lie on each other: nothing to round. */
const CORNER = Math.sin((2 * Math.PI) / 180);
/** What stays of a line between two roundings, mm. */
const REST = 0.01;

interface Fit { centre: XY; at: [XY, XY]; along: [number, number]; left: boolean }

/** The circle of radius `r` that touches both ways next to the corner `p`. Null when there is no room for it. */
function fit(p: XY, ways: readonly [Way, Way], r: number, room: readonly [number, number]): Fit | null {
  const z = cross(ways[0].u, ways[1].u);
  if (Math.abs(z) < CORNER) return null;
  // Its middle is r away from both, on the side of the other one.
  const sides = [Math.sign(z), -Math.sign(z)];
  const far = ways.map((w, i) => {
    if (w.line) return { line: true as const, o: [p[0] - sides[i]! * r * w.u[1], p[1] + sides[i]! * r * w.u[0]] as XY, u: w.u };
    return { line: false as const, c: w.c, r: w.r - sides[i]! * w.turn * r };
  });
  if (far.some((f) => !f.line && !(f.r > 1e-9))) return null;
  const [f, g] = far as [(typeof far)[number], (typeof far)[number]];
  const found: XY[] = [];
  if (f.line && g.line) {
    const k = cross([g.o[0] - f.o[0], g.o[1] - f.o[1]], g.u) / cross(f.u, g.u);
    found.push([f.o[0] + k * f.u[0], f.o[1] + k * f.u[1]]);
  } else if (f.line || g.line) {
    const l = (f.line ? f : g) as Extract<typeof f, { line: true }>, c = (f.line ? g : f) as Extract<typeof f, { line: false }>;
    const d: XY = [l.o[0] - c.c[0], l.o[1] - c.c[1]], b = d[0] * l.u[0] + d[1] * l.u[1], q = b * b - (d[0] ** 2 + d[1] ** 2 - c.r ** 2);
    if (q < 0) return null;
    for (const k of [-b - Math.sqrt(q), -b + Math.sqrt(q)]) found.push([l.o[0] + k * l.u[0], l.o[1] + k * l.u[1]]);
  } else if (!f.line && !g.line) {
    const dx = g.c[0] - f.c[0], dy = g.c[1] - f.c[1], d = Math.hypot(dx, dy);
    if (d < 1e-12 || d > f.r + g.r || d < Math.abs(f.r - g.r)) return null;
    const x = (d * d + f.r ** 2 - g.r ** 2) / (2 * d), y = Math.sqrt(Math.max(0, f.r ** 2 - x * x));
    for (const k of [1, -1]) found.push([f.c[0] + (x * dx - k * y * dy) / d, f.c[1] + (x * dy + k * y * dx) / d]);
  }
  let best: Fit | null = null;
  for (const o of found) {
    const touch = ways.map((w): { at: XY; along: number } => {
      if (w.line) {
        const along = (o[0] - p[0]) * w.u[0] + (o[1] - p[1]) * w.u[1];
        return { along, at: [p[0] + along * w.u[0], p[1] + along * w.u[1]] };
      }
      const n = Math.hypot(o[0] - w.c[0], o[1] - w.c[1]) || 1, at: XY = [w.c[0] + ((o[0] - w.c[0]) * w.r) / n, w.c[1] + ((o[1] - w.c[1]) * w.r) / n];
      return { at, along: w.r * upTo(w.turn * (Math.atan2(at[1] - w.c[1], at[0] - w.c[0]) - Math.atan2(p[1] - w.c[1], p[0] - w.c[0]))) };
    });
    const along: [number, number] = [touch[0]!.along, touch[1]!.along];
    if (along.some((k, i) => !(k > 0) || k > room[i]!)) continue;
    if (!best || along[0] + along[1] < best.along[0] + best.along[1]) best = { centre: o, at: [touch[0]!.at, touch[1]!.at], along, left: z > 0 };
  }
  return best;
}

// ---------------------------------------------------------------- corners of a drawing

export interface Corner {
  /** The point that stands for it. */
  point: SketchId;
  /** Its size now; 0 when it is sharp. */
  r: number;
  /** The largest size it has room for, mm. */
  most: number;
  at: XY;
  /** From the corner to the middle of the rounding, and how far that is for a radius of 1 mm. */
  inward: XY;
  reach: number;
}
interface Found extends Corner { ways: [Way, Way]; room: [number, number]; on: [Curve, Curve]; side: [Side, Side]; rounded: RoundedCorner | null }

function find(s: SketchData, id: SketchId, all = roundedCorners(s)): Found | null {
  const joined = joinedWith(s, id), rounded = all.find((c) => joined.has(c.point)) ?? null;
  const P = new Map(s.points.map((p) => [p.id, p])), E = new Map(s.entities.map((e) => [e.id, e]));
  const at = (k: SketchId): XY => { const p = P.get(k)!; return [p.x, p.y]; };
  const meet: Array<{ e: Curve; side: Side }> = rounded
    ? rounded.on.map((k, i) => { const e = E.get(k) as Curve; return { e, side: e.a === rounded.ends[i] ? 'a' as const : 'b' as const }; })
    : s.entities.flatMap((e) => (e.kind === 'circle' || e.construction ? [] : (['a', 'b'] as const).filter((k) => joined.has(e[k])).map((side) => ({ e, side }))));
  if (meet.length !== 2 || meet[0]!.e === meet[1]!.e) return null;
  const point = rounded?.point ?? id, p = at(point);
  const ways = meet.map(({ e, side }) => wayOf(e, p, at(sharpEnds(e, all)[other(side)]), side, P)) as [Way, Way];
  const z = cross(ways[0].u, ways[1].u);
  if (Math.abs(z) < CORNER || ways.some((w) => w.len < 2 * REST)) return null;
  // What a rounding at the other end takes away.
  const room = meet.map(({ e, side }, i) => {
    const far = e[other(side)], c = all.find((k) => k !== rounded && k.on.some((q, j) => q === e.id && k.ends[j] === far));
    return (c ? wayOf(e, p, at(far), side, P).len : ways[i]!.len) - REST;
  }) as [number, number];
  let lo = 0, hi = 1e4;
  if (fit(p, ways, hi, room)) lo = hi;
  else for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (fit(p, ways, m, room)) lo = m; else hi = m; }
  const half = Math.atan2(Math.abs(z), ways[0].u[0] * ways[1].u[0] + ways[0].u[1] * ways[1].u[1]) / 2;
  const mid: XY = [ways[0].u[0] + ways[1].u[0], ways[0].u[1] + ways[1].u[1]], n = Math.hypot(...mid) || 1;
  const o = rounded && at(rounded.centre), t = rounded && at(rounded.ends[0]);
  return {
    point, r: o && t ? Math.hypot(o[0] - t[0], o[1] - t[1]) : 0, most: lo, at: p, inward: [mid[0] / n, mid[1] / n], reach: 1 / Math.sin(half) - 1,
    ways, room, on: [meet[0]!.e, meet[1]!.e], side: [meet[0]!.side, meet[1]!.side], rounded,
  };
}

/** The corner at a point where two lines meet at an angle, sharp or rounded. Null when there is none. */
export function cornerAt(s: SketchData, id: SketchId): Corner | null {
  return find(s, id);
}
/** The corner a curve is the rounding of. */
export const cornerOfArc = (s: SketchData, arc: SketchId): SketchId | null => roundedCorners(s).find((c) => c.arc === arc)?.point ?? null;

/** Take a rounding away: the lines meet in the sharp corner again. */
function sharpen(s0: SketchData, c: RoundedCorner): SketchData {
  const s = structuredClone(s0);
  c.on.forEach((id, i) => {
    const e = s.entities.find((x) => x.id === id) as Curve;
    if (e.a === c.ends[i]) e.a = c.point;
    else e.b = c.point;
  });
  s.entities = s.entities.filter((e) => e.id !== c.arc);
  const used = new Set(s.entities.flatMap((e): SketchId[] => (e.kind === 'circle' ? [e.c] : e.kind === 'arc' ? [e.c, e.a, e.b] : [e.a, e.b])));
  const gone = new Set([c.arc, ...[...c.ends, c.centre].filter((id) => !used.has(id))]);
  s.points = s.points.filter((p) => !gone.has(p.id));
  s.constraints = s.constraints.filter((k) => !refsOf(k).some((r) => gone.has(r)) && !((k.kind === 'pointOnLine' && k.point === c.point && c.on.includes(k.line)) || (k.kind === 'pointOnCircle' && k.point === c.point && c.on.includes(k.entity))));
  return s;
}

export type Rounded = { ok: true; sketch: SketchData } | { ok: false; most: number };

/** Round a corner, change its size, or with 0 make it sharp again. Nothing else in the drawing moves. */
export function roundCorner(s0: SketchData, id: SketchId, r: number): Rounded {
  const c = find(s0, id);
  if (!c || !(r >= 0)) return { ok: false, most: 0 };
  if (r === 0) return { ok: true, sketch: c.rounded ? sharpen(s0, c.rounded) : s0 };
  const f = fit(c.at, c.ways, r, c.room);
  if (!f) return { ok: false, most: c.most };
  let s = structuredClone(s0);
  if (c.rounded) {
    const { arc, ends, centre } = c.rounded;
    const to = new Map<SketchId, XY>([[ends[0], f.at[0]], [ends[1], f.at[1]], [centre, f.centre]]);
    s.points = s.points.map((p) => { const q = to.get(p.id); return q ? { ...p, x: q[0], y: q[1] } : p; });
    const size = s.constraints.find((k) => k.kind === 'radius' && k.entity === arc);
    if (size) (size as { value: number }).value = r;
    else s.constraints.push({ id: nextId(s, 'k'), kind: 'radius', entity: arc, value: r });
    return { ok: true, sketch: s };
  }
  const put = (q: XY) => { const n = addPoint(s, q[0], q[1]); s = n.sketch; return n.id; };
  const ends = [put(f.at[0]), put(f.at[1])] as const, centre = put(f.centre);
  const lines = c.on.map((e) => s.entities.find((x) => x.id === e.id) as Curve);
  lines.forEach((e, i) => { e[c.side[i]!] = ends[i]!; });
  const arc: SketchId = nextId(s, 'a');
  s.entities.push({ id: arc, kind: 'arc', c: centre, a: f.left ? ends[1] : ends[0], b: f.left ? ends[0] : ends[1] });
  const rule = (k: DistributiveOmit<Constraint, 'id'>) => { s.constraints.push({ ...k, id: nextId(s, 'k') } as Constraint); };
  for (const e of lines) rule(e.kind === 'line' ? { kind: 'pointOnLine', point: c.point, line: e.id } : { kind: 'pointOnCircle', point: c.point, entity: e.id });
  for (const e of lines) if (e.kind === 'line') rule({ kind: 'tangent', line: e.id, entity: arc });
  rule({ kind: 'radius', entity: arc, value: r });
  return { ok: true, sketch: s };
}
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

/** Put every rounding where its corner and its size want it. Null when one has no room any more. */
export function refit(s: SketchData): SketchData | null {
  const all = roundedCorners(s);
  if (!all.length) return s;
  const to = new Map<SketchId, XY>(), taken = new Map<SketchId, number>();
  for (const c of all) {
    const f = find(s, c.point, all);
    if (!f?.rounded) return null;
    const typed = s.constraints.find((k) => k.kind === 'radius' && k.entity === c.arc) as { value: number } | undefined;
    const g = fit(f.at, f.ways, typed?.value ?? f.r, [f.ways[0].len, f.ways[1].len]);
    if (!g) return null;
    // Two roundings on one line share it.
    for (const [i, id] of c.on.entries()) {
      const sum = (taken.get(id) ?? 0) + g.along[i]!;
      if (sum > f.ways[i]!.len - REST / 2) return null;
      taken.set(id, sum);
    }
    to.set(c.ends[0], g.at[0]).set(c.ends[1], g.at[1]).set(c.centre, g.centre);
  }
  return { ...s, points: s.points.map((p) => { const q = to.get(p.id); return q ? { ...p, x: q[0], y: q[1] } : p; }) };
}
