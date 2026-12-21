/**
 * One part in two pieces along a line drawn across it: for an area that prints better in two, such as a patch on a belly and the strip
 * of it that runs on to the tail. The cut goes straight in from the line. The smaller piece gets the connectors of a clean split across
 * the new face (rectangles for a long narrow one), loose, and stands on them while it is printed.
 */
import type { Manifold } from 'manifold-3d';
import { cleanSplit, readTagged, solidOf, type CleanSizes, type CleanSplit, type Tag } from './cleanSplit';
import type { Local } from './cut';
import { withSolids, type Engine } from './engine';
import { triangleArea, volume } from './topology';
import { MeshError, madeLike, type Vec3 } from './types';

/** Faces of earlier cuts, while this one is made: they are sides of the part like its skin, and only the new face is where the pieces meet. */
const EARLIER = madeLike(0x3ffffff0);
/** A piece smaller than this share of the part is no piece. */
const LEAST_SHARE = 0.01;

/**
 * `line`: points on the part, in order, from one side of it to the other. `along`: the way the cut goes in from the line; without it,
 * straight in from the surface under the line. Returns the smaller piece first, as the one that was chosen, then the other.
 */
export function dividePart(engine: Engine, part: Local, line: readonly Vec3[], along: Vec3 | null, sizes: CleanSizes): CleanSplit {
  if (line.length < 2) throw new MeshError('bad-pick', 'Draw a line across the part: it needs two points at least.');
  const { positions: p, indices: x } = part, dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const cross = (a: readonly number[], b: readonly number[]): Vec3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], unit = (a: readonly number[]): Vec3 | null => {
    const l = Math.hypot(...a);
    return l > 1e-9 ? (a.map((v) => v / l) as Vec3) : null;
  };
  const corner = (t: number, k: number): Vec3 => [p[3 * x[3 * t + k]!]!, p[3 * x[3 * t + k]! + 1]!, p[3 * x[3 * t + k]! + 2]!];
  let lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) {
    lo = lo.map((v, k) => Math.min(v, p[i + k]!)) as Vec3;
    hi = hi.map((v, k) => Math.max(v, p[i + k]!)) as Vec3;
  }
  const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), middle = lo.map((v, k) => (v + hi[k]!) / 2) as Vec3;
  const w = (along && unit(along)) ?? under(part, line, corner);
  if (!w) throw new MeshError('bad-pick', 'The surface under this line faces every way alike. Turn the model and draw the line again.');
  const least = w.map(Math.abs).indexOf(Math.min(...w.map(Math.abs))), u = unit(cross(w, [0, 1, 2].map((k) => Number(k === least))))!, v = cross(w, u);
  // The line as seen along the cut, made longer at both ends so that it leaves the part, and closed far around one side.
  const seen = line.map((q): [number, number] => [dot(q, u), dot(q, v)]).filter((q, i, all) => !i || Math.hypot(q[0] - all[i - 1]![0], q[1] - all[i - 1]![1]) > 1e-6);
  if (seen.length < 2) throw new MeshError('bad-pick', 'Seen straight on, this line is a single point. Turn the model and draw it again.');
  const way = (a: [number, number], b: [number, number]): [number, number] => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const first = way(seen[1]!, seen[0]!), last = way(seen.at(-2)!, seen.at(-1)!), chord = way(seen[0]!, seen.at(-1)!), left: [number, number] = [-chord[1], chord[0]], far = 4 * size;
  const start: [number, number] = [seen[0]![0] + far * first[0], seen[0]![1] + far * first[1]], end: [number, number] = [seen.at(-1)![0] + far * last[0], seen.at(-1)![1] + far * last[1]];
  const loop = [start, ...seen, end, [end[0] + 3 * far * left[0], end[1] + 3 * far * left[1]] as [number, number], [start[0] + 3 * far * left[0], start[1] + 3 * far * left[1]] as [number, number]];
  const area = loop.reduce((s, q, i) => s + q[0] * loop[(i + 1) % loop.length]![1] - loop[(i + 1) % loop.length]![0] * q[1], 0);
  if (area < 0) loop.reverse();

  const held: Local = { ...part, source: part.source.map((s) => (s === -1 ? EARLIER : s)) }, back = (m: Local): Local => ({ ...m, source: m.source.map((s) => (s === EARLIER ? -1 : s)) });
  const pieces = withSolids((own) => {
    const tags: Tag[] = [], whole = solidOf(engine, own, held, tags), flat = new engine.CrossSection([loop]);
    let side: Manifold;
    try {
      const from = dot(middle, w) - size;
      side = own(own(own(flat.extrude(2 * size)).translate([0, 0, from])).transform([...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0]));
    } finally {
      flat.delete();
    }
    const two = [own(whole.intersect(side)), own(whole.subtract(side))];
    // A line that crosses the part more than once would make more pieces than the two that are shown: refused, not grouped.
    // A hollow inside a piece (a body turned inward) belongs to the piece around it.
    if (two.some((s) => s.decompose().map(own).filter((b) => b.volume() > 0).length > 1)) throw new MeshError('still-joined', 'This line would cut the part into more than two pieces. Draw it so that it crosses the part once.');
    return two.map((s) => (s.isEmpty() ? null : readTagged(s, tags)));
  });
  const all = volume(part), sized = pieces.flatMap((m) => (m ? [{ mesh: m, volumeMm3: volume(m) }] : [])).sort((a, b) => a.volumeMm3 - b.volumeMm3);
  if (sized.length < 2 || sized[0]!.volumeMm3 < LEAST_SHARE * all) throw new MeshError('still-joined', 'This line does not cut the part in two. Draw it across the part, from one edge to the other.');
  const made = cleanSplit(engine, held, [{ ...sized[0]!, chosen: true }, { ...sized[1]!, chosen: false }], { ...sizes, fill: false, cleanup: 1 }); // as it was made and tested; a newer cleanup belongs in the sizes kept with the step
  return { ...made, parts: made.parts.map((q) => ({ ...q, mesh: back(q.mesh) })) };
}

/** Straight in from the surface under a line: against the way the skin near it faces. */
function under(part: Local, line: readonly Vec3[], corner: (t: number, k: number) => Vec3): Vec3 | null {
  let length = 0;
  for (let i = 1; i < line.length; i++) length += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1], line[i]![2] - line[i - 1]![2]);
  const near = Math.max(1, 0.1 * length), sum: Vec3 = [0, 0, 0];
  let all = 0;
  for (let t = 0; t < part.source.length; t++) {
    if (part.source[t]! < 0) continue;
    const [a, b, c] = [corner(t, 0), corner(t, 1), corner(t, 2)], m = a.map((q, k) => (q + b[k]! + c[k]!) / 3) as Vec3;
    let d = Infinity;
    for (let i = 1; i < line.length && d > near; i++) {
      const from = line[i - 1]!, by = line[i]!.map((q, k) => q - from[k]!), l = by[0]! ** 2 + by[1]! ** 2 + by[2]! ** 2;
      const s = l ? Math.min(1, Math.max(0, ((m[0] - from[0]) * by[0]! + (m[1] - from[1]) * by[1]! + (m[2] - from[2]) * by[2]!) / l)) : 0;
      d = Math.min(d, Math.hypot(m[0] - from[0] - s * by[0]!, m[1] - from[1] - s * by[1]!, m[2] - from[2] - s * by[2]!));
    }
    if (d > near) continue;
    const e = b.map((q, k) => q - a[k]!), f = c.map((q, k) => q - a[k]!), n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!], size = triangleArea(part.positions, part.indices, t), l = Math.hypot(...n);
    if (!l) continue;
    for (let k = 0; k < 3; k++) sum[k]! -= (size * n[k]!) / l;
    all += size;
  }
  const l = Math.hypot(...sum);
  return all > 0 && l > 0.2 * all ? (sum.map((q) => q / l) as Vec3) : null;
}
