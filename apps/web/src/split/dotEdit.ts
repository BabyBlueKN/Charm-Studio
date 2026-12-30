/**
 * Changes to the dots of a seam drawn dot by dot (Draw dots, CX-45a): add, move, put one in between two, take one away, close the loop,
 * and the steps back and forth through them. Plain lists: nothing here asks the worker or the screen.
 */
import type { Vec3 } from '@charm-studio/core';

/** The dots as the model keeps them (`ModelState.dots`, without the line worked out for them). */
export interface DotLoop { part: string | null; points: Vec3[]; closed: boolean; /** How the line went through them: on the edges near it, along the grooves. A step back brings that back too. */ snap?: boolean; groove?: boolean }
/** Edits that can be taken back and made again, each the dots as they were before (`past`) or after (`future`). */
export interface DotHistory { past: DotLoop[]; future: DotLoop[] }

/** A loop needs this many dots. */
export const LEAST_LOOP = 3;
/** Steps kept to go back through; older ones are let go. */
export const MOST_STEPS = 200;
export const NO_HISTORY: DotHistory = { past: [], future: [] };

const loop = (l: DotLoop): DotLoop => ({ part: l.part, points: l.points, closed: l.closed, ...(l.snap !== undefined && { snap: l.snap }), ...(l.groove !== undefined && { groove: l.groove }) });

/** One more dot at the end, on `part`. */
export const added = (l: DotLoop, part: string, at: Vec3): DotLoop => ({ ...loop(l), part, points: [...l.points, at] });

/** Dot `i` moved to `at`. */
export function moved(l: DotLoop, i: number, at: Vec3): DotLoop {
  if (i < 0 || i >= l.points.length) return l;
  const points = [...l.points];
  points[i] = at;
  return { ...loop(l), points };
}

/** A dot put in after dot `gap`, between it and the next (on a closed loop, after the last dot is between it and the first). */
export function inserted(l: DotLoop, gap: number, at: Vec3): DotLoop {
  if (gap < 0 || gap >= l.points.length) return l;
  const points = [...l.points];
  points.splice(gap + 1, 0, at);
  return { ...loop(l), points };
}

/** Dot `i` taken away. A loop with too few dots left is open again; with none left, the dots are on no part. */
export function removed(l: DotLoop, i: number): DotLoop {
  if (i < 0 || i >= l.points.length) return l;
  const points = l.points.filter((_, k) => k !== i);
  return { ...loop(l), part: points.length ? l.part : null, points, closed: l.closed && points.length >= LEAST_LOOP };
}

/** Take the last dot away: a closed loop is opened first, keeping its dots. */
export const lastRemoved = (l: DotLoop): DotLoop => (l.closed ? { ...loop(l), closed: false } : removed(l, l.points.length - 1));

/** The last dot joined back to the first; null when there are too few dots. */
export const shut = (l: DotLoop): DotLoop | null => (l.points.length >= LEAST_LOOP ? { ...loop(l), closed: true } : null);

/** Whether two states of the dots are the same, dot for dot. */
export function same(a: DotLoop, b: DotLoop): boolean {
  return a.part === b.part && a.closed === b.closed && !a.snap === !b.snap && !a.groove === !b.groove && a.points.length === b.points.length && a.points.every((p, i) => p === b.points[i] || (p[0] === b.points[i]![0] && p[1] === b.points[i]![1] && p[2] === b.points[i]![2]));
}

/** A new edit was made from `before`: it can be taken back, and what was taken back before cannot be made again. */
export function recorded(h: DotHistory, before: DotLoop, most = MOST_STEPS): DotHistory {
  return { past: [...h.past, loop(before)].slice(-most), future: [] };
}

/** One step back from `now`: the dots to show and the history after it; null when there is nothing to take back. */
export function undone(h: DotHistory, now: DotLoop): { history: DotHistory; dots: DotLoop } | null {
  const dots = h.past.at(-1);
  return dots ? { dots, history: { past: h.past.slice(0, -1), future: [...h.future, loop(now)] } } : null;
}

/** One step forth again from `now`; null when nothing was taken back. */
export function redone(h: DotHistory, now: DotLoop): { history: DotHistory; dots: DotLoop } | null {
  const dots = h.future.at(-1);
  return dots ? { dots, history: { past: [...h.past, loop(now)], future: h.future.slice(0, -1) } } : null;
}
