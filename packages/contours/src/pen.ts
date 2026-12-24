/**
 * The lines of a picture at the thickness that prints (W-64).
 *
 * Making thin lines wider step by step stops wherever a neighbour is near, so one and the same line comes
 * out thick here and thin there. Here every line is drawn with one pen all along, never thinner than what
 * prints, and where two come too near to each other they make room: a ring round something grows, small parts
 * move first and as a whole, long lines bend out of the way in a smooth curve. The outer edge of the drawing
 * stays. Only where that is not enough all thin lines give way alike (`gaveWay`).
 */
import { contourDefaults } from '@charm-studio/defaults';
import { bounds, countHoles, FillRule, offset, ringsToRegions, touching, union } from './clip';
import { narrowGaps } from './analysis';
import { EdgeIndex, type FairOptions } from './fair';
import { direction } from './middle';
import { drawingOf, strokeArea, type Stroke } from './redraw';
import { pointInRing } from './stamp';
import type { Region, Vec2 } from './types';

export interface Penned {
  regions: Region[];
  /** The thin lines are only this thick, because there was no room for more (mm). */
  gaveWay: number | null;
  /** How far lines moved to make room (mm): every point that moved. */
  moved: number[];
}

/** Distance between the points of a line that is moved, and how far a bend runs on to either side (mm). */
const EVERY = 0.25, BEND = 3.2;
/** Lines that meet may be near to each other this many times the room they need along the way from there. */
const JOINT = 1.1;
/** Rounds of making room; what is still missing afterwards (mm) and does not count. */
const ROUNDS = 600, MISS = 0.03;
/** How readily a long line moves compared with a small part. */
const LONG = 0.12;

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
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
  /** Room each point asked for, to its left and to its right; where it is now. */
  want: [Float64Array, Float64Array];
  now: Vec2[];
  /** What its ends hold on to: a place on another line. */
  hold: { first: boolean; to: number; i: number; t: number; from: Vec2; end: boolean }[];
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
  const n = v.length, k = Math.max(1, Math.round((BEND * n) / Math.max(r.length, 1e-6))), id = (i: number) => (r.closed ? ((i % n) + n) % n : i);
  let out = new Float64Array(n);
  for (let i = 0; i < n; i++) for (let j = i - k; j <= i + k; j++) if (r.closed || (j >= 0 && j < n)) out[i] = Math.max(out[i]!, v[id(j)]!);
  const half = Math.max(1, k >> 1);
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = i - half; j <= i + half; j++) s += out[r.closed ? id(j) : Math.max(0, Math.min(n - 1, j))]!; next[i] = s / (2 * half + 1); }
    out = next;
  }
  return out;
}

/** The nearest place on `r` around its point `j`. */
function nearestOn(r: Rail, j: number, p: Vec2): { q: Vec2; d: number; i: number; t: number } {
  const n = r.now.length;
  let best = { q: r.now[j]!, d: dist(r.now[j]!, p), i: j, t: 0 };
  for (const i of [j - 1, j]) {
    if (!r.closed && (i < 0 || i >= n - 1)) continue;
    const a = r.now[(i + n) % n]!, b = r.now[(i + 1 + n) % n]!, ux = b[0] - a[0], uy = b[1] - a[1], l = ux * ux + uy * uy;
    const t = l > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / l)) : 0, q: Vec2 = [a[0] + ux * t, a[1] + uy * t], d = dist(q, p);
    if (d < best.d) best = { q, d, i: (i + n) % n, t };
  }
  return best;
}

/** `a`: the picture, drawn anew. Null when it has no thin lines to draw with a pen, or when that did not work out. */
export function penned(a: Region[], fair: FairOptions, least: number, gap: number): Penned | null {
  const d = drawingOf(a, fair);
  if (!d || !d.strokes.length) return null;
  const wide = least + contourDefaults.thickenCentreLineMarginMm;
  let best: Penned | null = null;
  // With too little room what is inside a ring gets a little smaller first. Then every thin line gives way by the
  // same: down to the least that prints, then as little below as does it.
  for (const [w, tight] of [[wide, false], [wide, true], [least, true], [0.94 * least, true], [0.88 * least, true], [0.82 * least, true]] as const) {
    const r = drawn(a, d, fair, w, gap, tight);
    if (!r) continue;
    best = { regions: r.regions, moved: r.moved, gaveWay: w < least ? w : null };
    if (!r.crowded) return best;
  }
  return best;
}

function drawn(a: Region[], d: NonNullable<ReturnType<typeof drawingOf>>, fair: FairOptions, pen: number, gap: number, tight: boolean): { regions: Region[]; moved: number[]; crowded: boolean } | null {
  const grain = fair.grainMm, small = 5 * (pen + gap);
  const outline = new EdgeIndex(union(a.map((g) => ({ outer: g.outer, holes: [] })), []).map((g) => g.outer), 0.5);
  // Which shape each line belongs to, and which small shapes move as one: those inside a ring go with it.
  const boxes = a.map((g) => { const b = bounds([g])!; return { c: [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2] as Vec2, size: Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) }; });
  const partOf = a.map((_, i) => (boxes[i]!.size <= small ? i : -1));
  for (let i = 0; i < a.length; i++) if (partOf[i]! >= 0) {
    const round = a.map((_, j) => j).filter((j) => j !== i && partOf[j]! >= 0 && a[j]!.holes.some((h) => pointInRing(boxes[i]!.c, h))).sort((p, q) => boxes[q]!.size - boxes[p]!.size)[0];
    if (round !== undefined) partOf[i] = round;
  }
  const shapeAt = (p: Vec2) => { const i = a.findIndex((g) => within(g, p)); if (i >= 0) return i; let k = 0, far = Infinity; a.forEach((g, j) => { for (const r of [g.outer, ...g.holes]) for (const q of r) { const x = dist(p, q); if (x < far) { far = x; k = j; } } }); return k; };
  const strokes = d.strokes.map((s) => ({ ...s, half: s.half.map((h) => Math.max(h, pen / 2)) }));
  const shape = d.strokes.map((s) => shapeAt(s.p[s.p.length >> 1]!)), areaShape = d.areas.map((g) => shapeAt(g.outer[0]!));
  if (tight) strokes.forEach((s, i) => {
    // Short lines keep at least the length that shows what they are.
    const g = shape[i]!, part = partOf[g]!, ring = part >= 0 && s.closed && a[g]!.holes.length === 1, c = boxes[g]!.c;
    if (!ring) return;
    const inside = strokes.filter((_, k) => k !== i && partOf[shape[k]!] === part && shape[k] !== g), reach = Math.max(0, ...inside.flatMap((x) => x.p.map((q) => dist(q, c)))), h = Math.max(...s.half);
    const room = Math.min(...s.p.map((q) => dist(q, c))) - 2 * h - gap - 0.02, k = Math.min(1, Math.max(room, 0.75 * pen) / (reach || 1));
    for (const x of inside) x.p = x.p.map((q): Vec2 => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]);
  });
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

  const at: number[][] = [];
  const rail = (p: Vec2[], half: readonly number[], closed: boolean, shape: number, more: Partial<Rail>): Rail => {
    const { at: k, ...r } = railOf(p, half, closed), part = partOf[shape]!, n = r.base.length;
    at.push(k);
    return { ...r, part, shape, slow: new Array<number>(n).fill(1), free: new Array<number>(n).fill(part >= 0 ? 1 : 0), want: [new Float64Array(n), new Float64Array(n)], now: r.base, hold: [], ...more };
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
    list.forEach((r, i) => r.now.forEach((p, k) => { const key = Math.floor(p[0] / CELL) * 65536 + Math.floor(p[1] / CELL), c = m.get(key); if (c) c.push(i, k); else m.set(key, [i, k]); }));
    return m;
  };
  /** The nearest point of every other line within `far` of a point. */
  const around = (m: Map<number, number[]>, p: Vec2, far: number): Map<number, [number, number]> => {
    const out = new Map<number, [number, number]>(), k = Math.ceil(far / CELL), x = Math.floor(p[0] / CELL), y = Math.floor(p[1] / CELL);
    for (let i = x - k; i <= x + k; i++) for (let j = y - k; j <= y + k; j++) {
      const c = m.get(i * 65536 + j);
      if (c) for (let q = 0; q < c.length; q += 2) { const s = dist(rails[c[q]!]!.now[c[q + 1]!]!, p); if (s < far && s < (out.get(c[q]!)?.[1] ?? Infinity)) out.set(c[q]!, [c[q + 1]!, s]); }
    }
    return out;
  };
  const along = (r: Rail, i: number, k: number) => { const s = Math.abs(r.arc[i]! - r.arc[k]!); return r.closed ? Math.min(s, r.length - s) : s; };
  // Where lines meet in the picture; along them from there they may be near to each other.
  const start = grid(rails), widest = Math.max(...rails.map((r) => r.half.reduce((x, h) => Math.max(x, h), 0))), meet = new Map<number, number[]>(), N = rails.length;
  rails.forEach((r, i) => r.base.forEach((p, k) => {
    const nodes = around(start, p, 2 * widest + EVERY + 2 * grain);
    for (const [j, [m]] of nodes) if (j !== i && r.shape === rails[j]!.shape && r.part < 0) {
      const x = nearestOn(rails[j]!, m, p);
      if (x.d <= old[i]![k]! + old[j]![x.i]! + 1.5 * grain) { const key = i * N + j, list = meet.get(key); if (list) list.push(k); else meet.set(key, [k]); }
      const e = r.stroke && !r.closed && (k === 0 || k === r.base.length - 1);
      if (e && x.d <= old[i]![k]! + old[j]![x.i]! + 1.5 * grain) {
        const o = rails[j]!, end = !o.closed && ((x.i === 0 && x.t < 1e-6) || x.i + x.t >= o.base.length - 1 - 1e-6);
        if (!end || j < i) r.hold.push({ first: k === 0, to: j, i: x.i, t: x.t, from: [p[0] - x.q[0], p[1] - x.q[1]], end });
        const u = direction(r.base, k, false, 4), v = direction(o.base, x.i, o.closed, 2), reach = 2 * JOINT * (r.half[k]! + o.half[x.i]! + gap);
        if (Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.6) {
          // It starts on the middle of that line, so that its round end does not stick out.
          const h = r.hold[r.hold.length - 1];
          if (h && h.to === j && !end) h.from = [0, 0];
          r.slow = r.slow.map((w, m) => Math.min(w, smooth(along(r, m, k) / reach)));
        }
      }
    }
  }));
  const near = new Map([...meet].map(([key, list]) => { const r = rails[Math.floor(key / N)]!; return [key, r.base.map((_, k) => list.reduce((m, x) => Math.min(m, along(r, k, x)), Infinity))]; }));

  const parts = new Map<number, { t: Vec2; rails: number[] }>();
  rails.forEach((r, i) => { if (r.part >= 0) { const p = parts.get(r.part); if (p) p.rails.push(i); else parts.set(r.part, { t: [0, 0], rails: [i] }); } });
  /** Where everything is now: what was asked for, as smooth bends, and ends that go with what they hold on to. */
  const place = () => {
    for (const { t, rails: list } of parts.values()) for (const i of list) rails[i]!.now = rails[i]!.base.map((q) => [q[0] + t[0], q[1] + t[1]]);
    for (const r of rails) if (r.part < 0 && r.stroke) { const L = bend(r.want[0], r), R = bend(r.want[1], r); r.now = r.base.map((q, i) => { const s = (L[i]! - R[i]!) * (r.free[i]! / LONG) * r.slow[i]!, n = r.normal[i]!; return [q[0] + n[0] * s, q[1] + n[1] * s]; }); }
    for (let pass = 0; pass < 2; pass++) for (const r of rails) for (const h of r.hold) {
      if (r.part >= 0) continue;
      const o = rails[h.to]!, u = o.now[h.i]!, v = o.now[(h.i + 1) % o.now.length] ?? u, e = h.first ? 0 : r.now.length - 1, w = direction(o.now, h.i, o.closed, 1);
      let x = u[0] + (v[0] - u[0]) * h.t + h.from[0] - r.now[e]![0], y = u[1] + (v[1] - u[1]) * h.t + h.from[1] - r.now[e]![1];
      // Along the line it ends on it may slide.
      if (!h.end) { const s = x * -w[1] + y * w[0]; x = -w[1] * s; y = w[0] * s; }
      if (Math.abs(x) + Math.abs(y) < 1e-6) continue;
      const reach = Math.min(4, r.length);
      r.now = r.now.map((q, i) => { const f = 1 - smooth((h.first ? r.arc[i]! : r.length - r.arc[i]!) / reach); return f ? [q[0] + x * f, q[1] + y * f] : q; });
    }
  };
  // Who is near whom, looked up anew now and then; in between the nearest place is followed along the line.
  const LOOK = 15, SPARE = 0.6, beside: { k: number; j: number; q: number }[][] = rails.map(() => []);
  let miss = 0, least = Infinity, since = 0, loose = true;
  for (let round = 0; round <= ROUNDS; round++) {
    place();
    miss = 0;
    if (round % LOOK === 0) {
      const m = grid(rails);
      rails.forEach((r, i) => {
        beside[i] = [];
        if (!r.stroke && r.part < 0) return;
        r.now.forEach((p, k) => { for (const [j, [q]] of around(m, p, r.half[k]! + widest + gap + EVERY + SPARE)) if (j !== i && !(r.part >= 0 && r.part === rails[j]!.part) && (r.free[k]! > 0 || rails[j]!.free[q]! > 0)) beside[i]!.push({ k, j, q }); });
      });
    }
    const last = round === ROUNDS, push = new Map<number, [number, number, number, number]>();
    rails.forEach((r, i) => {
      if (!r.stroke && r.part < 0) return;
      const best = [new Float64Array(r.now.length), new Float64Array(r.now.length)] as const, pull = new Map<number, Vec2>();
      for (const c of beside[i]!) {
        const { k, j } = c, p = r.now[k]!, o = rails[j]!, n = o.now.length;
        for (let d = dist(o.now[c.q]!, p), on = true; on; ) { on = false; for (const e of [c.q - 1, c.q + 1]) { const x = o.closed ? (e + n) % n : e, y = o.now[x]; if (y && dist(y, p) < d) { d = dist(y, p); c.q = x; on = true; break; } } }
        const q = c.q;
        const x = nearestOn(o, q, p), need = r.half[k]! + o.half[x.i]! + gap + 0.01, from = near.get(i * N + j)?.[k], share = from === undefined ? 1 : smooth(from / (JOINT * need) - 1);
        // Once across, it is on the wrong side: it has to come back all the way.
        const p0 = r.base[k]!, q0 = o.base[x.i]!, over = (p[0] - x.q[0]) * (p0[0] - q0[0]) + (p[1] - x.q[1]) * (p0[1] - q0[1]) < 0 ? -1 : 1;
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
    if (last || miss < 0.004) break;
    // What was asked for early on and is no longer needed fades away; towards the end nothing does.
    if (round - since > 40 || round > 0.6 * ROUNDS) { if (!loose && round - since > 40) break; if (loose) { loose = false; since = round; least = miss; } }
    for (const [part, b] of push) { const t = parts.get(part)!.t; t[0] += b[0] + b[1]; t[1] += b[2] + b[3]; }
  }

  // Drawn from where everything is now. Points put in only for the way there go again where they lie on a straight line.
  const moved: number[] = [];
  rails.forEach((r, i) => { if (r.stroke) at[i]!.forEach((k, m) => { const x = dist(r.now[k]!, before[i]![m]!); if (x > 1e-3) moved.push(x); }); });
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
  return ink.length === a.length && countHoles(ink) === countHoles(a) ? { regions: ink, moved, crowded: miss > MISS } : null;
}

