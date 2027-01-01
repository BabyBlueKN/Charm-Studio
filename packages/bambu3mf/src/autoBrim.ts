/**
 * Whether Bambu Studio puts a brim round a part where its brim is set to "automatic", and how wide. It looks at each group of touching volumes by itself: a tall part on a foot that
 * bends easily gets one. The rule is the one of version 2 of the slicer (`Brim.cpp`), worked out here from the shape, so that a part keeps what it had when it comes beside others.
 */
import { autoBrimDefaults as D } from '@charm-studio/defaults';

/** mm; 0: none. `atMm`: where the first layer is cut, over the lowest point. `fastest`: the fastest speed of the print, mm/s. */
export function autoBrimMm({ positions: p, indices: x }: { positions: ArrayLike<number>; indices: ArrayLike<number> }, atMm: number, fastest: number, sticks = 1): number {
  let low = Infinity, high = -Infinity;
  for (let i = 2; i < p.length; i += 3) { low = Math.min(low, p[i]!); high = Math.max(high, p[i]!); }
  const z = low + atMm, lines: [number, number, number, number][] = [];
  for (let t = 0; t + 2 < x.length; t += 3) {
    const c = [0, 1, 2].map((k) => 3 * x[t + k]!), over = c.map((i) => p[i + 2]! > z);
    if (over[0] === over[1] && over[1] === over[2]) continue;
    // The edge that goes up and the one that goes down: between them the cut runs with the inside on its left.
    let up: [number, number] = [0, 0], down: [number, number] = [0, 0];
    for (let k = 0; k < 3; k++) {
      const a = c[k]!, b = c[(k + 1) % 3]!;
      if (over[k] === over[(k + 1) % 3]) continue;
      const f = (z - p[a + 2]!) / (p[b + 2]! - p[a + 2]!), at: [number, number] = [p[a]! + f * (p[b]! - p[a]!), p[a + 1]! + f * (p[b + 1]! - p[a + 1]!)];
      if (over[k]) down = at; else up = at;
    }
    lines.push([...down, ...up]);
  }
  if (!lines.length) return 0;
  const [x0, y0] = lines[0]!;
  let area = 0, mx = 0, my = 0, xx = 0, yy = 0, x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
  for (const [ax, ay, bx, by] of lines) {
    const u = ax - x0, v = ay - y0, r = bx - x0, s = by - y0, w = u * s - r * v;
    area += w / 2; mx += (w * (u + r)) / 6; my += (w * (v + s)) / 6; xx += (w * (v * v + v * s + s * s)) / 12; yy += (w * (u * u + u * r + r * r)) / 12;
    x1 = Math.min(x1, ax, bx); x2 = Math.max(x2, ax, bx); y1 = Math.min(y1, ay, by); y2 = Math.max(y2, ay, by);
  }
  if (!(Math.abs(area) > 1e-6)) return 0;
  // Round the middle of the foot.
  const Ixx = Math.abs(xx - (my * my) / area), Iyy = Math.abs(yy - (mx * mx) / area), tall = high - low, long = Math.hypot(x2 - x1, y2 - y1);
  const mm = sticks * Math.min(((tall * tall) / D.easy) * Math.max((y2 - y1) / Ixx, (x2 - x1) / Iyy) * fastest, D.mostMm, D.ofLength * long);
  return mm < D.leastMm && mm < D.ofLength * long ? 0 : Math.min(D.mostMm, mm);
}
