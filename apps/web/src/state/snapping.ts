/**
 * The 2D snapping engine (W-08): where a moved or resized box goes when it comes close to
 * something worth lining up with. Pure maths in millimetres, with no knowledge of the artwork
 * document, the screen or React, so the 2D view, the 3D gizmo and the sketch editor can share it.
 *
 * The caller builds a `SnapScene` once per gesture and asks for a result on every pointer move.
 * Nothing moves further than `toleranceMm` (a few screen pixels) from where the pointer put it.
 * The nearest snap wins; the grid is used only on an axis where nothing else is in reach.
 */
export type XY = [number, number];
export interface Box {
  min: XY;
  max: XY;
}
type Axis = 0 | 1;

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
}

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

const mid = (b: Box, axis: Axis) => (b.min[axis] + b.max[axis]) / 2;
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

/**
 * The pieces in line with `box` along `axis`, as spans in order; overlapping pieces count as one.
 * A piece around `box` is its background, and a piece inside another belongs to that one: neither
 * takes part in the row.
 */
function rowSpans(box: Box, axis: Axis, boxes: readonly Box[]): Span[] {
  const c = other(axis);
  const holds = (a: Box, b: Box) => a.min[0] <= b.min[0] && a.min[1] <= b.min[1] && a.max[0] >= b.max[0] && a.max[1] >= b.max[1];
  const near = boxes.filter((o) => o.min[c] < box.max[c] - EPS && o.max[c] > box.min[c] + EPS && !holds(o, box));
  const spans: Span[] = [];
  for (const o of near.sort((a, b) => a.min[axis] - b.min[axis])) {
    const last = spans.at(-1);
    if (last && o.min[axis] <= last[1] + EPS) last[1] = Math.max(last[1], o.max[axis]);
    else spans.push([o.min[axis], o.max[axis]]);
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
function equalGaps(box: Box, axis: Axis, boxes: readonly Box[]): SnapGap[] {
  const spans = rowSpans(box, axis, boxes);
  if (spans.length < 2 || spans.some((s) => s[0] < box.max[axis] - EPS && s[1] > box.min[axis] + EPS)) return [];
  const all = [...spans, [box.min[axis], box.max[axis]] as Span].sort((a, b) => a[0] - b[0]);
  const me = all.findIndex((s) => s[0] === box.min[axis] && s[1] === box.max[axis]);
  const gap = (i: number) => all[i + 1]![0] - all[i]![1];
  // Gap i lies between spans i and i + 1; the box touches gaps me - 1 and me.
  for (const start of [me - 1, me]) {
    if (start < 0 || start + 1 >= all.length || gap(start) <= SAME_GAP) continue;
    const g = gap(start);
    let a = start, b = start;
    while (a > 0 && Math.abs(gap(a - 1) - g) <= SAME_GAP) a--;
    while (b + 2 < all.length && Math.abs(gap(b + 1) - g) <= SAME_GAP) b++;
    if (b > a) return Array.from({ length: b - a + 1 }, (_, i) => ({ axis, from: all[a + i]![1], to: all[a + i + 1]![0], at: mid(box, other(axis)) }));
  }
  return [];
}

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
  /** How far that is from where the pointer put it, mm. */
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
  if (o.kinds.edges) {
    const own = [box.min[axis], mid(box, axis), box.max[axis]];
    for (const t of alignLines(scene, axis)) for (const v of own) best = nearer(best, { d: t - v, gap: Math.abs(v + d[axis] - t), guide: t }, o.toleranceMm);
  }
  if (o.kinds.spacing) {
    const spans = rowSpans(shift(box, d[0], d[1]), axis, scene.boxes);
    for (const at of spacedPositions(spans, box.max[axis] - box.min[axis])) {
      best = nearer(best, { d: at - box.min[axis], gap: Math.abs(box.min[axis] + d[axis] - at), guide: null }, o.toleranceMm);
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
    best = nearer(best, { d: stop - side, gap: Math.abs(side + raw - stop), guide: null }, o.toleranceMm);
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
      const t = pts[a]!, gap = Math.hypot(t[0] - x, t[1] - y);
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
    return { dx: pt.d[0], dy: pt.d[1], ...NO_GUIDES, point: pt.at, gaps: showGaps(pt.d[0], pt.d[1]) };
  }

  const onGrid = (axis: Axis): number => {
    if (!o.gridMm || !(o.gridMm > 0)) return raw[axis];
    const c = mid(box, axis), d = gridValue(c + raw[axis], o.gridMm) - c;
    return Math.abs(d - raw[axis]) <= tol + EPS ? d : raw[axis];
  };
  const d: XY = [pulls[0]?.d ?? onGrid(0), pulls[1]?.d ?? onGrid(1)];
  const guide: [number | null, number | null] = [pulls[0]?.guide ?? null, pulls[1]?.guide ?? null];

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
        }
      }
    }
  }
  return { dx: d[0], dy: d[1], guideX: guide[0], guideY: guide[1], point: null, gaps: showGaps(d[0], d[1]), inset: !!first };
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
    const gap = Math.abs(s - k) * reach;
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
  if (!best && o.gridMm && o.gridMm > 0) for (const axis of [0, 1] as const) line(axis, gridValue(corner[axis], o.gridMm));

  const hit = best as { k: number; inset: boolean } | null;
  if (!hit) return { k, ...NO_GUIDES };
  const at = (axis: Axis) => guides[axis].find((t) => arm[axis] !== 0 && Math.abs(anchor[axis] + arm[axis] * hit.k - t) <= EPS) ?? null;
  const placed = sized(hit.k);
  return { k: hit.k, guideX: at(0), guideY: at(1), point: null, gaps: o.kinds.spacing ? ([0, 1] as const).flatMap((a) => equalGaps(placed, a, scene.boxes)) : [], inset: hit.inset };
}
