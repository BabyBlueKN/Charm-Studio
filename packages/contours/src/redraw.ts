/**
 * The lines of a picture drawn anew (W-64), as if with a pen on a computer instead of traced.
 *
 * A traced line has two edges that were found one by one, and each wobbles with the pixels. Here every
 * line is taken apart into its middle and its thickness (middle.ts). The middle becomes one clean curve
 * (fair.ts): straight where it is straight, a circle where it is round, with its corners. The thickness
 * becomes one number, or one smooth taper where the drawing has one. Then the line is drawn from the two.
 * Filled areas are no lines and stay as they are.
 *
 * That is for lines a few pixels thick (`thinGrains`), where half a pixel is much. The edges of a thicker
 * line are right as they were traced, and hold more than a middle and a thickness can tell: the swell of a
 * brush, a tuft of hair. A shape whose new lines would not match the picture stays as it was traced as well.
 */
import { contourDefaults } from '@charm-studio/defaults';
import { bounds, countHoles, difference, FillRule, intersection, offset, opening, regionArea, ringArea, ringsToRegions, totalArea, touching, union } from './clip';
import { EdgeIndex, fairOpen, fairRing, steadied, type FairOptions } from './fair';
import { linesAndAreas } from './lines';
import { direction, disc, endOf, evenOut, middlesOf, quads, STEP, type Course, type Edges } from './middle';
import { pointInRing } from './stamp';
import type { Region, Ring, Vec2 } from './types';

/** One line: the points of its middle with half its thickness at each. */
export interface Stroke {
  p: Vec2[];
  half: number[];
  closed: boolean;
  /** Points where the outside of a bend is pointed in the picture. */
  sharp: number[];
  /** Whether it simply ends there, at its first and last point. */
  free: [boolean, boolean];
  /** Usual half thickness, and whether it is the same all along. */
  usual: number;
  even: boolean;
}

const within = (rs: readonly Region[], p: Vec2) => rs.some((g) => pointInRing(p, g.outer) && !g.holes.some((h) => pointInRing(p, h)));
const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Preserve the cyclic search order and its tie rule. Either coordinate alone
// can rule out a point, so only plausible winners need a full distance.
function nearestSample(points: readonly Vec2[], q: Vec2, from: number, margin: number): number {
  let best = Infinity, index = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (from + i) % points.length, p = points[j]!;
    if (Math.abs(q[0] - p[0]) >= best || Math.abs(q[1] - p[1]) >= best) continue;
    const d = dist(q, p);
    if (d < best - margin) { best = d; index = j; }
  }
  return index;
}

/** The circle through a closed line, when every point lies within `off` of it. */
function circleOf(p: readonly Vec2[], off: number): { c: Vec2; r: number } | null {
  const n = p.length, c: Vec2 = [p.reduce((s, q) => s + q[0], 0) / n, p.reduce((s, q) => s + q[1], 0) / n];
  const r = p.reduce((s, q) => s + dist(q, c), 0) / n;
  return p.every((q) => Math.abs(dist(q, c) - r) <= off) ? { c, r } : null;
}

/** Half the thickness all along a line: one value, but for places where the drawing is plainly thicker or thinner. */
function thickness(c: Course, grain: number): { half: number[]; usual: number; even: boolean } {
  const r = contourDefaults.redraw, known = c.half.filter((_, i) => c.sure[i]).sort((a, b) => a - b);
  const usual = known.length ? known[known.length >> 1]! : c.usual, few = Math.max(r.sameThickGrains * grain, r.sameThick * 2 * usual) / 2;
  if (known.length < 8) return { half: c.half.map(() => usual), usual, even: true };
  const reach = Math.min(1.2, 0.3 + 1.5 * usual), h = evenOut([c.half], c.sure, c.half.map(() => reach), c.closed, false)[0]!.map((v) => Math.max(known[0]!, Math.min(known[known.length - 1]!, v)));
  // Within the few tenths of a pixel that nobody can tell it is the usual one, well beyond it the drawing's own.
  const half = h.map((v) => { const d = v - usual, t = Math.max(0, Math.min(1, (Math.abs(d) - few) / few)); return usual + d * t * t * (3 - 2 * t); });
  // The round end of a line is no taper.
  const tail = Math.round((2.5 * usual) / STEP), n = half.length;
  let even = true;
  for (let i = 0; i < n; i++) if (half[i] !== usual && !(c.free[0] && i < tail) && !(c.free[1] && n - 1 - i < tail)) { even = false; break; }
  return { half: even ? half.map(() => usual) : half, usual, even };
}

/**
 * A pointed corner: the middle of a line cuts it short, or goes round it in small steps. Where the two straight ways
 * to it meet in the ink, up to the point of the corner, that is the corner.
 */
function pointCorners(p: Vec2[], closed: boolean, half: number, edges: Edges, grain: number): Vec2[] {
  const near = 1.8 * half, on = 1.5 * half;
  for (let tries = 0, skip = new Set<string>(); tries < 40; tries++) {
    const n = p.length, key = (q: Vec2) => q.join();
    let k = -1, most = 0.3;
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) { const t = skip.has(key(p[i]!)) ? 0 : turnAt([p[(i + n - 1) % n]!, p[i]!, p[(i + 1) % n]!], 1); if (t > most) { most = t; k = i; } }
    if (k < 0) return p;
    skip = new Set([...skip, key(p[k]!)]);
    // The points a little way off to both sides, and further on.
    const go = (way: number, far: number): { q: Vec2; i: number } | null => {
      for (let i = k, l = 0, m = 0; m < n; m++) {
        const j = closed ? (i + way + n) % n : i + way, a = p[i]!, b = p[j];
        if (!b) return null;
        const d = dist(a, b);
        if (l + d >= far) { const t = (far - l) / (d || 1); return { q: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], i: j }; }
        l += d; i = j;
      }
      return null;
    };
    const a = go(-1, near), a2 = go(-1, near + on), b = go(1, near), b2 = go(1, near + on);
    if (!a || !a2 || !b || !b2) continue;
    const u: Vec2 = [a.q[0] - a2.q[0], a.q[1] - a2.q[1]], v: Vec2 = [b.q[0] - b2.q[0], b.q[1] - b2.q[1]], x = u[0] * v[1] - u[1] * v[0], w: Vec2 = [b.q[0] - a.q[0], b.q[1] - a.q[1]];
    const s = (w[0] * v[1] - w[1] * v[0]) / x, t = (w[0] * u[1] - w[1] * u[0]) / x;
    if (!(s > 0 && t > 0) || s * Math.hypot(...u) > 4 * half || t * Math.hypot(...v) > 4 * half) continue;
    const c: Vec2 = [a.q[0] + u[0] * s, a.q[1] + u[1] * s], m: Vec2 = [(a.q[0] + b.q[0]) / 2, (a.q[1] + b.q[1]) / 2], from = p[k]!, z = dist(c, m) || 1, out: Vec2 = [(c[0] - m[0]) / z, (c[1] - m[1]) / z], lead = (c[0] - from[0]) * out[0] + (c[1] - from[1]) * out[1];
    if (Math.abs(lead) > 3 * half || edges.cast(from, out, 8 * half) < lead + half - 0.7 * grain) continue;
    const next: Vec2[] = [];
    // Everything from behind the corner once round to before it, then the corner.
    for (let i = b.i, stop = 0; stop <= n; stop++, i = (i + 1) % n) { if (!closed && i < b.i) break; next.push(p[i]!); if (closed ? i === a.i : i === n - 1) break; }
    p = closed ? [...next, a.q, c, b.q] : [...p.slice(0, a.i + 1), a.q, c, b.q, ...next];
    skip.add(key(c));
  }
  return p;
}

/** One line as it was found, as a clean curve with its thickness. */
function strokeOf(c: Course, edges: Edges, o: FairOptions, areas: readonly Region[]): Stroke {
  const { half, usual, even } = thickness(c, o.grainMm), n = c.at.length;
  // Where lines meet nothing says where the middle is: it runs straight on, but not far. At a corner the line itself says it.
  const far = Math.round((3 * usual) / STEP), alone = c.sure.map((s, i) => { if (s) return false; for (let k = -far; k <= far; k++) if (c.sure[c.closed ? (i + k + n) % n : i + k]) return false; return true; });
  const known = c.mid.map((q, i) => (c.sure[i] ? q : c.corner[i] || alone[i] || (!c.closed && (i === 0 || i === n - 1)) ? c.at[i]! : null));
  let line = known.filter((q): q is Vec2 => !!q);
  if (line.length < 4) line = c.at;
  let p: Vec2[];
  if (c.closed) {
    const round = circleOf(line, contourDefaults.redraw.roundGrains * o.grainMm);
    p = round ? disc(round.c, round.r, o.sagMm / 2) : fairRing(line, o);
  } else {
    line = [...line];
    for (const first of [true, false]) if (c.free[first ? 0 : 1]) {
      const e = first ? 0 : line.length - 1, r = half[first ? 0 : n - 1]!, { d, far } = endOf(line, first, r, c.usual, edges), on = Math.min(far, 3 * usual) - r;
      if (on > 0) line[first ? 'unshift' : 'push']([line[e]![0] + d[0] * on, line[e]![1] + d[1] * on]);
      // The middle runs into the round end: it stops where the pen has to.
      else for (const tip = line[e]!; line.length > 4 && dist(line[first ? 0 : line.length - 1]!, tip) < -on; ) line[first ? 'shift' : 'pop']();
      // A line that was cut off from a filled area goes on into it.
      const tip = line[first ? 0 : line.length - 1]!, along = (s: number): Vec2 => [tip[0] + d[0] * s, tip[1] + d[1] * s];
      const into = [1, 1.5, 2, 2.5].map((k) => k * r + 2 * o.grainMm).find((s) => within(areas, along(s)));
      if (into) line[first ? 'unshift' : 'push'](along(into + r));
    }
    p = fairOpen(line, o);
  }
  p = pointCorners(p, c.closed, usual, edges, o.grainMm);
  let from = 0;
  const at = p.map((q) => (from = nearestSample(c.at, q, from, 1e-9)));
  const sharp: number[] = [];
  p.forEach((q, i) => {
    if (!c.closed && (i === 0 || i === p.length - 1)) return;
    const a = p[(i + p.length - 1) % p.length]!, b = p[(i + 1) % p.length]!, u = Math.atan2(q[1] - a[1], q[0] - a[0]), v = Math.atan2(b[1] - q[1], b[0] - q[0]);
    const t = Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u)));
    if (t < 0.45 || t > 2.4) return;
    const l = Math.hypot(2 * q[0] - a[0] - b[0], 2 * q[1] - a[1] - b[1]) || 1, ua = dist(q, a) || 1, ub = dist(q, b) || 1;
    const out: Vec2 = [(q[0] - a[0]) / ua + (q[0] - b[0]) / ub, (q[1] - a[1]) / ua + (q[1] - b[1]) / ub], m = Math.hypot(...out) || l, h = half[at[i]!]!;
    if (edges.cast(q, [out[0] / m, out[1] / m], 6 * h) > (h * (1 + 1 / Math.cos(t / 2))) / 2) sharp.push(i);
  });
  return { p, half: at.map((k) => half[k]!), closed: c.closed, sharp, free: c.free, usual, even };
}

/** The area a line covers, with round ends. */
export function strokeArea(s: Stroke, sag: number = contourDefaults.fair.sagMm / 2): Ring[] {
  const { p, half, closed } = s, n = p.length, out: Ring[] = [];
  const side = (i: number, k: number): Vec2 => { const d = direction(p, i, closed, 1); return [p[i]![0] - d[1] * half[i]! * k, p[i]![1] + d[0] * half[i]! * k]; };
  const L: Vec2[] = [], R: Vec2[] = [];
  let run: [Vec2[], Vec2[]] = [L, R];
  const flush = (loop: boolean) => { if (run[0].length > 1) out.push(...quads(run[0], run[1], loop)); };
  const turn = (i: number) => {
    const a = p[(i + n - 1) % n]!, q = p[i]!, b = p[(i + 1) % n]!, ux = q[0] - a[0], uy = q[1] - a[1], vx = b[0] - q[0], vy = b[1] - q[1];
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  };
  const bent = p.map((_, i) => (closed || (i > 0 && i < n - 1)) && Math.abs(turn(i)) > 0.3);
  if (!bent.some(Boolean)) {
    for (let i = 0; i < n; i++) { L.push(side(i, 1)); R.push(side(i, -1)); }
    flush(closed);
  } else {
    // Straight up to every corner, and a round or pointed joint on it.
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n, a = p[i]!, b = p[j]!, l = dist(a, b) || 1, d: Vec2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const end = (k: number, sgn: number): Vec2 => (bent[k] ? [p[k]![0] - d[1] * half[k]! * sgn, p[k]![1] + d[0] * half[k]! * sgn] : side(k, sgn));
      run = [[end(i, 1), end(j, 1)], [end(i, -1), end(j, -1)]];
      flush(false);
    }
    bent.forEach((x, i) => {
      if (!x) return;
      out.push(disc(p[i]!, half[i]!, sag));
      if (!s.sharp.includes(i)) return;
      const t = turn(i), k = t > 0 ? -1 : 1, a = p[(i + n - 1) % n]!, b = p[(i + 1) % n]!, q = p[i]!, h = half[i]!;
      const e = (u: Vec2, v: Vec2): Vec2 => { const l = dist(u, v) || 1; return [q[0] - ((v[1] - u[1]) / l) * h * k, q[1] + ((v[0] - u[0]) / l) * h * k]; };
      const u = e(a, q), v = e(q, b), m: Vec2 = [(u[0] + v[0]) / 2 - q[0], (u[1] + v[1]) / 2 - q[1]], f = (h * h) / (m[0] * m[0] + m[1] * m[1]);
      out.push(ccw([q, u, [q[0] + m[0] * f, q[1] + m[1] * f], v]));
    });
  }
  if (!closed) for (const i of [0, n - 1]) out.push(disc(p[i]!, half[i]!, sag));
  return out;
}
const ccw = (r: Ring): Ring => (ringArea(r) < 0 ? [...r].reverse() : r);

/**
 * Bits of one line, where the picture is too faint in between: two ends that face each other become one line.
 * Not the stitches of a dashed line: one of the two is much longer than the space between them.
 */
function joinBits(list: Stroke[], o: FairOptions): void {
  const r = contourDefaults.redraw, turn = (r.bitsTurnDeg * Math.PI) / 180;
  const tip = (s: Stroke, first: boolean) => { const e = first ? 0 : s.p.length - 1; let k = e; const q = s.p[e]!; while (dist(s.p[k]!, q) < 8 * o.grainMm && s.p[k + (first ? 1 : -1)]) k += first ? 1 : -1; const l = dist(q, s.p[k]!) || 1; return { q, d: [(q[0] - s.p[k]![0]) / l, (q[1] - s.p[k]![1]) / l] as Vec2 }; };
  for (;;) {
    let best: { s: Stroke; t: Stroke; a: boolean; b: boolean; l: number } | undefined;
    for (const s of list) for (const t of list) for (const a of [true, false]) for (const b of [true, false]) {
      if (s === t || s.closed || t.closed || !s.free[a ? 0 : 1] || !t.free[b ? 0 : 1] || 2 * Math.abs(s.usual - t.usual) > 1.5 * r.kindGrains * o.grainMm) continue;
      const u = tip(s, a), v = tip(t, b), l = dist(u.q, v.q), w: Vec2 = [(v.q[0] - u.q[0]) / (l || 1), (v.q[1] - u.q[1]) / (l || 1)];
      if (l >= (best?.l ?? Infinity) || l > r.bitsWidths * (s.usual + t.usual) || lengthOf(s) < 4 * l || lengthOf(t) < l) continue;
      const p = Math.asin(Math.max(-1, Math.min(1, u.d[0] * w[1] - u.d[1] * w[0]))), z = Math.asin(Math.max(-1, Math.min(1, -(w[0] * v.d[1] - w[1] * v.d[0]))));
      if (u.d[0] * w[0] + u.d[1] * w[1] <= 0 || v.d[0] * w[0] + v.d[1] * w[1] >= 0) continue;
      // Straight on, or round in one even curve.
      if (Math.max(Math.abs(p), Math.abs(z)) > turn && !(p * z > 0 && Math.abs(p) + Math.abs(z) < 4 * turn && Math.abs(p - z) < turn)) continue;
      const side = (p: Vec2) => w[0] * (p[1] - u.q[1]) - w[1] * (p[0] - u.q[0]), on = (p: Vec2) => w[0] * (p[0] - u.q[0]) + w[1] * (p[1] - u.q[1]);
      if (list.some((x) => x !== s && x !== t && x.p.some((q, i) => { const n = x.p[i + 1] ?? (x.closed ? x.p[0]! : q), y = side(q), z = side(n); if (y > 0 === z > 0) return false; const m = on(q) + ((on(n) - on(q)) * y) / (y - z); return m > 0 && m < l; }))) continue;
      best = { s, t, a, b, l };
    }
    if (!best) break;
    const { s, t, a, b, l } = best, u = tip(s, a), v = tip(t, b), half = (s.usual + t.usual) / 2, n = Math.max(2, Math.ceil(l / (4 * o.grainMm)));
    // A curve that leaves the one as it ended and arrives as the other begins.
    const way = Array.from({ length: n - 1 }, (_, i): Vec2 => { const x = (i + 1) / n, h0 = 2 * x ** 3 - 3 * x ** 2 + 1, h1 = x ** 3 - 2 * x ** 2 + x, h2 = 3 * x ** 2 - 2 * x ** 3, h3 = x ** 3 - x ** 2; return [h0 * u.q[0] + h1 * l * u.d[0] + h2 * v.q[0] - h3 * l * v.d[0], h0 * u.q[1] + h1 * l * u.d[1] + h2 * v.q[1] - h3 * l * v.d[1]]; });
    const p = fairOpen([...(a ? [...s.p].reverse() : s.p), ...way, ...(b ? t.p : [...t.p].reverse())], o);
    list.splice(list.indexOf(s), 1, { p, half: p.map(() => half), closed: false, sharp: [], free: [s.free[a ? 1 : 0], t.free[b ? 1 : 0]], usual: half, even: true });
    list.splice(list.indexOf(t), 1);
  }
}

/** A line that ends a few pixels before another one belongs to it: it goes on up to its middle. */
function joinEnds(list: Stroke[], lines: readonly Region[], grain: number): void {
  for (const s of list) for (const first of [true, false]) {
    if (s.closed || !s.free[first ? 0 : 1] || s.p.length < 2) continue;
    const e = first ? 0 : s.p.length - 1, q = s.p[e]!, b = s.p[first ? 1 : e - 1]!, l = dist(q, b) || 1, d: Vec2 = [(q[0] - b[0]) / l, (q[1] - b[1]) / l], r = s.half[e]!;
    let best = Infinity;
    for (const t of list) if (t !== s) for (let i = t.closed ? 0 : 1; i < t.p.length; i++) {
      const u = t.p[(i + t.p.length - 1) % t.p.length]!, v = t.p[i]!, x = d[0] * (v[1] - u[1]) - d[1] * (v[0] - u[0]);
      if (Math.abs(x) < 1e-9) continue;
      const far = ((u[0] - q[0]) * (v[1] - u[1]) - (u[1] - q[1]) * (v[0] - u[0])) / x, at = ((u[0] - q[0]) * d[1] - (u[1] - q[1]) * d[0]) / x;
      if (far > 0 && at >= 0 && at <= 1 && far < Math.min(best, r + t.half[i]! + 5 * grain)) best = far;
    }
    if (best === Infinity) continue;
    // How much of the way there is empty in the picture.
    let empty = 0;
    for (let x = 0; x < best; x += grain / 4) if (!within(lines, [q[0] + d[0] * x, q[1] + d[1] * x])) empty += grain / 4;
    if (empty > 3 * grain) continue;
    const to: Vec2 = [q[0] + d[0] * best, q[1] + d[1] * best];
    if (first) { s.p.unshift(to); s.half.unshift(r); s.sharp = s.sharp.map((i) => i + 1); } else { s.p.push(to); s.half.push(r); }
    s.free[first ? 0 : 1] = false;
  }
}

/** How much a line turns at one of its points. */
const turnAt = (p: readonly Vec2[], i: number) => { const a = p[i - 1]!, q = p[i]!, b = p[i + 1]!; return Math.abs(Math.atan2((q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]), (q[0] - a[0]) * (b[0] - q[0]) + (q[1] - a[1]) * (b[1] - q[1]))); };

/**
 * The middle of a blot is found in one of several ways, by chance of the pixels. Here they become one: no bridge
 * across a fork, a line that runs through one close to a corner ends there, and one that merely goes on is one line.
 */
function tidyForks(list: Stroke[], grain: number): void {
  const end = (s: Stroke, first: boolean) => s.p[first ? 0 : s.p.length - 1]!, near = grain / 2;
  const ends = (q: Vec2) => list.flatMap((t) => (t.closed ? [] : [true, false].filter((e) => !t.free[e ? 0 : 1] && dist(end(t, e), q) < near).map((e) => ({ t, e }))));
  // Nothing, or a tiny loop, in a place where other lines meet.
  const crumbs = () => { for (const s of [...list]) if (!s.closed && !s.free[0] && !s.free[1] && dist(end(s, true), end(s, false)) < near && lengthOf(s) < 5 * s.usual && ends(end(s, true)).some(({ t }) => t !== s)) list.splice(list.indexOf(s), 1); };
  crumbs();
  for (const s of [...list]) {
    if (s.closed || s.free[0] || s.free[1] || lengthOf(s) > 3 * s.usual) continue;
    const a = end(s, true), b = end(s, false), m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], at = [...ends(a), ...ends(b)].filter(({ t }) => t !== s);
    if (dist(a, b) < near || at.length < 2 || !ends(a).some(({ t }) => t !== s) || !ends(b).some(({ t }) => t !== s)) continue;
    for (const { t, e } of at) t.p[e ? 0 : t.p.length - 1] = m;
    list.splice(list.indexOf(s), 1);
  }
  /** The place on a line nearest to a point: after point `i`. */
  const on = (t: Stroke, q: Vec2, skip = (_i: number) => false) => {
    let best = { d: Infinity, i: 0 };
    for (let i = 0; i < t.p.length - (t.closed ? 0 : 1); i++) {
      if (skip(i)) continue;
      const a = t.p[i]!, b = t.p[(i + 1) % t.p.length]!, x = b[0] - a[0], y = b[1] - a[1], k = Math.max(0, Math.min(1, ((q[0] - a[0]) * x + (q[1] - a[1]) * y) / (x * x + y * y || 1))), d = dist(q, [a[0] + x * k, a[1] + y * k]);
      if (d < best.d) best = { d, i };
    }
    return best;
  };
  // A short bit that lies on other lines with both its ends.
  for (const s of [...list]) if (!s.closed && !s.free[0] && !s.free[1] && s.p.every((q) => list.some((t) => t !== s && lengthOf(s) < 3.5 * t.usual && on(t, q).d < 1.5 * grain)) && ![true, false].every((e) => ends(end(s, e)).length > 1)) list.splice(list.indexOf(s), 1);
  for (const s of [...list]) for (const first of [true, false]) {
    if (s.closed || s.free[first ? 0 : 1]) continue;
    const q = end(s, first);
    for (const t of [...list]) {
      if (t.closed) continue;
      // On itself it is the place further on that counts.
      const far = t.p.map((_, k) => t.p.slice(1, k + 1).reduce((l, p, m) => l + dist(p, t.p[m]!), 0)), all = far[far.length - 1]!;
      const at = on(t, q, (k) => far[k]! < 4 * t.usual || far[k + 1]! > all - 4 * t.usual);
      if (at.d > 1.5 * grain) continue;
      const i = dist(t.p[at.i]!, q) < dist(t.p[at.i + 1]!, q) ? at.i : at.i + 1;
      if (i < 1 || i > t.p.length - 2) continue;
      const corner = [1, -1].some((way) => { for (let k = i, l = 0; k > 0 && k < t.p.length - 1; k += way) { if (k !== i) l += dist(t.p[k]!, t.p[k - way]!); if (l > 7 * t.usual) return false; if (k !== i && turnAt(t.p, k) > 0.45) return true; } return false; });
      if (!corner) continue;
      const rest: Stroke = { ...t, p: t.p.slice(i), half: t.half.slice(i), sharp: t.sharp.filter((k) => k > i).map((k) => k - i), free: [false, t.free[1]] };
      t.p = t.p.slice(0, i + 1); t.half = t.half.slice(0, i + 1); t.sharp = t.sharp.filter((k) => k < i); t.free = [t.free[0], false];
      rest.p[0] = q; t.p[t.p.length - 1] = q;
      list.push(rest);
    }
  }
  crumbs();
  for (const s of [...list]) {
    if (!list.includes(s) || s.closed || lengthOf(s) > 7 * s.usual) continue;
    for (const first of [true, false]) {
      const at = ends(end(s, first));
      if (at.length !== 2 || at[0]!.t === at[1]!.t) continue;
      const { t, e } = at.find((x) => x.t !== s)!, m = s.p.length - 1;
      // The short piece goes on the end of the other line.
      const p = first ? s.p.slice(1) : [...s.p].reverse().slice(1), half = p.map(() => t.half[e ? 0 : t.half.length - 1]!), free = s.free[first ? 1 : 0];
      if (e) { t.p = [...p.reverse(), ...t.p]; t.half = [...half, ...t.half]; t.sharp = t.sharp.map((k) => k + m); t.free = [free, t.free[1]]; } else { t.p = [...t.p, ...p]; t.half = [...t.half, ...half]; t.free = [t.free[0], free]; }
      list.splice(list.indexOf(s), 1);
      break;
    }
  }
}

/**
 * Two lines that leave a corner at a narrow angle are one blot there, and the middle of that blot is no line: it
 * runs on from the corner and forks. The lines belong straight up to the corner.
 */
function toCorners(list: readonly Stroke[], a: readonly Region[], grain: number): void {
  let ink: Region[] | undefined;
  for (const s of list) for (const first of [true, false]) {
    if (s.closed || s.free[first ? 0 : 1] || s.p.length < 4) continue;
    const way = first ? s.p : [...s.p].reverse(), node = way[0]!;
    let stub = 0, k = 1;
    for (; k < way.length - 1; k++) { stub += dist(way[k]!, way[k - 1]!); if (stub > 7 * s.usual || turnAt(way, k) > 0.45) break; }
    if (stub > 7 * s.usual || k >= way.length - 1) continue;
    const corner = way[k]!, others = list.flatMap((t) => [true, false].map((e) => ({ t, e }))).filter(({ t, e }) => !t.closed && !(t === s && e === first) && !t.free[e ? 0 : 1] && dist(t.p[e ? 0 : t.p.length - 1]!, node) < grain / 2);
    if (others.length !== 2) continue;
    const next = others.map(({ t, e }) => {
      const p = e ? t.p : [...t.p].reverse(), half = e ? t.half : [...t.half].reverse();
      let l = 0, m = 1;
      for (; m < p.length - 1; m++) { l += dist(p[m]!, p[m - 1]!); if (l > stub + 8 * t.usual) break; }
      const u = p[m]!, v = corner, z = dist(u, v) || 1, off = Math.max(...p.slice(0, m).map((q) => Math.abs((v[0] - u[0]) * (q[1] - u[1]) - (v[1] - u[1]) * (q[0] - u[0])) / z));
      return { t, e, m, off, p: [corner, ...p.slice(m)], half: [half[m]!, ...half.slice(m)] };
    });
    // Only over what is drawn there.
    ink ??= offset([...a], grain / 4, 0.01);
    const over = ink, blot = (p: Vec2, q: Vec2) => { const n = Math.ceil((2 * dist(p, q)) / grain); for (let i = 1; i < n; i++) if (!within(over, [p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n])) return false; return true; };
    if (next.some((x) => x.off > 3 * grain || x.p.length < 2 || !blot(x.p[0]!, x.p[1]!))) continue;
    const cut = (t: Stroke, e: boolean, p: Vec2[], half: number[], gone: number) => { const n = t.p.length; t.sharp = t.sharp.map((i) => (e ? i : n - 1 - i) - gone).filter((i) => i > 0).map((i) => (e ? i : p.length - 1 - i)); t.p = e ? p : [...p].reverse(); t.half = e ? half : [...half].reverse(); };
    for (const x of next) cut(x.t, x.e, x.p, x.half, x.m - 1);
    const rest = first ? s.p : [...s.p].reverse(), half = first ? s.half : [...s.half].reverse(), i = rest.indexOf(corner);
    // Its other end may have been moved to the corner as well: the corner nearest to this end is meant.
    if (i > 0) cut(s, first, rest.slice(i), half.slice(i), i);
  }
}

export interface Drawing { strokes: Stroke[]; areas: Region[] }

const lengthOf = (s: Stroke) => s.p.reduce((l, q, i) => l + (i ? dist(q, s.p[i - 1]!) : 0), 0);

/** Lines that are equally thick, within what the pixels of the picture can tell, are one kind: a kind has one thickness. */
function evenKinds(strokes: readonly Stroke[], grain: number): void {
  const list = strokes.map((s) => ({ s, l: lengthOf(s) })).sort((a, b) => a.s.usual - b.s.usual), span = contourDefaults.redraw.kindGrains * grain;
  for (let i = 0; i < list.length; ) {
    let j = i, sum = 0, all = 0;
    for (; j < list.length && 2 * (list[j]!.s.usual - list[i]!.s.usual) <= span; j++) { sum += list[j]!.s.usual * list[j]!.l; all += list[j]!.l; }
    const usual = all ? sum / all : list[i]!.s.usual;
    for (; i < j; i++) { const { s } = list[i]!, k = usual / s.usual; s.half = s.half.map((h) => h * k); s.usual = usual; }
  }
}

/** The centre of the area a shape covers. */
function centreOf(g: Region): Vec2 {
  let x = 0, y = 0, all = 0;
  for (const r of [g.outer, ...g.holes]) r.forEach((a, i) => { const b = r[(i + 1) % r.length]!, w = a[0] * b[1] - b[0] * a[1]; x += (a[0] + b[0]) * w; y += (a[1] + b[1]) * w; all += 3 * w; });
  return [x / all, y / all];
}

/** Points along a closed line, at most `every` apart. */
const railPoints = (r: Ring, every: number): Vec2[] => r.flatMap((a, i) => { const b = r[(i + 1) % r.length]!, n = Math.max(1, Math.ceil(dist(a, b) / every)); return Array.from({ length: n }, (_, k): Vec2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });

/**
 * A small detail that comes back in the drawing (the cross of a button, a snap) is the same one every time: all are
 * drawn like the clearest of them. Returns the shapes that were drawn like another one. `body`: the shapes of the picture; a detail is a whole shape made of lines.
 */
function alike(d: Drawing, body: readonly Region[], grain: number): Set<Region> {
  const r = contourDefaults.redraw, off = r.alikeGrains * grain;
  const small = body.map((g) => {
    const b = bounds([g])!, c = centreOf(g), size: Vec2 = [b.max[0] - b.min[0], b.max[1] - b.min[1]];
    return { g, c, size, strokes: Math.max(...size) > r.detailGrains * grain ? [] : d.strokes.filter((s) => s.p.every((q) => q[0] >= b.min[0] - grain && q[0] <= b.max[0] + grain && q[1] >= b.min[1] - grain && q[1] <= b.max[1] + grain) && s.p.some((q, i) => within([g], q) || (i > 0 && within([g], [(q[0] + s.p[i - 1]![0]) / 2, (q[1] + s.p[i - 1]![1]) / 2])))), area: Math.max(...size) > r.detailGrains * grain ? undefined : d.areas.find((x) => within([g], x.outer[0]!) || touching([x], [g], 1e-6).length > 0) };
  }).filter((x) => x.strokes.length || x.area);
  const turned = (q: Vec2, x: Vec2, y: Vec2, by: number): Vec2 => { const u = q[0] - x[0], v = q[1] - x[1], c = Math.cos(by), z = Math.sin(by); return [y[0] + u * c - v * z, y[1] + u * z + v * c]; };
  const far = (a: typeof small[number], b: typeof small[number], by = 0) => {
    if (a.g.holes.length !== b.g.holes.length || Math.abs(a.size[0] - b.size[0]) > 3 * off || Math.abs(a.size[1] - b.size[1]) > 3 * off) return Infinity;
    // A blot of the picture on one of them does not count: most of the edge has to be the same, and none of it far off.
    const one = (x: typeof a, y: typeof a, by: number) => {
      const e = new EdgeIndex([y.g.outer, ...y.g.holes], 0.5);
      const all = [x.g.outer, ...x.g.holes].flatMap((r) => railPoints(r, grain)).map((q) => e.nearest(turned(q, x.c, y.c, by))?.d ?? Infinity).sort((p, q) => p - q);
      return Math.max(all[Math.floor(0.85 * all.length)]!, all[all.length - 1]! / 2.5);
    };
    return Math.max(one(a, b, by), one(b, a, -by));
  };
  // The same detail may sit a little turned (a button is sewn on by hand); only what is not the same as it stands is tried.
  const turns = new Map<typeof small[number], number>(), TURN = Math.PI / 36;
  const left = new Set(small), other = new Set<Region>(), kinOf = new Map(small.map((x) => [x, small.filter((y) => y === x || far(x, y) <= off)]));
  // The most typical one first.
  for (const x of [...small].sort((p, q) => kinOf.get(q)!.length - kinOf.get(p)!.length)) {
    if (!left.has(x)) continue;
    const kin = kinOf.get(x)!.filter((y) => left.has(y));
    if (kin.length > 2 && !x.area) for (const y of left) if (!kin.includes(y) && !y.area && far(x, y, 0) < 4 * off) {
      const by = Array.from({ length: 12 }, (_, i) => (i % 2 ? 1 : -1) * ((i >> 1) + 1) * TURN).map((t) => ({ t, f: far(x, y, t) })).sort((p, q) => p.f - q.f)[0]!;
      if (by.f <= off) { kin.push(y); turns.set(y, by.t); }
    }
    kin.forEach((y) => left.delete(y));
    // Only lines can be drawn like others; the pattern is the one of the fewest lines (a blot adds some), then the one truest to the picture.
    const lines = kin.filter((y) => !y.area), unlike = (y: typeof x) => { const ink = ringsToRegions(y.strokes.flatMap((s) => strokeArea(s)), FillRule.NonZero); return (totalArea(difference(ink, [y.g])) + totalArea(difference([y.g], ink))) / regionArea(y.g); };
    if (kin.length < 2 || !lines.length) continue;
    const from = lines.map((y) => ({ y, bad: unlike(y) })).sort((p, q) => p.y.strokes.length - q.y.strokes.length || p.bad - q.bad)[0]!.y;
    for (const y of kin) if (y !== from) {
      other.add(y.g);
      d.strokes = d.strokes.filter((s) => !y.strokes.includes(s)).concat(from.strokes.map((s) => ({ ...s, half: [...s.half], p: s.p.map((q) => turned(q, from.c, y.c, (turns.get(y) ?? 0) - (turns.get(from) ?? 0))) })));
      if (y.area) d.areas = d.areas.filter((g) => g !== y.area);
    }
  }
  return other;
}

/** A line that turns more than this at one point has a corner there. */
const POINTED = Math.PI / 6;
/** Straight where the picture is straight, and bent evenly in between; corners and ends stay. */
function steady(s: Stroke, o: FairOptions): void {
  const off = contourDefaults.redraw.steadyGrains * o.grainMm;
  if (lengthOf(s) < o.waveMm / 2 || (s.closed && circleOf(s.p, 0.05 * o.grainMm))) return;
  // Each new point is as thick as the line was there.
  const was = s.p, half = s.half, thick = (p: readonly Vec2[]) => (s.even ? p.map(() => half[0]!) : p.map((q) => half[nearestSample(was, q, 0, 0)]!));
  // Every pointed corner stays, also one that is not marked: a round one turns a little at each of many points.
  const n = s.p.length, turns = (i: number) => (s.closed ? turnAt([s.p[(i + n - 1) % n]!, s.p[i]!, s.p[(i + 1) % n]!], 1) : i > 0 && i < n - 1 ? turnAt(s.p, i) : 0);
  const pointed = s.p.map((_, i) => i).filter((i) => s.sharp.includes(i) || turns(i) > POINTED), cuts = s.closed ? pointed : [0, ...pointed.filter((i) => i > 0 && i < n - 1), n - 1];
  if (s.closed && !cuts.length) { s.p = steadied(s.p, true, off, o); s.half = thick(s.p); return; }
  const p: Vec2[] = [], sharp: number[] = [];
  for (let k = 0; k + (s.closed ? 0 : 1) < cuts.length; k++) {
    const from = cuts[k]!, to = cuts[(k + 1) % cuts.length]!, part = to > from ? s.p.slice(from, to + 1) : [...s.p.slice(from), ...s.p.slice(0, to + 1)];
    if ((s.closed || k > 0) && s.sharp.includes(from)) sharp.push(p.length);
    p.push(...steadied(part, false, off, o).slice(0, -1));
  }
  if (!s.closed) p.push(s.p.at(-1)!);
  s.p = p; s.sharp = sharp; s.half = thick(p);
}

/** The lines and the filled areas of a picture; null when it has no lines, or only thick ones. */
export function drawingOf(a: Region[], o: FairOptions): Drawing | null {
  const found = linesAndAreas(a);
  if (!found || found.widthMm > contourDefaults.redraw.thinGrains * o.grainMm) return null;
  const { courses, edges, tufts } = middlesOf(found.lines, found.widest);
  const q = { ...o, raggedMm: undefined, waveMm: contourDefaults.redraw.waveGrains * o.grainMm, toleranceMm: contourDefaults.redraw.toleranceGrains * o.grainMm };
  // What is thinner than half a pixel is the rim of an area that was cut off, or a hair of the trace.
  const lines = courses.filter((c) => 4 * c.usual > o.grainMm && (c.sure.some(Boolean) || c.at.length * STEP > 2 * c.usual)).map((c) => strokeOf(c, edges, q, found.areas));
  // A pointed tuft on the edge of a line is a short line of its own, down to its tip.
  const reached = (q: Vec2) => lines.some((s) => s.p.some((v) => dist(v, q) < s.usual + 2 * o.grainMm));
  const points = tufts.filter((t) => 4 * Math.max(...t.half) > o.grainMm && !(reached(t.p[0]!) && reached(t.p[t.p.length - 1]!))).map((t): Stroke => ({ ...t, closed: false, sharp: [], free: [true, true], usual: Math.max(...t.half), even: false }));
  joinEnds(lines, a, o.grainMm);
  joinBits(lines, q);
  tidyForks(lines, o.grainMm);
  toCorners(lines, a, o.grainMm);
  for (const s of [...lines]) if (s.p.length < 2 || lengthOf(s) < 1e-6) lines.splice(lines.indexOf(s), 1);
  const d: Drawing = { strokes: [...lines, ...points], areas: found.areas };
  const other = alike(d, a, o.grainMm);
  evenKinds(d.strokes, o.grainMm);
  for (const s of d.strokes) if (!points.includes(s)) steady(s, q);
  // What the lines leave out of a shape comes back when it is more than a fillet between two lines.
  const r = contourDefaults.redraw, off = r.offGrains * o.grainMm, ink = drawnFrom(d), own = a.filter((g) => !other.has(g));
  const gone = opening(difference(own, offset(ink, off, 0.01)), 0.3 * o.grainMm, 0.01).filter((x) => regionArea(x) > r.missedGrains * o.grainMm ** 2);
  if (gone.length) d.areas = union(d.areas, intersection(own, offset(gone, 2 * off, 0.01)));
  return d;
}

export const drawnFrom = (d: Drawing): Region[] => union(d.strokes.length ? ringsToRegions(d.strokes.flatMap((s) => strokeArea(s)), FillRule.NonZero) : [], d.areas);

/**
 * The picture with its lines drawn anew. A shape that is another one than in the picture afterwards stays
 * as it was traced (`kept`).
 */
export function redrawn(a: Region[], o: FairOptions): { regions: Region[]; kept: Region[]; drawing: Drawing | null } {
  const d = drawingOf(a, o);
  if (!d) return { regions: a, kept: [], drawing: null };
  const r = contourDefaults.redraw, g = o.grainMm, off = r.offGrains * g, ink = drawnFrom(d), regions: Region[] = [], kept: Region[] = [];
  for (const was of a) {
    let now = touching(ink, [was], 1e-4);
    if (now.length > 1) now = union(now, difference([was], now).filter((x) => touching(now, offset([x], 0.002, 0.01), 1e-9).length > 1).flatMap((x) => offset([x], 0.002, 0.01)));
    // Crumbs and pinholes beside what comes back.
    const crumb = 9 * g * g;
    now = now.filter((x) => regionArea(x) > crumb).map((x) => ({ outer: x.outer, holes: x.holes.filter((h) => Math.abs(ringArea(h)) > crumb) }));
    const more = opening(difference(now, offset([was], off, 0.01)), 0.3 * g, 0.01), same = now.length === 1 && countHoles(now) === was.holes.length;
    if (same && totalArea(more) < Math.max(r.wrong * regionArea(was), r.missedGrains * g * g)) regions.push(now[0]!);
    else { regions.push(was); kept.push(was); }
  }
  return { regions, kept, drawing: d };
}
