/**
 * The border of a sticker: a line round the whole picture, with an empty margin of the same width
 * everywhere between it and the drawing's own outline. It belongs to the paper and not to the
 * drawing, so an import leaves it out; the cutter then follows the drawing.
 *
 * A border is easy to mistake for a frame that somebody drew: a plate, a badge, a round picture. So
 * all of this has to hold, and in doubt the line stays:
 * - one closed line of one thickness, that touches nothing and has everything else inside it;
 * - inside it one drawing with an outline that holds all the rest and has lines of its own joined to it;
 * - the margin is as wide everywhere, so the border has the shape of the drawing;
 * - that shape is no plain one (round, oval, square): a second rim round a plate is as even as a border.
 */
import { bounds, ringArea, ringsToRegions, totalArea } from './clip';
import { EdgeIndex } from './fair';
import { pointInRing } from './stamp';
import type { Region, Ring, Vec2 } from './types';

const BORDER = {
  /** How much the thickness of the line, and the width of the margin, may differ (parts of the middle value), but for one place in twenty; pixels allow for a little more on a thin line. */
  line: 0.3, margin: 0.25, pixels: 0.8,
  /** The widest margin, as a part of the drawing's longest side. */
  widest: 0.12,
  /** A shape that fills its own hull by more than this is a plain one. */
  plain: 0.93,
  /** Spaces inside the drawing count from this part of it on; so many show that lines are joined to its outline. */
  space: 0.01, spaces: 2,
  /** Bits beside the drawing, together, as a part of the line: more is no speck or shadow. */
  loose: 0.02,
} as const;

const SAMPLES = 400;

/** Points at even steps along a ring. */
function along(r: Ring, n: number): Vec2[] {
  const len = r.map((p, i) => { const q = r[(i + 1) % r.length]!; return Math.hypot(q[0] - p[0], q[1] - p[1]); }), step = len.reduce((a, b) => a + b, 0) / n, out: Vec2[] = [];
  let at = 0;
  r.forEach((p, i) => {
    const q = r[(i + 1) % r.length]!, l = len[i]!;
    for (; at < l; at += step) out.push([p[0] + ((q[0] - p[0]) * at) / l, p[1] + ((q[1] - p[1]) * at) / l]);
    at -= l;
  });
  return out;
}

/** The middle distance from one edge to the other when it is about the same everywhere, else null. */
function evenDistance(from: Ring, to: Ring, share: number, most: number): number | null {
  const edges = new EdgeIndex([to], most), d = along(from, SAMPLES).map((p) => edges.nearest(p)?.d ?? Infinity).sort((a, b) => a - b);
  const at = (q: number) => d[Math.floor(q * (d.length - 1))]!, mid = at(0.5), off = Math.max(BORDER.pixels, share * mid);
  return at(1) < Infinity && mid - at(0.05) <= off && at(0.95) - mid <= off && at(0) >= mid / 2 && at(1) <= 2 * mid ? mid : null;
}

/** How much of its hull a shape fills. */
function fullness(r: Ring): number {
  const p = [...r].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: Vec2[]) => q.reduce<Vec2[]>((h, c) => {
    while (h.length > 1) { const a = h[h.length - 2]!, b = h[h.length - 1]!; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break; h.pop(); }
    h.push(c);
    return h;
  }, []);
  return Math.abs(ringArea(r)) / Math.abs(ringArea([...half(p).slice(0, -1), ...half(p.reverse()).slice(0, -1)]));
}

/** The lines and the footprint of the drawing inside a sticker's border; null when there is no such border. `lines`: all lines of a picture, in pixels. */
export function insideBorder(lines: Ring[]): { detail: Ring[]; silhouette: Ring[] } | null {
  const size = (g: Region) => Math.abs(ringArea(g.outer)), [line, ...rest] = ringsToRegions(lines).sort((a, b) => size(b) - size(a)), drawing = rest[0];
  if (!line || line.holes.length !== 1 || !drawing) return null;
  const hole = line.holes[0]!, kept = rest.filter((g) => pointInRing(g.outer[0]!, hole)), whole = size(drawing);
  // Nothing lies beside the drawing, apart from specks; what is outside the line is no more than its shadow.
  const loose = rest.filter((g) => g !== drawing && !pointInRing(g.outer[0]!, drawing.outer));
  if (!kept.includes(drawing) || totalArea(loose) > BORDER.loose * totalArea([line])) return null;
  if (drawing.holes.filter((h) => Math.abs(ringArea(h)) > BORDER.space * whole).length < BORDER.spaces || fullness(drawing.outer) > BORDER.plain) return null;
  const b = bounds([drawing])!, widest = BORDER.widest * Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]);
  const thick = evenDistance(line.outer, hole, BORDER.line, widest), margin = evenDistance(hole, drawing.outer, BORDER.margin, 2 * widest);
  if (thick === null || margin === null || margin < thick || margin > widest) return null;
  return { detail: kept.filter((g) => !loose.includes(g)).flatMap((g) => [g.outer, ...g.holes]), silhouette: [drawing.outer] };
}
