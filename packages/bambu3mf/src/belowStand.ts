/**
 * Does every piece of a support of ours stand by itself while it is printed? The same bar as for a part (hold.ts): the height reached against the narrow
 * width of what the piece stands on, through the middle of its weight. An upright block has height by width; a piece whose weight lies over the edge
 * of its foot has far more. Pieces that join only further up count each by itself until then.
 *
 * Why: in the first drawings of the kinds, posts of a lid stood alone in the hollow of a part at up to 14.8, and a long wall with its weight over
 * one edge at 3.4. A part came off a real plate at 3.0. What is done about it, in this order:
 * - a tie: a strip two lines wide from the plate up, to the nearest wall that is not part of the piece, no higher than the piece itself and never up
 *   into the part where that hangs lower between the two (`room`); a wall that can only be reached through the part is not taken;
 * - a post of the lid with no wall near is left out: the part bridges there;
 * - a wall with no wall near gets a flat foot on the plate under the middle of its weight.
 * How large things are: `belowDefaults.stand` (packages/defaults). NOT PRINTED: the samples of the support test had no ties or feet.
 */

export interface StandRules {
  /** From this height against narrow width a piece is tied, given a foot or left out (`holdDefaults.lever.brimFrom`). */
  barFrom: number;
  /** Looked at every so much upward; less than `leastMm` of width counts as that. */
  stepMm: number; leastMm: number;
  /** A tie is so wide, goes to a wall at least `wallMm` high, at most `reachMm` away. */
  tie: { thickMm: number; reachMm: number; wallMm: number };
  /** A foot is a square on the plate, so high; half its side is at least `halfMm`, and `overMm` more than the bar asks for. */
  foot: { halfMm: number; highMm: number; overMm: number };
  /** So often it is tried again, since a tie changes what belongs together. */
  passes: number;
}

/** What stands below a part, on a grid: the middle of cell i, j lies at i * cellMm, j * cellMm. */
export interface Columns {
  nx: number; ny: number; cellMm: number;
  /** What stands from the plate up in each cell (walls, teeth, heads): its top, 0 without. */
  top: ArrayLike<number>;
  /** The top of a lid in each cell, 0 without. */
  lidTop?: ArrayLike<number>;
  /** How thick a thin lid is; 0 or left out: a block from the plate. */
  lidThickMm?: number;
  /**
   * How high anything may stand in each cell: `ceiling` of below.ts, with half a tie's width added to its side. Infinity where no part is over it.
   * Left out: the part over it is not known, and a tie or foot is drawn as if there were none. Give it before any of this is used for a real part.
   */
  room?: ArrayLike<number>;
}

export interface Piece {
  /** Height against narrow width at its worst moment, how high it had got then, and the narrow width then. */
  lever: number; atMm: number; wideMm: number;
  /** How high it gets by itself. */
  topMm: number;
  /** It stands on the plate with a lid only: a post of the lid. */
  lidOnly: boolean;
  /** The cells round the edge of what it stands on, and the middle of its weight at the worst moment, mm. */
  foot: number[]; weight: [number, number];
}

type P2 = [number, number];
const hullOf = (p: P2[]): P2[] => {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o: P2, a: P2, b: P2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q: P2[]): P2[] => { const h: P2[] = []; for (const v of q) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, v) <= 0) h.pop(); h.push(v); } h.pop(); return h; };
  return s.length < 3 ? s : [...half(s), ...half(s.reverse())];
};
/** How far inside the hull a place lies: the way to its nearest side, below zero outside. */
const insideBy = (hull: P2[], x: number, y: number): number => (hull.length < 3 ? 0 : hull.reduce((least, a, i) => {
  const b = hull[(i + 1) % hull.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return l ? Math.min(least, ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / l) : least;
}, Infinity));

const solidAt = ({ top, lidTop, lidThickMm = 0 }: Columns) => (j: number, z: number): boolean => top[j]! > z || (!!lidTop && lidTop[j]! > z && (lidThickMm <= 0 || lidTop[j]! - lidThickMm <= z));
/** The four cells beside a cell that lie on the grid. */
const beside = (j: number, nx: number, n: number): number[] => { const x = j % nx, out: number[] = []; if (j >= nx) out.push(j - nx); if (j + nx < n) out.push(j + nx); if (x) out.push(j - 1); if (x < nx - 1) out.push(j + 1); return out; };

/** Every piece that stands on the plate, the one that stands worst first. */
export function piecesOf(s: Columns, r: Pick<StandRules, 'stepMm' | 'leastMm'>): Piece[] {
  const { nx, ny, cellMm: c, top, lidTop } = s, n = nx * ny, solid = solidAt(s), reach = Math.ceil(r.stepMm / c);
  let high = 0;
  for (let j = 0; j < n; j++) high = Math.max(high, top[j]!, lidTop ? lidTop[j]! : 0);
  interface Body { up: number; sum: number; sx: number; sy: number; base: number[]; hull: P2[] | null; lid: boolean; worst: number; at: number; wide: number; top: number; cx: number; cy: number }
  const bodies: Body[] = [], root = (i: number): number => { while (bodies[i]!.up !== i) i = bodies[i]!.up; return i; };
  let before = new Int32Array(n);
  /** The piece that was printed within one step sideways of these cells a level lower, -1 if none. */
  const near = (q: readonly number[], was: Int32Array): number => {
    for (const j of q) { const x = j % nx, y = (j - x) / nx; for (let v = Math.max(0, y - reach); v <= Math.min(ny - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(nx - 1, x + reach); u++) if (was[v * nx + u]) return was[v * nx + u]! - 1; }
    return -1;
  };
  for (let k = 0; ; k++) {
    const z = k ? k * r.stepMm : Math.min(0.1, r.stepMm / 2);
    if (z >= high) break;
    const label = new Uint8Array(n), now = new Int32Array(n), here = new Set<number>();
    for (let first = 0; first < n; first++) {
      if (label[first] || !solid(first, z)) continue;
      const q = [first];
      label[first] = 1;
      for (let h = 0; h < q.length; h++) for (const t of beside(q[h]!, nx, n)) if (!label[t] && solid(t, z)) { label[t] = 1; q.push(t); }
      // on which pieces it stands: straight below, or (a thin lid that climbs) within one step sideways
      const below = new Set<number>();
      for (const j of q) if (before[j]) below.add(root(before[j]! - 1));
      if (k && !below.size) { const o = near(q, before); if (o >= 0) below.add(root(o)); }
      let me: number;
      if (!below.size) {
        me = bodies.length;
        // what begins in the air has no foot: it is not a piece on the plate
        bodies.push({ up: me, sum: 0, sx: 0, sy: 0, base: k ? [] : q.filter((j) => beside(j, nx, n).length < 4 || beside(j, nx, n).some((t) => !solid(t, z))), hull: null, lid: !k && q.every((j) => !(top[j]! > z)), worst: 0, at: 0, wide: 0, top: 0, cx: 0, cy: 0 });
      } else {
        const [first2, ...rest] = [...below];
        me = first2!;
        for (const o of rest) { const a = bodies[me]!, b = bodies[o]!; b.up = me; a.sum += b.sum; a.sx += b.sx; a.sy += b.sy; if (b.base.length) { a.base = [...a.base, ...b.base]; a.hull = null; a.lid &&= b.lid; } }
      }
      const b = bodies[me]!;
      for (const j of q) { b.sum++; b.sx += j % nx; b.sy += Math.floor(j / nx); now[j] = me + 1; }
      here.add(me);
    }
    for (const i of here) {
      const b = bodies[i]!;
      if (!b.base.length) continue;
      b.hull ??= hullOf(b.base.map((j) => [(j % nx) * c, Math.floor(j / nx) * c]));
      const cx = (b.sx / b.sum) * c, cy = (b.sy / b.sum) * c, wide = Math.max(r.leastMm, 2 * (insideBy(b.hull, cx, cy) + c / 2)), h = Math.min(high, z + r.stepMm / 2), lever = h / wide;
      b.top = h;
      if (lever > b.worst) { b.worst = lever; b.at = h; b.wide = wide; b.cx = cx; b.cy = cy; }
    }
    before = now;
  }
  return bodies.filter((b) => b.base.length).map((b): Piece => ({ lever: b.worst, atMm: b.at, wideMm: b.wide, topMm: b.top, lidOnly: b.lid, foot: b.base, weight: [b.cx, b.cy] })).sort((p, q) => q.lever - p.lever);
}

export interface Steadied {
  /** The columns and the lid with ties and feet added and lone posts of the lid taken away. */
  top: Float32Array; lidTop: Float32Array;
  /** Every piece as it stood before, and as it stands now; the worst first. */
  before: Piece[]; pieces: Piece[];
  ties: number; feet: number;
  /** Lid left out, since nothing near could steady it. */
  leftOutMm2: number;
}

/** Ties, feet and posts left out, until no piece stands at the bar or over it (or `passes` are used up: look at `pieces[0].lever`). */
export function steadied(s: Columns, r: StandRules): Steadied {
  const { nx, ny, cellMm: c } = s, n = nx * ny, top = Float32Array.from(s.top), lidTop = s.lidTop ? Float32Array.from(s.lidTop) : new Float32Array(n);
  const now: Columns = { ...s, top, lidTop }, solid = solidAt(now), before = piecesOf(now, r);
  let pieces = before, ties = 0, feet = 0, leftOutMm2 = 0;
  const room = (j: number): number => s.room?.[j] ?? Infinity;
  /** The cells of a strip from x, y to cell `to`, or null where the part leaves less room than a foot is high on the way. */
  const strip = (x0: number, y0: number, to: number, far: number): number[] | null => {
    const tx = to % nx, ty = Math.floor(to / nx), steps = Math.max(1, Math.ceil((far / c) * 2)), half = r.tie.thickMm / 2 / c, k = Math.ceil(half), cells = new Set<number>();
    for (let q = 0; q <= steps; q++) { const x = x0 + ((tx - x0) * q) / steps, y = y0 + ((ty - y0) * q) / steps; for (let v = -k; v <= k; v++) for (let u = -k; u <= k; u++) { const i = Math.round(x) + u, j = Math.round(y) + v; if (i < 0 || j < 0 || i >= nx || j >= ny || Math.hypot(i - x, j - y) > half + 0.5) continue; if (room(j * nx + i) < r.foot.highMm) return null; cells.add(j * nx + i); } }
    return [...cells];
  };
  /** All cells of the piece that stands on these cells, at the plate. */
  const whole = (foot: readonly number[]): Set<number> => { const z = Math.min(0.1, r.stepMm / 2), q = [...foot], seen = new Set(q); for (let h = 0; h < q.length; h++) for (const t of beside(q[h]!, nx, n)) if (!seen.has(t) && solid(t, z)) { seen.add(t); q.push(t); } return seen; };
  for (let pass = 0; pass < r.passes && pieces.length && pieces[0]!.lever >= r.barFrom; pass++) {
    for (const b of pieces) {
      if (b.lever < r.barFrom) break;
      const own = whole(b.foot), mx = b.foot.reduce((t, j) => t + (j % nx), 0) / b.foot.length, my = b.foot.reduce((t, j) => t + Math.floor(j / nx), 0) / b.foot.length, far = Math.ceil(r.tie.reachMm / c);
      let to = -1, least = Infinity, way: number[] = [];
      for (let v = Math.max(0, Math.round(my) - far); v <= Math.min(ny - 1, Math.round(my) + far); v++) for (let u = Math.max(0, Math.round(mx) - far); u <= Math.min(nx - 1, Math.round(mx) + far); u++) {
        const j = v * nx + u, d = Math.hypot(u - mx, v - my) * c;
        if (!(d < least && d <= r.tie.reachMm && top[j]! >= r.tie.wallMm && !own.has(j))) continue;
        const cells = strip(mx, my, j, d);
        if (cells) { least = d; to = j; way = cells; }
      }
      if (to >= 0) {
        // a strip from the middle of its foot to that wall, as high as the piece, never higher than it or than the part over it leaves room for
        const high = Math.min(Math.max(b.topMm, r.tie.wallMm), Math.max(top[to]!, r.tie.wallMm));
        for (const j of way) top[j] = Math.max(top[j]!, Math.min(high, room(j)));
        ties++;
      } else if (b.lidOnly) {
        for (const j of own) if (lidTop[j]! > 0 && !(top[j]! > 0)) { lidTop[j] = 0; leftOutMm2 += c * c; }
      } else {
        // under the middle of its weight, and far enough to reach the piece itself
        const cx = b.weight[0] / c, cy = b.weight[1] / c, away = b.foot.reduce((d, j) => Math.min(d, Math.max(Math.abs((j % nx) - cx), Math.abs(Math.floor(j / nx) - cy))), Infinity);
        const half = Math.max(Math.max(r.foot.halfMm, (b.topMm / r.barFrom + r.foot.overMm) / 2) / c, away + 1);
        for (let v = Math.max(0, Math.floor(cy - half)); v <= Math.min(ny - 1, Math.ceil(cy + half)); v++) for (let u = Math.max(0, Math.floor(cx - half)); u <= Math.min(nx - 1, Math.ceil(cx + half)); u++) if (room(v * nx + u) >= r.foot.highMm) top[v * nx + u] = Math.max(top[v * nx + u]!, r.foot.highMm);
        feet++;
      }
    }
    pieces = piecesOf(now, r);
  }
  return { top, lidTop, before, pieces, ties, feet, leftOutMm2 };
}
