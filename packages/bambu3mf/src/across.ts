/** How wide an opening is, asked from above on a map of squares: for what hangs in a shape (`hangs.ts`) and in its sliced layers (apps/web/src/printing/lookFor.ts). */

/** Whether something is in a square: column, row. */
export type On = (i: number, j: number) => boolean;

/** Every 5 degrees, half the way round: each is looked along to both sides. With 15 a corner at the end of a narrow bridge was missed, 2.6 mm2 of one 6 mm deep. */
export const WAYS = Array.from({ length: 36 }, (_, i) => [Math.cos((i * Math.PI) / 36), Math.sin((i * Math.PI) / 36)] as const);

/** How many squares on, that way, the next thing is. */
export function farAt(on: On, x: number, y: number, dx: number, dy: number, upTo: number): number {
  for (let n = 1; n <= upTo; n++) if (on(Math.round(x + n * dx), Math.round(y + n * dy))) return n;
  return Infinity;
}

/**
 * The opening round this square that is at most so many squares wide, from its nearest side straight across: the walls of a slope close it from its sides, so a short cut over the corner of a
 * wide one does not help. Where it lies: from `x - back * dx` to `x + on * dx`. Null: it is wider. In a wall already: nothing to cross.
 */
export function narrowAt(on: On, x: number, y: number, most: number): { dx: number; dy: number; back: number; on: number } | null {
  if (on(x, y)) return { dx: 0, dy: 0, back: 0, on: 0 };
  let steps = most, least = Infinity, ways: (readonly [number, number])[] = [];
  for (const [dx, dy] of WAYS) for (const way of [1, -1]) {
    const n = farAt(on, x, y, way * dx, way * dy, steps);
    if (n === Infinity) continue;
    // Of the squares it may find in so many steps, the nearest one. More than one may be as near.
    const at = [Math.round(x + way * n * dx) - x, Math.round(y + way * n * dy) - y] as const, mm = Math.hypot(...at);
    steps = Math.min(steps, n + 1);
    if (mm < least - 1e-9) { least = mm; ways = []; }
    if (mm <= least + 1e-9) ways.push([at[0] / mm, at[1] / mm]);
  }
  if (!ways.length) return null;
  const same = ways.filter((w) => w[0] * ways[0]![0] + w[1] * ways[0]![1] > -1e-9), sx = same.reduce((n, w) => n + w[0], 0), sy = same.reduce((n, w) => n + w[1], 0), l = Math.hypot(sx, sy);
  // Squares tell a direction only roughly: a way across up to 30 degrees from it, and the straightest of those.
  let best = null as ReturnType<typeof narrowAt>, straight = 0.866 * l;
  for (const [dx, dy] of WAYS) {
    const along = Math.abs(dx * sx + dy * sy);
    if (along < straight) continue;
    const one = farAt(on, x, y, dx, dy, most), other = one < Infinity ? farAt(on, x, y, -dx, -dy, most - one) : Infinity;
    if (other < Infinity) { best = { dx, dy, back: other, on: one }; straight = along; }
  }
  return best;
}

/** That opening is filled all the way across. */
export function filledAt(on: On, x: number, y: number, a: NonNullable<ReturnType<typeof narrowAt>>): boolean {
  for (let n = 1 - a.back; n < a.on; n++) if (!on(Math.round(x + n * a.dx), Math.round(y + n * a.dy))) return false;
  return true;
}
