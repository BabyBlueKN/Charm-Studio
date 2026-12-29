/**
 * Dots for a line that is already there (CX-45b): as few as draw it again closely, so that a cut the app worked out can be changed like one
 * drawn by hand. Straight and evenly curved stretches get few dots; where the line drawn through them strays most, one is added.
 */
import { onSkin, seamThrough, type KnownLegs, type SeamSizes, type SeamSkin } from './seam';
import type { Vec3 } from './types';

export interface PlaceDotsSizes {
  /** Dots to begin with, and at most. */
  first: number; most: number;
  /** Dots are added until the line through them lies within this of the line given, mm. */
  nearMm: number;
  /** Dots lie at least so far apart, mm along the line. */
  apartMm: number;
}
export interface PlacedDots { dots: Vec3[]; /** How far the line through the dots lies from the line given, as it is on the skin, at most, mm. */ offMm: number }

const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How far a point lies from a closed line. */
function offLine(q: Vec3, line: readonly Vec3[]): number {
  let least = Infinity;
  for (let i = 0; i < line.length; i++) {
    const a = line[i]!, b = line[(i + 1) % line.length]!, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as Vec3, l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const f = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1] + (q[2] - a[2]) * d[2]) / l)) : 0;
    least = Math.min(least, apart(q, [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]]));
  }
  return least;
}
/** Points along a closed line, evenly, about `stepMm` apart. */
function evenly(line: readonly Vec3[], stepMm: number): { points: Vec3[]; stepMm: number } {
  const far = [0];
  line.forEach((q, i) => far.push(far[i]! + apart(q, line[(i + 1) % line.length]!)));
  const long = far.at(-1)!, n = Math.max(3, Math.round(long / stepMm)), points: Vec3[] = [];
  for (let k = 0, i = 0; k < n; k++) {
    const s = (k * long) / n;
    while (i < line.length - 1 && far[i + 1]! <= s) i++;
    const a = line[i]!, b = line[(i + 1) % line.length]!, f = (s - far[i]!) / (far[i + 1]! - far[i]! || 1);
    points.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]);
  }
  return { points, stepMm: long / n };
}

/** `loop`: the closed line, on the skin or close to it. `seam`: how the line through the dots is drawn; the dots do not move into grooves. */
export function placeDots(skin: SeamSkin, loop: readonly Vec3[], sizes: PlaceDotsSizes, seam: SeamSizes): PlacedDots {
  if (loop.length < 3) throw new Error('This cut has no line to put dots on.');
  const { points: given, stepMm } = evenly(loop, seam.stepMm), points = given.map((q) => onSkin(skin, q).at), n = points.length, gap = Math.max(1, Math.ceil(sizes.apartMm / stepMm)), plain = { ...seam, groove: 0 }, known: KnownLegs = new Map();
  const first = Math.max(3, Math.min(sizes.first, Math.floor(n / gap)));
  let at = Array.from({ length: first }, (_, i) => Math.floor((i * n) / first)), best: PlacedDots | null = null;
  for (;;) {
    const dots = at.map((i) => points[i]!), line = seamThrough(skin, dots, true, plain, known).points, off = points.map((q) => offLine(q, line)), offMm = off.reduce((a, b) => Math.max(a, b), 0);
    if (!best || offMm < best.offMm) best = { dots, offMm };
    if (offMm <= sizes.nearMm || at.length >= sizes.most) return best;
    // One more dot in every stretch that strays too far, where it strays most; the worst stretches first when there is no room for all.
    const more = at.flatMap((from, i) => {
      const to = i + 1 < at.length ? at[i + 1]! : at[0]! + n;
      let worst = -1, most = 0;
      // Strays may also lie right beside a dot: then the new one goes as near to there as it may.
      for (let k = from; k < to; k++) most = Math.max(most, off[k % n]!);
      for (let k = from + gap; k <= to - gap; k++) if (worst < 0 || off[k % n]! > off[worst % n]!) worst = k;
      return worst >= 0 && most > sizes.nearMm ? [worst % n] : [];
    }).sort((a, b) => off[b]! - off[a]!).slice(0, sizes.most - at.length);
    if (!more.length) return best;
    at = [...at, ...more].sort((a, b) => a - b);
  }
}
