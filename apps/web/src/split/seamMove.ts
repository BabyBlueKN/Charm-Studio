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
