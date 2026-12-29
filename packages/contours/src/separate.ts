/** The cookies of a picture that shows more than one. */
import { separateCookieAdvice } from '@charm-studio/defaults';
import { regionArea, regionBounds, union } from './clip';
import type { Region } from './types';

/** The shapes large enough to be a cookie of their own, from left to right. */
export function cookieShapes(silhouette: Region[]): Region[] {
  if (silhouette.length < 2) return silhouette;
  const { minSideMm, minShare } = separateCookieAdvice;
  // Filled first: what lies in an opening of a cookie is part of that cookie.
  const all = union(silhouette.map((g) => ({ outer: g.outer, holes: [] })), []).map((g) => ({ g, area: Math.abs(regionArea(g)), b: regionBounds(g) }));
  const most = Math.max(...all.map((x) => x.area));
  return all.filter(({ area, b }) => area >= most * minShare && Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1]) >= minSideMm)
    .sort((a, b) => a.b.min[0] - b.b.min[0] || b.b.min[1] - a.b.min[1]).map((x) => x.g);
}

/** For each part of the picture the cookie it belongs to: the one it lies nearest to. */
export function nearestCookie(cookies: readonly Region[], parts: readonly Region[][]): number[] {
  return parts.map((part) => {
    let best = 0, least = Infinity;
    const points = part.flatMap((g) => g.outer);
    cookies.forEach((c, i) => {
      let sum = 0;
      for (const p of points) sum += distance(p, c.outer);
      if (sum < least) [best, least] = [i, sum];
    });
    return best;
  });
}

/** From a point to a filled outline; 0 inside. */
function distance(p: readonly [number, number], ring: Region['outer']): number {
  let inside = false, least = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i]!, [u, v] = ring[j]!, dx = u - x, dy = v - y, l = dx * dx + dy * dy;
    if (y > p[1] !== v > p[1] && p[0] < (dx * (p[1] - y)) / dy + x) inside = !inside;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - x) * dx + (p[1] - y) * dy) / l)) : 0;
    least = Math.min(least, Math.hypot(p[0] - x - t * dx, p[1] - y - t * dy));
  }
  return inside ? 0 : least;
}
