/**
 * The line a cut was drawn along, as it is kept with the cut (`ObjectStep.line`) and given to `evenSeam`: the edge of what the line goes
 * round follows whole triangles, and the cut divides the skin on the line itself where that lies on the skin.
 */
import { splitterDefaults } from '@charm-studio/defaults';
import type { GivenLine, Vec3 } from '@charm-studio/mesh';

const far = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How far a point lies from the stretch between two others. */
function off(q: Vec3, a: Vec3, b: Vec3): number {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0]! + (q[1] - a[1]) * d[1]! + (q[2] - a[2]) * d[2]!) / (d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2 || 1)));
  return far(q, [a[0] + f * d[0]!, a[1] + f * d[1]!, a[2] + f * d[2]!]);
}
/** The points a line needs to stay within `within` of all of its points, its two ends among them. */
function fewer(points: readonly Vec3[], within: number): Vec3[] {
  const keep = new Uint8Array(points.length), todo: [number, number][] = [[0, points.length - 1]];
  keep[0] = keep[points.length - 1] = 1;
  while (todo.length) {
    const [from, to] = todo.pop()!;
    let worst = within, at = -1;
    for (let i = from + 1; i < to; i++) { const d = off(points[i]!, points[from]!, points[to]!); if (d > worst) [worst, at] = [d, i]; }
    if (at < 0) continue;
    keep[at] = 1;
    todo.push([from, at], [at, to]);
  }
  return points.filter((_, i) => keep[i]);
}
const rounded = (q: Vec3): Vec3 => q.map((v) => Math.round(1000 * v) / 1000) as Vec3;
/** So many lines, of so many points each, a cut keeps at most: what reads a kept split refuses more (`recipe.ts`). */
export const LINES_MOST = 64, LINE_POINTS_MOST = 20000;
/** A line that a kept split could not hold is given as none, whole: the cut then goes as one without a line, and opens again. */
const kept = (lines: GivenLine[]): GivenLine[] => (lines.length <= LINES_MOST && lines.every((l) => l.points.length <= LINE_POINTS_MOST) ? lines : []);

/**
 * The stretches of a closed line drawn by hand that lie on the skin. `behind`: for each of its points, whether the line leaves the skin from
 * there to the next one, to go behind something; none: it lies on the skin all the way round, and stays one closed line. Each stretch has
 * only as many points as it needs to stay within `withinMm` of the line as it was drawn, to a thousandth of a millimetre. None where there
 * are more stretches, or more points in one, than a cut keeps (`LINES_MOST`, `LINE_POINTS_MOST`).
 */
export function givenOf(line: readonly Vec3[], behind: readonly boolean[] | null = null, withinMm: number = splitterDefaults.evenGiven.keptMm): GivenLine[] {
  const n = line.length;
  if (n < 3) return [];
  if (!behind?.some(Boolean)) {
    // A closed line has no ends: it is thinned as two halves, from its first point to the one furthest from it and back.
    let half = 1;
    for (let i = 2; i < n; i++) if (far(line[i]!, line[0]!) > far(line[half]!, line[0]!)) half = i;
    return kept([{ points: [...fewer(line.slice(0, half + 1), withinMm), ...fewer([...line.slice(half), line[0]!], withinMm).slice(1, -1)].map(rounded), closed: true }]);
  }
  const out: GivenLine[] = [], first = behind.findIndex(Boolean);
  // From behind the first hidden stretch once round: every run of stretches on the skin, with the points at both of its ends.
  for (let k = 1, run: Vec3[] = []; k <= n; k++) {
    const i = (first + k) % n;
    if (!behind[i]) { if (!run.length) run.push(line[i]!); run.push(line[(i + 1) % n]!); }
    if (behind[i] || k === n) { if (run.length > 1) out.push({ points: fewer(run, withinMm).map(rounded), closed: false }); run = []; }
  }
  return kept(out);
}
