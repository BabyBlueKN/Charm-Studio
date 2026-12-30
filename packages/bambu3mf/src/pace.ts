/**
 * How long a nozzle takes along a line that bends (for estimate.ts), reckoned as Bambu Studio's own clock does it: a corner is taken as fast as the jerk of the
 * axes allows, and between two corners the head speeds up and slows down again. The outline of a real figure bends every half millimetre, so its walls are far from their speed
 * most of the way, while those of a cup are not. Compared move by move with the G-code of sliced figures (tools/bambu/where-time.ts).
 */
/** From one point to the next, with the ways it sets out and arrives. */
export interface Piece { long: number; inX: number; inY: number; outX: number; outY: number }

/** `long` mm that begin and end at `end` mm/s, at `v` at most: s. */
export function stretch(long: number, v: number, a: number, end: number): number {
  const slow = Math.min(end, v), ramps = (v * v - slow * slow) / a;
  if (ramps <= long) return (2 * (v - slow)) / a + (long - ramps) / v;
  return (2 * (Math.sqrt(slow * slow + a * long) - slow)) / a;
}

/** The greatest distance of the points between i and j from the straight line or the arc between them is within `fit`. */
function arcOver(p: ArrayLike<number>, i: number, j: number, fit: number): { r: number; x: number; y: number; turn: number } | null {
  const m = (i + j) >> 1, ax = p[2 * i]!, ay = p[2 * i + 1]!, bx = p[2 * m]! - ax, by = p[2 * m + 1]! - ay, cx = p[2 * j]! - ax, cy = p[2 * j + 1]! - ay, d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-9) return null;
  const b = bx * bx + by * by, c = cx * cx + cy * cy, ux = (cy * b - by * c) / d, uy = (bx * c - cx * b) / d, r = Math.hypot(ux, uy);
  if (r > 1000) return null;
  const x = ax + ux, y = ay + uy, side = Math.sign(d);
  for (let k = i; k < j; k++) {
    const x0 = p[2 * k]! - x, y0 = p[2 * k + 1]! - y, x1 = p[2 * k + 2]! - x, y1 = p[2 * k + 3]! - y;
    if (Math.abs(Math.hypot(x1, y1) - r) > fit || Math.abs(Math.hypot(x0 + x1, y0 + y1) / 2 - r) > fit || (x0 * y1 - y0 * x1) * side <= 0) return null;
  }
  return { r, x, y, turn: side };
}
function straightOver(p: ArrayLike<number>, i: number, j: number, fit: number): boolean {
  const ax = p[2 * i]!, ay = p[2 * i + 1]!, dx = p[2 * j]! - ax, dy = p[2 * j + 1]! - ay, l = Math.hypot(dx, dy);
  if (!l) return false;
  for (let k = i + 1; k < j; k++) { const x = p[2 * k]! - ax, y = p[2 * k + 1]! - ay, on = (x * dx + y * dy) / l; if (Math.abs(x * dy - y * dx) / l > fit || on < -fit || on > l + fit) return false; }
  return true;
}
/** Points (x, y, x, y ...) as the slicer writes them: arcs where they fit, else straight lines without the points that hardly count. */
export function piecesOf(p: ArrayLike<number>, fit: number, arcs: boolean): Piece[] {
  const n = p.length / 2, out: Piece[] = [];
  /** The farthest point it still fits to: doubled, then halved. */
  const reach = (i: number, least: number, ok: (j: number) => boolean): number => {
    let good = i, step = least;
    while (good + step < n && ok(good + step)) { good += step; step = Math.max(1, good - i); }
    if (good === i) return i;
    for (step >>= 1; step >= 1; step >>= 1) if (good + step < n && ok(good + step)) good += step;
    return good;
  };
  for (let i = 0; i + 1 < n;) {
    const flat = Math.max(i + 1, reach(i, 1, (j) => straightOver(p, i, j, fit))), round = !arcs ? i : reach(i, 3, (j) => arcOver(p, i, j, fit) !== null), arc = round > flat ? arcOver(p, i, round, fit) : null, j = arc ? round : flat, x0 = p[2 * i]!, y0 = p[2 * i + 1]!, x1 = p[2 * j]!, y1 = p[2 * j + 1]!;
    if (arc) {
      const { r, x, y, turn } = arc; let long = 0;
      for (let k = i; k < j; k++) long += Math.hypot(p[2 * k + 2]! - p[2 * k]!, p[2 * k + 3]! - p[2 * k + 1]!);
      out.push({ long, inX: (-turn * (y0 - y)) / r, inY: (turn * (x0 - x)) / r, outX: (-turn * (y1 - y)) / r, outY: (turn * (x1 - x)) / r });
    } else { const long = Math.hypot(x1 - x0, y1 - y0); if (long > 0) out.push({ long, inX: (x1 - x0) / long, inY: (y1 - y0) / long, outX: (x1 - x0) / long, outY: (y1 - y0) / long }); }
    i = j;
  }
  return out;
}
/** Along pieces one after another at `v` at most, from standing to standing: s. */
export function paced(pieces: readonly Piece[], v: number, a: number, jerk: number): number {
  const n = pieces.length, at = new Float64Array(n + 1);
  if (!n) return 0;
  // As fast round each corner as the axis that changes most allows.
  at[0] = at[n] = Math.min(v, jerk);
  for (let i = 1; i < n; i++) { const a = pieces[i - 1]!, b = pieces[i]!, most = Math.max(Math.abs(b.inX - a.outX), Math.abs(b.inY - a.outY)); at[i] = most * v > jerk ? jerk / most : v; }
  for (let i = n - 1; i >= 0; i--) at[i] = Math.min(at[i]!, Math.sqrt(at[i + 1]! ** 2 + 2 * a * pieces[i]!.long));
  let s = 0;
  for (let i = 0; i < n; i++) {
    const from = at[i]!, long = pieces[i]!.long, to = (at[i + 1] = Math.min(at[i + 1]!, Math.sqrt(from * from + 2 * a * long))), top = Math.min(v, Math.sqrt((2 * a * long + from * from + to * to) / 2));
    s += (2 * top - from - to) / a + Math.max(0, long - (2 * top * top - from * from - to * to) / (2 * a)) / top;
  }
  return s;
}

/**
 * One wave of a gyroid as Bambu Studio draws it (its `FillGyroid`), again and again: at a height `z` from 0 to 2 pi, for lines `apart` mm from each other as the pattern
 * counts them. Every line of it bends all the way, so it takes far longer than a straight one.
 */
function wave(z: number, apart: number, wide: number, times: number): number[] {
  const sin = Math.sin(z), cos = Math.cos(z), up = Math.abs(sin) <= Math.abs(cos), near = (Math.min(wide / 2, 0.2) / apart) ** 2;
  const f = (x: number): number => {
    const turn = up ? (cos < 0 ? Math.PI : 0) + Math.PI : sin < 0 ? Math.PI : 0, a = up ? Math.sin(x + turn) : Math.cos(x + turn), b = up ? -cos : -sin, c = up ? sin * Math.cos(x + turn) : cos * Math.sin(x + turn + Math.PI), r = Math.hypot(a, b);
    return Math.asin(a / r) + Math.asin(c / r) + (up ? Math.PI : Math.PI / 2);
  };
  let points = [0, 1, 2, 3, 4].map((k): [number, number] => [(k * Math.PI) / 2, f((k * Math.PI) / 2)]);
  for (let more = true; more;) {
    more = false;
    const next: typeof points = [points[0]!];
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1]!, [x1, y1] = points[i]!, x = (x0 + x1) / 2, y = f(x);
      if (Math.abs((x - x0) * (y - y1) - (y - y0) * (x - x1)) > near) { next.push([x, y]); more = true; }
      next.push(points[i]!);
    }
    points = next;
  }
  const out: number[] = [];
  for (let k = 0; k < times; k++) for (const [x, y] of k ? points.slice(1) : points) out.push(apart * (x + 2 * Math.PI * k), apart * y);
  return out;
}
/** Six waves of a gyroid at some of its heights. `share`: how full it is, 0 to 1; `line`: how far apart lines lie that touch. */
export function gyroid(share: number, line: number, wide: number, fit: number, arcs: boolean): Piece[][] {
  const apart = line / (2.44 * share);
  return Array.from({ length: 8 }, (_, k) => piecesOf(wave(((k + 0.5) * Math.PI) / 8, apart, wide, 6), fit, arcs));
}
