/**
 * Fair curves through traced edges (W-64): an outline from a picture has to be as smooth on the
 * printed wall as a ready-made shape.
 *
 * A traced edge is right to a fraction of a pixel, but its small steps make the wall wobble. Each
 * stretch between two real corners is replaced by the fairest curve that stays within a tolerance
 * of the trace: a smoothing spline (third differences, so circles and even bends pass unchanged)
 * whose hold on the trace is tightened only where the curve would leave the tolerance. The curve is
 * then written as pieces whose length follows the bend, so neighbouring pieces turn by nearly the
 * same small angle. Picking out some of the traced points instead (Ramer–Douglas–Peucker) gives
 * uneven pieces, and each of those is a flat strip on the wall.
 */
import { crossingPoints } from './draft';
import type { Ring, Vec2 } from './types';

export interface FairOptions {
  /** Size of the steps to remove (mm): one pixel of the picture, or the like for a drawn polygon. */
  grainMm: number;
  /** Farthest the curve may leave the trace (mm). */
  toleranceMm: number;
  /** Waves shorter than this are removed as far as the tolerance allows (mm). */
  waveMm: number;
  /** Length over which the bend of the trace is judged (mm); none = six grains. */
  bendMm?: number;
  /** A turn sharper than this, within about two grains, is a real corner and stays sharp. */
  cornerAngleDeg: number;
  /** Leave corners where the ring has them, instead of rebuilding the tip the tracer cut off. */
  tipsAsTheyAre?: boolean;
  /** Corners nearer to each other than this (mm) are no corners: the ragged end of a line, or a nick, becomes one round end. */
  raggedMm?: number;
  /** Share of the tolerance allowed at a place (1 = all of it); none = all of it everywhere. */
  shareAt?: (p: Vec2) => number;
  /** Places where a curve that has to stay outside the drawing may swing out farther than it needs, for the thickness of the line. */
  wideAt?: (p: Vec2) => boolean;
  /** Curves between corners as `fairBetween` made them with the whole tolerance, for the next time the same ring comes with other shares elsewhere. */
  done?: Map<string, Vec2[]>;
  /** Farthest the straight pieces may lie from the curve (mm), the most one piece may turn, and its greatest length. */
  sagMm: number;
  turnDeg: number;
  pieceMm: number;
}

const RAD = Math.PI / 180;
/** Distance between the samples a curve is worked on. */
const spacing = (o: FairOptions) => Math.min(o.grainMm / 2, 10 * o.sagMm);

/** Points `h` apart (nearly) along a closed ring or an open line, starting at its first point. */
function resample(r: readonly Vec2[], h: number, closed: boolean): Vec2[] {
  const m = closed ? r.length : r.length - 1;
  let total = 0;
  for (let i = 0; i < m; i++) total += Math.hypot(r[(i + 1) % r.length]![0] - r[i]![0], r[(i + 1) % r.length]![1] - r[i]![1]);
  const n = Math.max(closed ? 8 : 2, Math.round(total / h));
  const out: Vec2[] = [];
  const step = total / n;
  let i = 0, before = 0;
  let len = Math.hypot(r[1 % r.length]![0] - r[0]![0], r[1 % r.length]![1] - r[0]![1]);
  for (let k = 0; k < (closed ? n : n + 1); k++) {
    const s = Math.min(k * step, total);
    while (before + len < s && i < m - 1) {
      before += len;
      i++;
      len = Math.hypot(r[(i + 1) % r.length]![0] - r[i]![0], r[(i + 1) % r.length]![1] - r[i]![1]);
    }
    const a = r[i]!, b = r[(i + 1) % r.length]!, t = len > 0 ? Math.min(1, (s - before) / len) : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/** Solve (W + λ·D₃ᵀV D₃) q = W p for both coordinates (a symmetric band of seven, by LDLᵀ); V is one everywhere unless `v` says how stiff each place is. */
function spline(px: Float64Array, py: Float64Array, w: Float64Array, stiff: number, v?: Float64Array): [Float64Array, Float64Array] {
  const n = px.length;
  const d = new Float64Array(n), a1 = new Float64Array(n), a2 = new Float64Array(n), a3 = new Float64Array(n);
  for (let i = 0; i < n; i++) d[i] = w[i]!;
  // Third difference −1, 3, −3, 1.
  for (let i = 0; i + 3 < n; i++) {
    const lambda = v ? stiff * v[i]! : stiff;
    d[i]! += lambda; d[i + 1]! += 9 * lambda; d[i + 2]! += 9 * lambda; d[i + 3]! += lambda;
    a1[i]! -= 3 * lambda; a1[i + 1]! -= 9 * lambda; a1[i + 2]! -= 3 * lambda;
    a2[i]! += 3 * lambda; a2[i + 1]! += 3 * lambda;
    a3[i]! -= lambda;
  }
  const x = new Float64Array(n), y = new Float64Array(n);
  // a1[i], a2[i], a3[i] couple i with i+1, i+2, i+3; replaced by the factors.
  for (let i = 0; i < n; i++) {
    let di = d[i]!, e1 = a1[i]!, e2 = a2[i]!, xi = w[i]! * px[i]!, yi = w[i]! * py[i]!;
    if (i > 0) { const l = a1[i - 1]!, D = d[i - 1]!; di -= l * l * D; e1 -= l * a2[i - 1]! * D; e2 -= l * a3[i - 1]! * D; xi -= l * x[i - 1]!; yi -= l * y[i - 1]!; }
    if (i > 1) { const l = a2[i - 2]!, D = d[i - 2]!; di -= l * l * D; e1 -= l * a3[i - 2]! * D; xi -= l * x[i - 2]!; yi -= l * y[i - 2]!; }
    if (i > 2) { const l = a3[i - 3]!, D = d[i - 3]!; di -= l * l * D; xi -= l * x[i - 3]!; yi -= l * y[i - 3]!; }
    d[i] = di;
    a1[i] = e1 / di;
    a2[i] = e2 / di;
    a3[i] = a3[i]! / di;
    x[i] = xi;
    y[i] = yi;
  }
  for (let i = n - 1; i >= 0; i--) {
    let xi = x[i]! / d[i]!, yi = y[i]! / d[i]!;
    if (i + 1 < n) { xi -= a1[i]! * x[i + 1]!; yi -= a1[i]! * y[i + 1]!; }
    if (i + 2 < n) { xi -= a2[i]! * x[i + 2]!; yi -= a2[i]! * y[i + 2]!; }
    if (i + 3 < n) { xi -= a3[i]! * x[i + 3]!; yi -= a3[i]! * y[i + 3]!; }
    x[i] = xi;
    y[i] = yi;
  }
  return [x, y];
}

/** The mean over `k` values on either side. */
function smoothed(v: Float64Array, k: number): Float64Array {
  const n = v.length, sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i]! + v[i]!;
  return v.map((_, i) => { const a = Math.max(0, i - k), b = Math.min(n, i + k + 1); return (sum[b]! - sum[a]!) / (b - a); });
}

/**
 * How much firmer (as a logarithm) the curve holds on to the trace where the trace itself bends
 * tightly: a bend of radius R is a wave of 2πR, and waves have to be three times shorter to go.
 * Without this, small round shapes and the ends of lines would shrink.
 */
function bends(p: readonly Vec2[], h: number, o: FairOptions): Float64Array {
  const n = p.length, k = Math.min(Math.round((o.bendMm ?? 6 * o.grainMm) / h), (n - 1) >> 1), out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const c = Math.max(k, Math.min(n - 1 - k, i)), a = p[c - k]!, m = p[c]!, b = p[c + k]!;
    const bend = angle([m[0] - a[0], m[1] - a[1]], [b[0] - m[0], b[1] - m[1]]) / (k * h);
    out[i] = Math.max(0, 6 * Math.log((3 * o.waveMm * bend) / (2 * Math.PI)));
  }
  return out;
}

const ROUNDS = 10;
/** A curve this little inside the drawing (mm) is on its edge: joining the two afterwards sees to the rest. */
const ON_THE_EDGE = 5e-4;
const FIXED = 1e7;

/**
 * How a line ends. `corner`: the end stays, and the few samples beside it carry no weight (the tracer
 * rounds a corner off, and the curve should run on into it). `held`: that many samples stay where
 * they are, so the curve leaves along them. `open`: nothing is fixed.
 */
type End = { corner: number } | { held: number } | 'open';

/** The edge a point has to stay outside of, when it lies inside; else null, with `room.d` how far it may move and still be outside. */
type Outward = (q: Vec2, room: { d: number }) => Vec2 | null;

/** The fairest line within the tolerance of `p` (points `h` apart). `outward` gives the edge a point has to stay outside of. */
function fairLine(p: readonly Vec2[], h: number, o: FairOptions, start: End, end: End, outward?: Outward): Vec2[] {
  const n = p.length, wave = o.waveMm;
  if (n < 5) return p.slice();
  const px: Float64Array = Float64Array.from(p, (q) => q[0]), py: Float64Array = Float64Array.from(p, (q) => q[1]);
  const base = new Float64Array(n).fill(1);
  const loose = new Uint8Array(n), joint = new Uint8Array(n);
  for (const [e, at] of [[start, (i: number) => i], [end, (i: number) => n - 1 - i]] as const) {
    if (e === 'open') continue;
    if ('corner' in e) {
      for (let i = Math.min(e.corner, (n - 1) >> 2); i >= 0; i--) { base[at(i)] = 1e-3; loose[at(i)] = 1; }
      base[at(0)] = FIXED;
      joint[at(0)] = 1;
    } else {
      const held = Math.min(e.held, n >> 1);
      for (let i = held - 1; i >= 0; i--) { base[at(i)] = FIXED; loose[at(i)] = 1; }
      joint[at(held - 1)] = 1;
    }
  }
  const tol = Float64Array.from(p, (q) => Math.max(1e-4, o.toleranceMm * (o.shareAt?.(q) ?? 1)));
  const wide = p.map((q) => !!o.wideAt?.(q));
  const spread = Math.max(1, Math.round(wave / h / 16));
  const pull = smoothed(bends(p, h, o), spread).map(Math.exp);
  const w = new Float64Array(n);
  const lambda = (wave / (2 * Math.PI * h)) ** 6;
  // Where the curve begins it is firmer than its stiffness: else it misses that point, and a hook or a step is left there.
  // The samples held before it only give the direction: a stiff curve through each of them would shoot off.
  const fixed = FIXED * Math.max(1, lambda);
  const rx = new Float64Array(n), ry = new Float64Array(n);
  // Where each point was last seen outside the drawing, and how far from it: hardly any move that far again.
  const sx = new Float64Array(n), sy = new Float64Array(n), clear = new Float64Array(n), room = { d: 0 };
  let qx = px, qy = py;
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 0; i < n; i++) w[i] = joint[i] ? fixed : base[i]! * pull[i]!;
    // Once more on what was left over: without it a small round shape shrinks a little.
    const [ax, ay] = spline(px, py, w, lambda);
    for (let i = 0; i < n; i++) { rx[i] = px[i]! - ax[i]!; ry[i] = py[i]! - ay[i]!; }
    const [bx, by] = spline(rx, ry, w, lambda);
    for (let i = 0; i < n; i++) { ax[i]! += bx[i]!; ay[i]! += by[i]!; }
    qx = ax;
    qy = ay;
    let worst = 0;
    const over = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if (loose[i]) continue;
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      const tx = qx[b]! - qx[a]!, ty = qy[b]! - qy[a]!, l = Math.hypot(tx, ty) || 1;
      let off = Math.abs(((qx[i]! - px[i]!) * ty - (qy[i]! - py[i]!) * tx) / l) / tol[i]!;
      const mx = qx[i]! - sx[i]!, my = qy[i]! - sy[i]!;
      if (outward && mx * mx + my * my >= clear[i]! * clear[i]!) {
        // Never inside the drawing. Aims that moved out farther each round made it swing out in a hook beside a corner.
        const to = outward([qx[i]!, qy[i]!], room);
        sx[i] = qx[i]!;
        sy[i] = qy[i]!;
        clear[i] = to ? 0 : room.d;
        if (to && Math.hypot(to[0] - qx[i]!, to[1] - qy[i]!) > ON_THE_EDGE) {
          const ox = to[0] - qx[i]!, oy = to[1] - qy[i]!, given = p[i]!;
          // The edge it was given, or a little outside the drawing where that lies farther out.
          const own = (given[0] - to[0]) * ox + (given[1] - to[1]) * oy > 0.2 * (ox * ox + oy * oy);
          px[i] = wide[i] ? px[i]! + ox * 1.2 : own ? given[0] : to[0] + ox * 0.2;
          py[i] = wide[i] ? py[i]! + oy * 1.2 : own ? given[1] : to[1] + oy * 0.2;
          // Firmer at once: the aim stays where it is, so a little more each round would take many.
          off = Math.max(off, wide[i] ? 1.5 : 2.5);
        }
      }
      over[i] = off;
      worst = Math.max(worst, off);
    }
    if (worst <= 1.02) break;
    // Tighter where it left the tolerance, and evenly around that place, so the hold has no edge of its own.
    const grow = new Float64Array(n);
    for (let i = 0; i < n; i++) grow[i] = over[i]! > 1 ? Math.min(3, Math.log(over[i]!) * 3 + 0.25) : 0;
    smoothed(grow, spread).forEach((x, i) => { pull[i]! *= Math.exp(x); });
  }
  const out: Vec2[] = new Array(n);
  for (let i = 0; i < n; i++) out[i] = [qx[i]!, qy[i]!];
  for (let i = 0; i < n; i++) if (base[i] === FIXED) out[i] = p[i]!;
  return out;
}

/** How often the stiffness is worked out anew, and the change of bend (a third difference, in grains) that counts as none. */
const STEADY = 40, NO_CHANGE = 1e-5, WAVY = 2.5e-4;
/** So stiff that only the hold on the trace makes it bend: what bends little becomes straight. */
const STIFF = 1000;
/**
 * A line as it would be drawn on purpose, within `off` of `p`: where a smoothing spline spreads a tight bend out, so that the straight line beside it waves,
 * here the change of bend is gathered in few places (it counts by its size, not by its square). What is left is straight or bends evenly in between.
 * An open line keeps its ends. A closed one comes back as a ring.
 */
export function steadied(p: readonly Vec2[], closed: boolean, off: number, o: FairOptions): Vec2[] {
  const { grainMm: grain, waveMm } = o;
  const h = grain / 2, base = resample(p, h, closed), m = base.length, more = closed ? Math.min(m, Math.round(waveMm / h)) : 0;
  if (m < 12) return p.slice();
  const at = Array.from({ length: m + 2 * more }, (_, i) => base[(i - more + m) % m]!), n = at.length;
  const px = Float64Array.from(at, (q) => q[0]), py = Float64Array.from(at, (q) => q[1]), w = new Float64Array(n), v = new Float64Array(n).fill(1), pull = new Float64Array(n).fill(1);
  const lambda = STIFF * (waveMm / (2 * Math.PI * h)) ** 6, spread = Math.max(1, Math.round(waveMm / h / 16));
  let best: [Float64Array, Float64Array] | null = null;
  for (let round = 0; round < STEADY; round++) {
    w.set(pull);
    if (!closed) w[0] = w[n - 1] = FIXED * lambda;
    const q = spline(px, py, w, lambda, v);
    const [x, y] = q, grow = new Float64Array(n);
    let worst = 0;
    for (let i = 0; i < n; i++) { const by = Math.hypot(x[i]! - px[i]!, y[i]! - py[i]!) / off; worst = Math.max(worst, by); grow[i] = by > 1 ? Math.min(2, 2 * Math.log(by) + 0.15) : by < 0.7 ? -0.05 : 0; }
    if (worst <= 1.1) best = q;
    smoothed(grow, spread).forEach((g, i) => { pull[i]! *= Math.exp(g); });
    for (let i = 0; i + 3 < n; i++) {
      const c = Math.hypot(x[i + 3]! - 3 * x[i + 2]! + 3 * x[i + 1]! - x[i]!, y[i + 3]! - 3 * y[i + 2]! + 3 * y[i + 1]! - y[i]!) / grain;
      v[i] = WAVY / (c + NO_CHANGE);
    }
  }
  if (!best) return p.slice();
  const [x, y] = best;
  return pieces(Array.from({ length: m }, (_, i): Vec2 => (!closed && (i === 0 || i === m - 1) ? base[i]! : [x[i + more]!, y[i + more]!])), h, o, closed);
}

/** The fairest closed curve: worked on a line that runs on past its start, so there is no seam. No wave longer than a third of it goes: that is its shape. */
function fairLoop(p: readonly Vec2[], h: number, o: FairOptions, outward?: Outward): Vec2[] {
  const n = p.length, around = { ...o, waveMm: Math.min(o.waveMm, (n * h) / 3) }, pad = Math.ceil((3 * around.waveMm) / h);
  const line: Vec2[] = [];
  for (let i = -pad; i < n + pad; i++) line.push(p[((i % n) + n) % n]!);
  return fairLine(line, h, around, 'open', 'open', outward).slice(pad, pad + n);
}

/**
 * Pieces along a densely sampled curve: each as long as its bend allows, the length changing
 * gently from one to the next. An open line keeps both ends; a loop returns to its first point.
 */
function pieces(q: readonly Vec2[], h: number, o: FairOptions, closed: boolean): Vec2[] {
  const n = q.length;
  if (n < 3) return q.slice();
  const at = (i: number) => (closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i)));
  const m = closed ? n : n - 1;
  const s = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) s[i + 1] = s[i]! + Math.hypot(q[at(i + 1)]![0] - q[i]![0], q[at(i + 1)]![1] - q[i]![1]);
  if (!closed) {
    // A line that is straight to a small part of a grain is drawn straight.
    const a = q[0]!, b = q[n - 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 0 && q.every((p) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l <= STRAIGHT * o.grainMm)) return [a, b];
  }
  const reach = Math.max(1, Math.round(o.grainMm / h));
  const len = new Float64Array(m + 1);
  for (let i = 0; i <= m; i++) {
    let a = q[at(i - reach)]!, c = q[at(i)]!, b = q[at(i + reach)]!;
    if (!closed && (i < reach || i > m - reach)) {
      const k = Math.min(m - reach, Math.max(reach, i));
      if (k - reach >= 0 && k + reach <= m) { a = q[k - reach]!; c = q[k]!; b = q[k + reach]!; }
    }
    const ux = c[0] - a[0], uy = c[1] - a[1], vx = b[0] - c[0], vy = b[1] - c[1];
    const turn = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    const bend = turn / ((Math.hypot(ux, uy) + Math.hypot(vx, vy)) / 2 || 1);
    len[i] = Math.min(o.pieceMm, Math.sqrt((8 * o.sagMm) / Math.max(bend, 1e-9)), (o.turnDeg * RAD) / Math.max(bend, 1e-9));
  }
  const rise = 0.2;
  for (let pass = 0; pass < (closed ? 2 : 1); pass++) {
    if (closed) len[0] = len[m] = Math.min(len[0]!, len[m]!);
    for (let i = 1; i <= m; i++) len[i] = Math.min(len[i]!, len[i - 1]! + rise * (s[i]! - s[i - 1]!));
    if (closed) len[0] = len[m] = Math.min(len[0]!, len[m]!);
    for (let i = m - 1; i >= 0; i--) len[i] = Math.min(len[i]!, len[i + 1]! + rise * (s[i + 1]! - s[i]!));
  }
  const count = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) count[i + 1] = count[i]! + ((s[i + 1]! - s[i]!) * 2) / (len[i]! + len[i + 1]!);
  const k = Math.max(closed ? Math.min(12, n) : 1, Math.ceil(count[m]! - 1e-6));
  const out: Vec2[] = [q[0]!];
  let i = 0;
  for (let j = 1; j < k; j++) {
    const want = (count[m]! * j) / k;
    while (i < m - 1 && count[i + 1]! < want) i++;
    const t = (want - count[i]!) / (count[i + 1]! - count[i]! || 1), a = q[i]!, b = q[at(i + 1)]!;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  if (!closed) out.push(q[n - 1]!);
  return out;
}

/** Direction of the samples from `i + a` to `i + b`. */
function heading(p: readonly Vec2[], i: number, a: number, b: number): Vec2 {
  const n = p.length, u = p[(((i + a) % n) + n) % n]!, v = p[(((i + b) % n) + n) % n]!;
  return [v[0] - u[0], v[1] - u[1]];
}
const angle = (u: Vec2, v: Vec2) => Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));

/**
 * Real corners of a closed, densely sampled ring: the direction changes by more than the corner
 * angle, and nearly all of it within about two grains. A small round end turns as much, but evenly.
 * An open line (`closed` false) has none near its ends.
 */
export function realCorners(p: readonly Vec2[], h: number, grain: number, cornerAngleDeg: number, closed = true): number[] {
  const n = p.length, k = (x: number) => Math.max(1, Math.round((x * grain) / h));
  const near = k(1.1), nearEnd = k(3), far = k(1.6), farEnd = k(6);
  if (n < 2 * farEnd + 2) return [];
  const lim = cornerAngleDeg * RAD;
  const score = new Float64Array(n);
  for (let i = closed ? 0 : farEnd; i < (closed ? n : n - farEnd); i++) {
    const wide = angle(heading(p, i, -farEnd, -far), heading(p, i, far, farEnd));
    if (wide < lim) continue;
    const tight = angle(heading(p, i, -nearEnd, -near), heading(p, i, near, nearEnd));
    if (tight >= 0.75 * wide) score[i] = tight + wide;
  }
  const out: number[] = [];
  const win = k(3);
  for (let i = 0; i < n; i++) {
    if (!score[i]) continue;
    let top = true;
    for (let j = 1; j <= win && top; j++) if (score[(i + j) % n]! > score[i]! || score[(i - j + n) % n]! >= score[i]!) top = false;
    if (top) out.push(i);
  }
  return out;
}

/** A point on a line, and its direction. */
type Line = { at: Vec2; dir: Vec2 };

/** The straight line through the samples from `a` to `b` (without the ends, which the tracer rounds off), or null when they bend. */
function straightThrough(p: readonly Vec2[], a: number, b: number, h: number, grain: number): Line | null {
  const n = p.length, off = Math.round((1.5 * grain) / h), i0 = a + off, i1 = b - off, m = i1 - i0 + 1;
  if (m * h < 1.5 * grain) return null;
  let x = 0, y = 0, xx = 0, xy = 0, yy = 0;
  for (let i = i0; i <= i1; i++) { x += p[i % n]![0]; y += p[i % n]![1]; }
  x /= m;
  y /= m;
  for (let i = i0; i <= i1; i++) { const u = p[i % n]![0] - x, v = p[i % n]![1] - y; xx += u * u; xy += u * v; yy += v * v; }
  const t = Math.atan2(2 * xy, xx - yy) / 2, e = p[i1 % n]!, s = p[i0 % n]!;
  let dir: Vec2 = [Math.cos(t), Math.sin(t)];
  if ((e[0] - s[0]) * dir[0] + (e[1] - s[1]) * dir[1] < 0) dir = [-dir[0], -dir[1]];
  for (let i = i0; i <= i1; i++) if (Math.abs((p[i % n]![0] - x) * dir[1] - (p[i % n]![1] - y) * dir[0]) > STRAIGHT * grain) return null;
  return { at: [x, y], dir };
}
/** A stretch this close to a line, in grains, is drawn straight. */
const STRAIGHT = 0.3;

/** Where the lines beside a corner meet: the tracer cuts the tip off, by up to a grain or two. `before`, `after`: the straight sides there, if they are; `room`: samples up to the next corner either way. */
function tip(p: readonly Vec2[], i: number, h: number, grain: number, before: Line | null, after: Line | null, room: readonly [number, number]): Vec2 {
  const n = p.length, k = (x: number) => Math.max(1, Math.round((x * grain) / h)), at = (j: number) => p[((j % n) + n) % n]!;
  // Room for a direction on either side that is not straight; a tiny part has none.
  const tiny = (!before && room[0] * h < 7 * grain) || (!after && room[1] * h < 7 * grain);
  const a = before?.at ?? at(i - k(2.5)), u = before?.dir ?? heading(p, i, -k(6), -k(2.5)), b = after?.at ?? at(i + k(2.5)), v = after?.dir ?? heading(p, i, k(2.5), k(6));
  // The traced point that sticks out farthest.
  const lu = Math.hypot(u[0], u[1]) || 1, lv = Math.hypot(v[0], v[1]) || 1;
  const out: Vec2 = [u[0] / lu - v[0] / lv, u[1] / lu - v[1] / lv];
  let c = at(i);
  for (let j = -k(2.5); j <= k(2.5); j++) if ((at(i + j)[0] - c[0]) * out[0] + (at(i + j)[1] - c[1]) * out[1] > 0) c = at(i + j);
  const det = u[0] * v[1] - u[1] * v[0];
  if (tiny || Math.abs(det) < 1e-12) return c;
  const t = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / det;
  const q: Vec2 = [a[0] + u[0] * t, a[1] + u[1] * t];
  const d = Math.hypot(q[0] - c[0], q[1] - c[1]);
  if (t <= 0 || (q[0] - c[0]) * out[0] + (q[1] - c[1]) * out[1] < 0) return c;
  const f = Math.min(1, (1.5 * grain) / (d || 1));
  return [c[0] + (q[0] - c[0]) * f, c[1] + (q[1] - c[1]) * f];
}

/**
 * The samples without hairs: a tip that is hardly wider than a pixel or two for a while and then widens
 * all at once is no part of the drawing's shape, and widening would make a knob of it. A pointed tuft
 * widens evenly and stays. Works on slits the same way.
 */
function withoutHairs(p: Vec2[], h: number, hair: number): Vec2[] {
  const n = p.length, k = (mm: number) => Math.max(1, Math.round(mm / h)), near = k(hair / 2), least = k(hair), most = Math.min(k(5 * hair), n >> 2);
  if (n < 8 * least) return p;
  // Always the line as it is by then: what replaces one hair may reach into the next.
  let q = p;
  const at = (i: number) => q[((i % n) + n) % n]!, wide = (i: number, d: number) => Math.hypot(at(i + d)[0] - at(i - d)[0], at(i + d)[1] - at(i - d)[1]);
  for (let i = 0; i < n; i++) {
    if (wide(i, near) > hair * 0.9) continue;
    let foot = 0;
    for (let d = least; d <= most && wide(i, d) <= hair; d++) if (wide(i, d + near) - wide(i, d) > 1.2 * near * h) foot = d;
    // A spur shorter than that: longer than wide, and the edge runs on nearly straight on either side.
    for (let d = near; !foot && d < least; d++) if (wide(i, d) < 0.8 * d * h && wide(i, d + near) - wide(i, d) > 1.2 * near * h) foot = d;
    if (!foot) continue;
    if (q === p) q = p.slice();
    const u = at(i - foot), v = at(i + foot);
    for (let d = 1 - foot; d < foot; d++) {
      const t = (d + foot) / (2 * foot);
      q[(i + d + n) % n] = [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
    }
    i += foot;
  }
  return q === p ? p : resample(q, h, true);
}
/**
 * The corners of a small shape without the round ends of its arms. Such an end may count as two corners
 * to the same side, hardly a line's width apart, or as one that is wider near its tip than the
 * directions of its sides allow.
 */
function withoutRoundEnds(p: readonly Vec2[], corners: readonly number[], h: number, o: FairOptions): number[] {
  const n = p.length, m = corners.length, k = Math.max(1, Math.round((3 * o.grainMm) / h));
  const side = corners.map((i) => { const u = heading(p, i, -k, 0), v = heading(p, i, 0, k); return Math.sign(u[0] * v[1] - u[1] * v[0]); });
  const pair = (c: number) => m > 1 && side[c] === side[(c + 1) % m] && ((corners[(c + 1) % m]! - corners[c]! + n) % n) * h <= 1.5 * o.raggedMm!;
  const at = (i: number) => p[((i % n) + n) % n]!;
  const blunt = (i: number) => {
    const turn = angle(heading(p, i, -2 * k, -k), heading(p, i, k, 2 * k));
    return [k, Math.ceil(k / 2)].some((j) => { const a = at(i - j), b = at(i + j); return Math.hypot(b[0] - a[0], b[1] - a[1]) / (2 * j * h) > Math.cos(turn / 2) + 0.2; });
  };
  return corners.filter((i, c) => !blunt(i) && !pair(c) && !pair((c + m - 1) % m));
}

/** A ring shorter than this many `raggedMm` keeps every bend it has. */
const SMALL_RING = 16;

/** Widest hair, as a part of `raggedMm`; it is one to five times as long. */
const HAIR = 0.3;

/** The samples with a straight chord in place of each ragged bit: corners following each other within `ragged` samples as the crow flies, at most twice that along the edge. */
function withoutRagged(p: Vec2[], corners: readonly number[], ragged: number): { p: Vec2[]; corners: number[] } | null {
  const n = p.length, m = corners.length;
  const gap = (c: number) => (corners[(c + 1) % m]! - corners[c]! + n) % n || n;
  const apart = p.length > 1 ? Math.hypot(p[1]![0] - p[0]![0], p[1]![1] - p[0]![1]) : 1;
  const near = (c: number) => { const a = p[corners[c]!]!, b = p[corners[(c + 1) % m]!]!; return gap(c) <= 2 * ragged && Math.hypot(b[0] - a[0], b[1] - a[1]) <= ragged * apart; };
  const first = corners.findIndex((_, c) => !near((c + m - 1) % m));
  if (m < 2 || first < 0) return null;
  const q = p.slice(), left: number[] = [];
  for (let c = first; c < first + m; c++) {
    const a = corners[c % m]!;
    let long = 0;
    while (near(c % m) && long + gap(c % m) <= 2 * ragged) { long += gap(c % m); c++; }
    if (!long) { left.push(a); continue; }
    const u = p[a]!, v = p[(a + long) % n]!;
    for (let i = 1; i < long; i++) q[(a + i) % n] = [u[0] + ((v[0] - u[0]) * i) / long, u[1] + ((v[1] - u[1]) * i) / long];
  }
  return { p: q, corners: left.sort((a, b) => a - b) };
}

/** Two corners to the same side within `ragged` of each other are one corner cut off: put it back where the edges beside them meet. */
function oneCorner(r: Ring, ragged: number, cornerAngleDeg: number): Ring {
  const q = r.slice();
  for (let i = 0; i < q.length && q.length > 4; i++) {
    const n = q.length, a = q[(i + n - 1) % n]!, b = q[i]!, c = q[(i + 1) % n]!, d = q[(i + 2) % n]!;
    const u: Vec2 = [b[0] - a[0], b[1] - a[1]], m: Vec2 = [c[0] - b[0], c[1] - b[1]], v: Vec2 = [d[0] - c[0], d[1] - c[1]], short = Math.hypot(...m);
    const t = Math.atan2(u[0] * m[1] - u[1] * m[0], u[0] * m[0] + u[1] * m[1]), s = Math.atan2(m[0] * v[1] - m[1] * v[0], m[0] * v[0] + m[1] * v[1]);
    if (short > ragged || t * s <= 0 || Math.min(Math.abs(t), Math.abs(s)) < 0.4 || Math.abs(t + s) < cornerAngleDeg * RAD || Math.abs(t + s) > 2.6) continue;
    const det = u[0] * v[1] - u[1] * v[0], k = ((c[0] - b[0]) * v[1] - (c[1] - b[1]) * v[0]) / det, l = k * Math.hypot(...u);
    if (!(l > 0) || l > 1.2 * short) continue;
    q[i] = [b[0] + u[0] * k, b[1] + u[1] * k];
    q.splice((i + 1) % n, 1);
  }
  return q;
}

/** One traced ring as fair curves between its real corners. */
export function fairRing(r: Ring, o: FairOptions, outward?: Outward): Ring {
  const f = curves(r, o, outward);
  return o.raggedMm ? oneCorner(f, o.raggedMm, o.cornerAngleDeg) : f;
}

function curves(r: Ring, o: FairOptions, outward?: Outward): Ring {
  if (r.length < 8) return r.slice();
  const h = spacing(o);
  let p = resample(r, h, true);
  // A shape as small as this (a button's cross) has nothing ragged: what looks so are its own arms.
  const small = !!o.raggedMm && r.reduce((s, q, i) => s + Math.hypot(q[0] - r[(i + 1) % r.length]![0], q[1] - r[(i + 1) % r.length]![1]), 0) < SMALL_RING * o.raggedMm;
  if (o.raggedMm && !small) p = withoutHairs(p, h, HAIR * o.raggedMm);
  const n = p.length;
  let corners = realCorners(p, h, o.grainMm, o.cornerAngleDeg);
  if (small) corners = withoutRoundEnds(p, corners, h, o);
  const clean = o.raggedMm && !small ? withoutRagged(p, corners, Math.round(o.raggedMm / h)) : null;
  if (clean) ({ p, corners } = clean);
  if (!corners.length) return pieces(fairLoop(p, h, o, outward), h, o, true);
  const upTo = (c: number) => corners[c]! + ((corners[(c + 1) % corners.length]! - corners[c]! + n - 1) % n) + 1;
  const sides = corners.map((a, c) => straightThrough(p, a, upTo(c), h, o.grainMm));
  const tips = corners.map((i, c) => o.tipsAsTheyAre ? p[i]! : tip(p, i, h, o.grainMm, sides[(c + sides.length - 1) % sides.length]!, sides[c]!, [upTo((c + corners.length - 1) % corners.length) - corners[(c + corners.length - 1) % corners.length]!, upTo(c) - i]));
  const free = Math.round((1.6 * o.grainMm) / h);
  const out: Ring = [];
  corners.forEach((a, c) => {
    if (sides[c] && corners.length > 1 && !o.tipsAsTheyAre) {
      out.push(tips[c]!);
      return;
    }
    const m = upTo(c) - a;
    const line: Vec2[] = [tips[c]!];
    for (let i = 1; i < m; i++) line.push(p[(a + i) % n]!);
    line.push(tips[(c + 1) % corners.length]!);
    out.push(...pieces(fairLine(line, h, o, { corner: free }, { corner: free }, outward), h, o, false).slice(0, -1));
  });
  return out.length >= 3 ? out : r.slice();
}

/**
 * All rings of a picture. The two sides of a line are faired one by one, so where two edges are
 * nearer than the tolerance they could meet: such rings are held closer to the trace until nothing
 * crosses, and stay as `plain` gives them if that is not enough.
 */
export function fairRings(rings: readonly Ring[], o: FairOptions, plain: (r: Ring) => Ring): Ring[] {
  return untilClear(rings, o, plain, (r, q) => (q.shareAt ? fairBetween(r, r.map((p) => q.shareAt!(p) === 0), q) : fairRing(r, q)));
}

/**
 * `fair` for every ring. Where rings cross, they are held closer to what they were around that place
 * (a share of 0 keeps their points there); if that is not enough they are left as `plain` gives them.
 */
export function untilClear(rings: readonly Ring[], o: FairOptions, plain: (r: Ring) => Ring, fair: (r: Ring, o: FairOptions, index: number) => Ring): Ring[] {
  const out = rings.map((r, i) => fair(r, o, i));
  const near = o.waveMm / 2, spots: { at: Vec2; share: number }[] = [];
  for (const share of [0.3, 0.05, 0, null]) {
    const found = [...crossingPoints(out)].map((k) => k.split(':').map(Number) as [number, number]);
    if (!found.length) break;
    if (share !== null) for (const [i, k] of found) spots.push({ at: out[i]![k]!, share });
    const shareAt = (p: Vec2) => spots.reduce((m, s) => (Math.hypot(p[0] - s.at[0], p[1] - s.at[1]) < near ? Math.min(m, s.share) : m), 1) * (o.shareAt?.(p) ?? 1);
    for (const i of new Set(found.map((f) => f[0])))
      out[i] = share === null ? plain(rings[i]!) : fair(rings[i]!, { ...o, shareAt }, i);
  }
  return out;
}

/** A drawn polygon stands for a curve when it has at least this many small turns between short pieces … */
const SOFT_TURNS = 10;
/** … a short piece being less than this part of the whole length. */
const SHORT_PIECE = 1 / 15;

/**
 * A path drawn as many short straight pieces that plainly stands for a curve (a traced picture saved
 * as SVG) as a fair curve; null for anything else, so a house, a star or a hexagon stays as drawn.
 * `straight[i]`: the piece that ends at point i was drawn straight. Flattened curves stay exact.
 */
export function fairPolygon(pts: readonly Vec2[], straight: readonly boolean[], closed: boolean, o: FairOptions): Vec2[] | null {
  // No points on top of each other, and no repeated start.
  const p: Vec2[] = [], line: boolean[] = [];
  pts.forEach((q, i) => { const l = p[p.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 1e-6) { p.push(q); line.push(straight[i] ?? true); } });
  if (closed) {
    const end = p[p.length - 1]!;
    // The piece back to the start: the last one drawn, or the one that closing adds.
    line[0] = true;
    if (p.length > 1 && Math.hypot(p[0]![0] - end[0], p[0]![1] - end[1]) <= 1e-6) {
      p.pop();
      line[0] = line.pop()!;
    }
  }
  const n = p.length;
  if (n < SOFT_TURNS) return null;
  const v = (i: number) => p[((i % n) + n) % n]!, len = (i: number) => Math.hypot(v(i)[0] - v(i - 1)[0], v(i)[1] - v(i - 1)[1]);
  let total = 0;
  for (let i = closed ? 0 : 1; i < n; i++) total += len(i);
  const short = (i: number) => (closed || (i > 0 && i < n)) && line[((i % n) + n) % n]! && len(i) < total * SHORT_PIECE;
  let soft = 0, hard = 0;
  const sizes: number[] = [], bulges: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!short(i) || !short(i + 1)) continue;
    const turn = angle([v(i)[0] - v(i - 1)[0], v(i)[1] - v(i - 1)[1]], [v(i + 1)[0] - v(i)[0], v(i + 1)[1] - v(i)[1]]);
    if (turn < o.cornerAngleDeg * RAD) {
      soft++;
      sizes.push(len(i));
      // How far the curve the piece stands for bulges out from it.
      bulges.push((Math.max(len(i), len(i + 1)) * turn) / 8);
    } else hard++;
  }
  if (soft < SOFT_TURNS || hard > soft) return null;
  const usual = (v: number[], part: number) => v.sort((a, b) => a - b)[Math.floor(part * (v.length - 1))]!;
  // The pieces are the steps to remove here, so the lengths follow them.
  o = { ...o, bendMm: Math.max(6 * o.grainMm, 4 * usual(sizes, 0.5)), waveMm: Math.max(o.waveMm, 4 * usual(sizes, 0.9)), toleranceMm: Math.max(o.toleranceMm, Math.min(3 * o.toleranceMm, 1.2 * usual(bulges, 0.9))) };
  // A tracer's outline, all short pieces apart from a few: the same as one of a picture, with its ragged ends.
  if (closed && line.every(Boolean) && p.filter((_, i) => !short(i)).length <= soft / 50) return fairRing(p, o);
  if (closed) {
    const f = fairBetween(p, p.map((_, i) => !short(i) || !short(i + 1)), o);
    return o.raggedMm ? oneCorner(f, o.raggedMm, o.cornerAngleDeg) : f;
  }
  if (p.some((_, i) => i > 0 && !short(i))) return null;
  return fairOpen(p, o);
}

/** An open line as fair curves between its real corners, from its first point to its last. */
export function fairOpen(p: readonly Vec2[], o: FairOptions): Vec2[] {
  const h = spacing(o), q = resample(p, h, false), cuts = [0, ...realCorners(q, h, o.grainMm, o.cornerAngleDeg, false), q.length - 1];
  return [...cuts.slice(1).flatMap((b, k) => pieces(fairLine(q.slice(cuts[k]!, b + 1), h, o, { corner: 0 }, { corner: 0 }), h, o, false).slice(0, -1)), q[q.length - 1]!];
}

/** How much the direction of a ring turns to and fro (radians in all): 0 for an even polygon. */
export function wobble(r: Ring): number {
  const n = r.length, turn = r.map((b, i) => {
    const a = r[(i + n - 1) % n]!, c = r[(i + 1) % n]!, ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  });
  return turn.reduce((s, t, i) => s + Math.abs(t - (turn[(i + n - 1) % n]! + turn[(i + 1) % n]!) / 2), 0);
}

/** A square and the eight around it. */
const AROUND = [0, 0, -1, 0, 1, 0, 0, -1, 0, 1, -1, -1, -1, 1, 1, -1, 1, 1];

/** The edges of regions, to ask for the nearest one. */
export class EdgeIndex {
  private readonly cells = new Map<number, number[]>();
  /** Per edge: its ring, and its index in that ring. */
  readonly edges: { ring: number; i: number; a: Vec2; b: Vec2 }[] = [];
  constructor(readonly rings: readonly Ring[], private readonly cell: number) {
    rings.forEach((r, ring) => r.forEach((a, i) => {
      const b = r[(i + 1) % r.length]!, k = this.edges.push({ ring, i, a, b }) - 1;
      const x1 = Math.floor(Math.max(a[0], b[0]) / cell), y1 = Math.floor(Math.max(a[1], b[1]) / cell);
      for (let x = Math.floor(Math.min(a[0], b[0]) / cell); x <= x1; x++)
        for (let y = Math.floor(Math.min(a[1], b[1]) / cell); y <= y1; y++) {
          const key = x * 1048576 + y, c = this.cells.get(key);
          if (c) c.push(k);
          else this.cells.set(key, [k]);
        }
    }));
  }

  /** The nearest point within one cell length of `q`: its edge, the place along it (0 to 1) and the distance. */
  nearest(q: Vec2): { edge: number; t: number; at: Vec2; d: number } | null {
    const qx = q[0], qy = q[1], cell = this.cell, cx = Math.floor(qx / cell), cy = Math.floor(qy / cell);
    let edge = -1, limit = cell * cell, bt = 0, bx = 0, by = 0;
    // Its own square first: what is found there leaves most of the others too far away.
    for (let s = 0; s < 9; s++) {
      const x = cx + AROUND[s * 2]!, y = cy + AROUND[s * 2 + 1]!;
      const ox = Math.max(0, x * cell - qx, qx - (x + 1) * cell), oy = Math.max(0, y * cell - qy, qy - (y + 1) * cell);
      if (ox * ox + oy * oy > limit) continue;
      const list = this.cells.get(x * 1048576 + y);
      if (!list) continue;
      for (let c = 0; c < list.length; c++) {
        const k = list[c]!, e = this.edges[k]!, ax = e.a[0], ay = e.a[1], dx = e.b[0] - ax, dy = e.b[1] - ay, l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((qx - ax) * dx + (qy - ay) * dy) / l2)) : 0;
        const x1 = ax + dx * t, y1 = ay + dy * t, d2 = (qx - x1) * (qx - x1) + (qy - y1) * (qy - y1);
        // The earlier edge on ties, whatever the order of the squares.
        if (d2 < limit || (d2 === limit && k < edge)) { limit = d2; edge = k; bt = t; bx = x1; by = y1; }
      }
    }
    return edge < 0 ? null : { edge, t: bt, at: [bx, by], d: Math.sqrt(limit) };
  }

  /** The edges of at least this length that come within one cell length of `q`, some farther ones, and some of them twice. */
  around(q: Vec2, least: number): number[] {
    const cx = Math.floor(q[0] / this.cell), cy = Math.floor(q[1] / this.cell), out: number[] = [];
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (const k of this.cells.get(x * 1048576 + y) ?? []) {
      const { a, b } = this.edges[k]!, dx = b[0] - a[0], dy = b[1] - a[1];
      if (dx * dx + dy * dy >= least * least) out.push(k);
    }
    return out;
  }

  /** The nearest edge point when `q` lies in the material (on the left of the edges), else null; `room.d`: no edge is nearer than this. */
  inside(q: Vec2, room?: { d: number }): Vec2 | null {
    const f = this.nearest(q);
    if (room) room.d = f ? f.d : this.cell;
    if (!f || f.d < 1e-4) return null;
    const { ring, i, a, b } = this.edges[f.edge]!, r = this.rings[ring]!;
    const unit = (u: Vec2, v: Vec2): Vec2 => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [(v[1] - u[1]) / l, (u[0] - v[0]) / l]; };
    let o = unit(a, b);
    // At a vertex both edges decide.
    const other = f.t === 0 ? unit(r[(i - 1 + r.length) % r.length]!, a) : f.t === 1 ? unit(b, r[(i + 2) % r.length]!) : null;
    if (other) o = [o[0] + other[0], o[1] + other[1]];
    return (q[0] - f.at[0]) * o[0] + (q[1] - f.at[1]) * o[1] < 0 ? f.at : null;
  }
}

/**
 * Fair only the parts of a ring that are not `kept`; kept vertices stay as they are, and the curve
 * leaves them in their own direction unless there is a real corner. `edges`: the new curve stays
 * outside of these.
 */
export function fairBetween(r: Ring, kept: readonly boolean[], o: FairOptions, edges?: EdgeIndex): Ring {
  const n = r.length, first = r.findIndex((_, i) => kept[i] && kept[(i + n - 1) % n]);
  if (n < 8 || kept.every(Boolean)) return r.slice();
  const outward = edges && ((q: Vec2, room: { d: number }) => edges.inside(q, room));
  if (first < 0) return fairRing(r, o, outward);
  const h = spacing(o), hold = Math.max(4, Math.round((7 * o.grainMm) / h)), free = Math.round((1.6 * o.grainMm) / h);
  const v = (i: number) => r[((i % n) + n) % n]!;
  /** Samples along the ring from vertex i, one way or the other, over the held length. */
  const along = (i: number, dir: 1 | -1) => {
    const pts = [v(i)];
    let left = h * (hold + 1);
    for (let j = i; left > 0 && Math.abs(j - i) < n; j += dir) {
      const a = v(j), b = v(j + dir), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      pts.push(b);
      left -= l;
    }
    return resample(pts, h, false).slice(1, hold);
  };
  const out: Ring = [];
  for (let i = first; i < first + n; ) {
    if (kept[(i + 1) % n]) {
      out.push(v(i++));
      continue;
    }
    let j = i + 1;
    while (!kept[j % n]) j++;
    // From kept vertex i to kept vertex j.
    const mid = resample(Array.from({ length: j - i + 1 }, (_, k) => v(i + k)), h, false);
    const before = along(i, -1).reverse(), after = along(j, 1), whole = [...before, ...mid, ...after];
    const from = before.length, to = from + mid.length - 1;
    // The tip of the drawing sticking out of a grown end is no corner: the end goes round it.
    const needle = (c: number) => edges && angle(heading(whole, c, -3, 0), heading(whole, c, 0, 3)) > 2.2;
    const corners = realCorners(whole, h, o.grainMm, o.cornerAngleDeg, false).filter((c) => c > from - free && c < to + free && !needle(c));
    const cuts = corners.map((c) => Math.max(from, Math.min(to, c)));
    let a = 0, start: End = { held: from + 1 };
    if (cuts[0] === from) { a = from; start = { corner: 0 }; cuts.shift(); }
    const tail = cuts[cuts.length - 1] === to;
    if (tail) cuts.pop();
    for (const c of [...cuts, -1]) {
      const b = c >= 0 ? c : tail ? to : whole.length - 1, end: End = c >= 0 ? { corner: free } : tail ? { corner: 0 } : { held: after.length + 1 };
      const part = whole.slice(a, b + 1), other = !o.done || part.some((q) => (o.shareAt?.(q) ?? 1) !== 1 || o.wideAt?.(q));
      const name = other ? '' : JSON.stringify([part[0], part[part.length - 1], part.length, start, end, o.toleranceMm, o.waveMm]);
      const line = (other ? undefined : o.done!.get(name)) ?? fairLine(part, h, o, start, end, outward);
      if (!other) o.done!.set(name, line);
      out.push(...pieces(line.slice(Math.max(0, from - a), Math.min(b, to) - a + 1), h, o, false).slice(0, -1));
      a = b;
      start = { corner: free };
    }
    i = j;
  }
  return out;
}
