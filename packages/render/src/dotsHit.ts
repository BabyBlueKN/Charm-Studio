/**
 * Finding the dots of a seam drawn dot by dot (Draw dots), and the line through them, under the pointer. Works on points already on the
 * screen, in pixels, so it needs no three.js and can be tested on its own.
 */

export type Px = readonly [number, number];

/** How near the pointer must come to a dot or the line, pixels: more for a finger than for a mouse. */
export const DOT_REACH = { mouse: 12, touch: 24 } as const;
export const LINE_REACH = { mouse: 8, touch: 18 } as const;

/** The dots within `reach` pixels of `at`, nearest first. Dots that are not on the screen (null) never count. */
export function dotsNear(dots: readonly (Px | null)[], at: Px, reach: number): number[] {
  return dots.flatMap((d, i) => {
    const far = d ? Math.hypot(d[0] - at[0], d[1] - at[1]) : Infinity;
    return far <= reach ? [{ i, far }] : [];
  }).sort((a, b) => a.far - b.far).map(({ i }) => i);
}

/**
 * Of dots that can all be seen, the one meant by a click at `at`: the nearest to the pointer. Where others are drawn nearly as near to it,
 * within `SAME_PLACE` pixels, they lie one behind the other: then the one nearest to the viewer. Each dot is x, y in pixels and how far
 * from the viewer; -1 when none is in reach.
 */
export const SAME_PLACE = 4;
export function dotMeant(dots: readonly (readonly [number, number, number] | null)[], at: Px, reach: number): number {
  const near = dotsNear(dots.map((p) => p && [p[0], p[1]]), at, reach), off = (i: number): number => Math.hypot(dots[i]![0] - at[0], dots[i]![1] - at[1]);
  if (!near.length) return -1;
  const least = off(near[0]!);
  return near.filter((i) => off(i) <= least + SAME_PLACE).reduce((a, b) => (dots[b]![2] < dots[a]![2] ? b : a));
}

/** A piece of the line near the pointer: its first point, how far along it the nearest place is, 0 to 1, and how far off that is, pixels. */
export interface PieceNear { index: number; along: number; off: number }
/** The pieces of the line within `reach` pixels of `at`, nearest first. A closed line also has the piece from its last point back to its first. */
export function piecesNear(line: readonly (Px | null)[], closed: boolean, at: Px, reach: number): PieceNear[] {
  const near: PieceNear[] = [], n = line.length, pieces = closed && n > 2 ? n : n - 1;
  for (let i = 0; i < pieces; i++) {
    const a = line[i], b = line[(i + 1) % n];
    if (!a || !b) continue;
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, along = l2 > 0 ? Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / l2)) : 0;
    const off = Math.hypot(a[0] + along * dx - at[0], a[1] + along * dy - at[1]);
    if (off <= reach) near.push({ index: i, along, off });
  }
  return near.sort((a, b) => a.off - b.off);
}

/**
 * Which point of the line belongs to each dot, in order. The line is made from the first dot on, so its first point is that dot, and the
 * last point of an open line the last dot, also where a groove drew them away from where they are shown. The others are matched in order,
 * so that all together lie as near as they can. `line` and `dots` are x, y, z one after the other.
 */
export function dotsOnLine(line: ArrayLike<number>, dots: ArrayLike<number>, closed: boolean): number[] {
  const n = Math.floor(line.length / 3), k = Math.floor(dots.length / 3);
  if (!k || n < k) return Array.from({ length: k }, (_, d) => Math.min(d, Math.max(0, n - 1)));
  const far = (i: number, d: number): number => Math.hypot(line[3 * i]! - dots[3 * d]!, line[3 * i + 1]! - dots[3 * d + 1]!, line[3 * i + 2]! - dots[3 * d + 2]!);
  // `least[i]`: the shortest total for the dots so far with the last of them at point i; `from[d][i]`: where the dot before it is then.
  let least = new Float64Array(n).fill(Infinity);
  least[0] = far(0, 0);
  const from: Int32Array[] = [new Int32Array(n)];
  for (let d = 1; d < k; d++) {
    const next = new Float64Array(n).fill(Infinity), back = new Int32Array(n);
    let best = 0;
    for (let i = d; i < n; i++) {
      if (least[i - 1]! < least[best]!) best = i - 1;
      next[i] = least[best]! + far(i, d);
      back[i] = best;
    }
    least = next;
    from.push(back);
  }
  let at = 0;
  if (k > 1 && !closed) at = n - 1;
  else for (let i = 1; i < n; i++) if (least[i]! < least[at]!) at = i;
  const out = new Array<number>(k);
  for (let d = k - 1; d >= 0; d--) { out[d] = at; at = from[d]![at]!; }
  return out;
}

/** The gap a piece of the line lies in: the number of the dot it comes after. `places`: see `dotsOnLine`. */
export function gapOf(places: readonly number[], piece: number): number {
  let gap = 0;
  places.forEach((at, d) => { if (at <= piece) gap = d; });
  return gap;
}

/**
 * Where to look from to see what is behind the first thing on a line of sight: halfway between where that thing ends and where the next one
 * begins, as far from the eye as `far` is. `met`: every place where the line goes into something (1) or comes out of it (-1), in any order.
 * Null where nothing comes after it, as where the two are grown together. Where two parts touch, the way out of the first counts before the
 * way into the next, though both lie at the same distance.
 */
export function behindFirst(met: readonly { far: number; into: number }[]): number | null {
  let deep = 0, end: number | null = null;
  const TOUCH = 0.01, at = (m: { far: number; into: number }): number => (m.into < 0 ? m.far - TOUCH : m.far);
  for (const m of [...met].sort((a, b) => at(a) - at(b))) {
    if (end !== null && m.into > 0) return Math.min((end + m.far) / 2, m.far - TOUCH / 2);
    deep += m.into;
    if (deep <= 0) end = m.far;
  }
  return null;
}
