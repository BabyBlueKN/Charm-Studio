/**
 * Finding the dots of a seam drawn dot by dot (Draw dots), and the line through them, under the pointer. Works on points already on the
 * screen, in pixels, so it needs no three.js and can be tested on its own.
 */

export type Px = readonly [number, number];

/** How near the pointer must come to a dot or the line, pixels: more for a finger than for a mouse. */
export const DOT_REACH = { mouse: 12, touch: 24 } as const;
export const LINE_REACH = { mouse: 8, touch: 18 } as const;

/** The dot nearest to `at` within `reach` pixels, or -1. Dots that are not on the screen (null) never count. */
export function nearestDot(dots: readonly (Px | null)[], at: Px, reach: number): number {
  let best = -1, least = reach;
  dots.forEach((d, i) => {
    if (!d) return;
    const far = Math.hypot(d[0] - at[0], d[1] - at[1]);
    if (far <= least) [best, least] = [i, far];
  });
  return best;
}

/**
 * The piece of the line nearest to `at` within `reach` pixels: the index of its first point, and how far along it the pointer is, 0 to 1.
 * A closed line also has the piece from its last point back to its first.
 */
export function nearestOnLine(line: readonly (Px | null)[], closed: boolean, at: Px, reach: number): { index: number; along: number } | null {
  let best: { index: number; along: number } | null = null, least = reach;
  const n = line.length, pieces = closed && n > 2 ? n : n - 1;
  for (let i = 0; i < pieces; i++) {
    const a = line[i], b = line[(i + 1) % n];
    if (!a || !b) continue;
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, f = l2 > 0 ? Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / l2)) : 0;
    const far = Math.hypot(a[0] + f * dx - at[0], a[1] + f * dy - at[1]);
    if (far <= least) [best, least] = [{ index: i, along: f }, far];
  }
  return best;
}

/**
 * Which gap between two dots a piece of the line lies in: the number of the dot it comes after. The line runs through the dots in order
 * (each a point of it, or very near one, where a groove drew it in), so each dot is found as the nearest point of the line after the last
 * one found. `line` and `dots` are x, y, z one after the other. On a closed line the piece after the last dot is the gap back to the first.
 */
export function gapOf(line: ArrayLike<number>, dots: ArrayLike<number>, piece: number): number {
  const n = Math.floor(line.length / 3), k = Math.floor(dots.length / 3);
  if (k < 2 || n < 2) return 0;
  const far = (i: number, d: number): number => Math.hypot(line[3 * i]! - dots[3 * d]!, line[3 * i + 1]! - dots[3 * d + 1]!, line[3 * i + 2]! - dots[3 * d + 2]!);
  let from = 0, gap = 0;
  for (let d = 0; d < k; d++) {
    // The nearest point of the line from where the last dot was, up to where the next dot's own stretch must begin.
    let at = from, least = Infinity;
    for (let i = from; i <= n - (k - d); i++) {
      const f = far(i, d);
      if (f < least) [at, least] = [i, f];
    }
    if (at <= piece) gap = d;
    from = at + 1;
  }
  return gap;
}
