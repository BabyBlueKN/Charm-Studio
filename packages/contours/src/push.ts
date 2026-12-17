/**
 * Pushing the picture by hand: everything within `radius` of the pointer is carried along, most in
 * the middle and nothing at the rim, so edges and lines bend softly. The drag is applied in short
 * steps. Each step maps the plane onto itself without folding (its slope stays under 0.4), so edges
 * cannot cross, holes stay holes and pieces that touch keep touching, however far it goes.
 */
import type { Vec2 } from './types';

export interface Push { from: Vec2; to: Vec2; radius: number }

/** Part of the radius the drag goes in one step. */
const STEP = 0.25;
/** A pushed edge is cut finely enough to follow its curve to this (mm) ... */
export const PUSH_TOL_MM = 0.002;
/** ... and before that into bits no longer than this part of the radius, so no bump is missed. */
const BIT = 1 / 6;
const MAX_DEPTH = 14;

/** Where a point ends up. */
export function pushPoint(p: Vec2, { from, to, radius: r }: Push): Vec2 {
  const dx = to[0] - from[0], dy = to[1] - from[1], len = Math.hypot(dx, dy);
  if (!(len > 0) || !(r > 0)) return p;
  const n = Math.ceil(len / (STEP * r)), sx = dx / n, sy = dy / n;
  let x = p[0], y = p[1];
  for (let i = 0; i < n; i++) {
    const q = ((x - from[0] - sx * i) ** 2 + (y - from[1] - sy * i) ** 2) / (r * r);
    if (q >= 1) continue;
    const w = (1 - q) ** 2;
    x += sx * w;
    y += sy * w;
  }
  return [x, y];
}

/** Distance from a point to the segment a-b. */
function toSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

const cross = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Whether a-b comes within `r` of the way the pointer went. */
export function pushReaches(a: Vec2, b: Vec2, { from, to, radius: r }: Push): boolean {
  if (toSegment(a, from, to) < r || toSegment(b, from, to) < r || toSegment(from, a, b) < r || toSegment(to, a, b) < r) return true;
  return cross(a, b, from) * cross(a, b, to) < 0 && cross(from, to, a) * cross(from, to, b) < 0;
}

/**
 * A ring or an open path, pushed. Points out of reach stay exactly as they are. An edge gets the
 * same new points whichever way round it is drawn, so two pieces that share it go on sharing it.
 */
export function pushPath(pts: readonly Vec2[], closed: boolean, push: Push, tolMm = PUSH_TOL_MM): Vec2[] {
  const out: Vec2[] = [], moved = pts.map((p) => pushPoint(p, push));
  const between = (a: Vec2, b: Vec2, a1: Vec2, b1: Vec2, depth: number): void => {
    if (depth >= MAX_DEPTH || !pushReaches(a, b, push)) return;
    const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m1 = pushPoint(m, push);
    const off = toSegment(m1, a1, b1);
    if (off <= tolMm && Math.hypot(b[0] - a[0], b[1] - a[1]) <= push.radius * BIT) return;
    const start = out.length;
    between(a, m, a1, m1, depth + 1);
    const here = out.length;
    out.push(m1);
    between(m, b, m1, b1, depth + 1);
    // Looked at, but still straight: the point is not needed.
    if (off <= tolMm && here === start && out.length === here + 1) out.pop();
  };
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    out.push(moved[i]!);
    if (i + 1 < n || closed) between(pts[i]!, pts[(i + 1) % n]!, moved[i]!, moved[(i + 1) % n]!, 0);
  }
  return out;
}

/** Points this close are one place: cutting a piece rounds to 1e-4 mm on each side. */
const SAME_MM = 3e-4;

/**
 * Paths of different pieces made to share every point where they touch: points in the same place
 * become one, and a point that lies on another path's edge is added to that edge.
 */
export function shareContacts(paths: readonly { pts: readonly Vec2[]; closed: boolean }[]): Vec2[][] {
  const key = (x: number, y: number) => `${x} ${y}`, cell = (v: number) => Math.floor(v / CELL);
  const CELL = 0.5;
  const grid = new Map<string, Vec2[]>();
  const at = (p: Vec2): Vec2 => {
    for (let i = cell(p[0] - SAME_MM); i <= cell(p[0] + SAME_MM); i++) for (let j = cell(p[1] - SAME_MM); j <= cell(p[1] + SAME_MM); j++) {
      const near = grid.get(key(i, j))?.find((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= SAME_MM);
      if (near) return near;
    }
    const k = key(cell(p[0]), cell(p[1])), list = grid.get(k);
    if (list) list.push(p);
    else grid.set(k, [p]);
    return p;
  };
  const same = paths.map(({ pts, closed }) => pts.map(at).filter((p, i, all) => (i ? p !== all[i - 1] : !closed || all.length < 2 || p !== all[all.length - 1])));
  return same.map((pts, k) => {
    const out: Vec2[] = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i]!;
      out.push(a);
      if (i + 1 === n && !paths[k]!.closed) break;
      const b = pts[(i + 1) % n]!, dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
      if (!l) continue;
      const on: { t: number; p: Vec2 }[] = [];
      for (let x = cell(Math.min(a[0], b[0]) - SAME_MM); x <= cell(Math.max(a[0], b[0]) + SAME_MM); x++)
        for (let y = cell(Math.min(a[1], b[1]) - SAME_MM); y <= cell(Math.max(a[1], b[1]) + SAME_MM); y++)
          for (const p of grid.get(key(x, y)) ?? []) {
            if (p === a || p === b) continue;
            const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l;
            if (t > 0 && t < 1 && toSegment(p, a, b) <= SAME_MM) on.push({ t, p });
          }
      out.push(...on.sort((p, q) => p.t - q.t).map((q) => q.p));
    }
    return out;
  });
}
