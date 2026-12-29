/**
 * A line drawn by hand becomes smooth lines and curves (W-63, the pencil). The trembling of the hand is
 * averaged away, clear corners stay corners, a straight stretch becomes one straight line, and the rest
 * becomes circular curves that go on into each other without a kink (pairs of arcs, "biarcs"). The result is
 * ordinary lines and curves of a sketch: no new kind of thing in the solver, the solid engine or the file.
 */
import { addPoint, openLines, pointAt } from './edit';
import { SKETCH_LIMITS, type SketchData, type SketchEntity, type SketchId } from './types';

type P = [number, number];

export interface PencilOptions {
  /** Trembling shorter than this is smoothed away, mm. */
  smoothMm: number;
  /** But never more than this share of the length of the line, or a small circle would shrink. */
  smoothShare: number;
  /** How far the curves may lie from the smoothed line, mm. */
  fitMm: number;
  /** A turn sharper than this within a short way is a corner, degrees. */
  cornerDeg: number;
  /** That short way, to each side, mm. A line shorter than this is none. */
  cornerMm: number;
  /** Ends nearer to each other than this are joined, mm. */
  closeMm: number;
  /** Or nearer than this share of the length of the line. */
  closeShare: number;
}
export type Piece = { kind: 'line'; from: P; to: P } | { kind: 'arc'; from: P; to: P; centre: P; ccw: boolean };
export interface Stroke { pieces: Piece[]; closed: boolean }

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const lengthOf = (p: readonly P[]) => p.reduce((n, q, i) => (i ? n + dist(p[i - 1]!, q) : 0), 0);
/** Two places nearer than this are the same place, mm. */
const SAME = 1e-9;
/** A curve that bulges less than this is a straight line, mm. */
const FLAT = 1e-4;
/** So is one with a radius of more than this many times its own length (it bulges less than a 1600th of it), */
const ROUND = 200;
/** or with its middle further out than this, mm: well inside what a drawing may hold, as moving a corner later moves the middle too. */
const OUT = SKETCH_LIMITS.coordinateMm / 4;
/** The longer way of a corner, as a share of the line. */
const WIDE = 0.06;
/** A small circle turns a lot within a short way: a corner of a closed line turns this many times more than a circle of its length. */
const OVER = 1.25;
/** Steps along the drawn line for each length that is smoothed. */
const FINE = 4;
/** The most steps a line is cut into. */
const MOST = 1200;

/** The same line in even steps of about `step`; its ends stay. */
function evenly(p: readonly P[], step: number): P[] {
  const all = lengthOf(p), n = Math.max(2, Math.min(MOST, Math.round(all / step)));
  const out: P[] = [p[0]!];
  let i = 1, gone = 0;
  for (let k = 1; k < n; k++) {
    const want = (all * k) / n;
    while (i < p.length - 1 && gone + dist(p[i - 1]!, p[i]!) < want) gone += dist(p[i - 1]!, p[i++]!);
    out.push(mix(p[i - 1]!, p[i]!, Math.min(1, (want - gone) / (dist(p[i - 1]!, p[i]!) || 1))));
  }
  return [...out, p.at(-1)!];
}

/** Averaged along the line. An open line keeps its ends; for a closed one the last place is the first again. */
function smoothed(p: readonly P[], sigma: number, step: number, closed: boolean): P[] {
  const s = sigma / step, reach = Math.ceil(3 * s), n = p.length - 1;
  if (reach < 1 || n < 2) return [...p];
  const at = (i: number): P => {
    if (closed) return p[((i % n) + n) % n]!;
    // Beyond an end the line goes on as if turned round that end, so the end stays where it is.
    if (i < 0) { const q = p[Math.min(n, -i)]!; return [2 * p[0]![0] - q[0], 2 * p[0]![1] - q[1]]; }
    if (i > n) { const q = p[Math.max(0, 2 * n - i)]!; return [2 * p[n]![0] - q[0], 2 * p[n]![1] - q[1]]; }
    return p[i]!;
  };
  const w = Array.from({ length: reach + 1 }, (_, k) => Math.exp(-0.5 * (k / s) ** 2)), sum = w[0]! + 2 * w.slice(1).reduce((a, b) => a + b, 0);
  const out = p.map((_, i): P => {
    let x = 0, y = 0;
    for (let k = -reach; k <= reach; k++) { const q = at(i + k), f = w[Math.abs(k)]! / sum; x += q[0] * f; y += q[1] * f; }
    return [x, y];
  });
  if (closed) out[n] = [...out[0]!];
  return out;
}

/** How far the line turns within a short way to each side, at each step, degrees. */
function turnsOf(p: readonly P[], way: number, closed: boolean): number[] {
  const n = p.length - 1, turn = new Array<number>(n + 1).fill(0);
  const at = (i: number) => (closed ? p[((i % n) + n) % n]! : p[Math.max(0, Math.min(n, i))]!);
  for (let i = closed ? 0 : 2; i <= (closed ? n - 1 : n - 2); i++) {
    const a = at(i - way), b = at(i), c = at(i + way), u: P = [b[0] - a[0], b[1] - a[1]], v: P = [c[0] - b[0], c[1] - b[1]];
    turn[i] = (Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * 180) / Math.PI;
  }
  return turn;
}

/** Where the line turns sharply: the steps of its corners. */
function cornersOf(turn: readonly number[], way: number, deg: number, closed: boolean): number[] {
  const n = turn.length - 1, out: number[] = [];
  const order = turn.map((_, i) => i).filter((i) => turn[i]! >= deg).sort((a, b) => turn[b]! - turn[a]!);
  const apart = (a: number, b: number) => { const d = Math.abs(a - b); return closed ? Math.min(d, n - d) : d; };
  for (const i of order) if (out.every((o) => apart(o, i) > way)) out.push(i);
  return out.sort((a, b) => a - b);
}

const unit = (a: P, b: P): P => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

/** One arc from `a`, leaving in the direction `t`, to `b`; a line when it hardly bends. Null when it would have to turn back on itself. */
function arcFrom(a: P, t: P, b: P): Piece | null {
  const vx = b[0] - a[0], vy = b[1] - a[1], side = -t[1] * vx + t[0] * vy, long = vx * vx + vy * vy;
  // The bulge of a flat arc is about half of how far its end lies beside the direction it leaves in.
  const k = long / (2 * side), centre: P = [a[0] - t[1] * k, a[1] + t[0] * k], far = Math.max(Math.abs(centre[0]), Math.abs(centre[1]));
  if (Math.abs(side) < FLAT || Math.abs(k) > ROUND * Math.sqrt(long) || !(far < OUT)) return t[0] * vx + t[1] * vy > 0 ? { kind: 'line', from: a, to: b } : null;
  return { kind: 'arc', from: a, to: b, centre, ccw: k > 0 };
}

/** Two arcs from `a` to `b` that leave and arrive in the given directions and meet without a kink. */
function biarc(a: P, ta: P, b: P, tb: P): Piece[] | null {
  const v: P = [b[0] - a[0], b[1] - a[1]], t: P = [ta[0] + tb[0], ta[1] + tb[1]];
  const vv = v[0] * v[0] + v[1] * v[1], vt = v[0] * t[0] + v[1] * t[1], den = 2 * (1 - (ta[0] * tb[0] + ta[1] * tb[1]));
  if (vv < SAME) return null;
  let d: number;
  if (den > 1e-9) d = (-vt + Math.sqrt(vt * vt + den * vv)) / den;
  else {
    const f = v[0] * tb[0] + v[1] * tb[1];
    if (f <= 0) return null;
    d = vv / (4 * f);
  }
  if (!(d > 0) || !Number.isFinite(d)) return null;
  const m: P = [(a[0] + b[0] + d * (ta[0] - tb[0])) / 2, (a[1] + b[1] + d * (ta[1] - tb[1])) / 2];
  if (dist(a, m) < 1e-6 || dist(m, b) < 1e-6) return null;
  const first = arcFrom(a, ta, m), back = arcFrom(b, [-tb[0], -tb[1]], m);
  if (!first || !back) return null;
  const second: Piece = back.kind === 'line' ? { kind: 'line', from: m, to: b } : { ...back, from: m, to: b, ccw: !back.ccw };
  return [first, second];
}

/** How far an arc turns, radians. */
function sweepOf(p: Extract<Piece, { kind: 'arc' }>): number {
  const c = p.centre, a = Math.atan2(p.from[1] - c[1], p.from[0] - c[0]), b = Math.atan2(p.to[1] - c[1], p.to[0] - c[0]);
  let s = p.ccw ? b - a : a - b;
  while (s <= 0) s += 2 * Math.PI;
  return s;
}

/** How far a place lies from a line or curve. */
function away(q: P, p: Piece): number {
  if (p.kind === 'line') {
    const dx = p.to[0] - p.from[0], dy = p.to[1] - p.from[1], u = Math.max(0, Math.min(1, ((q[0] - p.from[0]) * dx + (q[1] - p.from[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.from[0] + u * dx - q[0], p.from[1] + u * dy - q[1]);
  }
  const c = p.centre, a = Math.atan2(p.from[1] - c[1], p.from[0] - c[0]), b = Math.atan2(q[1] - c[1], q[0] - c[0]);
  let s = p.ccw ? b - a : a - b;
  while (s < 0) s += 2 * Math.PI;
  return s <= sweepOf(p) ? Math.abs(dist(q, c) - dist(p.from, c)) : Math.min(dist(q, p.from), dist(q, p.to));
}

const fits = (p: readonly P[], i: number, j: number, pieces: readonly Piece[], far: number) => {
  for (let k = i + 1; k < j; k++) if (Math.min(...pieces.map((c) => away(p[k]!, c))) > far) return false;
  // More than half a turn in one arc of a short stretch goes the wrong way round.
  return pieces.every((c) => c.kind === 'line' || sweepOf(c) < 1.2 * Math.PI);
};

/** Lines and curves for a stretch between two corners. `round`: a closed line without corners. */
function stretch(p: readonly P[], far: number, flat: number, round: boolean): Piece[] {
  const n = p.length - 1, a = p[0]!, b = p[n]!;
  if (dist(a, b) > SAME && !round) {
    const line: Piece = { kind: 'line', from: a, to: b };
    if (p.every((q) => away(q, line) <= flat)) return [line];
  }
  const way = (i: number): P => (round && (i === 0 || i === n) ? unit(p[n - 1]!, p[1]!) : unit(p[Math.max(0, i - 1)]!, p[Math.min(n, i + 1)]!));
  const out: Piece[] = [];
  for (let i = 0; i < n; ) {
    // As far as one pair of arcs reaches: longer and longer steps, then the place between.
    const attempt = (j: number) => { const c = biarc(p[i]!, way(i), p[j]!, way(j)); return c && fits(p, i, j, c, far) ? c : null; };
    let good = 0, best: Piece[] | null = null, bad = n + 1;
    for (let k = 2; ; k *= 2) {
      const j = Math.min(n, i + k), c = attempt(j);
      if (!c) { bad = j; break; }
      [good, best] = [j, c];
      if (j === n) break;
    }
    while (best && bad <= n && bad - good > 1) {
      const j = (good + bad) >> 1, c = attempt(j);
      if (c) [good, best] = [j, c];
      else bad = j;
    }
    if (!best) {
      const j = Math.min(n, i + 1);
      [good, best] = [j, [{ kind: 'line', from: p[i]!, to: p[j]! }]];
    }
    out.push(...best);
    i = good;
  }
  return out;
}

/** Where the two ends of a line meet best: with what is drawn past each other taken off, no more than `near` in all. The stem of a 6 is longer, and stays. */
function meeting(p: readonly P[], step: number, near: number): { from: number; to: number; gap: number } {
  const n = p.length - 1, part = Math.min(n >> 1, Math.floor(near / step));
  let best = { from: 0, to: n, gap: dist(p[0]!, p[n]!) }, cost = best.gap;
  for (let i = 0; i <= part; i++) for (let j = n; j >= n - part + i; j--) {
    const gap = dist(p[i]!, p[j]!), c = gap + 0.25 * (i + n - j) * step;
    if (c < cost - SAME) [best, cost] = [{ from: i, to: j, gap }, c];
  }
  return best;
}

const areaOf = (p: readonly P[]) => Math.abs(p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]!; return n + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

/** Shift the ends of a line onto two places; the shift fades along `along` of the line. */
function shifted(p: readonly P[], start: P, end: P, along = 0.25): P[] {
  const n = p.length - 1, m = Math.max(1, n * along), a: P = [start[0] - p[0]![0], start[1] - p[0]![1]], b: P = [end[0] - p[n]![0], end[1] - p[n]![1]];
  return p.map((q, i): P => { const u = Math.max(0, 1 - i / m), v = Math.max(0, 1 - (n - i) / m); return [q[0] + a[0] * u + b[0] * v, q[1] + a[1] * u + b[1] * v]; });
}

/** Go on over a gap in the bend the line has on both sides, where it goes on that way. Null at a corner, or when the gap is small. */
function bridged(p: readonly P[], smooth: number, step: number): P[] | null {
  const n = p.length - 1, a = p[n]!, b = p[0]!, k = Math.min(n >> 1, Math.round((3 * smooth) / step));
  if (dist(a, b) <= smooth || k < 2) return null;
  const calm = smoothed(p, smooth, step, false), ta = unit(calm[n - k]!, calm[n]!), tb = unit(calm[0]!, calm[k]!), over = unit(a, b), most = Math.cos(Math.PI / 4);
  if (ta[0] * over[0] + ta[1] * over[1] < most || tb[0] * over[0] + tb[1] * over[1] < most) return null;
  const way = biarc(a, ta, b, tb);
  if (!way || way.some((c) => c.kind === 'arc' && sweepOf(c) > Math.PI / 2)) return null;
  const between = way.flatMap((c) => Array.from({ length: 8 }, (_, i): P => {
    const u = i / 8;
    if (c.kind === 'line') return mix(c.from, c.to, u);
    const t = Math.atan2(c.from[1] - c.centre[1], c.from[0] - c.centre[0]) + (c.ccw ? 1 : -1) * sweepOf(c) * u, r = dist(c.from, c.centre);
    return [c.centre[0] + r * Math.cos(t), c.centre[1] + r * Math.sin(t)];
  }));
  return [...p, ...between.slice(1), b];
}

/** Would a line drawn so far close by itself if it ended now? */
export function closesItself(p: readonly P[], o: Pick<PencilOptions, 'closeMm' | 'closeShare'>): boolean {
  const long = lengthOf(p);
  if (p.length < 3 || !(long > SAME)) return false;
  const q = evenly(p, long / 120), near = Math.max(o.closeMm, o.closeShare * long), m = meeting(q, long / 120, near), cut = q.slice(m.from, m.to + 1);
  return m.gap <= near && areaOf(cut) > 0.01 * lengthOf(cut) ** 2;
}

/**
 * Smooth lines and curves for the places a hand went through. With `start` or `end` it begins or ends
 * exactly there and does not close by itself. Null when it is too short to be a line.
 */
export function smoothStroke(raw: readonly (readonly [number, number])[], o: PencilOptions, ends: { start?: P | undefined; end?: P | undefined } = {}): Stroke | null {
  let p: P[] = [];
  for (const [x, y] of raw) if (Number.isFinite(x) && Number.isFinite(y) && (!p.length || dist(p.at(-1)!, [x, y]) > SAME)) p.push([x, y]);
  if (p.length < 2 || lengthOf(p) < o.cornerMm) return null;
  const smooth = Math.min(o.smoothMm, o.smoothShare * lengthOf(p));
  let step = Math.max(Math.min(smooth, o.cornerMm / 2) / FINE, lengthOf(p) / MOST);
  p = evenly(p, step);
  let closed = false;
  if (!ends.start && !ends.end) {
    const near = Math.max(o.closeMm, o.closeShare * lengthOf(p)), m = meeting(p, step, near), cut = p.slice(m.from, m.to + 1);
    if (m.gap <= near && areaOf(cut) > 0.01 * lengthOf(cut) ** 2) {
      closed = true;
      p = bridged(cut, smooth, step) ?? shifted(cut, mix(cut[0]!, cut.at(-1)!, 0.5), mix(cut[0]!, cut.at(-1)!, 0.5));
    }
  } else p = shifted(p, ends.start ?? p[0]!, ends.end ?? p.at(-1)!);
  p = evenly(p, step);
  step = lengthOf(p) / (p.length - 1);
  const way = Math.max(2, Math.round(o.cornerMm / step));
  // Trembling turns sharply too, but only over a short way: a corner is one over a longer way as well.
  const long = lengthOf(p), wide = Math.max(o.cornerMm, Math.min(2 * o.cornerMm, WIDE * long)), deg = closed ? Math.max(o.cornerDeg, (OVER * 360 * o.cornerMm) / long) : o.cornerDeg;
  const near = turnsOf(smoothed(p, o.cornerMm / 6, step, closed), way, closed), far = turnsOf(smoothed(p, wide / 6, step, closed), Math.round(wide / step), closed);
  const corners = cornersOf(near.map((t, i) => (Math.max(...far.slice(Math.max(0, i - 2), i + 3)) >= deg ? t : 0)), way, deg, closed);
  if (closed && !corners.length) return { closed, pieces: stretch(smoothed(p, smooth, step, true), o.fitMm, 0, true) };
  // A closed line begins at one of its corners.
  if (closed) p = [...p.slice(corners[0]!, -1), ...p.slice(0, corners[0]! + 1)];
  const n = p.length - 1, cuts = closed ? [0, ...corners.slice(1).map((c) => c - corners[0]!), n] : [0, ...corners, n];
  const pieces = cuts.slice(1).flatMap((to, i) => {
    const part = p.slice(cuts[i]!, to + 1);
    // A straight stretch of a hand is less straight than a curve is smooth.
    return part.length < 2 ? [] : stretch(smoothed(part, smooth, step, false), o.fitMm, Math.max(2 * o.fitMm, 0.02 * lengthOf(part)), false);
  });
  return pieces.length ? { closed, pieces } : null;
}

/** The loose end of a drawing nearest to a place, within `far`. */
export function looseEnd(s: SketchData, at: readonly [number, number], far: number): SketchId | null {
  let id: SketchId | null = null;
  for (const o of openLines(s)) for (const p of o.ends) { const d = Math.hypot(p.x - at[0], p.y - at[1]); if (d <= far) [id, far] = [p.id, d]; }
  return id;
}

/** Add a line drawn by hand. Its ends join loose ends of other lines near them. Null when it is too short; `full` when there is no room for it. */
export function addStroke(s0: SketchData, raw: readonly (readonly [number, number])[], o: PencilOptions): { sketch: SketchData; ids: SketchId[]; closed: boolean } | 'full' | null {
  if (raw.length < 2) return null;
  const at = (id: SketchId | null): P | undefined => { const p = s0.points.find((q) => q.id === id); return p && [p.x, p.y]; };
  const start = at(looseEnd(s0, raw[0]!, o.closeMm)), last = raw.at(-1)!;
  let end = at(looseEnd(s0, last, o.closeMm));
  // Both ends beside the same loose end: only the first one joins it.
  if (start && end && dist(start, end) < SAME) end = undefined;
  const line = smoothStroke(raw, o, { start, end });
  if (!line) return null;
  let s = structuredClone(s0);
  const ids: SketchId[] = [], put = (q: P): SketchId => { const r = pointAt(s, q[0], q[1], SAME); s = r.sketch; return r.id; };
  if (s.points.length + 2 * line.pieces.length + 1 > SKETCH_LIMITS.points || s.entities.length + line.pieces.length > SKETCH_LIMITS.entities) return 'full';
  const used = new Set([...s.points, ...s.entities, ...s.constraints].map((x) => x.id));
  const fresh = (letter: string) => { let n = 1; while (used.has(letter + n)) n++; used.add(letter + n); return letter + n; };
  const first = line.pieces[0]!.from, begin = start ? put(start) : addTo(first);
  function addTo(q: P): SketchId { const r = addPoint(s, q[0], q[1]); s = r.sketch; used.add(r.id); return r.id; }
  let from = begin;
  const entities: SketchEntity[] = [];
  line.pieces.forEach((c, i) => {
    const final = i === line.pieces.length - 1, to = final && line.closed ? begin : final && end ? put(end) : addTo(c.to);
    if (c.kind === 'line') {
      const id = fresh('l');
      entities.push({ id, kind: 'line', a: from, b: to });
      ids.push(id);
    } else {
      const id = fresh('a'), middle = addTo(c.centre);
      entities.push({ id, kind: 'arc', c: middle, ...(c.ccw ? { a: from, b: to } : { a: to, b: from }) });
      ids.push(id);
    }
    from = to;
  });
  return { sketch: { ...s, entities: [...s.entities, ...entities] }, ids, closed: line.closed };
}
