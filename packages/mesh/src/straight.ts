/**
 * The straight line between two points over the skin of a part, as a thread drawn tight over it. It is found on the triangles themselves:
 * those the line goes through are laid flat side by side, the shortest way through that strip is taken, and where it bends round a corner
 * of a triangle the strip is led round the other side of that corner, when that is shorter. So the line never leaves the skin, however
 * thin the part is, and it stays on the side of a hole or a limb where it started.
 */
import type { Vec3 } from './types';

export interface SkinSides {
  positions: Float32Array;
  indices: Uint32Array;
  /** For side k of triangle t, from its corner k to the next: the triangle beyond at 3t + k, or -1 where there is not exactly one. */
  beyond: Int32Array;
}
/** A point on the skin, and the triangle it lies on. */
export interface OnSkin { at: Vec3; triangle: number }

type Flat = [number, number];
/** The strip bends round a corner only for a gain: the other side of it has to be this much less than half a turn, radians. */
const LESS = 1e-6;
/** How often the strip is changed at most, for each triangle of it. */
const TRIES = 20;

/**
 * The line from `a` to `b`, with a point wherever it crosses from one triangle to the next. `way`: corners joined by sides, from one of
 * the triangle of `a` to one of the triangle of `b`; the line is that way pulled tight. Null where the skin has a gap or more than two
 * triangles at a side beside the way.
 */
export function straightOver(skin: SkinSides, a: OnSkin, b: OnSkin, way: readonly number[]): Vec3[] | null {
  const { positions: p, indices: x, beyond } = skin;
  if (a.triangle < 0 || b.triangle < 0) return null;
  if (a.triangle === b.triangle) return [a.at, b.at];
  const point = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const cornerOf = (t: number, v: number): number => (x[3 * t] === v ? 0 : x[3 * t + 1] === v ? 1 : x[3 * t + 2] === v ? 2 : -1);
  /** The next triangle round corner `v`, one way round or the other. */
  const round = (t: number, v: number, on: boolean): number => { const k = cornerOf(t, v); return k < 0 ? -1 : beyond[3 * t + (on ? (k + 2) % 3 : k)]!; };
  /** The triangles round corner `v` after `from` as far as the first that `is`; null when there is none that way. */
  const turn = (from: number, v: number, on: boolean, is: (t: number) => boolean): number[] | null => {
    const out: number[] = [];
    for (let t = from; !is(t);) {
      t = round(t, v, on);
      if (t < 0 || t === from) return null;
      out.push(t);
    }
    return out;
  };
  /** Without steps there and straight back. */
  const tidy = (strip: readonly number[]): number[] => {
    const out: number[] = [];
    for (const t of strip) {
      if (out.length > 1 && out[out.length - 2] === t) out.pop();
      else if (out[out.length - 1] !== t) out.push(t);
    }
    return out;
  };

  const angles = new Map<number, number>();
  const angleAt = (t: number, v: number): number => {
    const k = cornerOf(t, v);
    return between(v, point(x[3 * t + ((k + 1) % 3)]!), point(x[3 * t + ((k + 2) % 3)]!));
  };
  /** The angle at corner `v` between the ways to two points of one triangle. */
  const between = (v: number, q: Vec3, r: Vec3): number => {
    const o = point(v), u = q.map((c, i) => c - o[i]!) as Vec3, w = r.map((c, i) => c - o[i]!) as Vec3;
    return Math.atan2(Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]), u[0] * w[0] + u[1] * w[1] + u[2] * w[2]);
  };
  /** The whole angle of the skin round a corner; endless where the skin does not go all round it, so that no strip is led there. */
  const allRound = (v: number, from: number): number => {
    let sum = angles.get(v);
    if (sum === undefined) {
      sum = angleAt(from, v);
      for (let t = round(from, v, true); t !== from; t = round(t, v, true)) { if (t < 0) { sum = Infinity; break; } sum += angleAt(t, v); }
      angles.set(v, sum);
    }
    return sum;
  };

  // The strip along the way, led round each corner by the side where it turns less: round the tip of a cone, or the corner of a box, the
  // line comes to rest on either side, so it has to start on the shorter one.
  let strip = [a.triangle];
  for (let i = 0; i < way.length; i++) {
    const v = way[i]!, to = way[i + 1], last = strip[strip.length - 1]!, is = (t: number): boolean => (to === undefined ? t === b.triangle : cornerOf(t, to) >= 0);
    const inAt = i ? point(way[i - 1]!) : a.at, outAt = to === undefined ? b.at : point(to);
    /** How far the way turns round `v` over these triangles. */
    const round = (more: readonly number[] | null): number => {
      if (!more) return Infinity;
      const all = [last, ...more], shared = (s: number, t: number): Vec3 => point([0, 1, 2].map((k) => x[3 * s + k]!).find((w) => w !== v && cornerOf(t, w) >= 0) ?? v);
      if (all.length === 1) return between(v, inAt, outAt);
      let sum = between(v, inAt, shared(all[0]!, all[1]!)) + between(v, shared(all[all.length - 2]!, all[all.length - 1]!), outAt);
      for (let k = 1; k < all.length - 1; k++) sum += angleAt(all[k]!, v);
      return sum;
    };
    const one = turn(last, v, true, is), two = turn(last, v, false, is), more = round(one) <= round(two) ? one : two;
    if (!more) return null;
    strip.push(...more);
  }
  strip = tidy(strip);

  // The sides between the triangles of the strip, laid flat: the corner on the left and on the right of each, and where they lie. Room for them, kept from one round to the next.
  let L = new Int32Array(0), R = L, l = new Float64Array(0), r = l, laid: readonly number[] = [];
  /** Where a point of the skin lies, on the far or near side of a side laid down already; written to `into` at `k`. */
  const lay = (qx: number, qy: number, qz: number, i: number, far: 1 | -1, into: Float64Array, k: number): void => {
    const A = 3 * L[i]!, B = 3 * R[i]!, Ax = p[A]!, Ay = p[A + 1]!, Az = p[A + 2]!, u0 = p[B]! - Ax, u1 = p[B + 1]! - Ay, u2 = p[B + 2]! - Az, w0 = qx - Ax, w1 = qy - Ay, w2 = qz - Az;
    const uu = u0 ** 2 + u1 ** 2 + u2 ** 2 || 1e-30, f = (u0 * w0 + u1 * w1 + u2 * w2) / uu;
    const h = Math.sqrt(((u1 * w2 - u2 * w1) ** 2 + (u2 * w0 - u0 * w2) ** 2 + (u0 * w1 - u1 * w0) ** 2) / uu / uu) * far, ax = l[2 * i]!, ay = l[2 * i + 1]!, dx = r[2 * i]! - ax, dy = r[2 * i + 1]! - ay;
    into[k] = ax + f * dx - h * dy;
    into[k + 1] = ay + f * dy + h * dx;
  };
  const flat = (of: Float64Array, i: number): Flat => [of[2 * i]!, of[2 * i + 1]!], ends = new Float64Array(4);
  for (let tries = TRIES * strip.length + 100; ; tries--) {
    const n = strip.length - 1;
    if (n < 1) return [a.at, b.at];
    // Only from where the strip was changed last: what lies before that is as it was.
    let start = 0;
    while (start < laid.length && start <= n && laid[start] === strip[start]) start++;
    if (L.length < n) {
      const room = 2 * n, more = <T extends Int32Array | Float64Array>(of: T, now: T): T => { now.set(of); return now; };
      [L, R, l, r] = [more(L, new Int32Array(room)), more(R, new Int32Array(room)), more(l, new Float64Array(2 * room)), more(r, new Float64Array(2 * room))];
    }
    for (let i = Math.max(0, start - 1); i < n; i++) {
      const t = strip[i]!, k = beyond[3 * t] === strip[i + 1] ? 0 : beyond[3 * t + 1] === strip[i + 1] ? 1 : 2, now = 2 * i, was = now - 2;
      // Seen from outside the corners go left round, so leaving over a side its first corner is on the right.
      const cr = (R[i] = x[3 * t + k]!), cl = (L[i] = x[3 * t + ((k + 1) % 3)]!);
      if (!i) { const A = point(cl), B = point(cr); l[0] = 0; l[1] = 0; r[0] = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); r[1] = 0; continue; }
      if (cl === L[i - 1]) { l[now] = l[was]!; l[now + 1] = l[was + 1]!; } else if (cl === R[i - 1]) { l[now] = r[was]!; l[now + 1] = r[was + 1]!; } else lay(p[3 * cl]!, p[3 * cl + 1]!, p[3 * cl + 2]!, i - 1, 1, l, now);
      if (cr === R[i - 1]) { r[now] = r[was]!; r[now + 1] = r[was + 1]!; } else if (cr === L[i - 1]) { r[now] = l[was]!; r[now + 1] = l[was + 1]!; } else lay(p[3 * cr]!, p[3 * cr + 1]!, p[3 * cr + 2]!, i - 1, 1, r, now);
    }
    laid = [...strip];
    lay(...a.at, 0, -1, ends, 0);
    lay(...b.at, n - 1, 1, ends, 2);
    const from = flat(ends, 0), to = flat(ends, 1);
    // The shortest way through the strip: a funnel from the last bend, made narrower side by side. All in plain numbers: a long line goes through it hundreds of times.
    const bends: { at: Flat; v: number; side: number; on: boolean }[] = [{ at: from, v: -1, side: -1, on: false }];
    let [px, py] = from, lx = l[0]!, ly = l[1]!, rx = r[0]!, ry = r[1]!;
    /** Twice the area left of the way from the bend to `e`, up to `q`. From a point on the first side itself the two edges of the funnel lie in one line: rounding must not count as past it. */
    const past = (ex: number, ey: number, qx: number, qy: number): number => {
      const c = (ex - px) * (qy - py) - (ey - py) * (qx - px);
      // Far from a line, as nearly always: the two lengths need not be known.
      if (Math.abs(c) > 2e-12 * (Math.abs(ex - px) + Math.abs(ey - py)) * (Math.abs(qx - px) + Math.abs(qy - py))) return c;
      return Math.abs(c) <= 1e-12 * Math.hypot(ex - px, ey - py) * Math.hypot(qx - px, qy - py) ? 0 : c;
    };
    for (let li = 0, ri = 0, i = 1; i <= n; i++) {
      const nlx = i < n ? l[2 * i]! : to[0], nly = i < n ? l[2 * i + 1]! : to[1], nrx = i < n ? r[2 * i]! : to[0], nry = i < n ? r[2 * i + 1]! : to[1];
      let bend = 0;
      if (past(rx, ry, nrx, nry) >= 0) {
        if (Math.abs(rx - px) + Math.abs(ry - py) < 1e-12 || past(lx, ly, nrx, nry) <= 0) { rx = nrx; ry = nry; ri = i; } else bend = 1;
      }
      if (!bend && past(lx, ly, nlx, nly) <= 0) {
        if (Math.abs(lx - px) + Math.abs(ly - py) < 1e-12 || past(rx, ry, nlx, nly) >= 0) { lx = nlx; ly = nly; li = i; } else bend = 2;
      }
      if (!bend) continue;
      let ai = bend === 1 ? li : ri;
      const side = bend === 1 ? L : R;
      if (bend === 1) { px = lx; py = ly; } else { px = rx; py = ry; }
      if (ai >= n) break;
      bends.push({ at: [px, py], v: side[ai]!, side: ai, on: bend === 1 });
      // Past every side that has this corner, and on from there.
      while (ai + 1 < n && side[ai + 1] === side[ai]) ai++;
      if (ai + 1 >= n) break;
      li = ri = i = ai + 1;
      lx = l[2 * i]!; ly = l[2 * i + 1]!; rx = r[2 * i]!; ry = r[2 * i + 1]!;
    }
    bends.push({ at: to, v: -1, side: n, on: false });
    // Where it bends round a corner, the strip goes round the other side of it if that is less than half a turn. From the end, so that the places before stay.
    let changed = false, before = n + 1;
    for (let j = bends.length - 2; j > 0 && tries > 0; j--) {
      const { v, at, on } = bends[j]!, side = on ? L : R, other = on ? r : l;
      let i0 = bends[j]!.side, i1 = i0;
      while (i0 > 0 && side[i0 - 1] === v) i0--;
      while (i1 + 1 < n && side[i1 + 1] === v) i1++;
      if (i1 + 1 >= before) continue;
      const seen = (q: Flat, w: Flat): number => { const a0 = [q[0] - at[0], q[1] - at[1]], b0 = [w[0] - at[0], w[1] - at[1]]; return Math.atan2(Math.abs(a0[0]! * b0[1]! - a0[1]! * b0[0]!), a0[0]! * b0[0]! + a0[1]! * b0[1]!); };
      const prev = bends[j - 1]!.at, next = bends[j + 1]!.at;
      if (Math.hypot(prev[0] - at[0], prev[1] - at[1]) < 1e-9 || Math.hypot(next[0] - at[0], next[1] - at[1]) < 1e-9) continue;
      let here = seen(prev, flat(other, i0)) + seen(flat(other, i1), next);
      for (let i = i0; i < i1; i++) here += seen(flat(other, i), flat(other, i + 1));
      if (!(allRound(v, strip[i0]!) - here < Math.PI - LESS)) continue;
      const end = strip[i1 + 1]!, first = strip[i0]!, now = strip[i0 + 1]!, way1 = round(first, v, true) !== now, instead = turn(first, v, way1, (t) => t === end);
      if (!instead) continue;
      strip.splice(i0 + 1, i1 + 1 - i0, ...instead);
      [changed, before] = [true, i0];
    }
    if (changed) { strip = tidy(strip); continue; }
    // Where the line crosses each side, on the side itself.
    const out: Vec3[] = [a.at];
    for (let i = 0, j = 0; i < n; i++) {
      while (j + 1 < bends.length - 1 && bends[j + 1]!.side <= i) j++;
      // A bend belongs to every side with its corner.
      const q = bends[j]!, s = bends[j + 1]!, dx = r[2 * i]! - l[2 * i]!, dy = r[2 * i + 1]! - l[2 * i + 1]!, wx = s.at[0] - q.at[0], wy = s.at[1] - q.at[1], d = dx * wy - dy * wx, A = point(L[i]!), B = point(R[i]!);
      const f = q.v >= 0 && q.v === L[i] ? 0 : q.v >= 0 && q.v === R[i] ? 1 : s.v >= 0 && s.v === L[i] ? 0 : s.v >= 0 && s.v === R[i] ? 1 : Math.abs(d) < 1e-18 ? 0.5 : Math.max(0, Math.min(1, ((q.at[0] - l[2 * i]!) * wy - (q.at[1] - l[2 * i + 1]!) * wx) / d));
      const c: Vec3 = [A[0] + f * (B[0] - A[0]), A[1] + f * (B[1] - A[1]), A[2] + f * (B[2] - A[2])], o = out[out.length - 1]!;
      if (Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]) > 1e-9) out.push(c);
    }
    out.push(b.at);
    return out;
  }
}
