/** Which stretches of a seam moved when its points were dragged, and which stay as they were cut (docs/design/DRAG_A_SEAM.md). */
import type { Vec3 } from '@charm-studio/core';

/** The points that stayed are told by being the very same ones. `moved`, `stays`: places along the line, before and after. */
export interface SeamMoved { moved: Vec3[][]; stays: Vec3[][] }
interface Run { from: Vec3; to: Vec3; /** The points there were between the two before, and those there are now. */ was: Vec3[]; is: Vec3[] }

const far = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** From one point that stayed to the next, all the way round; empty when fewer than two stayed or they are in another order now. */
function runsOf(was: readonly Vec3[], is: readonly Vec3[]): Run[] {
  const kept = is.filter((p) => was.includes(p));
  if (kept.length < 2) return [];
  const between = (list: readonly Vec3[], a: Vec3, b: Vec3): Vec3[] => { const out: Vec3[] = []; for (let i = (list.indexOf(a) + 1) % list.length; list[i] !== b; i = (i + 1) % list.length) out.push(list[i]!); return out; };
  const runs = kept.map((from, i): Run => { const to = kept[(i + 1) % kept.length]!; return { from, to, was: between(was, from, to), is: between(is, from, to) }; });
  return runs.every((r) => !r.was.some((p) => kept.includes(p))) ? runs : [];
}
/** Where each point lies on a closed line: the number of its nearest place there. */
const nearest = (line: readonly Vec3[], p: Vec3): number => line.reduce((best, q, i) => (far(q, p) < far(line[best]!, p) ? i : best), 0);
/** The closed line from one place to another, onward, both with it. */
const stretch = (line: readonly Vec3[], a: number, b: number): Vec3[] => { const out = [line[a]!]; for (let i = a; i !== b;) { i = (i + 1) % line.length; out.push(line[i]!); } return out; };
/** The whole way round when both ends are the same place, or none of it: what lies between two points that stayed is never all of a line. */
const part = (line: readonly Vec3[], r: Run): Vec3[] => stretch(line, nearest(line, r.from), nearest(line, r.to));

/** `line`: the closed line through the points there are now. Null: nothing stayed to go by, so all of it counts as moved. */
export function seamMoved(was: readonly Vec3[], is: readonly Vec3[], line: readonly Vec3[]): SeamMoved | null {
  const runs = runsOf(was, is), stays: Vec3[][] = [], moved: Vec3[][] = [];
  for (const r of runs) {
    if (!r.was.length && !r.is.length) stays.push(part(line, r));
    // Also where it was before: skin between the old stretch and the new one lies nearer to one of them than to what stayed.
    else moved.push(part(line, r), [r.from, ...r.was, r.to]);
  }
  return stays.length ? { moved, stays } : null;
}
/**
 * For a straight cut whose seam is moved: the whole line, with the stretches that stayed on the plane, or where they were when it was moved before (`old`),
 * and the moved ones going over to it within `easeMm` of the points that stayed. Null: nothing stayed to go by.
 */
export function bentLine(old: readonly Vec3[] | null, was: readonly Vec3[], is: readonly Vec3[], line: readonly Vec3[], { normal, point }: { normal: Vec3; point: Vec3 }, easeMm: number): Vec3[] | null {
  const runs = runsOf(was, is), long = Math.hypot(...normal), n = normal.map((v) => v / long) as Vec3, high = (p: Vec3): number => n.reduce((s, v, k) => s + v * (p[k]! - point[k]!), 0), lift = (p: Vec3, by: number): Vec3 => p.map((v, k) => v + by * n[k]!) as Vec3;
  if (!runs.some((r) => !r.was.length && !r.is.length)) return null;
  const out: Vec3[] = [], stays = (p: Vec3): number => (old ? high(old[nearest(old, p)]!) : 0);
  for (const r of runs) {
    if (!r.was.length && !r.is.length) { out.push(...(old ? part(old, r) : part(line, r).map((p) => lift(p, -high(p)))).slice(0, -1)); continue; }
    const l = part(line, r), run = lengths(l), all = run.at(-1)!, ease = Math.min(easeMm, all / 4), ends = [stays(r.from) - high(l[0]!), stays(r.to) - high(l.at(-1)!)] as const;
    out.push(...l.slice(0, -1).map((p, i) => { const less = (mm: number): number => { const f = ease > 0 ? Math.min(1, mm / ease) : 1; return 1 - f * f * (3 - 2 * f); }; return lift(p, ends[0] * less(run[i]!) + ends[1] * less(all - run[i]!)); }));
  }
  return out;
}
const FINE_MM = 0.2;
/** The line that was cut, with only the stretches that moved taken from the new one. */
export function splicedLine(old: readonly Vec3[], was: readonly Vec3[], is: readonly Vec3[], line: readonly Vec3[]): Vec3[] {
  const runs = runsOf(was, is);
  if (!runs.some((r) => !r.was.length && !r.is.length)) return line.slice();
  // Its places may lie far apart, with a point between two of them.
  const fine = old.flatMap((a, i) => { const b = old[(i + 1) % old.length]!, n = Math.max(1, Math.ceil(far(a, b) / FINE_MM)); return Array.from({ length: n }, (_, k) => (k ? [0, 1, 2].map((c) => a[c]! + (k / n) * (b[c]! - a[c]!)) as Vec3 : a)); });
  const out: Vec3[] = [];
  for (const r of runs) for (const p of part(!r.was.length && !r.is.length ? fine : line, r)) if (!out.length || far(out.at(-1)!, p) > 1e-6) out.push(p);
  while (out.length > 1 && far(out[0]!, out.at(-1)!) <= 1e-6) out.pop();
  return out;
}
/** How far a place is from a line of places. */
function offOf(p: Vec3, line: readonly Vec3[]): number {
  let best = line.length === 1 ? far(p, line[0]!) : Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as Vec3, long = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    const f = long ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / long)) : 0;
    best = Math.min(best, far(p, [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]]));
  }
  return best;
}
/** Whether a place goes with what moved: it lies nearer to that than to what stayed. */
export const goesAlong = (p: Vec3, { moved, stays }: SeamMoved): boolean => Math.min(...moved.map((l) => offOf(p, l))) < Math.min(...stays.map((l) => offOf(p, l)));
/**
 * The closed line through the points, going along the edge a moved point lies on, as Draw around it does. `line`: the even one through all points.
 * `moved`: which points were moved, and which of those are to stay off the edges. `snapped`: the way from one point to the next on the edges near it, and
 * which of its places lie on one. The line follows an edge from the point on, as far as that edge goes on within `asideMm` of the even one, which it is again within `easeMm`. So it
 * always goes through the points as they were put, and does not hop from one faint groove to the next on its way.
 */
export function followedLine(line: readonly Vec3[], points: readonly Vec3[], moved: readonly ('no' | 'yes' | 'free')[], snapped: (from: Vec3, to: Vec3) => { points: readonly Vec3[]; on: readonly boolean[] }, onto: (p: Vec3) => Vec3, easeMm: number, asideMm: number): Vec3[] {
  const n = points.length, out: Vec3[] = [];
  if (moved.every((m) => m !== 'no')) return line.slice();
  for (let a = 0; a < n; a++) {
    const b = (a + 1) % n, even = stretch(line, nearest(line, points[a]!), nearest(line, points[b]!)), leg = moved[a] === 'yes' || moved[b] === 'yes' ? snapped(points[a]!, points[b]!) : null, edge = leg?.points ?? [];
    const run = lengths(edge), all = run.at(-1) ?? 0, evenRun = lengths(even), evenAll = evenRun.at(-1)!;
    // How far the edge goes on from this end, small gaps in it left aside.
    const goes = (end: 0 | 1): number => {
      if (!leg || moved[end ? b : a] !== 'yes') return 0;
      let last = 0;
      for (let k = 0; k < edge.length; k++) { const i = end ? edge.length - 1 - k : k, mm = end ? all - run[i]! : run[i]!; if (mm - last > GAP_MM || offOf(edge[i]!, even) > asideMm) break; if (leg.on[i]) last = mm; }
      return last < LEAST_MM ? 0 : last;
    };
    const from = goes(0), to = goes(1);
    if (!from && !to) { out.push(...even.slice(0, -1)); continue; }
    const soft = (f: number): number => { const t = Math.max(0, Math.min(1, f)); return t * t * (3 - 2 * t); };
    // At the point itself it goes through the point, also where the middle of the edge is a little beside it.
    const share = (mm: number, long: number, off: number): number => (long ? Math.min(1, soft((long - mm) / Math.min(easeMm, long / 2)), off > ON_MM ? soft(mm / Math.min(4 * off, long / 2)) : 1) : 0);
    const offA = edge.length ? far(edge[0]!, points[a]!) : 0, offB = edge.length ? far(edge.at(-1)!, points[b]!) : 0;
    edge.forEach((q, i) => {
      if (i === edge.length - 1) return;
      if (!i) return void out.push([...even[0]!]);
      const w = Math.max(share(run[i]!, from, offA), share(all - run[i]!, to, offB)), e = alongAt(even, evenRun, (run[i]! / all) * evenAll);
      out.push(w >= 1 ? [...q] : w <= 0 ? e : onto([0, 1, 2].map((c) => e[c]! + w * (q[c]! - e[c]!)) as Vec3));
    });
  }
  return out;
}
/** Gaps in an edge up to this long do not end it, an edge shorter than `LEAST_MM` is none, and a point this near to an edge lies on it, mm. */
const GAP_MM = 1, LEAST_MM = 2, ON_MM = 0.05;
/** How far along an open line each of its places lies. */
const lengths = (l: readonly Vec3[]): number[] => { const out = [0]; for (let i = 1; i < l.length; i++) out.push(out[i - 1]! + far(l[i - 1]!, l[i]!)); return out; };
function alongAt(l: readonly Vec3[], run: readonly number[], mm: number): Vec3 {
  const i = run.findIndex((r) => r >= mm);
  if (i <= 0) return i ? l.at(-1)! : l[0]!;
  const a = l[i - 1]!, b = l[i]!, f = (mm - run[i - 1]!) / (run[i]! - run[i - 1]! || 1);
  return [0, 1, 2].map((c) => a[c]! + f * (b[c]! - a[c]!)) as Vec3;
}

/**
 * The line to show at once while a point is dragged: the one there is, with the stretches on both sides of the point drawn as an even bend through the points.
 * Shown only; the line that is cut is worked out on the skin.
 */
export function liveLine(line: readonly Vec3[], was: readonly Vec3[], is: readonly Vec3[], steps = 12): Vec3[] {
  const n = is.length, bend = (i: number): Vec3[] => {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => is[(i + k + n) % n]!) as [Vec3, Vec3, Vec3, Vec3];
    return Array.from({ length: steps + 1 }, (_, s) => { const t = s / steps; return [0, 1, 2].map((k) => 0.5 * (2 * b[k]! + (c[k]! - a[k]!) * t + (2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]!) * t * t + (3 * b[k]! - a[k]! - 3 * c[k]! + d[k]!) * t ** 3)) as Vec3; });
  };
  const out: Vec3[] = [];
  is.forEach((p, i) => {
    const q = is[(i + 1) % n]!, whole = was.includes(p) && was.includes(q) && line.length > 2;
    out.push(...(whole ? stretch(line, nearest(line, p), nearest(line, q)) : bend(i)).slice(0, -1));
  });
  return out;
}
/** What is said once a seam is moved. `again`: what was cut again with it, `first`: what comes off for the first time. `crumbs`: how many pieces of hardly anything did not come off again. */
export const movedSeamWords = (name: string, again: readonly string[], first: readonly string[], crumbs = 0): string =>
  `The seam of “${name}” is moved. ${again.length ? `Cut again with it: ${again.join(', ')}. ` : ''}${first.length ? `Now cut off too: ${first.join(', ')}. ` : ''}${crumbs > 0 ? (crumbs === 1 ? 'A crumb too small to print is joined to the part beside it. ' : `${crumbs} crumbs too small to print are joined to the parts beside them. `) : ''}${again.length || first.length || crumbs > 0 ? 'Undo takes all of it back.' : 'Undo brings both parts back.'}`;
