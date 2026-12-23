/**
 * The snapping engine (W-08): where a moved or resized box goes when it comes close to something
 * worth lining up with. Pure maths in millimetres, with no knowledge of the document, the screen
 * or React, so the 2D view, the 3D handles and the sketch editor share it.
 *
 * The caller builds a scene once per gesture and asks for a result on every pointer move.
 * Nothing moves further than `toleranceMm` (a few screen pixels) from where the pointer put it.
 * The nearest snap wins; the grid is used only on an axis where nothing else is in reach. A caller
 * that passes back what was `held` gets no flicker between two targets that are close together.
 *
 * `snapMove` and `snapScale` are for the plane (2D view, sketch), `snapPart`, `snapTurn` and
 * `snapSize` for the handles of the 3D view.
 */
export type XY = [number, number];
export interface Box {
  min: XY;
  max: XY;
}
type Axis = 0 | 1;
/** A box in the plane or in space. */
interface AnyBox {
  min: readonly number[];
  max: readonly number[];
}

/** What pieces snap to besides the grid. */
export interface SnapKinds {
  /** Bounding-box edges and centres of other pieces and of the outline (both axes: corners). */
  edges: boolean;
  /** Corners and straight-segment midpoints on the paths of other pieces. */
  points: boolean;
  /** Equal gaps between three or more pieces in a row or column. */
  spacing: boolean;
  /** A margin kept inside the outline. */
  inset: boolean;
}

export interface SnapScene {
  /** Bounding boxes of the pieces that stay put. */
  boxes: readonly Box[];
  /** Bounding box of the whole outline: an alignment target, never part of a row of pieces. */
  frame: Box | null;
  /** Path corners and midpoints of the pieces that stay put, sorted by x (see `sortPoints`). */
  points: readonly XY[];
  /** Closed outline contours, for the margin. */
  outline: readonly (readonly XY[])[];
}

export interface SnapOptions {
  kinds: SnapKinds;
  /** Grid step in mm, or null when grid snapping is off. */
  gridMm: number | null;
  /** Margin kept inside the outline, mm. */
  insetMm: number;
  /** How far a snap may pull, mm (a screen-pixel radius divided by the zoom). */
  toleranceMm: number;
  /** Snapping suspended (Alt held): the gesture is returned unchanged. */
  off?: boolean;
  /** What the result before this one in the same gesture held on to (`NOTHING_HELD` at first). */
  held?: Held;
}

/**
 * Where the last result put the low side of the box on each axis, if a target held it there. A new
 * target must be nearer than the held one by a share of the reach, so a hand that shakes between
 * two of them, or at the end of the reach, does not make the piece jump.
 */
export type Held = readonly (number | null | undefined)[];
export const NOTHING_HELD: Held = [];

/** One of the equal gaps: from `from` to `to` along `axis`, drawn at `at` on the other axis. */
export interface SnapGap {
  axis: Axis;
  from: number;
  to: number;
  at: number;
}

/** What to draw for a snap. */
export interface SnapGuides {
  /** A vertical line at x and a horizontal line at y. */
  guideX: number | null;
  guideY: number | null;
  /** The path corner or midpoint that was hit. */
  point: XY | null;
  /** The equal gaps. */
  gaps: SnapGap[];
  /** True when a side rests on the outline margin. */
  inset: boolean;
  /** What holds the box now, for the next call. */
  held?: Held;
}
export interface MoveSnap extends SnapGuides {
  dx: number;
  dy: number;
}
export interface ScaleSnap extends SnapGuides {
  k: number;
}

export const NO_GUIDES: SnapGuides = { guideX: null, guideY: null, point: null, gaps: [], inset: false };

/** Numerical slack when comparing positions that should be equal, mm. */
const EPS = 1e-9;
/** Gaps that agree to this are shown as equal, mm. */
const SAME_GAP = 1e-6;
/** How much further away than the held target a new one counts, as a share of the reach. */
const HOLD = 0.25;

/** How far a target at `to` counts as being, `gap` away from where the pointer put the box. */
const counted = (gap: number, to: number, held: Held | undefined, axis: number, tol: number): number => {
  const h = held?.[axis];
  return !held || (h !== null && h !== undefined && Math.abs(h - to) <= SAME_GAP) ? gap : gap + HOLD * tol;
};
/** Leaves out what holds nothing. */
const holding = (held: Held): { held?: Held } => (held.some((h) => h !== null) ? { held } : {});

const mid = (b: AnyBox, axis: number) => (b.min[axis]! + b.max[axis]!) / 2;
const shift = (b: Box, dx: number, dy: number): Box => ({ min: [b.min[0] + dx, b.min[1] + dy], max: [b.max[0] + dx, b.max[1] + dy] });
const other = (axis: Axis): Axis => (axis === 0 ? 1 : 0);

/** The grid position nearest `v`. */
export const gridValue = (v: number, step: number): number => Math.round(v / step) * step;
/** The grid point nearest `p`. */
export const gridPoint = (p: XY, step: number): XY => [gridValue(p[0], step), gridValue(p[1], step)];

/** Order points for a `SnapScene`. */
export const sortPoints = (pts: readonly XY[]): XY[] => [...pts].sort((a, b) => a[0] - b[0]);

/**
 * The points of a path worth snapping to: its corners (turning by at least `cornerDeg`), the ends
 * of an open path, and the midpoint of every straight run between two of those. The many small
 * steps of a drawn curve are not corners, so a smooth shape does not pull from every side.
 */
export function featurePoints(path: readonly (readonly [number, number])[], closed: boolean, cornerDeg: number): XY[] {
  const p = path.filter((q, i) => i === 0 || Math.hypot(q[0] - path[i - 1]![0], q[1] - path[i - 1]![1]) > EPS);
  if (closed && p.length > 1 && Math.hypot(p[0]![0] - p.at(-1)![0], p[0]![1] - p.at(-1)![1]) <= EPS) p.pop();
  const n = p.length;
  if (n < 2) return p.map((q) => [q[0], q[1]]);
  const corners: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      corners.push(i);
      continue;
    }
    const a = p[(i + n - 1) % n]!, b = p[i]!, c = p[(i + 1) % n]!;
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    if (Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) >= (cornerDeg * Math.PI) / 180) corners.push(i);
  }
  const out: XY[] = corners.map((i) => [p[i]![0], p[i]![1]]);
  const runs = closed ? corners.length : corners.length - 1;
  for (let r = 0; r < runs; r++) {
    const from = corners[r]!, to = corners[(r + 1) % corners.length]!;
    const a = p[from]!, b = p[to]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len <= EPS) continue;
    let straight = true;
    for (let i = (from + 1) % n; i !== to && straight; i = (i + 1) % n) {
      straight = Math.abs((b[0] - a[0]) * (p[i]![1] - a[1]) - (b[1] - a[1]) * (p[i]![0] - a[0])) / len <= 1e-3;
    }
    if (straight) out.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  return out;
}

// ---- equal spacing

type Span = [number, number];

const overlap = (a: AnyBox, b: AnyBox, axis: number) => a.min[axis]! < b.max[axis]! - EPS && a.max[axis]! > b.min[axis]! + EPS;

/**
 * The pieces in line with `box` along `axis`, as spans in order; overlapping pieces count as one.
 * A piece around `box` is its background, and a piece inside another belongs to that one: neither
 * takes part in the row.
 */
function rowSpans(box: AnyBox, axis: number, boxes: readonly AnyBox[]): Span[] {
  const holds = (a: AnyBox, b: AnyBox) => a.min.every((v, i) => v <= b.min[i]! && a.max[i]! >= b.max[i]!);
  const near = boxes.filter((o) => o.min.every((_, c) => c === axis || overlap(o, box, c)) && !holds(o, box));
  const spans: Span[] = [];
  for (const o of near.sort((a, b) => a.min[axis]! - b.min[axis]!)) {
    const last = spans.at(-1);
    if (last && o.min[axis]! <= last[1] + EPS) last[1] = Math.max(last[1], o.max[axis]!);
    else spans.push([o.min[axis]!, o.max[axis]!]);
  }
  return spans;
}

/** Positions of the low side of a box `size` wide that make its gaps equal to others in the row. */
function spacedPositions(spans: readonly Span[], size: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < spans.length; i++) {
    const a = spans[i]!, b = spans[i + 1]!, gap = b[0] - a[1];
    if (gap > size + EPS) out.push((a[1] + b[0] - size) / 2);
    const next = spans[i + 2], prev = spans[i - 1];
    if (!next || next[0] >= b[1] + gap + size - EPS) out.push(b[1] + gap);
    if (!prev || prev[1] <= a[0] - gap - size + EPS) out.push(a[0] - gap - size);
  }
  return out;
}

/** The run of equal gaps that `box` is part of along `axis` (two gaps or more), else nothing. */
function equalRun(box: AnyBox, axis: number, boxes: readonly AnyBox[]): Span[] {
  const spans = rowSpans(box, axis, boxes), lo = box.min[axis]!, hi = box.max[axis]!;
  if (spans.length < 2 || spans.some((s) => s[0] < hi - EPS && s[1] > lo + EPS)) return [];
  const all = [...spans, [lo, hi] as Span].sort((a, b) => a[0] - b[0]);
  const me = all.findIndex((s) => s[0] === lo && s[1] === hi);
  const gap = (i: number) => all[i + 1]![0] - all[i]![1];
  // Gap i lies between spans i and i + 1; the box touches gaps me - 1 and me.
  for (const start of [me - 1, me]) {
    if (start < 0 || start + 1 >= all.length || gap(start) <= SAME_GAP) continue;
    const g = gap(start);
    let a = start, b = start;
    while (a > 0 && Math.abs(gap(a - 1) - g) <= SAME_GAP) a--;
    while (b + 2 < all.length && Math.abs(gap(b + 1) - g) <= SAME_GAP) b++;
    if (b > a) return Array.from({ length: b - a + 1 }, (_, i): Span => [all[a + i]![1], all[a + i + 1]![0]]);
  }
  return [];
}
const equalGaps = (box: Box, axis: Axis, boxes: readonly Box[]): SnapGap[] => equalRun(box, axis, boxes).map(([from, to]) => ({ axis, from, to, at: mid(box, other(axis)) }));

// ---- the outline margin

/**
 * Where a box side travelling in direction `dir` along `axis` first comes within `r` of the
 * outline, looking only beyond `from`. The side spans `lo`..`hi` on the other axis. Exact: each
 * outline edge grown by `r` is two discs and two parallel edges.
 */
function marginStop(outline: SnapScene['outline'], axis: Axis, dir: 1 | -1, from: number, lo: number, hi: number, r: number): number | null {
  const c = other(axis);
  // A side that only touches the grown edge lengthways is not stopped by it.
  lo += EPS;
  hi -= EPS;
  if (lo > hi) lo = hi = (lo + hi) / 2;
  let best = Infinity;
  const hit = (u: number) => {
    if (u > from * dir + EPS && u < best) best = u;
  };
  for (const ring of outline) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
      const pu = p[axis] * dir, pv = p[c], qu = q[axis] * dir, qv = q[c];
      if (Math.max(pv, qv) + r < lo || Math.min(pv, qv) - r > hi) continue;
      const dv = pv < lo ? lo - pv : pv > hi ? pv - hi : 0;
      if (dv <= r) hit(pu - Math.sqrt(r * r - dv * dv));
      const len = Math.hypot(qu - pu, qv - pv);
      if (len <= EPS) continue;
      for (const side of [1, -1]) {
        const ou = (side * r * (qv - pv)) / len, ov = (-side * r * (qu - pu)) / len;
        let au = pu + ou, av = pv + ov, bu = qu + ou, bv = qv + ov;
        if (av > bv) [au, av, bu, bv] = [bu, bv, au, av];
        if (bv < lo || av > hi) continue;
        const at = (v: number) => (bv - av <= EPS ? Math.min(au, bu) : au + ((bu - au) * (v - av)) / (bv - av));
        hit(at(Math.max(av, lo)));
        hit(at(Math.min(bv, hi)));
      }
    }
  }
  return best === Infinity ? null : best * dir;
}

/** Shortest distance from a solid box to the straight edge p–q (0 when they touch or cross). */
function edgeDistance(b: Box, p: XY, q: XY): number {
  // Clip the edge to the box: anything left means they cross.
  let t0 = 0, t1 = 1;
  for (const a of [0, 1] as const) {
    const d = q[a] - p[a];
    if (d === 0) {
      if (p[a] < b.min[a] || p[a] > b.max[a]) t1 = -1;
      continue;
    }
    const s = (b.min[a] - p[a]) / d, e = (b.max[a] - p[a]) / d;
    t0 = Math.max(t0, Math.min(s, e));
    t1 = Math.min(t1, Math.max(s, e));
  }
  if (t0 <= t1) return 0;
  const toBox = (c: XY) => Math.hypot(Math.max(b.min[0] - c[0], 0, c[0] - b.max[0]), Math.max(b.min[1] - c[1], 0, c[1] - b.max[1]));
  let best = Math.min(toBox(p), toBox(q));
  const ux = q[0] - p[0], uy = q[1] - p[1], len2 = ux * ux + uy * uy;
  if (len2 > 0) {
    for (const x of [b.min[0], b.max[0]]) {
      for (const y of [b.min[1], b.max[1]]) {
        const t = Math.min(1, Math.max(0, ((x - p[0]) * ux + (y - p[1]) * uy) / len2));
        best = Math.min(best, Math.hypot(x - p[0] - t * ux, y - p[1] - t * uy));
      }
    }
  }
  return best;
}

const outlineEdges = (outline: SnapScene['outline']): (readonly [XY, XY])[] => outline.flatMap((ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const));

/** Shortest distance from a solid box to the outline's line (0 when they cross). */
export const outlineClearance = (b: Box, outline: SnapScene['outline']): number => outlineEdges(outline).reduce((m, [p, q]) => Math.min(m, edgeDistance(b, p, q)), Infinity);

// ---- moving

interface Pull {
  /** The move that lands on the target, mm. */
  d: number;
  /** How far that counts as being from where the pointer put it, mm (see `counted`). */
  gap: number;
  guide: number | null;
}

const nearer = (best: Pull | null, next: Pull, tol: number): Pull | null => (next.gap <= tol + EPS && (!best || next.gap < best.gap - EPS) ? next : best);

/** Alignment lines of the scene on one axis. */
function alignLines(scene: SnapScene, axis: Axis): number[] {
  return (scene.frame ? [scene.frame, ...scene.boxes] : scene.boxes).flatMap((t) => [t.min[axis], mid(t, axis), t.max[axis]]);
}

function pullAxis(box: Box, d: XY, axis: Axis, scene: SnapScene, o: SnapOptions): Pull | null {
  let best: Pull | null = null;
  const gap = (to: number) => counted(Math.abs(to - d[axis]), box.min[axis] + to, o.held, axis, o.toleranceMm);
  if (o.kinds.edges) {
    const own = [box.min[axis], mid(box, axis), box.max[axis]];
    for (const t of alignLines(scene, axis)) for (const v of own) best = nearer(best, { d: t - v, gap: gap(t - v), guide: t }, o.toleranceMm);
  }
  if (o.kinds.spacing) {
    const spans = rowSpans(shift(box, d[0], d[1]), axis, scene.boxes);
    for (const at of spacedPositions(spans, box.max[axis] - box.min[axis])) {
      best = nearer(best, { d: at - box.min[axis], gap: gap(at - box.min[axis]), guide: null }, o.toleranceMm);
    }
  }
  return best;
}

/** The move along `axis` that puts a side on the outline margin, the other axis already placed. */
function pullInset(box: Box, d: XY, raw: number, axis: Axis, scene: SnapScene, o: SnapOptions): Pull | null {
  if (!o.kinds.inset || !(o.insetMm >= 0) || !scene.outline.length) return null;
  const c = other(axis);
  const lo = box.min[c] + d[c], hi = box.max[c] + d[c], centre = mid(box, axis) + raw;
  let best: Pull | null = null;
  for (const dir of [1, -1] as const) {
    const stop = marginStop(scene.outline, axis, dir, centre, lo, hi, o.insetMm);
    if (stop === null) continue;
    const side = dir > 0 ? box.max[axis] : box.min[axis];
    best = nearer(best, { d: stop - side, gap: counted(Math.abs(side + raw - stop), box.min[axis] + stop - side, o.held, axis, o.toleranceMm), guide: null }, o.toleranceMm);
  }
  return best;
}

/** The path point nearest to one of the moved box's own points, within reach on the plane. */
function pullPoint(box: Box, own: readonly XY[], d: XY, scene: SnapScene, o: SnapOptions): { d: XY; gap: number; at: XY } | null {
  const pts = scene.points;
  if (!o.kinds.points || !pts.length) return null;
  const xs = [box.min[0], mid(box, 0), box.max[0]], ys = [box.min[1], mid(box, 1), box.max[1]];
  const mine = [...xs.flatMap((x) => ys.map((y): XY => [x, y])), ...own];
  let best: { d: XY; gap: number; at: XY } | null = null;
  for (const m of mine) {
    const x = m[0] + d[0], y = m[1] + d[1], reach = o.toleranceMm + EPS;
    let a = 0, b = pts.length;
    while (a < b) {
      const h = (a + b) >> 1;
      if (pts[h]![0] < x - reach) a = h + 1;
      else b = h;
    }
    for (; a < pts.length && pts[a]![0] <= x + reach; a++) {
      const t = pts[a]!, far = Math.hypot(t[0] - x, t[1] - y);
      const gap = Math.max(...([0, 1] as const).map((c) => counted(far, box.min[c] + t[c] - m[c], o.held, c, o.toleranceMm)));
      if (gap <= reach && (!best || gap < best.gap - EPS)) best = { d: [t[0] - m[0], t[1] - m[1]], gap, at: t };
    }
  }
  return best;
}

/**
 * Snap the move (dx, dy) of `box`. `own` holds path points of the moved pieces that may land on
 * path points of the others, where the box was before the move.
 */
export function snapMove(box: Box, own: readonly XY[], dx: number, dy: number, scene: SnapScene, o: SnapOptions): MoveSnap {
  const raw: XY = [dx, dy];
  if (o.off) return { dx, dy, ...NO_GUIDES };
  const tol = o.toleranceMm;
  const pulls = [pullAxis(box, raw, 0, scene, o), pullAxis(box, raw, 1, scene, o)] as const;
  const showGaps = (x: number, y: number) => (o.kinds.spacing ? ([0, 1] as const).flatMap((a) => equalGaps(shift(box, x, y), a, scene.boxes)) : []);

  // A point fixes both axes; it wins unless aligning both axes separately is a smaller pull.
  const pt = pullPoint(box, own, raw, scene, o);
  if (pt && pt.gap <= Math.hypot(pulls[0]?.gap ?? tol, pulls[1]?.gap ?? tol) + EPS) {
    return { dx: pt.d[0], dy: pt.d[1], ...NO_GUIDES, point: pt.at, gaps: showGaps(pt.d[0], pt.d[1]), held: [box.min[0] + pt.d[0], box.min[1] + pt.d[1]] };
  }

  const onGrid = (axis: Axis): number => {
    if (!o.gridMm || !(o.gridMm > 0)) return raw[axis];
    const c = mid(box, axis), d = gridValue(c + raw[axis], o.gridMm) - c;
    return Math.abs(d - raw[axis]) <= tol + EPS ? d : raw[axis];
  };
  const d: XY = [pulls[0]?.d ?? onGrid(0), pulls[1]?.d ?? onGrid(1)];
  const guide: [number | null, number | null] = [pulls[0]?.guide ?? null, pulls[1]?.guide ?? null];
  const caught = [!!pulls[0], !!pulls[1]];

  // The margin depends on where the box is across the outline, so it is worked out last, for the
  // axis with the nearer stop first.
  const stops = ([0, 1] as const)
    .map((axis) => ({ axis, pull: pullInset(box, d, raw[axis], axis, scene, o) }))
    .filter((s) => s.pull && s.pull.gap < (pulls[s.axis]?.gap ?? Infinity) - EPS)
    .sort((a, b) => a.pull!.gap - b.pull!.gap);
  const first = stops[0];
  if (first) {
    d[first.axis] = first.pull!.d;
    guide[first.axis] = null;
    caught[first.axis] = true;
    const second = stops[1];
    if (second) {
      // Both sides rest on the margin only where that leaves the first one in place (a corner).
      const again = pullInset(box, d, raw[second.axis], second.axis, scene, o);
      // (Where the box already touches through the same corner there is nothing left to do.)
      if (again && Math.abs(again.d - d[second.axis]) > SAME_GAP && again.gap < (pulls[second.axis]?.gap ?? Infinity) - EPS) {
        const both: XY = [...d];
        both[second.axis] = again.d;
        const check = pullInset(box, both, raw[first.axis], first.axis, scene, o);
        if (check && Math.abs(check.d - d[first.axis]) <= EPS * 10) {
          d[second.axis] = again.d;
          guide[second.axis] = null;
          caught[second.axis] = true;
        }
      }
    }
  }
  return { dx: d[0], dy: d[1], guideX: guide[0], guideY: guide[1], point: null, gaps: showGaps(d[0], d[1]), inset: !!first, ...holding(caught.map((c, a) => (c ? box.min[a as Axis] + d[a as Axis] : null))) };
}

// ---- resizing

/**
 * Snap a uniform resize of `box` by `k` about its corner `anchor`: one of the two moving sides
 * lands on a target and the other follows in proportion.
 */
export function snapScale(box: Box, anchor: XY, k: number, scene: SnapScene, o: SnapOptions): ScaleSnap {
  if (o.off) return { k, ...NO_GUIDES };
  const tol = o.toleranceMm;
  // The moving side on each axis: the one that is not at the anchor.
  const side = ([0, 1] as const).map((a) => (Math.abs(box.max[a] - anchor[a]) >= Math.abs(box.min[a] - anchor[a]) ? box.max[a] : box.min[a])) as XY;
  const arm: XY = [side[0] - anchor[0], side[1] - anchor[1]];
  const reach = Math.max(Math.abs(arm[0]), Math.abs(arm[1]));
  if (!(reach > 0) || !(k > 0)) return { k, ...NO_GUIDES };
  const sized = (s: number): Box => {
    const p: XY = [anchor[0] + arm[0] * s, anchor[1] + arm[1] * s];
    return { min: [Math.min(anchor[0], p[0]), Math.min(anchor[1], p[1])], max: [Math.max(anchor[0], p[0]), Math.max(anchor[1], p[1])] };
  };
  const now = sized(k);
  const corner: XY = [anchor[0] + arm[0] * k, anchor[1] + arm[1] * k];

  let best: { k: number; gap: number; inset: boolean } | null = null;
  const offer = (s: number, inset = false) => {
    const gap = counted(Math.abs(s - k) * reach, s, o.held, 0, tol);
    if (s > 0 && gap <= tol + EPS && (!best || gap < best.gap - EPS)) best = { k: s, gap, inset };
  };
  const line = (axis: Axis, t: number) => {
    if (arm[axis] !== 0) offer((t - anchor[axis]) / arm[axis]);
  };
  const guides: [number[], number[]] = [[], []];
  for (const axis of [0, 1] as const) {
    if (o.kinds.edges) guides[axis].push(...alignLines(scene, axis));
    if (o.kinds.points) guides[axis].push(...scene.points.filter((p) => Math.hypot(p[0] - corner[0], p[1] - corner[1]) <= tol + EPS).map((p) => p[axis]));
    for (const t of guides[axis]) line(axis, t);
    if (o.kinds.spacing && arm[axis] !== 0) {
      const spans = rowSpans(now, axis, scene.boxes);
      const dir = arm[axis] > 0 ? 1 : -1;
      const ahead = spans.filter((s) => (dir > 0 ? s[0] > mid(now, axis) : s[1] < mid(now, axis)));
      const behind = spans.filter((s) => (dir > 0 ? s[1] <= anchor[axis] + EPS : s[0] >= anchor[axis] - EPS));
      if (dir < 0) ahead.reverse();
      else behind.reverse();
      const near = ahead[0];
      if (near) {
        const face = dir > 0 ? near[0] : near[1];
        const gaps: number[] = [];
        if (behind[0]) gaps.push(dir > 0 ? anchor[axis] - behind[0][1] : behind[0][0] - anchor[axis]);
        if (ahead[1]) gaps.push(dir > 0 ? ahead[1][0] - near[1] : near[0] - ahead[1][1]);
        for (const g of gaps) if (g > SAME_GAP) line(axis, face - dir * g);
      }
    }
  }
  if (o.kinds.inset && o.insetMm >= 0 && scene.outline.length) {
    // A box growing from a fixed corner only gets closer to the outline: find where the distance
    // passes the margin.
    let lo = Math.max(EPS, k - tol / reach), hi = k + tol / reach;
    // Only edges within the margin of the largest size considered can stop the box before it.
    const big = sized(hi);
    const close = outlineEdges(scene.outline).filter(([p, q]) => edgeDistance(big, p, q) <= o.insetMm);
    const clear = (s: number) => {
      const at = sized(s);
      return close.every(([p, q]) => edgeDistance(at, p, q) > o.insetMm);
    };
    if (close.length && clear(lo)) {
      for (let i = 0; i < 60; i++) {
        const m = (lo + hi) / 2;
        if (clear(m)) lo = m;
        else hi = m;
      }
      offer(lo, true);
    }
  }
  const caught = best as { k: number } | null;
  if (!best && o.gridMm && o.gridMm > 0) for (const axis of [0, 1] as const) line(axis, gridValue(corner[axis], o.gridMm));

  const hit = best as { k: number; inset: boolean } | null;
  if (!hit) return { k, ...NO_GUIDES };
  const at = (axis: Axis) => guides[axis].find((t) => arm[axis] !== 0 && Math.abs(anchor[axis] + arm[axis] * hit.k - t) <= EPS) ?? null;
  const placed = sized(hit.k);
  return { k: hit.k, guideX: at(0), guideY: at(1), point: null, gaps: o.kinds.spacing ? ([0, 1] as const).flatMap((a) => equalGaps(placed, a, scene.boxes)) : [], inset: hit.inset, ...holding([caught?.k ?? null]) };
}

// ---- the 3D view

export type XYZ = readonly [number, number, number];
/** The box of a part, z up. */
export interface PartBox {
  min: XYZ;
  max: XYZ;
}
export interface PartScene {
  /** The parts that stay put. */
  boxes: readonly PartBox[];
  /** The plates, flat: their edges and middles count like those of a part, and a part stands on them. */
  plates: readonly PartBox[];
}
export interface PartOptions {
  kinds: SnapKinds;
  gridMm: number | null;
  /** What goes on the grid: a point of the moved parts, before the move. */
  gridFrom: XYZ;
  /** The directions being dragged. A part never moves in another one. */
  axes: readonly [boolean, boolean, boolean];
  /** How far a snap may pull in each direction, mm: a screen-pixel radius, so it differs with the turn of the view. */
  toleranceMm: XYZ;
  /** A clean gap beside a neighbour on the plate, mm. Null for none. */
  gapMm: number | null;
  /** Only this many parts, the nearest, are lined up with: far ones on a full plate would hold it everywhere. */
  nearest: number;
  off?: boolean;
  held?: Held;
}
export interface PartSnap {
  d: [number, number, number];
  /** Where it lines up, per direction. */
  guides: (number | null)[];
  /** A corner or middle of an edge that lies on one of another part. */
  point: XYZ | null;
  /** Equal gaps, and clean gaps beside a neighbour. */
  gaps: { axis: 0 | 1 | 2; from: number; to: number }[];
  held?: Held;
}

const AXES = [0, 1, 2] as const;
const movedBy = (b: PartBox, d: XYZ): PartBox => ({ min: [b.min[0] + d[0], b.min[1] + d[1], b.min[2] + d[2]], max: [b.max[0] + d[0], b.max[1] + d[1], b.max[2] + d[2]] });
const linesOf = (b: PartBox, axis: number): XYZ => [b.min[axis]!, mid(b, axis), b.max[axis]!];

/** How far two boxes are apart, squared. */
export const boxGap2 = (a: PartBox, b: PartBox): number => AXES.reduce<number>((s, i) => s + Math.max(0, a.min[i] - b.max[i], b.min[i] - a.max[i]) ** 2, 0);

/** The `n` boxes nearest to `box`, nearest first. */
export function nearestBoxes<T extends PartBox>(boxes: readonly T[], box: PartBox, n: number): T[] {
  return boxes.map((b) => ({ b, far: boxGap2(b, box) })).sort((p, q) => p.far - q.far).slice(0, n).map((x) => x.b);
}

/** Snap the move `raw` of `box` (one part, or several together). */
export function snapPart(box: PartBox, raw: XYZ, scene: PartScene, o: PartOptions): PartSnap {
  if (o.off) return { d: [...raw], guides: [null, null, null], point: null, gaps: [] };
  const at = movedBy(box, raw), near = nearestBoxes(scene.boxes, at, o.nearest), plate = nearestBoxes(scene.plates, at, 1)[0];
  const pullTo = (axis: 0 | 1 | 2, d: number, guide: number | null): Pull => ({ d, guide, gap: counted(Math.abs(d - raw[axis]), box.min[axis] + d, o.held, axis, o.toleranceMm[axis]) });

  const pulls = AXES.map((axis): Pull | null => {
    if (!o.axes[axis]) return null;
    let best: Pull | null = null;
    const offer = (d: number, guide: number | null) => { best = nearer(best, pullTo(axis, d, guide), o.toleranceMm[axis]); };
    const own = linesOf(box, axis);
    if (o.kinds.edges) {
      for (const t of near) linesOf(t, axis).forEach((v, j) => own.forEach((w, i) => {
        // Heights: on top of it, level with it or under it, never with the middle on an edge.
        if (axis !== 2 || (i === 1) === (j === 1)) offer(v - w, v);
      }));
      if (plate) for (const v of new Set(linesOf(plate, axis))) for (const w of axis === 2 ? [own[0]] : own) offer(v - w, v);
    }
    if (o.kinds.spacing) {
      for (const p of spacedPositions(rowSpans(at, axis, scene.boxes), own[2] - own[0])) offer(p - own[0], null);
      if (o.gapMm !== null && axis !== 2) {
        for (const t of near) {
          if (!AXES.every((c) => c === axis || overlap(t, at, c))) continue;
          for (const d of [t.max[axis] + o.gapMm - own[0], t.min[axis] - o.gapMm - own[2]]) {
            const there = [...raw] as [number, number, number];
            there[axis] = d;
            const placed = movedBy(box, there);
            if (!near.some((b) => AXES.every((c) => overlap(b, placed, c)))) offer(d, null);
          }
        }
      }
    }
    return best;
  });

  // A corner on a corner has to fit in every direction, also in those that are not dragged.
  let point: XYZ | null = null;
  if (o.kinds.points) {
    let least = Infinity;
    for (const t of near) {
      const fit = AXES.map((axis): Pull | null => {
        let best: Pull | null = null;
        for (const v of linesOf(t, axis)) for (const w of linesOf(box, axis)) {
          if (o.axes[axis]) best = nearer(best, pullTo(axis, v - w, v), o.toleranceMm[axis]);
          else if (Math.abs(v - w) <= SAME_GAP) best = { d: 0, gap: 0, guide: v };
        }
        return best;
      });
      if (!fit.every((p) => p !== null)) continue;
      const far = fit.reduce((s, p) => s + p.gap, 0);
      if (far >= least - EPS || fit.some((p, a) => o.axes[a] && pulls[a] && p.gap > pulls[a]!.gap + EPS)) continue;
      least = far;
      point = fit.map((p) => p.guide!) as unknown as XYZ;
      fit.forEach((p, a) => { if (o.axes[a]) pulls[a] = p; });
    }
  }

  const d = AXES.map((axis) => {
    const p = pulls[axis];
    if (p) return p.d;
    if (!o.axes[axis] || !o.gridMm || !(o.gridMm > 0)) return raw[axis];
    const g = gridValue(o.gridFrom[axis] + raw[axis], o.gridMm) - o.gridFrom[axis];
    return Math.abs(g - raw[axis]) <= o.toleranceMm[axis] + EPS ? g : raw[axis];
  }) as [number, number, number];

  const placed = movedBy(box, d);
  const gaps = !o.kinds.spacing ? [] : AXES.filter((a) => o.axes[a]).flatMap((axis) => {
    let run = equalRun(placed, axis, scene.boxes);
    if (!run.length && o.gapMm !== null && axis !== 2) {
      const lo = placed.min[axis], hi = placed.max[axis];
      run = rowSpans(placed, axis, near).flatMap((s): Span[] => (Math.abs(lo - s[1] - o.gapMm!) <= SAME_GAP ? [[s[1], lo]] : Math.abs(s[0] - hi - o.gapMm!) <= SAME_GAP ? [[hi, s[0]]] : []));
    }
    return run.map(([from, to]) => ({ axis, from, to }));
  });
  return { d, guides: pulls.map((p) => p?.guide ?? null), point, gaps, ...holding(pulls.map((p, a) => (p ? box.min[a]! + p.d : null))) };
}

export interface TurnOptions {
  /** Even steps from where the turn began, degrees; null for none. */
  stepDeg: number | null;
  /** Turns that bring the part parallel to something, degrees; every quarter turn from there counts too. */
  parallel: readonly number[];
  /** How far a parallel turn may pull, degrees. Steps always hold: between two of them there is nothing to find. */
  toleranceDeg: number;
  off?: boolean;
  held?: Held;
}
/** Snap a turn. `parallel` says which of the parallel turns it is, if one. */
export function snapTurn(raw: number, o: TurnOptions): { deg: number; parallel: number | null; held?: Held } {
  if (o.off) return { deg: raw, parallel: null };
  let best: { deg: number; gap: number; parallel: number | null } | null = null;
  const offer = (deg: number, parallel: number | null, most: number) => {
    const gap = counted(Math.abs(deg - raw), deg, o.held, 0, o.toleranceDeg);
    if (gap <= most + EPS && (!best || gap < best.gap - EPS)) best = { deg, gap, parallel };
  };
  o.parallel.forEach((a, i) => offer(a + gridValue(raw - a, 90), i, o.toleranceDeg));
  if (o.stepDeg && o.stepDeg > 0) {
    offer(gridValue(raw, o.stepDeg), null, Infinity);
    const h = o.held?.[0];
    if (h !== null && h !== undefined && Math.abs(gridValue(h, o.stepDeg) - h) <= SAME_GAP) offer(gridValue(h, o.stepDeg), null, o.stepDeg);
  }
  const hit = best as { deg: number; parallel: number | null } | null;
  return hit ? { deg: hit.deg, parallel: hit.parallel, held: [hit.deg] } : { deg: raw, parallel: null };
}

/** Snap a size to one of `sizes` (the same size as a neighbour), else to the grid. `same` says which of them. */
export function snapSize(raw: number, sizes: readonly number[], o: { gridMm: number | null; toleranceMm: number; off?: boolean; held?: Held }): { size: number; same: number | null; held?: Held } {
  if (o.off) return { size: raw, same: null };
  let best: { size: number; gap: number; same: number } | null = null;
  sizes.forEach((size, same) => {
    const gap = counted(Math.abs(size - raw), size, o.held, 0, o.toleranceMm);
    if (size > 0 && gap <= o.toleranceMm + EPS && (!best || gap < best.gap - EPS)) best = { size, gap, same };
  });
  const hit = best as { size: number; same: number } | null;
  if (hit) return { ...hit, held: [hit.size] };
  if (o.gridMm && o.gridMm > 0) {
    const size = Math.max(o.gridMm, gridValue(raw, o.gridMm));
    if (Math.abs(size - raw) <= o.toleranceMm + EPS) return { size, same: null };
  }
  return { size: raw, same: null };
}
