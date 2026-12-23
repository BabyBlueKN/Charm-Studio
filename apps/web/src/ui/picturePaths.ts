/** Outlines as SVG path data for small pictures. No React here, so a worker can use it too. */
import type { ProfileRegion } from '@charm-studio/document';

type Pt = readonly [number, number];
/** A small picture never needs every traced point. */
const MAX_POINTS = 160;
export function ring(points: readonly Pt[], close = true, max = MAX_POINTS): string {
  const step = Math.max(1, Math.ceil(points.length / max));
  let d = '';
  for (let i = 0; i < points.length; i += step) d += `${d ? 'L' : 'M'}${points[i]![0].toFixed(2)} ${(-points[i]![1]).toFixed(2)}`;
  return d + (close ? 'Z' : '');
}
export const regionPath = (rs: readonly ProfileRegion[], max = MAX_POINTS) => rs.map((g) => [g.outer, ...g.holes].map((r) => ring(r as unknown as Pt[], true, max)).join('')).join('');

/** A square view box with a margin around these points (y down, as drawn). */
export function viewBox(points: Iterable<Pt>, margin = 0.06): { box: string; size: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, -y); y1 = Math.max(y1, -y);
  }
  if (!Number.isFinite(x0)) return { box: '0 0 1 1', size: 1 };
  const size = Math.max(x1 - x0, y1 - y0, 0.1) * (1 + 2 * margin);
  return { box: `${(x0 + x1 - size) / 2} ${(y0 + y1 - size) / 2} ${size} ${size}`, size };
}
