/**
 * The lines of a picture at the thickness that prints (W-64).
 *
 * Making thin lines wider step by step stops wherever a neighbour is near, so one and the same line comes
 * out thick here and thin there. Here every line is drawn with one pen all along, never thinner than what
 * prints, and where two come too near to each other they make room: a ring round something grows, small parts
 * move first and as a whole, long lines bend out of the way in a smooth curve. The outer edge of the drawing
 * stays. A drawing with too little room even for that is left to the steps (null).
 */
import { contourDefaults } from '@charm-studio/defaults';
import { bounds, countHoles, FillRule, offset, ringArea, ringsToRegions, touching, union } from './clip';
import { narrowGaps } from './analysis';
import { EdgeIndex, steadied, type FairOptions } from './fair';
import { direction } from './middle';
import { drawnFrom, strokeArea, type Drawing, type Stroke } from './redraw';
import { pointInRing } from './stamp';
import type { Region, Vec2 } from './types';

export interface Penned {
  regions: Region[];
  /** How far lines moved to make room (mm): every point that moved. */
  moved: number[];
}

/** Distance between the points of a line that is moved, and how far a bend runs on to either side (mm). */
const EVERY = 0.25, BEND = 6;
/** A line that made room is drawn straight again within this much (mm). */
const CALM = 0.05, CALMING = 150;
/** Lines that meet may be near to each other this many times the room they need along the way from there. */
const JOINT = 1.1;
/** Lines that part at a narrow angle stay as they are, and close up, until the picture has them that far apart; at most this many times the room they need. */
const WEDGE = 7.5;
/** The arms of a small cross are at least this many times as long as the pen is wide. */
const ARMS = 2.5;
/** A run of a line that turns less than this (rad) over at least this length (mm) is straight: it moves or turns as a whole. */
const STRAIGHT = 0.1, RUN = 6;
/** Rounds of making room; what is still missing afterwards (mm) and does not count. */
const ROUNDS = 600, MISS = 0.03, NEAR = 0.008, HOPE = 0.15;
/** How readily a long line moves compared with a small part. */
const LONG = 0.3;
/** How much a small part keeps of its way per round: it is drawn back to its place, so that it does not wander off along a line. */
const HOME = 0.985;

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The square of it, to tell which of two is nearer: `Math.hypot` takes several times as long, and these are the innermost loops. */
const dist2 = (a: Vec2, b: Vec2) => { const x = a[0] - b[0], y = a[1] - b[1]; return x * x + y * y; };
const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
const within = (g: Region, p: Vec2) => pointInRing(p, g.outer) && !g.holes.some((h) => pointInRing(p, h));

/** A line, or the edge of a filled area (no thickness of its own), as points that can move. */
interface Rail {
  stroke?: Stroke;
  /** Index in the list of areas, for the edge of one. */
  area?: number;
  base: Vec2[];
  normal: Vec2[];
  arc: number[];
  length: number;
  closed: boolean;
  half: number[];
  /** The small part it belongs to, or -1. */
  part: number;
  /** The shape of the picture it belongs to: only lines of one shape meet. */
  shape: number;
  /** How readily each point moves: 0 on the outer edge. */
  free: number[];
  /** Less than 1 near an end that runs into another line at a narrow angle: it leaves that one gently. */
  slow: number[];
  /** From where to where it is straight. */
  runs: [number, number][];
  /** Room each point asked for, to its left and to its right; where it is now. */
  want: [Float64Array, Float64Array];
  now: Vec2[];
  /** What its ends hold on to: a place on another line. */
  hold: { first: boolean; to: number; i: number; t: number; from: Vec2; end: boolean }[];
  /** `now` once more, for the innermost loops. */
  x: Float64Array;
  y: Float64Array;
}

function railOf(p: Vec2[], half: readonly number[], closed: boolean): Pick<Rail, 'base' | 'normal' | 'arc' | 'length' | 'half' | 'closed'> & { at: number[] } {
  const base: Vec2[] = [], h: number[] = [], at: number[] = [], n = p.length;
  for (let i = 0; i < n; i++) {
    at.push(base.length);
    base.push(p[i]!);
    h.push(half[i]!);
    if (!closed && i === n - 1) break;
    const q = p[(i + 1) % n]!, k = Math.ceil(dist(p[i]!, q) / EVERY);
    for (let j = 1; j < k; j++) { const t = j / k; base.push([p[i]![0] + (q[0] - p[i]![0]) * t, p[i]![1] + (q[1] - p[i]![1]) * t]); h.push(half[i]! + (half[(i + 1) % n]! - half[i]!) * t); }
  }
  const arc = [0];
  for (let i = 1; i < base.length; i++) arc.push(arc[i - 1]! + dist(base[i]!, base[i - 1]!));
  return { base, half: h, closed, arc, at, length: arc[arc.length - 1]! + (closed ? dist(base[base.length - 1]!, base[0]!) : 0), normal: base.map((_, i) => { const d = direction(base, i, closed, 2); return [-d[1], d[0]]; }) };
}

/** The largest value within `BEND` along the line, then evened out over the same length: never less than what was asked for. */
function bend(v: Float64Array, r: Rail): Float64Array {
  if (!v.some((x) => x > 0)) return v;
  const n = v.length, k = Math.max(1, Math.round((BEND * n) / Math.max(r.length, 1e-6))), half = Math.max(1, k >> 1);
  // The line with what comes before and after it, so that no index has to be brought back into it.
  const beyond = (from: Float64Array, by: number, ends: (i: number) => number) => { const x = new Float64Array(n + 2 * by); x.set(from, by); for (let i = 0; i < by; i++) { x[i] = ends(i - by); x[n + by + i] = ends(n + i); } return x; };
  const round = (from: Float64Array) => (i: number) => from[((i % n) + n) % n]!;
  // The largest within k: the last of a run of falling values that is still in reach.
  const wide = beyond(v, k, r.closed ? round(v) : () => 0), queue = new Int32Array(wide.length);
  let out = new Float64Array(n);
  for (let j = 0, head = 0, tail = 0; j < wide.length; j++) {
    while (tail > head && wide[queue[tail - 1]!]! <= wide[j]!) tail--;
    queue[tail++] = j;
    if (queue[head]! < j - 2 * k) head++;
    if (j >= 2 * k) out[j - 2 * k] = Math.max(0, wide[queue[head]!]!);
  }
  for (let pass = 0; pass < 2; pass++) {
    const was = out, all = beyond(was, half, r.closed ? round(was) : (i) => was[i < 0 ? 0 : n - 1]!), next = new Float64Array(n), many = 2 * half + 1;
    for (let i = 0; i < n; i++) { let s = 0; for (let j = i; j < i + many; j++) s += all[j]!; next[i] = s / many; }
    out = next;
  }
  return out;
}

/** The straight runs of a line, the longest first; they do not overlap. */
function straightRuns(r: Pick<Rail, 'base' | 'arc' | 'closed'>): [number, number][] {
  const n = r.base.length, turn = [0];
  for (let i = 1; i < n - 1; i++) { const a = r.base[i - 1]!, q = r.base[i]!, b = r.base[i + 1]!, ux = q[0] - a[0], uy = q[1] - a[1], vx = b[0] - q[0], vy = b[1] - q[1]; turn.push(turn[i - 1]! + Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)); }
  const all: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    // From point i on: the direction of the piece after point k is turn[k].
    let low = turn[i]!, high = low, j = i + 1;
    for (; j < n - 1; j++) { const l = Math.min(low, turn[j]!), h = Math.max(high, turn[j]!); if (h - l > STRAIGHT) break; low = l; high = h; }
    if (r.arc[j]! - r.arc[i]! >= RUN) all.push([i, j]);
  }
  const out: [number, number][] = [];
  for (const x of all.sort((a, b) => r.arc[b[1]]! - r.arc[b[0]]! - (r.arc[a[1]]! - r.arc[a[0]]!))) if (out.every((y) => x[1] <= y[0] || x[0] >= y[1])) out.push(x);
  return out;
}

/**
 * A straight run moves by an even amount, or evenly more towards one end; what comes after it follows.
 * Which points stay and how far each is along the line never changes, so what follows from that is worked out once.
 */
function straightener(r: Pick<Rail, 'base' | 'arc' | 'closed' | 'length' | 'free' | 'slow' | 'runs'>): (s: Float64Array) => Float64Array {
  const stays = (i: number) => r.free[i]! < 0.05 * LONG || r.slow[i]! < 0.05, n = r.base.length, end = n - 1;
  const runs = r.runs.flatMap(([first, stop]) => {
    // A short rest up to where the line ends goes along.
    const a = !r.closed && r.arc[first]! < 2 * BEND && !stays(0) ? 0 : first, b = !r.closed && r.length - r.arc[stop]! < 2 * BEND && !stays(end) ? end : stop;
    const l = r.arc[b]! - r.arc[a]!, holds = [a, b].map(stays);
    if (holds[0] && holds[1]) return [];
    let n0 = 0, x0 = 0, xx = 0;
    const on = new Float64Array(n), way = new Float64Array(n), before = new Float64Array(n), after = new Float64Array(n), gives = new Float64Array(n);
    for (let i = a; i <= b; i++) { way[i] = r.arc[i]! - r.arc[a]!; const t = way[i]! / l, x = holds[1] ? 1 - t : t; on[i] = x; n0++; x0 += x; xx += x * x; }
    for (let i = 0; i < n; i++) {
      if (i >= a && i <= b) continue;
      const to = (k: number, dir: number) => { const x = (r.arc[i]! - r.arc[k]!) * dir; return x >= 0 ? x : r.closed ? x + r.length : Infinity; };
      before[i] = 1 - smooth(to(a, -1) / BEND);
      after[i] = 1 - smooth(to(b, 1) / BEND);
      gives[i] = Math.min(1, (r.free[i]! / LONG) * r.slow[i]!);
    }
    return [{ a, b, l, one: holds[0] || holds[1], turned: holds[1], n0, x0, xx, det: n0 * xx - x0 * x0, on, way, before, after, gives }];
  });
  // No kink where a straight run goes over into a bend.
  const k = Math.max(1, Math.round((0.8 * n) / r.length)), most = Float64Array.from(r.free, (f) => Math.min(1, (4 * f) / LONG));
  return (s) => {
    if (!r.runs.length) return s;
    for (const { a, b, l, one, turned, n0, x0, xx, det, on, way, before, after, gives } of runs) {
      // The straight line that fits best what its points were asked for, through an end that stays.
      let y0 = 0, xy = 0;
      for (let i = a; i <= b; i++) { const y = s[i]!; y0 += y; xy += on[i]! * y; }
      const k = one ? xy / xx : (n0 * xy - x0 * y0) / det, m = one ? 0 : (y0 - k * x0) / n0;
      const u = turned ? k : m, v = turned ? 0 : m + k, du = u - s[a]!, dv = v - s[b]!;
      for (let i = 0; i < a; i++) s[i] = s[i]! + (du * before[i]! + dv * after[i]!) * gives[i]!;
      for (let i = a; i <= b; i++) s[i] = u + ((v - u) * way[i]!) / l;
      for (let i = b + 1; i < n; i++) s[i] = s[i]! + (du * before[i]! + dv * after[i]!) * gives[i]!;
    }
    for (let pass = 0; pass < 2; pass++) {
      const was = s;
      s = new Float64Array(n);
      for (let i = 0; i < n; i++) { const m = r.closed ? k : Math.min(k, i, n - 1 - i); let t = 0; for (let j = i - m; j <= i + m; j++) t += was[j < 0 ? j + n : j < n ? j : j % n]!; s[i] = t / (2 * m + 1); }
    }
    for (let i = 0; i < n; i++) s[i] = s[i]! * most[i]!;
    return s;
  };
}

/** The nearest place on `r` around its point `j`. */
function nearestOn(r: Rail, j: number, p: Vec2, line: readonly Vec2[] = r.now): { q: Vec2; d: number; i: number; t: number } {
  const n = line.length;
  let best = { q: line[j]!, d: dist(line[j]!, p), i: j, t: 0 };
  for (const i of [j - 1, j]) {
    if (!r.closed && (i < 0 || i >= n - 1)) continue;
    const a = line[(i + n) % n]!, b = line[(i + 1 + n) % n]!, ux = b[0] - a[0], uy = b[1] - a[1], l = ux * ux + uy * uy;
    const t = l > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / l)) : 0, q: Vec2 = [a[0] + ux * t, a[1] + uy * t], d = dist(q, p);
    if (d < best.d) best = { q, d, i: (i + n) % n, t };
  }
  return best;
}

/** Whether a point `p` of `r` is so far from the line around point `j` of `o` that no room is missing, on the side it has always been on: most are, and this tells it quickly. */
function clear(r: Rail, k: number, o: Rail, j: number, gap: number): boolean {
  const X = o.x, Y = o.y, n = X.length, px = r.x[k]!, py = r.y[k]!;
  let x = X[j]!, y = Y[j]!, at = j;
  const fx = x - px, fy = y - py;
  let d = fx * fx + fy * fy;
  for (let i = j - 1; i <= j; i++) {
    if (!o.closed && (i < 0 || i >= n - 1)) continue;
    const a = i < 0 ? n - 1 : i, b = i + 1 === n ? 0 : i + 1, ax = X[a]!, ay = Y[a]!, ux = X[b]! - ax, uy = Y[b]! - ay, l = ux * ux + uy * uy;
    const t = l > 0 ? Math.max(0, Math.min(1, ((px - ax) * ux + (py - ay) * uy) / l)) : 0, qx = ax + ux * t, qy = ay + uy * t, ex = qx - px, ey = qy - py, e = ex * ex + ey * ey;
    if (e < d) { d = e; x = qx; y = qy; at = a; }
  }
  // A hair more than is needed: what is as good as at the limit is looked at exactly.
  const need = r.half[k]! + o.half[at]! + gap + 0.0101, p0 = r.base[k]!, q0 = o.base[at]!;
  return d > need * need && (px - x) * (p0[0] - q0[0]) + (py - y) * (p0[1] - q0[1]) >= 0;
}

/** Whether a point that is at `p` now, nearest to `q` at `i` on the line, has come from `from` on the other side of it. */
function across(o: Rail, i: number, p: Vec2, q: Vec2, from: Vec2): boolean {
  let j = 0;
  for (let k = 1; k < o.base.length; k++) if (dist(o.base[k]!, from) < dist(o.base[j]!, from)) j = k;
  const d = direction(o.now, i, o.closed, 2), n = o.normal[j]!, b = nearestOn(o, j, from, o.base).q;
  return ((p[0] - q[0]) * -d[1] + (p[1] - q[1]) * d[0]) * ((from[0] - b[0]) * n[0] + (from[1] - b[1]) * n[1]) < 0;
}

/** The place on a line nearest to a point: how far, where, after which of its points and how far on to the next. */
function nearest(o: Stroke, q: Vec2): { d: number; q: Vec2; i: number; t: number } {
  let best = { d: Infinity, q, i: 0, t: 0 };
  for (let i = 0; i < o.p.length - (o.closed ? 0 : 1); i++) {
    const a = o.p[i]!, b = o.p[(i + 1) % o.p.length]!, x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * x + (q[1] - a[1]) * y) / (x * x + y * y || 1))), c: Vec2 = [a[0] + x * t, a[1] + y * t], d = dist(q, c);
    if (d < best.d) best = { d, q: c, i, t };
  }
  return best;
}

/** How thick the pen is: a little more than the least that prints. */
const penFor = (least: number) => least + contourDefaults.thickenCentreLineMarginMm;

/** The lines as thick as the pen, where they are now: quickly made, and its outer edge is most often that of the finished lines already. */
export const inkAtLeast = (d: Drawing, least: number): Region[] => drawnFrom({ ...d, strokes: d.strokes.map((s) => ({ ...s, half: s.half.map((h) => Math.max(h, penFor(least) / 2)) })) });

/** `a`: the picture, `all`: the lines it was drawn from. Null when it has no thin lines to draw with a pen, or when that did not work out. `tried`: every attempt, for the tests. */
export function penned(a: Region[], all: Drawing, fair: FairOptions, least: number, gap: number, tried: Tried[] = []): Penned | null {
  // Specks have been left out of the picture since, and a hair on another line, shorter than the pen is wide, would be a knob on it.
  const long = (s: Stroke) => s.p.reduce((l, q, i) => l + (i ? dist(q, s.p[i - 1]!) : 0), 0);
  const hair = (s: Stroke) => !s.closed && (s.free[0] || s.free[1]) && long(s) < least && all.strokes.some((t) => t !== s && long(t) > 2 * long(s) && [s.p[0]!, s.p[s.p.length - 1]!].some((q) => nearest(t, q).d < 1.5 * fair.grainMm + Math.max(...t.half) + s.usual / 2));
  const d: Drawing = { strokes: all.strokes.filter((s) => s.p.some((q) => a.some((g) => within(g, q))) && !hair(s)), areas: all.areas.filter((x) => touching([x], a, 1e-6).length > 0) };
  if (!d.strokes.length) return null;
  const wide = penFor(least);
  let short = 0, stuck = false;
  // With too little room small crosses grow less, or not at all, and then what is inside a ring gets a little smaller first. Then every thin line gives way by the
  // same, down to the least that prints, and in the end rings with something in them get smaller, all alike.
  for (const [w, arms, tight] of [[wide, ARMS, 0], [wide, 0.8 * ARMS, 0], [wide, 0, 0], [wide, 0, 1], [least, 0, 1], [least, 0, 0.92], [least, 0, 0.86]] as const) {
    // Far too little room: smaller crosses do not make up for that, and beyond a point nothing does.
    if (short > 1) return null;
    if (w === wide && (short > 0.6 || short > HOPE && arms || (short > 0.3 || stuck) && !tight)) continue;
    const r = drawn(a, d, fair, w, gap, arms * w, tight, tried);
    tried[tried.length - 1]!.result ??= r;
    short = r.miss;
    stuck = !r.regions && short <= MISS;
    if (r.regions && short <= MISS) return { regions: r.regions, moved: r.moved };
  }
  return null;
}

/** A line may leave its own course by this much (mm) to part from another one sooner, and does so at this angle. */
const ASIDE = 0.4, PART = Math.PI / 3;
/** Where a line comes out from behind a shape there is room from this share of its length on, its far end moved by this much (mm) at most. */
const OPENS = 0.4, SLIDE = 1.2;

/**
 * Two lines that part at a narrow angle would be one long blot up to where there is room between them. They run as
 * one line instead; then the inner one leaves the other at a clear angle, as soon as there is room, and goes on along
 * its own course. The outer edge of the drawing never does that.
 */
function fork(strokes: Stroke[], shape: readonly number[], fixed: (s: Stroke, i: number) => boolean, gap: number): void {
  // A line that comes back to where it began is a shape in front of the others: it keeps its course, and what comes out from behind it gives way.
  const front = strokes.map((s) => !s.closed && s.p.length > 8 && dist(s.p[0]!, s.p.at(-1)!) < s.usual);
  strokes.forEach((s, i) => {
    for (const first of [true, false]) {
      if (s.closed || s.free[first ? 0 : 1]) continue;
      const r = railOf(first ? s.p : [...s.p].reverse(), first ? s.half : [...s.half].reverse(), false), end = r.base[0]!;
      for (const [k, o] of strokes.entries()) {
        if (k === i || shape[k] !== shape[i] || nearest(o, end).d > r.half[0]! || front[i] && !front[k]) continue;
        const behind = front[k] && !front[i];
        const need = r.half[0]! + Math.max(...o.half) + gap + 0.02, long = WEDGE * need;
        if (behind) {
          // It stays as straight as it is and turns a little about the place where it comes out: its far end slides along the line it ends on.
          const e = r.base.at(-1)!, c = nearest(o, e), by = Math.min(need / OPENS - c.d, SLIDE), t: Vec2 = [e[0] + ((e[0] - c.q[0]) / (c.d || 1)) * by, e[1] + ((e[1] - c.q[1]) / (c.d || 1)) * by];
          if (by <= 0 || c.d < 0.5 * need || r.arc.at(-1)! > 4 * long) break;
          const on = strokes.filter((x, n) => n !== i && n !== k && shape[n] === shape[i] && nearest(x, e).d < r.half.at(-1)!).map((x) => nearest(x, t)).sort((x, y) => x.d - y.d)[0], to = s.free[first ? 1 : 0] || !on ? t : on.q, all = r.arc.at(-1)! || 1;
          const p = r.base.map((q, n): Vec2 => { const z = r.arc[n]! / all; return [q[0] + (to[0] - e[0]) * z, q[1] + (to[1] - e[1]) * z]; });
          s.p = first ? p : [...p].reverse();
          s.half = first ? [...r.half] : [...r.half].reverse();
          s.sharp = [];
          break;
        }
        // Where there is room on its own course, and where there is when it steps aside.
        const at = r.base.map((q, m) => (r.arc[m]! < long ? nearest(o, q) : null)), wide = at.findIndex((x) => !!x && x.d >= need), m = at.findIndex((x) => !!x && x.d >= need - ASIDE);
        if (wide < 0 || r.arc[wide]! < 1.6 * need || m < 1 || fixed(s, first ? Math.min(s.p.length - 2, 2) : Math.max(1, s.p.length - 3)) && fixed({ ...s, p: r.base, half: r.half }, m)) continue;
        const c = at[m]!, back = need / Math.tan(PART), a = o.p[c.i]!, b = o.p[(c.i + 1) % o.p.length]!, l = dist(a, b) || 1, u: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        // The other line, from there back towards where the two met.
        const way = (end[0] - c.q[0]) * u[0] + (end[1] - c.q[1]) * u[1] > 0 ? 1 : -1;
        let q = c.q, left = back, j = c.i;
        for (; ;) { const v = way > 0 ? o.p[j + 1] : o.p[j]; if (!v) break; const z = dist(q, v); if (z >= left) { q = [q[0] + ((v[0] - q[0]) * left) / z, q[1] + ((v[1] - q[1]) * left) / z]; break; } left -= z; q = v; j += way; if (dist(q, end) < 1e-6) break; }
        // Its own course, moved aside where it is too near, and back to it little by little.
        const aside = r.base.map((p, n): Vec2 => { const x = at[n]; if (!x || n < m) return p; const by = Math.max(need - x.d, (need - c.d) * (1 - smooth((r.arc[n]! - r.arc[m]!) / (long - r.arc[m]!)))); return by > 0 ? [p[0] + ((p[0] - x.q[0]) * by) / x.d, p[1] + ((p[1] - x.q[1]) * by) / x.d] : p; });
        const on = aside.findIndex((_, n) => n > m && r.arc[n]! - r.arc[m]! >= 0.7 * back);
        if (on < 0) continue;
        const g = aside[m]!, h = aside[on]!, turn = Array.from({ length: 7 }, (_, n): Vec2 => { const t = n / 7; return [(1 - t) ** 2 * q[0] + 2 * t * (1 - t) * g[0] + t * t * h[0], (1 - t) ** 2 * q[1] + 2 * t * (1 - t) * g[1] + t * t * h[1]]; });
        const p = [...turn, ...aside.slice(on)], half = [...turn.map(() => r.half[on]!), ...r.half.slice(on)];
        s.p = first ? p : [...p].reverse();
        s.half = first ? half : [...half].reverse();
        // Corners further on keep their place.
        s.sharp = [];
        break;
      }
    }
  });
}

interface Drawn { regions: Region[] | null; moved: number[]; miss: number }
/** What an attempt began with, and what came of it. */
export interface Tried { pen: number; from: Vec2[][]; result?: Drawn }

function drawn(a: Region[], d: Drawing, fair: FairOptions, pen: number, gap: number, arm: number, tight: number, tried: Tried[]): Drawn {
  const grain = fair.grainMm, small = 5 * (pen + gap);
  const outline = new EdgeIndex(union(a.map((g) => ({ outer: g.outer, holes: [] })), []).map((g) => g.outer), 0.5);
  // Which shape each line belongs to, and which small shapes move as one: those inside a ring go with it.
  const boxes = a.map((g) => { const b = bounds([g])!; return { c: [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2] as Vec2, size: Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) }; });
  const partOf = a.map((_, i) => (boxes[i]!.size <= small ? i : -1));
  for (let i = 0; i < a.length; i++) if (partOf[i]! >= 0) {
    const round = a.map((_, j) => j).filter((j) => boxes[j]!.size > boxes[i]!.size && partOf[j]! >= 0 && a[j]!.holes.some((h) => pointInRing(boxes[i]!.c, h))).sort((p, q) => boxes[q]!.size - boxes[p]!.size)[0];
    if (round !== undefined) partOf[i] = round;
  }
  const shapeAt = (p: Vec2) => { const i = a.findIndex((g) => within(g, p)); if (i >= 0) return i; let k = 0, far = Infinity; a.forEach((g, j) => { for (const r of [g.outer, ...g.holes]) for (const q of r) { const x = dist(p, q); if (x < far) { far = x; k = j; } } }); return k; };
  const strokes = d.strokes.map((s) => ({ ...s, half: s.half.map((h) => Math.max(h, pen / 2)) }));
  const shape = d.strokes.map((s) => shapeAt(s.p[s.p.length >> 1]!)), areaShape = d.areas.map((g) => shapeAt(g.outer[0]!));
  // A cross that is hardly longer than the pen is wide would be a blot: its arms grow until they can be told apart.
  a.forEach((_, g) => {
    const arms = strokes.filter((s, i) => shape[i] === g), long = Math.min(...arms.map((s) => dist(s.p[0]!, s.p[s.p.length - 1]!)));
    if (partOf[g]! < 0 || arms.length < 2 || areaShape.includes(g) || arms.some((s) => s.closed || !s.free[0] || !s.free[1]) || long >= arm || long < 0.5 * pen) return;
    const k = arm / long, c = boxes[g]!.c;
    for (const s of arms) s.p = s.p.map((q): Vec2 => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]);
  });
  if (tight) strokes.forEach((s, i) => {
    // Short lines keep at least the length that shows what they are.
    const g = shape[i]!, part = partOf[g]!, ring = part >= 0 && s.closed && a[g]!.holes.length === 1, c = boxes[g]!.c;
    if (!ring) return;
    const floor = (tight < 1 ? 0.5 : 0.75) * pen, inside = strokes.filter((_, k) => k !== i && partOf[shape[k]!] === part && shape[k] !== g), reach = Math.max(0, ...inside.flatMap((x) => x.p.map((q) => dist(q, c)))), h = Math.max(...s.half);
    if (inside.length && tight < 1) s.p = s.p.map((q): Vec2 => [c[0] + (q[0] - c[0]) * tight, c[1] + (q[1] - c[1]) * tight]);
    const room = Math.min(...s.p.map((q) => dist(q, c))) - 2 * h - gap - 0.02, k = Math.min(1, Math.max(room, floor) / (reach || 1));
    for (const x of inside) x.p = x.p.map((q): Vec2 => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]);
  });
  // Without crosses or rings to change, this attempt begins as an earlier one did, and would end like it.
  const from = strokes.map((s) => s.p), same = (p: Vec2[], o: Vec2[]) => p === o || p.length === o.length && p.every((q, k) => q[0] === o[k]![0] && q[1] === o[k]![1]);
  const again = tried.find((x) => x.pen === pen && x.from.every((p, i) => same(p, from[i]!)));
  tried.push(again ?? { pen, from });
  if (again) return again.result!;
  // A ring grows round its own middle until what is inside it fits, and rings of one kind alike.
  const grows = new Map<number, number>(), before = strokes.map((s) => s.p), radius = (s: Stroke, c: Vec2) => Math.min(...s.p.map((q) => dist(q, c)));
  strokes.forEach((s, i) => {
    const g = shape[i]!, part = partOf[g]!;
    if (!s.closed || part < 0 || a[g]!.holes.length !== 1) return;
    const c = boxes[g]!.c, r = radius(s, c), h = Math.max(...s.half);
    let need = gap / 2 + 0.02 + h;
    strokes.forEach((x, k) => { if (k !== i && partOf[shape[k]!] === part && shape[k] !== g && x.p.every((q) => dist(q, c) < r)) x.p.forEach((q, m) => { need = Math.max(need, dist(q, c) + x.half[m]! + gap + 0.02 + h); }); });
    d.areas.forEach((x, k) => { if (partOf[areaShape[k]!] === part && areaShape[k] !== g && x.outer.every((q) => dist(q, c) < r)) for (const q of x.outer) need = Math.max(need, dist(q, c) + gap + 0.02 + h); });
    grows.set(i, Math.max(r, need));
  });
  const was = new Map([...grows.keys()].map((i) => [i, radius(strokes[i]!, boxes[shape[i]!]!.c)]));
  for (const [i, r] of grows) {
    const like = [...grows].filter(([k]) => Math.abs(was.get(k)! - was.get(i)!) < contourDefaults.redraw.roundGrains * grain), to = Math.max(...like.map(([, x]) => x)), k = to / was.get(i)!, c = boxes[shape[i]!]!.c;
    if (to > r - 1e-9 && k > 1 + 1e-6) strokes[i]!.p = strokes[i]!.p.map((q): Vec2 => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]);
  }

  fork(strokes, shape, (s, i) => (outline.nearest(s.p[i]!)?.d ?? Infinity) < 1.3 * s.usual + grain, gap);
  strokes.forEach((s, i) => { const was = before[i]!; if (s.p.length !== was.length) before[i] = s.p.map((q) => was.reduce((m, x, k) => { const y = was[k + 1] ?? x, l = dist(x, y), t = l ? Math.max(0, Math.min(1, ((q[0] - x[0]) * (y[0] - x[0]) + (q[1] - x[1]) * (y[1] - x[1])) / (l * l))) : 0, z: Vec2 = [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t]; return dist(z, q) < dist(m, q) ? z : m; }, was[0]!)); });

  const at: number[][] = [];
  const rail = (p: Vec2[], half: readonly number[], closed: boolean, shape: number, more: Partial<Rail>): Rail => {
    const { at: k, ...r } = railOf(p, half, closed), part = partOf[shape]!, n = r.base.length;
    at.push(k);
    return { ...r, part, shape, slow: new Array<number>(n).fill(1), runs: part < 0 && more.stroke ? straightRuns(r) : [], free: new Array<number>(n).fill(part >= 0 ? 1 : 0), want: [new Float64Array(n), new Float64Array(n)], now: r.base, hold: [], x: Float64Array.from(r.base, (q) => q[0]), y: Float64Array.from(r.base, (q) => q[1]), ...more };
  };
  const rails: Rail[] = [
    ...strokes.map((s, i) => rail(s.p, s.half, s.closed, shape[i]!, { stroke: s })),
    ...d.areas.flatMap((g, i) => [g.outer, ...g.holes].map((r) => rail(r, r.map(() => 0), true, areaShape[i]!, { area: i }))),
  ];
  // Thickness in the picture, for what met there. The outer edge stays, and a line that runs into it bends no nearer than a little way off.
  const old = rails.map((r, i) => (r.stroke ? r.half.map((h) => Math.min(h, Math.max(...d.strokes[i]!.half))) : r.half));
  rails.forEach((r, i) => {
    if (r.part >= 0 || !r.stroke) return;
    const fixed = r.base.map((q, k) => (outline.nearest(q)?.d ?? Infinity) < 1.3 * old[i]![k]! + grain), away = new Array<number>(fixed.length).fill(Infinity), n = fixed.length;
    for (const way of [1, -1]) { let s = Infinity; for (let m = 0; m < 2 * n; m++) { const k = way > 0 ? m % n : n - 1 - (m % n); if (m && m % n === 0 && !r.closed) s = Infinity; s = fixed[k] ? 0 : s + r.length / n; away[k] = Math.min(away[k]!, s); } }
    r.free = away.map((s) => LONG * smooth(s / (2 * BEND)));
  });

  const CELL = 1, grid = (list: readonly Rail[]) => {
    const m = new Map<number, number[]>();
    list.forEach((r, i) => { for (let k = 0; k < r.x.length; k++) { const key = Math.floor(r.x[k]! / CELL) * 65536 + Math.floor(r.y[k]! / CELL), c = m.get(key); if (c) c.push(i, k); else m.set(key, [i, k]); } });
    return m;
  };
  /** The lines near a point, in the order they were found, and the nearest point of each: `around` fills them in anew. */
  const seen: number[] = [], seenAt = new Int32Array(rails.length), seenBy = new Float64Array(rails.length).fill(Infinity);
  /** The nearest point of every other line within `far` of a point. */
  const around = (m: Map<number, number[]>, px: number, py: number, far: number): readonly number[] => {
    for (const j of seen) seenBy[j] = Infinity;
    seen.length = 0;
    const k = Math.ceil(far / CELL), x = Math.floor(px / CELL), y = Math.floor(py / CELL), most = far * far;
    for (let i = x - k; i <= x + k; i++) for (let j = y - k; j <= y + k; j++) {
      // Nothing in a cell that is farther off than that as a whole.
      const u = Math.max(0, i * CELL - px, px - (i + 1) * CELL), v = Math.max(0, j * CELL - py, py - (j + 1) * CELL);
      if (u * u + v * v > most) continue;
      const c = m.get(i * 65536 + j);
      if (c) for (let q = 0; q < c.length; q += 2) {
        const on = c[q]!, at = c[q + 1]!, dx = rails[on]!.x[at]! - px, dy = rails[on]!.y[at]! - py, s = dx * dx + dy * dy, had = seenBy[on]!;
        if (s < most && s < had) { if (had === Infinity) seen.push(on); seenBy[on] = s; seenAt[on] = at; }
      }
    }
    return seen;
  };
  const along = (r: Rail, i: number, k: number) => { const s = Math.abs(r.arc[i]! - r.arc[k]!); return r.closed ? Math.min(s, r.length - s) : s; };
  // Where lines meet in the picture; along them from there they may be near to each other.
  const start = grid(rails), widest = Math.max(...rails.map((r) => r.half.reduce((x, h) => Math.max(x, h), 0))), meet = new Map<number, number[]>(), N = rails.length;
  rails.forEach((r, i) => r.base.forEach((p, k) => {
    for (const j of around(start, p[0], p[1], 2 * widest + EVERY + 2 * grain)) if (j !== i && r.shape === rails[j]!.shape && r.part < 0) {
      const m = seenAt[j]!, x = nearestOn(rails[j]!, m, p);
      if (x.d <= old[i]![k]! + old[j]![x.i]! + 1.5 * grain) { const key = i * N + j, list = meet.get(key); if (list) list.push(k); else meet.set(key, [k]); }
      const e = r.stroke && !r.closed && (k === 0 || k === r.base.length - 1);
      if (e && x.d <= old[i]![k]! + old[j]![x.i]! + 1.5 * grain) {
        const o = rails[j]!, end = !o.closed && ((x.i === 0 && x.t < 1e-6) || x.i + x.t >= o.base.length - 1 - 1e-6);
        if (!end || j < i) r.hold.push({ first: k === 0, to: j, i: x.i, t: x.t, from: [p[0] - x.q[0], p[1] - x.q[1]], end });
        const u = direction(r.base, k, false, 4), v = direction(o.base, x.i, o.closed, 2), reach = 2 * JOINT * (r.half[k]! + o.half[x.i]! + gap);
        if (Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.8) {
          // It starts on the middle of that line, so that its round end does not stick out.
          const h = r.hold[r.hold.length - 1];
          if (h && h.to === j && !end) h.from = [0, 0];
          r.slow = r.slow.map((w, m) => Math.min(w, smooth(along(r, m, k) / reach)));
        }
      }
    }
  }));
  const near = new Map([...meet].map(([key, list]) => { const r = rails[Math.floor(key / N)]!; return [key, r.base.map((_, k) => list.reduce((m, x) => Math.min(m, along(r, k, x)), Infinity))]; }));

  // Two lines that part at a narrow angle: up to where they are far enough apart they close up, and do not push each other.
  const shutNow = (was?: Map<number, number[]>) => new Map([...meet].map(([key, list]) => {
    // Lines that run beside each other without parting are no narrow angle.
    const before = was?.get(key);
    if (before && !before.some((x) => x < Infinity)) return [key, before];
    const r = rails[Math.floor(key / N)]!, o = rails[key % N]!, n = r.now.length, on: number[] = [];
    const apart = (k: number) => { const p = r.now[k]!; let m = 0, d = Infinity; o.now.forEach((q, j) => { const x = dist2(q, p); if (x < d) { d = x; m = j; } }); return nearestOn(o, m, p).d - r.half[k]! - o.half[m]! - gap; };
    const met = new Set(list);
    for (const k of met) for (const way of [1, -1]) {
      const run: number[] = [];
      for (let m = k, s = 0; s < WEDGE * (2 * r.half[k]! + gap); ) {
        if (!met.has(m) && apart(m) >= -0.005) { on.push(...run); break; }
        run.push(m);
        const next = r.closed ? (m + way + n) % n : m + way;
        // The next place where they meet looks after what comes behind it.
        if (next < 0 || next >= n || met.has(next)) break;
        s += dist(r.now[m]!, r.now[next]!); m = next;
        if (before && s >= WEDGE * (2 * r.half[k]! + gap)) on.push(...run);
      }
    }
    return [key, r.now.map((_, k) => on.reduce((m, x) => Math.min(m, along(r, k, x)), Infinity))];
  }));
  let shut = shutNow();

  const parts = new Map<number, { t: Vec2; rails: number[] }>();
  rails.forEach((r, i) => { if (r.part >= 0) { const p = parts.get(r.part); if (p) p.rails.push(i); else parts.set(r.part, { t: [0, 0], rails: [i] }); } });
  // How much each point goes along with an end that moves, up to where it no longer does.
  const pulled = rails.map((r) => r.part >= 0 ? [] : r.hold.map((h) => {
    const reach = Math.min(4, r.length), f = Float64Array.from(r.arc, (s) => 1 - smooth((h.first ? s : r.length - s) / reach));
    let from = 0, to = f.length;
    while (from < to && !f[from]) from++;
    while (to > from && !f[to - 1]) to--;
    return { h, f, from, to };
  }));
  /** Ends go with the line they hold on to. */
  const settle = () => {
    for (let pass = 0; pass < 2; pass++) for (let n = 0; n < rails.length; n++) for (const { h, f, from, to } of pulled[n]!) {
      const r = rails[n]!, o = rails[h.to]!, u = o.now[h.i]!, v = o.now[(h.i + 1) % o.now.length] ?? u, e = h.first ? 0 : r.now.length - 1, w = direction(o.now, h.i, o.closed, 1);
      let x = u[0] + (v[0] - u[0]) * h.t + h.from[0] - r.now[e]![0], y = u[1] + (v[1] - u[1]) * h.t + h.from[1] - r.now[e]![1];
      // Along the line it ends on it may slide.
      if (!h.end) { const s = x * -w[1] + y * w[0]; x = -w[1] * s; y = w[0] * s; }
      if (Math.abs(x) + Math.abs(y) < 1e-6) continue;
      for (let i = from; i < to; i++) { const q = r.now[i]!, g = f[i]!; if (g) r.now[i] = [q[0] + x * g, q[1] + y * g]; }
    }
  };
  const straight = rails.map((r) => straightener(r)), gives = rails.map((r) => Float64Array.from(r.free, (f) => f / LONG));
  /** Where everything is now: what was asked for, as smooth bends, and ends that go with what they hold on to. */
  const place = () => {
    for (const { t, rails: list } of parts.values()) for (const i of list) rails[i]!.now = rails[i]!.base.map((q) => [q[0] + t[0], q[1] + t[1]]);
    for (let n = 0; n < rails.length; n++) {
      const r = rails[n]!;
      if (r.part >= 0 || !r.stroke) continue;
      const L = bend(r.want[0], r), R = bend(r.want[1], r), give = gives[n]!, asked = new Float64Array(L.length);
      for (let i = 0; i < asked.length; i++) asked[i] = (L[i]! - R[i]!) * give[i]! * r.slow[i]!;
      const by = straight[n]!(asked);
      r.now = r.base.map((q, i) => { const n = r.normal[i]!; return [q[0] + n[0] * by[i]!, q[1] + n[1] * by[i]!]; });
    }
    settle();
    for (const r of rails) for (let i = 0; i < r.x.length; i++) { const q = r.now[i]!; r.x[i] = q[0]; r.y[i] = q[1]; }
  };
  // Who is near whom, looked up anew now and then; in between the nearest place is followed along the line.
  const LOOK = 15, SPARE = 0.6, beside: { k: number; j: number; q: number; from: number; shut: number }[][] = rails.map(() => []);
  const thinnest = rails.map((r) => r.half.reduce((x, h) => Math.min(x, h), Infinity));
  let miss = 0, least = Infinity, since = 0, loose = true;
  /** Room is made step by step; false when there is far too little. `rounds` at most. */
  const makeRoom = (rounds: number): boolean => { for (let round = 0; round <= rounds; round++) {
    place();
    miss = 0;
    // A straight line that has to lean over closes more of the narrow angle.
    if (loose && round >= 60 && round % LOOK === 0) shut = shutNow(shut);
    if (round % LOOK === 0) {
      const m = grid(rails);
      rails.forEach((r, i) => {
        beside[i] = [];
        if (!r.stroke && r.part < 0) return;
        r.now.forEach((p, k) => { for (const j of around(m, p[0], p[1], r.half[k]! + widest + gap + EVERY + SPARE)) if (j !== i && !(r.part >= 0 && r.part === rails[j]!.part) && (r.free[k]! > 0 || rails[j]!.free[seenAt[j]!]! > 0)) {
            // How far it is along the line to where the two meet, and to where they part (-1: they never meet).
            const key = i * N + j, from = near.get(key)?.[k] ?? -1;
            const part = from < 0 ? 0 : shut.get(key)![k]!;
            // So near to where they meet that no room is asked for, however they move: `share` below would be 0.
            if (from >= 0 && (part === 0 || from <= JOINT * (r.half[k]! + thinnest[j]! + gap + 0.01))) continue;
            beside[i]!.push({ k, j, q: seenAt[j]!, from, shut: part });
          } });
      });
    }
    const last = round === rounds, push = new Map<number, [number, number, number, number]>();
    rails.forEach((r, i) => {
      if (!r.stroke && r.part < 0) return;
      const best = [new Float64Array(r.now.length), new Float64Array(r.now.length)] as const, pull = new Map<number, Vec2>();
      for (const c of beside[i]!) {
        const { k, j } = c, o = rails[j]!, X = o.x, Y = o.y, n = X.length, px = r.x[k]!, py = r.y[k]!;
        let q = c.q;
        const ax = X[q]! - px, ay = Y[q]! - py;
        for (let d = ax * ax + ay * ay, on = true; on; ) {
          on = false;
          for (let way = -1; way < 2; way += 2) { let e = q + way; if (e < 0 || e >= n) { if (!o.closed) continue; e = e < 0 ? n - 1 : 0; } const dx = X[e]! - px, dy = Y[e]! - py, f = dx * dx + dy * dy; if (f < d) { d = f; q = e; on = true; break; } }
        }
        c.q = q;
        if (clear(r, k, o, q, gap)) continue;
        const p = r.now[k]!;
        const x = nearestOn(o, q, p), need = r.half[k]! + o.half[x.i]! + gap + 0.01, share = c.from < 0 ? 1 : Math.min(smooth(c.from / (JOINT * need) - 1), smooth(c.shut / (0.6 * need)));
        // Once across, it is on the wrong side: it has to come back all the way.
        const p0 = r.base[k]!, q0 = o.base[x.i]!, over = (p[0] - x.q[0]) * (p0[0] - q0[0]) + (p[1] - x.q[1]) * (p0[1] - q0[1]) < 0 && across(o, x.i, p, x.q, p0) ? -1 : 1;
        const short = (need - over * x.d) * share, mine = r.free[k]!, other = o.free[x.i]!;
        if (short <= 0 || mine + other === 0) { if (short > 0 && share === 1) miss = Math.max(miss, short); continue; }
        if (share === 1) miss = Math.max(miss, short);
        const by = (0.7 * short * mine) / (mine + other), l = (x.d || 1) * over, u: Vec2 = [(p[0] - x.q[0]) / l, (p[1] - x.q[1]) / l];
        if (r.part >= 0) { const w = pull.get(j); if (!w || by > Math.hypot(...w)) pull.set(j, [u[0] * by, u[1] * by]); }
        else { const s = u[0] * r.normal[k]![0] + u[1] * r.normal[k]![1], side = s > 0 ? 0 : 1; best[side][k] = Math.max(best[side][k]!, by * Math.abs(s)); }
      }
      if (r.part >= 0) for (const v of pull.values()) { const b = push.get(r.part) ?? [0, 0, 0, 0]; push.set(r.part, [Math.max(b[0], v[0]), Math.min(b[1], v[0]), Math.max(b[2], v[1]), Math.min(b[3], v[1])]); }
      else if (!last) for (const side of [0, 1] as const) for (let k = 0; k < r.now.length; k++) r.want[side][k] = r.want[side][k]! * (loose ? 0.995 : 1) + best[side][k]!;
    });
    if (miss < 0.98 * least) { least = miss; since = round; }
    if (last || miss < NEAR) break;
    // What was asked for early on and is no longer needed fades away; towards the end nothing does.
    if (round - since > 60 || round > 0.6 * rounds) { if (!loose && round - since > 60) break; if (loose && least > HOPE) return false; if (loose) { loose = false; since = round; least = miss; } }
    for (const [part, b] of push) { const t = parts.get(part)!.t, back = loose ? HOME : 1; t[0] = t[0] * back + b[0] + b[1]; t[1] = t[1] * back + b[2] + b[3]; }
  } return true; };
  if (!makeRoom(ROUNDS)) return { regions: null, moved: [], miss: least };

  // A line that made room bends a little where that began. Drawn straight again, it makes the little room that this took once more, and so the bend is spread out.
  if (miss <= MISS) {
    const was = rails.map((r) => ({ r, now: r.now, base: r.base, want: r.want, normal: r.normal })), at0 = [...parts.values()].map((p) => ({ p, t: [...p.t] as Vec2 })), had = miss;
    for (const r of rails) {
      if (!r.stroke || r.part >= 0) continue;
      let now = r.now;
      if (!r.closed && !r.stroke.sharp.length && r.length >= BEND && now.some((q, k) => dist(q, r.base[k]!) > CALM)) {
        const calm: Stroke = { ...r.stroke, p: steadied(now, false, CALM, { ...fair, waveMm: contourDefaults.redraw.waveGrains * grain }) };
        now = now.map((q, k): Vec2 => { const x = k && k < now.length - 1 ? nearest(calm, q) : null; return x && x.d < 2 * CALM ? x.q : q; });
      }
      r.base = now;
      r.normal = now.map((_, k) => { const u = direction(now, k, r.closed, 2); return [-u[1], u[0]]; });
      r.want = [new Float64Array(now.length), new Float64Array(now.length)];
    }
    loose = false; least = Infinity; since = 0;
    makeRoom(CALMING);
    if (miss > Math.max(had, MISS)) { for (const { r, now, base, want, normal } of was) Object.assign(r, { now, base, want, normal }); for (const { p, t } of at0) p.t = t; miss = had; }
  }

  // Drawn from where everything is now. Points put in only for the way there go again where they lie on a straight line.
  const moved: number[] = [];
  rails.forEach((r, i) => { if (r.stroke) at[i]!.forEach((k, m) => { const x = dist(r.now[k]!, before[i]![m]!); if (x > 1e-3) moved.push(x); }); });
  // Too little room: nobody asks for the drawing.
  if (miss > MISS) return { regions: null, moved, miss };
  const lines = rails.flatMap((r, i) => {
    if (!r.stroke) return [];
    const drawnPoints = new Set(at[i]), n = r.now.length, keep = r.now.map((q, k) => {
      if (drawnPoints.has(k)) return true;
      const u = r.now[(k + n - 1) % n]!, v = r.now[(k + 1) % n]!;
      return Math.abs((v[0] - u[0]) * (q[1] - u[1]) - (v[1] - u[1]) * (q[0] - u[0])) > 1e-4 * dist(u, v);
    });
    const index = new Map<number, number>(), p: Vec2[] = [], half: number[] = [];
    keep.forEach((x, k) => { if (x) { index.set(k, p.length); p.push(r.now[k]!); half.push(r.half[k]!); } });
    return strokeArea({ ...r.stroke, p, half, sharp: r.stroke.sharp.map((k) => index.get(at[i]![k]!)!) });
  });
  const areas = d.areas.map((g, i): Region => { const t = parts.get(partOf[areaShape[i]!]!)?.t; return t ? { outer: g.outer.map((q): Vec2 => [q[0] + t[0], q[1] + t[1]]), holes: g.holes.map((h) => h.map((q): Vec2 => [q[0] + t[0], q[1] + t[1]])) } : g; });
  let ink = union(lines.length ? ringsToRegions(lines, FillRule.NonZero) : [], areas);
  // Where two lines run into each other the space between them ends as wide as the least gap, and round.
  const wedges = narrowGaps(ink, gap, 0.005).filter((x) => touching(ink, offset([x], 0.004, 0.002), 1e-9).length === 1);
  if (wedges.length) {
    const next = union(ink, offset(wedges, 0.002, 0.002));
    if (next.length === ink.length && countHoles(next) === countHoles(ink)) ink = next;
    else for (const x of wedges) { const one = union(ink, offset([x], 0.002, 0.002)); if (one.length === ink.length && countHoles(one) === countHoles(ink)) ink = one; }
  }
  // A slit between two lines that nearly run into each other shows nothing.
  const crumb = 0.5 * gap * gap;
  ink = ink.map((g) => ({ outer: g.outer, holes: g.holes.filter((h) => Math.abs(ringArea(h)) > crumb) }));
  // The same shapes with the same holes, but for one that is smaller than the least gap can show.
  const tiny = a.reduce((n, g) => n + g.holes.filter((h) => Math.abs(ringArea(h)) < 2 * gap * gap).length, 0), holes = countHoles(a) - countHoles(ink);
  return ink.length === a.length && holes >= 0 && holes <= tiny ? { regions: ink, moved, miss } : { regions: null, moved, miss };
}

