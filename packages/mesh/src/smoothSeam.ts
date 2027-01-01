/**
 * Seams along an edge of colour made smooth, and the colour beside a seam put right (cleanup 12; owner, 2026-12-23: "charm studio
 * should be able to auto smooth the seams and fix the color around the cut/split area"). Two steps that every way of cutting shares:
 *
 * `evenSeam`, before a cut that follows what was chosen: the edge of a choice runs along the sides of triangles, in teeth as large as
 * those. One even line is laid through it, as near to it as it can be and never further off than `mostMm`; real corners stay corners.
 * The surface is then divided exactly on that line, so that the choice ends there: whatever cuts it next has a smooth seam, and smooth
 * walls behind it. The surface itself stays where it is, only its triangles are divided.
 *
 * `ownColours`, after any cut: a thin sliver in the colour of the other side, up to `sliverMm` from the seam, takes the colour of its
 * own side. What reaches further from the seam is a detail that the cut runs through, a stripe or a spot, and stays as it was painted;
 * so does what has a colour of its own, such as the rim of an eye. And so does what the seam does not run along the edge of: skin that was
 * chosen to come off but that the cut left behind, the inside of a lip, and what hangs on a patch where two colours meet across the seam.
 */
import { roundingOf } from './bodies';
import { sealed } from './cleanSplit';
import { crossings } from './crossings';
import type { Local } from './cut';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import { likeOf, type TriMesh, type Vec3 } from './types';

export interface EvenSeamSizes {
  /** The line has a point this often, mm. */
  stepMm: number;
  /** How stiff the line is: waves in the edge shorter than about three times this fade, longer ones stay, mm. A curve of a wider radius keeps its size. */
  evenMm: number;
  /** The line lies nowhere further from the edge than this, mm. */
  mostMm: number;
  /** Where the surface folds inward by more than `foldDeg` along the edge, the corner of a mouth, the line stays this near to it. */
  foldMm: number;
  foldDeg: number;
  /** A turn sharper than this, degrees, over `cornerMm` to both sides is a corner of the shape and stays one. */
  cornerDeg: number;
  cornerMm: number;
  /** A speck of the choice, or a hole in it, smaller than this goes with what is around it, mm2: no cut could follow its edge. */
  speckMm2: number;
  /** A ring too short for `evenMm` is made even with a line as stiff as it can bear, down to this, mm; 0 or none: it stays as it is. */
  leastEvenMm?: number;
  /**
   * A ring is bent all the way round, and a stiff line draws it in: one of 5 mm across lost 0.12 mm all round to `evenMm` 3. With this, the line of a
   * ring is no stiffer than this share of the ring's length over 2 pi, its steps and corners as much finer; none: as stiff as it can bear.
   */
  ringShare?: number;
  /**
   * The line is laid on the skin where a curtain through it meets the skin: the curtain hangs the way the skin faces on average within
   * this of the line, mm, as a knife held to the line would cut. None: every point of the skin says by its own facing how far beside the
   * line it lies, and on skin with relief (strands of hair) the points do not agree: the edge then lies up to 0.6 mm beside the line,
   * with loops and slivers.
   */
  curtainMm?: number;
  /**
   * Where the even line of an edge lies within this of a line that is given with the choice (`given` of `evenSeam`), one drawn by hand, mm,
   * it is that line: the skin is divided where it was drawn, not in the middle of the teeth of the triangles. None: a given line counts for nothing.
   */
  givenMm?: number;
  /**
   * Along a given line the skin is divided where a curtain hung through the line meets it (as with `curtainMm`), the curtain hanging the way the
   * skin faces on average within this of the line, mm: through pleats and what stands on the skin a drawn line then cuts as a knife held to it,
   * where the points of the skin, each by its own facing, do not agree on which side of the line they lie. Only along the given line: the rest
   * of the edge is divided as without. None: as everywhere else.
   */
  givenCurtainMm?: number;
}
export interface SeamColourSizes {
  /** A sliver of the other side's colour is recoloured when it lies within this of the seam, mm. */
  sliverMm: number;
  /** The largest leftover between recoloured slivers that goes along with them, mm². */
  crumbMm2: number;
  /** The colour of a side is read beyond that, up to so far from the seam, mm. */
  lookMm: number;
  /** Two sides whose colours differ by less than this (of 441, black to white) have no slivers. */
  leastDiffers: number;
  /** A colour belongs to the other side when it lies this share of the way there, and no further than `offLine` from the way between the two. */
  share: number;
  offLine: number;
  /** What looks like a sliver belongs to a patch that stays when more than this share of its border on the skin lies against it. */
  hangs: number;
  /** The cut goes straight through the colors and follows no edge of them: a band of one color along it keeps that where some of it stays, never in pieces. */
  through?: boolean;
  /**
   * Blur beside the seam goes too (cleanup 13): the picture of a model is soft where two colours meet, and in a crease dark as well. Such skin
   * is a mix of the colours of both sides, down to `dark` as bright (and up to `bright`: a picture made sharper has a light rim there), and lies on neither side of `share` and `offLine`. What is within `off`
   * of such a mix and differs from its own side by more than `differs` is blur; it takes the colour of its own side, and lends its own to
   * nothing. The black rim of an eye is darker than any such mix, and stays; and where this side has a second colour, more
   * than `offLine` from the first, within its reach, nothing tells blur from a detail: there it is as before, and
   * all along a piece with more than the share `others` of other colours, an eye or a mouth. Missing: as before everywhere.
   * The colour of its own side is there the mean within `calmMm`, and the lender the triangle nearest to the place that is nearest to that
   * mean too, a mm further off for every `perMm` that it differs: lent by the nearest alone, the skin beside a seam was a patchwork.
   * Chosen skin that the cut left on the rest keeps its colour only where it goes further than `edgeMm` from the seam, as the inside of a lip does.
   */
  blur?: { differs: number; dark: number; bright: number; off: number; others: number; calmMm: number; perMm: number; edgeMm: number };
}

/** One stretch of the edge that was made even: closed, or between two places where it meets a face made by an earlier cut. */
export interface EvenLine { points: Vec3[]; closed: boolean; /** Points that stayed corners. */ corners: number[]; /** How far it lies from the edge it was made from, at most, mm. */ offMm: number; /** Some of it lies on a line that was given with the choice: for each of its points, whether that one does. */ given?: boolean[] }
/** A line that is given with a choice: `closed`, or with two ends, beyond which it says nothing. */
export interface GivenLine { points: readonly Vec3[]; closed: boolean }
/** Where a colour goes on beyond what is chosen, it ends at a plane instead of at an edge of colour. */
export interface SeamEnd { /** What is chosen lies on the side its normal points away from. */ normal: Vec3; point: Vec3; /** Whether a triangle has the colour of what is chosen. */ same: (triangle: number) => boolean }
export interface EvenSeam {
  /** The same surface with its triangles divided on the lines; `source`: the triangle of the mesh that came in that each lies on. */
  mesh: Local;
  /** 1 for each of its triangles that is chosen now. */
  on: Uint8Array;
  lines: EvenLine[];
  offMm: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const far = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A point of the surface this near to the line is put on it, mm: a triangle divided nearer to its corner than that would be a needle. */
const ON_MM = 0.004;
/** The line is looked for within this of the edge beyond how far it may move, mm. */
const BAND_MM = 1;
/** Before corners are looked for, the teeth are taken out with a line this stiff, mm. */
const FIRST_MM = 1;
/** Skin is looked up by where it is in cells this large, mm. */
const CELL_MM = 2;
/** What the skin round a place is like is worked out once for all triangles in a cell of so many mm. */
const ROUND_MM = 0.5;
/** Whether the surface folds along the edge is read from the skin this near to it, mm. */
const FOLD_MM = 1.5;
/** Where the line strays too far, it is drawn this many times as strongly to the edge, up to so many times over. */
const PULL = 4, PULLS = 8;
/** An edge shorter than this many times `evenMm` goes round too little to be made even: it stays as it is. */
const SHORT = 2;
/** A ring with a softer line of its own (`ringShare`): so many steps to the length its line is stiff over, and its corners looked for over this share of that. */
const RING_STEPS = 5, RING_CORNER = 0.75;

/** The edge of what is chosen on the skin, its area on the left: closed rings, and stretches that end at faces made by earlier cuts. */
export function edgesOf({ indices: x, source }: Local, on: Uint8Array, near: Int32Array): { corners: number[]; closed: boolean }[] {
  const next = new Map<number, number[]>(), into = new Map<number, number>(), n = x.length / 3;
  for (let t = 0; t < n; t++) {
    if (!on[t] || source[t] === -1) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || on[o] || source[o] === -1) continue;
      const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!;
      next.set(a, [...(next.get(a) ?? []), b]);
      into.set(b, (into.get(b) ?? 0) + 1);
    }
  }
  const out: { corners: number[]; closed: boolean }[] = [], walk = (start: number): void => {
    const corners = [start];
    for (let v = start, to = next.get(v)?.shift(); to !== undefined; to = next.get(v)?.shift()) {
      if (to === start) return void out.push({ corners, closed: true });
      corners.push(to);
      v = to;
    }
    out.push({ corners, closed: false });
  };
  // First what begins at a cut face, then the rings that are left.
  for (const [v, list] of next) while (list.length > (into.get(v) ?? 0)) { walk(v); into.set(v, into.get(v) ?? 0); }
  for (const [v, list] of next) while (list.length) walk(v);
  return out;
}

/** A line in even steps. An open one keeps its ends. */
function inSteps(points: readonly Vec3[], closed: boolean, step: number): Vec3[] {
  const m = points.length, along = [0];
  for (let i = 1; i < m + (closed ? 1 : 0); i++) along.push(along[i - 1]! + far(points[i - 1]!, points[i % m]!));
  const all = along.at(-1)!, count = Math.max(closed ? 6 : 1, Math.round(all / step)), out: Vec3[] = [];
  for (let k = 0, i = 0; k < count + (closed ? 0 : 1); k++) {
    const s = (k * all) / count;
    while (i < along.length - 2 && along[i + 1]! < s) i++;
    const f = Math.max(0, Math.min(1, (s - along[i]!) / (along[i + 1]! - along[i]! || 1))), a = points[i]!, b = points[(i + 1) % m]!;
    out.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]);
  }
  return out;
}

/**
 * The stiff line through points: of all lines the one with the least sum of its bends and of its distances from the points, squared
 * (`pull` for each point). At `corners` it may bend as it likes. Its ends, when it is open, stay where they are.
 */
function stiff(raw: readonly Vec3[], closed: boolean, bend: number, pull: Float64Array, corners: ReadonlySet<number>): Vec3[] {
  const n = raw.length, out = raw.map((q): Vec3 => [...q]);
  if (n < 5) return out;
  const free = (i: number): boolean => closed || (i > 0 && i < n - 1);
  const times = (v: Float64Array, to: Float64Array): void => {
    for (let i = 0; i < n; i++) to[i] = pull[i]! * v[i]!;
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
      if (corners.has(i)) continue;
      const a = (i + n - 1) % n, b = (i + 1) % n, d = bend * (v[a]! - 2 * v[i]! + v[b]!);
      to[a]! += d;
      to[i]! -= 2 * d;
      to[b]! += d;
    }
  };
  for (let k = 0; k < 3; k++) {
    // Conjugate gradients on what is still wrong, from the points themselves; the ends of an open line are held.
    const v = Float64Array.from(raw, (q) => q[k]!), r = new Float64Array(n), q = new Float64Array(n);
    times(v, q);
    for (let i = 0; i < n; i++) r[i] = free(i) ? pull[i]! * raw[i]![k]! - q[i]! : 0;
    const d = r.slice();
    let was = r.reduce((s, a) => s + a * a, 0);
    for (let round = 0; round < 4 * n && was > 1e-14 * n; round++) {
      times(d, q);
      let e = 0;
      for (let i = 0; i < n; i++) { if (!free(i)) q[i] = 0; e += d[i]! * q[i]!; }
      const f = was / e;
      let now = 0;
      for (let i = 0; i < n; i++) { v[i]! += f * d[i]!; r[i]! -= f * q[i]!; now += r[i]! * r[i]!; }
      for (let i = 0; i < n; i++) d[i] = r[i]! + (now / was) * d[i]!;
      was = now;
    }
    for (let i = 0; i < n; i++) out[i]![k] = v[i]!;
  }
  return out;
}

/** How far a point lies from a line, looked for among the stretches around the point with its number. */
function offLine(q: Vec3, line: readonly Vec3[], closed: boolean, i: number, reach: number): number {
  const n = line.length;
  let least = Infinity;
  for (let j = i - reach; j <= i + reach; j++) {
    if (!closed && (j < 0 || j >= n - 1)) continue;
    const a = line[((j % n) + n) % n]!, b = line[(((j + 1) % n) + n) % n]!, d = sub(b, a), f = Math.max(0, Math.min(1, dot(sub(q, a), d) / (dot(d, d) || 1)));
    least = Math.min(least, far(q, [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]]));
  }
  return least;
}

/** Where a given line crosses the side of a triangle is looked for so many times over, and taken when it then lies within so much of the line, mm. */
const CROSS_ROUNDS = 10, CROSS_MM = 0.02;
/** Over this length an even line goes over from its own course onto a line that is given, mm. */
const GIVEN_BLEND_MM = 2;
/**
 * An even line laid onto the lines that are given, where it runs along one: each of its points within `givenMm` of a given line goes to the
 * nearest place on it. Beyond the end of a given line, where one drawn by hand goes behind something, and where the edge leaves it, the line
 * keeps its own course, and goes over from one to the other over `GIVEN_BLEND_MM`. The ends of an open line stay: they lie on a cut face.
 */
function ontoGiven(line: EvenLine, edge: readonly Vec3[], given: readonly GivenLine[], sizes: EvenSeamSizes): EvenLine {
  const { points, closed } = line, n = points.length, feet = points.map((q): Vec3 | null => {
    let best: Vec3 | null = null, least = sizes.givenMm!;
    for (const g of given) {
      const m = g.points.length, last = g.closed ? m : m - 1;
      for (let j = 0; j < last; j++) {
        const a = g.points[j]!, d = sub(g.points[(j + 1) % m]!, a), f = Math.max(0, Math.min(1, dot(sub(q, a), d) / (dot(d, d) || 1))), at: Vec3 = [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]], off = far(q, at);
        // The end of a line that has ends is the nearest place for all that lies beyond it: there it says nothing.
        if (off <= least) { least = off; best = !g.closed && ((j === 0 && f === 0) || (j === last - 1 && f === 1)) ? null : at; }
      }
    }
    return best;
  });
  if (!feet.some(Boolean)) return line;
  // How far along the line each point lies from one that keeps its own course.
  const free = new Float64Array(n).fill(Infinity), step = (i: number, j: number): number => far(points[i]!, points[j]!);
  for (let i = 0; i < n; i++) if (!feet[i] || (!closed && (i === 0 || i === n - 1))) free[i] = 0;
  for (let round = 0; round < (closed ? 2 : 1); round++) {
    for (let i = closed ? 0 : 1; i < n; i++) { const o = (i + n - 1) % n; free[i] = Math.min(free[i]!, free[o]! + step(o, i)); }
    for (let i = closed ? n - 1 : n - 2; i >= 0; i--) { const o = (i + 1) % n; free[i] = Math.min(free[i]!, free[o]! + step(o, i)); }
  }
  let offMm = line.offMm;
  const on = points.map(() => false), moved = points.map((q, i): Vec3 => {
    const g = feet[i], t = Math.min(1, free[i]! / GIVEN_BLEND_MM), w = t * t * (3 - 2 * t);
    if (!g || !w) return q;
    on[i] = true;
    const at: Vec3 = [q[0] + w * (g[0] - q[0]), q[1] + w * (g[1] - q[1]), q[2] + w * (g[2] - q[2])];
    offMm = Math.max(offMm, offLine(at, edge, closed, 0, edge.length));
    return at;
  });
  return { ...line, points: moved, offMm, given: on };
}

/** One even line through one edge. */
/** `folds`: for each point of the edge, whether the surface folds along it there. */
function evenLine(edge: readonly Vec3[], closed: boolean, wanted: EvenSeamSizes, folds: readonly boolean[]): EvenLine {
  const long = edge.reduce((s, q, i) => s + (closed || i ? far(q, edge[(i + edge.length - 1) % edge.length]!) : 0), 0), bears = long / (SHORT * Math.PI);
  const soft = (wanted.ringShare ?? 1) * bears;
  const sizes = closed && wanted.leastEvenMm && soft >= wanted.leastEvenMm && soft < wanted.evenMm ? { ...wanted, evenMm: soft, mostMm: Math.min(wanted.mostMm, soft / 2), ...(wanted.ringShare && { stepMm: Math.min(wanted.stepMm, soft / RING_STEPS), cornerMm: Math.min(wanted.cornerMm, RING_CORNER * soft) }) } : wanted;
  if (long < SHORT * Math.PI * sizes.evenMm && closed) return { points: [...edge], closed, corners: [], offMm: 0 };
  const raw = inSteps(edge, closed, sizes.stepMm), n = raw.length, ones = new Float64Array(n).fill(1), none = new Set<number>(), stiffness = (mm: number): number => (mm / (2 * sizes.stepMm)) ** 4;
  // Corners: where the line without its teeth turns sharply, each at the sharpest place of its turn.
  const calm = stiff(raw, closed, stiffness(FIRST_MM), ones, none), m = Math.max(2, Math.round(sizes.cornerMm / sizes.stepMm)), turn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!closed && (i < m || i >= n - m)) continue;
    const a = calm[(i + n - m) % n]!, b = calm[i]!, c = calm[(i + m) % n]!;
    turn[i] = (Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(b, a)), unit(sub(c, b)))))) * 180) / Math.PI;
  }
  const corners = new Set<number>();
  for (let i = 0; i < n; i++) {
    if (!(turn[i]! >= sizes.cornerDeg)) continue;
    let top = true;
    for (let j = -m; j <= m && top; j++) { const o = closed ? (i + j + n) % n : i + j; if (j && o >= 0 && o < n && (turn[o]! > turn[i]! || (turn[o] === turn[i] && j < 0))) top = false; }
    // The line has to go on another way after it: a tooth of the triangles, which goes out and comes back, is none.
    if (top) {
      const at = (j: number): Vec3 => calm[closed ? (((i + j) % n) + n) % n : Math.max(0, Math.min(n - 1, i + j))]!, before = unit(sub(at(-m), at(-3 * m))), after = unit(sub(at(3 * m), at(m)));
      if (dot(before, after) < Math.cos((sizes.cornerDeg * Math.PI) / 180)) corners.add(i);
    }
  }
  // How far it may go at each point: what the nearest point of the edge allows, going along both.
  const most = new Float64Array(n);
  for (let i = 0, e = 0, gone = 0, long = 0; i < n; i++) {
    if (i) gone += far(raw[i - 1]!, raw[i]!);
    while (e + 1 < edge.length && long + far(edge[e]!, edge[e + 1]!) / 2 < gone) { long += far(edge[e]!, edge[e + 1]!); e++; }
    most[i] = folds[e] ? sizes.foldMm : sizes.mostMm;
  }
  const pull = ones.slice(), reach = Math.max(2, Math.ceil((3 * sizes.mostMm) / sizes.stepMm));
  let points = stiff(raw, closed, stiffness(sizes.evenMm), pull, corners), offMm = 0;
  for (let round = 0; ; round++) {
    offMm = 0;
    const strays: number[] = [];
    points.forEach((q, i) => { const d = offLine(q, raw, closed, i, reach); offMm = Math.max(offMm, d); if (d > most[i]!) strays.push(i); });
    if (!strays.length || round === PULLS) break;
    // A stretch around it, so that the line is not drawn to a point.
    const more = new Set<number>();
    for (const i of strays) for (let j = -m; j <= m; j++) more.add(closed ? (i + j + n) % n : Math.max(0, Math.min(n - 1, i + j)));
    for (const i of more) pull[i]! *= PULL;
    points = stiff(raw, closed, stiffness(sizes.evenMm), pull, corners);
  }
  return { points, closed, corners: [...corners].sort((a, b) => a - b), offMm };
}

export interface TrueSeamSizes {
  /** The even line has a point this often, mm. */
  stepMm: number;
  /** How stiff it is: teeth shorter than about three times this fade, mm. */
  evenMm: number;
  /** No point of the seam moves further than this, mm. */
  mostMm: number;
  /** As for `evenSeam`: a turn that stays a corner. */
  cornerDeg: number;
  cornerMm: number;
  /** The skin and the cut face beside the seam go along with it, less the further off they are, up to here, mm. */
  bandMm: number;
}
/**
 * A point may turn a triangle beside it by this much, as the cosine of the angle. One that is left with less than this share of its size is
 * flat, a tooth pressed into the line, and may lie any way; so may a splinter smaller than `SPLINTER`, twice its mm2: a cut leaves many
 * along a seam, a hundredth of a mm wide, and which way such a one faces says nothing.
 */
const TURN = 0.1, FLAT = 0.05, SPLINTER = 2e-3;
/** A point of the seam that would do more goes half as far, this often; then it stays. And so many times all of them are looked at again. */
const HALVES = 3, LOOKS = 40;
/**
 * A point held back beside one that goes all its way would be a tooth of its own. So how far the points go changes slowly along the seam:
 * from all to nothing over no less than `EASE` times `mostMm`. And no point may stand out from the seam more than it did, measured against
 * the points `SPAN` mm before and after it, but for `SPIKE` mm: where the skin has relief a point can come down on another strand than
 * the one beside it.
 */
const EASE = 3, SPAN = 0.5, SPIKE = 0.03;
/** A point comes no further from where it was than this many times `mostMm`: sideways once, and back onto the skin from within twice that. */
const REACH = 3;

/** The point of a triangle that is nearest to a point. */
function onTriangle(q: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(q, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(q, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3 || 1); return [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]]; }
  const cp = sub(q, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6 || 1); return [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1); return [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])]; }
  const all = va + vb + vc || 1, v = vb / all, w = vc / all;
  return [a[0] + v * ab[0] + w * ac[0], a[1] + v * ab[1] + w * ac[1], a[2] + v * ab[2] + w * ac[2]];
}

/**
 * The seam of a finished part made even. A cutter is a mesh some tenths of a mm wide, and where it meets the skin its facets leave teeth
 * of that size on the part, however even the line was that it followed. So each stretch of the seam, the edge between skin and cut face,
 * gets an even line of its own, and its points go sideways onto that line, none further than `mostMm`. What lies beside the seam within
 * `bandMm` goes along, less the further off it is, so that the small triangles there are carried and not turned over; skin stays on the
 * skin (`skin`, the model before the cut). The part keeps its triangles and stays closed: only points move. Where that would turn a
 * triangle over, leave a point standing out from the seam more than before, or make two triangles pass through each other that did not
 * before (or deeper than they did), the seam there goes less far, or stays. Corners of the
 * seam stay corners, and so does a place where more than two stretches meet. `stays`: triangles of the part that stay as they are with all
 * their points, the faces of cuts made before: the part that was cut off there has the same edge.
 */
export function trueSeam(part: Local, skin: TriMesh, sizes: TrueSeamSizes, tree = new TriTree(skin.positions, skin.indices), stays?: (triangle: number) => boolean): { mesh: Local; movedMm: number; points: number } {
  const p0 = part.positions, x = part.indices, source = part.source, count = p0.length / 3, same = { mesh: part, movedMm: 0, points: 0 };
  // Points at one place are one point: the two sides of a sharp edge may each have their own.
  const first = new Map<string, number>(), one = new Int32Array(count), group = new Map<number, number[]>();
  for (let v = 0; v < count; v++) {
    const key = `${p0[3 * v]},${p0[3 * v + 1]},${p0[3 * v + 2]}`, o = first.get(key);
    if (o === undefined) first.set(key, v);
    one[v] = o ?? v;
    if (o !== undefined) (group.get(o) ?? group.set(o, [o]).get(o)!).push(v);
  }
  // The seam: every edge with skin on one side and a face of this cut on the other. The edge of a face that stays is none, and its points stay.
  const sides = new Map<number, number>(), pinned = new Uint8Array(count);
  for (let t = 0; t < source.length; t++) {
    const kind = stays?.(t) ? 4 : source[t]! < 0 ? 2 : 1;
    for (let k = 0; k < 3; k++) {
      const a = one[x[3 * t + k]!]!, b = one[x[3 * t + ((k + 1) % 3)]!]!;
      if (kind === 4) pinned[a] = 1;
      if (a === b) continue;
      const key = a < b ? a * count + b : b * count + a;
      sides.set(key, (sides.get(key) ?? 0) | kind);
    }
  }
  const next = new Map<number, number[]>();
  for (const [key, kinds] of sides) {
    if (kinds !== 3) continue;
    const a = Math.floor(key / count), b = key % count;
    (next.get(a) ?? next.set(a, []).get(a)!).push(b);
    (next.get(b) ?? next.set(b, []).get(b)!).push(a);
  }
  // Its stretches: from one place where more than two meet to the next, and the rings that have none.
  const gone = new Set<number>(), edge = (a: number, b: number): number => (a < b ? a * count + b : b * count + a), chains: { at: number[]; closed: boolean }[] = [];
  const walk = (from: number, to: number): number[] => {
    const at = [from, to];
    gone.add(edge(from, to));
    for (let was = from, now = to; next.get(now)!.length === 2 && now !== from; ) {
      const on = next.get(now)!.find((o) => o !== was && !gone.has(edge(now, o))) ?? next.get(now)!.find((o) => !gone.has(edge(now, o)));
      if (on === undefined) break;
      gone.add(edge(now, on));
      at.push(on);
      was = now;
      now = on;
    }
    return at;
  };
  for (const [a, list] of next) if (list.length !== 2) for (const b of list) if (!gone.has(edge(a, b))) chains.push({ at: walk(a, b), closed: false });
  for (const [a, list] of next) if (list.length === 2 && !gone.has(edge(a, list[0]!))) { const at = walk(a, list[0]!); chains.push(at.length > 3 && at.at(-1) === a ? { at: at.slice(0, -1), closed: true } : { at, closed: false }); }
  // The triangles round each point.
  const starts = new Uint32Array(count + 1);
  for (const v of x) starts[one[v]! + 1]!++;
  for (let v = 0; v < count; v++) starts[v + 1]! += starts[v]!;
  const round = new Uint32Array(x.length), filled = starts.slice(0, count);
  for (let c = 0; c < x.length; c++) round[filled[one[x[c]!]!]!++] = Math.floor(c / 3);
  const face = (q: ArrayLike<number>, t: number): Vec3 => { const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!; return cross([q[b]! - q[a]!, q[b + 1]! - q[a + 1]!, q[b + 2]! - q[a + 2]!], [q[c]! - q[a]!, q[c + 1]! - q[a + 1]!, q[c + 2]! - q[a + 2]!]); };
  // Where each point of the seam is to go: to the place of its even line that is as far along as it is, but only sideways in the skin. In
  // depth the even line leaves a skin with relief, strands of hair, and put back onto it the points would come to lie unevenly.
  const was = (v: number): Vec3 => [p0[3 * v]!, p0[3 * v + 1]!, p0[3 * v + 2]!], aim = new Map<number, Vec3>(), steps: number[][] = [];
  for (const { at: chain, closed } of chains) {
    const raw = chain.map(was), along = [0];
    for (let i = 1; i < raw.length + (closed ? 1 : 0); i++) along.push(along[i - 1]! + far(raw[i - 1]!, raw[i % raw.length]!));
    steps.push(along);
    if (raw.length < 4) continue;
    const line = evenLine(raw, closed, { ...sizes, foldMm: sizes.mostMm, foldDeg: 180, speckMm2: 0 }, raw.map(() => false)).points, n = line.length;
    if (n === raw.length && line.every((q, i) => q === raw[i])) continue;
    const all = along.at(-1)!, pieces = closed ? n : n - 1;
    for (let i = closed ? 0 : 1; i < raw.length - (closed ? 0 : 1); i++) {
      const s = (along[i]! / (all || 1)) * pieces, k = Math.min(pieces - 1, Math.floor(s)), f = s - k, a = line[k]!, b = line[(k + 1) % n]!, from = raw[i]!;
      const to: Vec3 = [a[0] + f * (b[0] - a[0]) - from[0], a[1] + f * (b[1] - a[1]) - from[1], a[2] + f * (b[2] - a[2]) - from[2]], v = chain[i]!, faces: Vec3 = [0, 0, 0];
      for (let j = starts[v]!; j < starts[v + 1]!; j++) if (source[round[j]!]! >= 0) { const m = face(p0, round[j]!); faces[0] += m[0]; faces[1] += m[1]; faces[2] += m[2]; }
      const across = unit(cross(faces, sub(b, a))), off = dot(to, across), less = Math.abs(off) > sizes.mostMm ? sizes.mostMm / Math.abs(off) : 1;
      if (Math.abs(off) >= ON_MM && !pinned[v]) aim.set(v, [across[0] * off * less, across[1] * off * less, across[2] * off * less]);
    }
  }
  if (!aim.size) return same;
  // What lies beside the seam, by the paths along the sides of the triangles, with the point of the seam each is nearest to.
  const far0 = new Float64Array(count).fill(Infinity), from = new Int32Array(count).fill(-1), queue = [...next.keys()];
  for (const v of queue) { far0[v] = 0; from[v] = v; }
  for (let q = 0; q < queue.length; q++) {
    const v = queue[q]!, a = was(v);
    for (let j = starts[v]!; j < starts[v + 1]!; j++) for (let k = 0; k < 3; k++) {
      const u = one[x[3 * round[j]! + k]!]!, d = u === v ? Infinity : far0[v]! + far(a, was(u));
      if (d < far0[u]! - 1e-9 && d < sizes.bandMm) { far0[u] = d; from[u] = from[v]!; queue.push(u); }
    }
  }
  // Each goes the way of the seam at the place nearest to it, between two of its points: a splinter that lies along the seam is carried whole.
  const mate = new Int32Array(count).fill(-1), between = new Float32Array(count), band: number[] = [], follows = new Map<number, number[]>();
  for (const u of new Set(queue)) {
    const v = from[u]!, a = was(v), q = was(u);
    let least = far(q, a);
    if (u !== v) for (const o of next.get(v)!) {
      const d = sub(was(o), a), f = Math.max(0, Math.min(1, dot(sub(q, a), d) / (dot(d, d) || 1))), off = far(q, [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]]);
      if (off < least) { least = off; mate[u] = o; between[u] = f; }
    }
    if (pinned[u] || (!aim.has(v) && !(mate[u]! >= 0 && aim.has(mate[u]!)))) continue;
    band.push(u);
    for (const o of mate[u]! >= 0 ? [v, mate[u]!] : [v]) (follows.get(o) ?? follows.set(o, []).get(o)!).push(u);
  }
  const skinned = new Uint8Array(count);
  source.forEach((s, t) => { if (s >= 0) for (let k = 0; k < 3; k++) skinned[one[x[3 * t + k]!]!] = 1; });
  // Each goes as far as its share of that way, by how much of its own way the seam goes there (`hold`); skin goes back onto the skin.
  const p = Float32Array.from(p0), hold = new Float32Array(count).fill(1), none: Vec3 = [0, 0, 0], sx = skin.positions, si = skin.indices;
  const corner = (t: number, k: number): Vec3 => { const v = 3 * si[3 * t + k]!; return [sx[v]!, sx[v + 1]!, sx[v + 2]!]; };
  const place = (u: number): void => {
    const v = from[u]!, o = mate[u]!, f = 1 - far0[u]! / sizes.bandMm, w = f * f * (3 - 2 * f), a = was(u);
    const mine = aim.get(v) ?? none, other = o < 0 ? none : aim.get(o) ?? none, k = w * (1 - between[u]!) * hold[v]!, l = o < 0 ? 0 : w * between[u]! * hold[o]!;
    let to: Vec3 = [a[0] + k * mine[0] + l * other[0], a[1] + k * mine[1] + l * other[1], a[2] + k * mine[2] + l * other[2]];
    if (far(to, a) > 0 && skinned[u]) { const [, t] = tree.near(to[0], to[1], to[2], 2 * sizes.mostMm); to = t < 0 ? a : onTriangle(to, corner(t, 0), corner(t, 1), corner(t, 2)); }
    for (const each of group.get(u) ?? [u]) p.set(to, 3 * each);
  };
  band.forEach(place);
  // How far each point of the seam stands out from it: off the straight way between the points `SPAN` before and after it.
  const spans = chains.map(({ at, closed }, c): [number, number][] => {
    const along = steps[c]!, n = at.length;
    const reach = (i: number, way: 1 | -1): number => {
      let j = i;
      for (let gone = 0; gone < SPAN && (closed ? Math.abs(j - i) < n - 1 : j + way >= 0 && j + way < n); j += way) { const a = ((Math.min(j, j + way) % n) + n) % n; gone += along[a + 1]! - along[a]!; }
      return ((j % n) + n) % n;
    };
    return at.map((_, i): [number, number] => (closed && along.at(-1)! < 4 * SPAN ? [i, i] : [reach(i, -1), reach(i, 1)]));
  });
  const out = (q: ArrayLike<number>, v: number, a: number, b: number): number => {
    const at = (o: number): Vec3 => [q[3 * o]!, q[3 * o + 1]!, q[3 * o + 2]!], from = at(a), d = sub(at(b), from), here = at(v), f = Math.max(0, Math.min(1, dot(sub(here, from), d) / (dot(d, d) || 1)));
    return far(here, [from[0] + f * d[0], from[1] + f * d[1], from[2] + f * d[2]]);
  };
  const stood = chains.map(({ at }, c) => at.map((v, i) => out(p0, v, at[spans[c]![i]![0]]!, at[spans[c]![i]![1]]!)));
  // No triangle may be turned over by it, no point of the seam may stand out more, no two points that were apart may come to lie at one
  // place, where the part would touch itself (a triangle without size, two on each other), and no two triangles may come to pass through
  // each other that did not before, or deeper than they did: there the seam goes half as far, and in the end stays.
  const touched = [...new Set(band.flatMap((u) => [...round.subarray(starts[u]!, starts[u + 1]!)]))], halved = new Uint8Array(count);
  const before = touched.map((t) => face(p0, t)), sized = before.map((b) => Math.hypot(...b));
  const placeOf = (q: ArrayLike<number>, v: number): string => `${q[3 * v]},${q[3 * v + 1]},${q[3 * v + 2]}`, moving = new Set(band), still = new Map<string, number>();
  for (let v = 0; v < count; v++) if (one[v] === v && !moving.has(v)) still.set(placeOf(p0, v), v);
  // What can be met: the triangles that move, and those that lie as near as a point can come. Splinters count here as all others do.
  const joined = Uint32Array.from(x, (v) => one[v]!), whole = new TriTree(p0, joined), listed = new Int32Array(x.length / 3).fill(-1), near = [...touched], reach = REACH * sizes.mostMm;
  touched.forEach((t, j) => { listed[t] = j; });
  for (const t of touched) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let c = 3 * t; c < 3 * t + 3; c++) for (let k = 0; k < 3; k++) { const q = p0[3 * joined[c]! + k]!; lo[k] = Math.min(lo[k]!, q); hi[k] = Math.max(hi[k]!, q); }
    whole.query(lo[0]! - reach, lo[1]! - reach, lo[2]! - reach, hi[0]! + reach, hi[1]! + reach, hi[2]! + reach, (u) => { if (listed[u]! < 0) { listed[u] = near.length; near.push(u); } });
  }
  const met = new Uint32Array(3 * near.length), deep = 4 * roundingOf(p0), pair = (a: number, b: number): number => (a < b ? a * near.length + b : b * near.length + a);
  near.forEach((t, j) => met.set(joined.subarray(3 * t, 3 * t + 3), 3 * j));
  const through = new Map<number, number>();
  for (const c of crossings(p0, met, (j) => j < touched.length)) through.set(pair(c.a, c.b), c.depthMm);
  // Looked at: all that moves the first time, after that what was put elsewhere since.
  let moved: Uint8Array | null = null;
  for (let look = 0; ; look++) {
    const less = new Set<number>();
    touched.forEach((t, j) => {
      const now = face(p, t), l = Math.hypot(...now);
      if (l < SPLINTER || l < FLAT * sized[j]! || dot(before[j]!, now) >= TURN * sized[j]! * l) return;
      for (let k = 0; k < 3; k++) { const u = one[x[3 * t + k]!]!; if (from[u]! >= 0) { less.add(from[u]!); if (mate[u]! >= 0) less.add(mate[u]!); } }
    });
    chains.forEach(({ at }, c) => at.forEach((v, i) => {
      const [a, b] = spans[c]![i]!;
      if (a !== b && out(p, v, at[a]!, at[b]!) > stood[c]![i]! + SPIKE) for (const o of [v, at[a]!, at[b]!]) less.add(o);
    }));
    const places = new Map<string, number>();
    for (const u of band) {
      const key = placeOf(p, u), other = still.get(key) ?? places.get(key);
      if (other === undefined) { places.set(key, u); continue; }
      for (const o of [u, other]) if (from[o]! >= 0) { less.add(from[o]!); if (mate[o]! >= 0) less.add(mate[o]!); }
    }
    const asked = moved;
    for (const c of crossings(p, met, asked ? (j) => !!asked[j] : (j) => j < touched.length)) {
      // As deep as before at most, or no deeper than points are rounded, which the mesh check does not count.
      if (c.depthMm <= Math.max(deep, through.get(pair(c.a, c.b)) ?? 0)) continue;
      for (const j of [c.a, c.b]) for (let k = 0; k < 3; k++) { const u = met[3 * j + k]!; if (from[u]! >= 0) { less.add(from[u]!); if (mate[u]! >= 0) less.add(mate[u]!); } }
    }
    const changed = new Set<number>();
    for (const v of less) if (hold[v]! > 0 && aim.has(v)) { hold[v] = halved[v]!++ < HALVES ? hold[v]! / 2 : 0; changed.add(v); }
    if (!less.size) break;
    if (look === LOOKS || !changed.size) return same;
    // Slowly along the seam.
    chains.forEach(({ at, closed }, c) => {
      const along = steps[c]!, n = at.length, slope = 1 / (EASE * sizes.mostMm);
      const ease = (i: number, j: number, apart: number): void => { const most = hold[at[j]!]! + apart * slope; if (hold[at[i]!]! > most) { hold[at[i]!] = most; changed.add(at[i]!); } };
      for (let turn = closed ? 2 : 1; turn--; ) {
        for (let i = 1; i < n; i++) ease(i, i - 1, along[i]! - along[i - 1]!);
        if (closed) ease(0, n - 1, along[n]! - along[n - 1]!);
        for (let i = n - 2; i >= 0; i--) ease(i, i + 1, along[i + 1]! - along[i]!);
        if (closed) ease(n - 1, 0, along[n]! - along[n - 1]!);
      }
    });
    moved = new Uint8Array(near.length);
    for (const u of new Set([...changed].flatMap((v) => follows.get(v) ?? []))) {
      place(u);
      for (let j = starts[u]!; j < starts[u + 1]!; j++) moved[listed[round[j]!]!] = 1;
    }
  }
  let movedMm = 0, points = 0;
  for (const u of band) { const d = far([p[3 * u]!, p[3 * u + 1]!, p[3 * u + 2]!], was(u)); movedMm = Math.max(movedMm, d); if (!far0[u] && d >= ON_MM) points++; }
  return { mesh: { ...part, positions: p }, movedMm, points };
}

/** A face of a part lies on a face of the model this near, mm. */
const ON_FACE = 1e-3;
/**
 * `trueSeam` for each part of a cut of `skin`, after all else was counted on them: it slides skin a little along itself, and what is told
 * by the size of each triangle (`lostSkin`) would no longer be true. The face of a cut made before, `source` -1 in `skin`, stays as it is
 * on every part, with its edge: what was cut off there has the same. `hold`: places round which every part stays as it was cut, each
 * triangle with a corner within `reachMm` of one: where its seam made even would be in the way of the part coming off (`evenOff`).
 */
export function trueSeams<P extends { mesh: Local }>(parts: readonly P[], skin: TriMesh & { source?: Int32Array }, sizes: TrueSeamSizes, hold?: { at: readonly Vec3[]; reachMm: number }): P[] {
  const tree = new TriTree(skin.positions, skin.indices), old = skin.source?.includes(-1) ? skin.source : null;
  // The places by where they are, and the box round all of them: nearly every point of a part lies outside it.
  const reach = hold?.at.length ? hold.reachMm : 0, cells = new Map<string, Vec3[]>(), cell = (v: number): number => Math.floor(v / reach), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  if (reach > 0) for (const at of hold!.at) {
    const key = `${cell(at[0])},${cell(at[1])},${cell(at[2])}`;
    (cells.get(key) ?? cells.set(key, []).get(key)!).push(at);
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, at[k]! - reach); hi[k] = Math.max(hi[k]!, at[k]! + reach); }
  }
  const held = (x: number, y: number, z: number): boolean => {
    if (x < lo[0]! || y < lo[1]! || z < lo[2]! || x > hi[0]! || y > hi[1]! || z > hi[2]!) return false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (cells.get(`${cell(x) + i},${cell(y) + j},${cell(z) + k}`)?.some((a) => Math.hypot(a[0] - x, a[1] - y, a[2] - z) <= reach)) return true;
    return false;
  };
  return parts.map((part) => {
    const { positions: q, indices: y, source } = part.mesh;
    const fixed = reach > 0 ? Uint8Array.from({ length: q.length / 3 }, (_, v) => Number(held(q[3 * v]!, q[3 * v + 1]!, q[3 * v + 2]!))) : null, kept = fixed?.includes(1) ? (t: number): boolean => !!(fixed[y[3 * t]!] || fixed[y[3 * t + 1]!] || fixed[y[3 * t + 2]!]) : null;
    const before = (t: number): boolean => {
      if (source[t]! >= 0) return false;
      const [a, b, c] = [3 * y[3 * t]!, 3 * y[3 * t + 1]!, 3 * y[3 * t + 2]!], [off, on] = tree.near((q[a]! + q[b]! + q[c]!) / 3, (q[a + 1]! + q[b + 1]! + q[c + 1]!) / 3, (q[a + 2]! + q[b + 2]! + q[c + 2]!) / 3, 10 * ON_FACE);
      return on >= 0 && off < ON_FACE && old![on] === -1;
    };
    const mesh = trueSeam(part.mesh, skin, sizes, tree, kept ? (old ? (t) => kept(t) || before(t) : kept) : old ? before : undefined).mesh;
    // Looked at once more as it will be saved: a part that was a closed solid is one after this too, or it stays as it was cut.
    return mesh === part.mesh || (!sealed(mesh) && sealed(part.mesh)) ? part : { ...part, mesh };
  });
}

/** Looks up the nearest of many short stretches by where they are. */
class Stretches {
  private readonly cells = new Map<string, number[]>();
  readonly a: Vec3[] = [];
  readonly b: Vec3[] = [];
  /** The way a line runs at the start and at the end of each stretch: the mean of the two that meet there. */
  readonly from: Vec3[] = [];
  readonly to: Vec3[] = [];
  /** The way out of the skin at the start and at the end of each stretch, where the line hangs a curtain (`curtainMm`). */
  readonly upFrom: (Vec3 | null)[] = [];
  readonly upTo: (Vec3 | null)[] = [];
  /** How far the nearest line was from the place last asked for with `side`, whichever way. */
  least = 0;
  /** Whether that place was told its side by a curtain. */
  hung = false;
  constructor(lines: readonly EvenLine[], private readonly cell: number, ups: readonly (readonly (Vec3 | null)[])[] | null = null) {
    for (const [l, { points, closed }] of lines.entries()) {
      const n = points.length, count = closed ? n : n - 1, way = Array.from({ length: count }, (_, i) => unit(sub(points[(i + 1) % n]!, points[i]!)));
      const at = (i: number): Vec3 => { const u = way[closed ? (i + count - 1) % count : Math.max(0, i - 1)]!, v = way[closed ? i % count : Math.min(count - 1, i)]!; return unit([u[0] + v[0], u[1] + v[1], u[2] + v[2]]); };
      for (let i = 0; i < count; i++) {
        const id = this.a.length, a = points[i]!, b = points[(i + 1) % n]!;
        this.a.push(a);
        this.b.push(b);
        this.from.push(at(i));
        this.to.push(at(i + 1));
        this.upFrom.push(ups?.[l]![i] ?? null);
        this.upTo.push(ups?.[l]![(i + 1) % n] ?? null);
        const lo = a.map((v, k) => Math.floor(Math.min(v, b[k]!) / cell)), hi = a.map((v, k) => Math.floor(Math.max(v, b[k]!) / cell));
        for (let u = lo[0]!; u <= hi[0]!; u++) for (let v = lo[1]!; v <= hi[1]!; v++) for (let w = lo[2]!; w <= hi[2]!; w++) {
          const key = `${u},${v},${w}`, list = this.cells.get(key);
          if (list) list.push(id);
          else this.cells.set(key, [id]);
        }
      }
    }
  }
  /** The nearest line to `q` within a cell, as how far it is, over 0 to its left as seen from outside (`normal`). Null when there is none so near. */
  side(q: Vec3, normal: Vec3): number | null {
    const c = q.map((v) => Math.floor(v / this.cell)) as Vec3;
    let best = -1, least = Infinity, where = 0, foot: Vec3 = q;
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (let w = -1; w <= 1; w++) for (const i of this.cells.get(`${c[0] + u},${c[1] + v},${c[2] + w}`) ?? []) {
      const a = this.a[i]!, d = sub(this.b[i]!, a), f = Math.max(0, Math.min(1, dot(sub(q, a), d) / (dot(d, d) || 1))), at: Vec3 = [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]], l = far(q, at);
      if (l < least) [best, least, where, foot] = [i, l, f, at];
    }
    if (best < 0 || least > this.cell) return null;
    this.least = least;
    this.hung = false;
    const way = where <= 0 ? this.from[best]! : where >= 1 ? this.to[best]! : unit(sub(this.b[best]!, this.a[best]!)), off = sub(q, foot), up = this.upFrom[best], to = this.upTo[best];
    // Beside the curtain that hangs from the line: the same for every point, whichever way the skin faces at it.
    if (up && to) this.hung = true;
    if (up && to) return dot(cross(unit([up[0] + where * (to[0] - up[0]), up[1] + where * (to[1] - up[1]), up[2] + where * (to[2] - up[2])]), way), off);
    const left = dot(cross(normal, way), off);
    // How far along the surface: what the line lies above or below it does not count.
    const flat = Math.sqrt(Math.max(0, least * least - dot(off, normal) ** 2));
    return left >= 0 ? flat : -flat;
  }
}

/**
 * The way the skin faces along each line, for the curtain that hangs from it (`curtainMm`): at every point of a line the mean of the skin
 * within `within` of it, by area, and that made even along the line over `along` to both sides. Null where there is no skin so near.
 */
function facing(lines: readonly EvenLine[], p: Float32Array, normal: Float64Array, at: Float64Array, within: number, along: number, step: number): (Vec3 | null)[][] {
  const cells = new Map<string, number[]>(), key = (a: number, b: number, c: number): string => `${Math.floor(a / within)},${Math.floor(b / within)},${Math.floor(c / within)}`;
  for (let v = 0; v < at.length; v++) if (at[v]! < Infinity) { const k = key(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!), list = cells.get(k); if (list) list.push(v); else cells.set(k, [v]); }
  return lines.map(({ points, closed }) => {
    const n = points.length, raw = points.map((q): Vec3 => {
      const sum: Vec3 = [0, 0, 0];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const v of cells.get(key(q[0] + a * within, q[1] + b * within, q[2] + c * within)) ?? []) {
        if (Math.hypot(p[3 * v]! - q[0], p[3 * v + 1]! - q[1], p[3 * v + 2]! - q[2]) > within) continue;
        for (let k = 0; k < 3; k++) sum[k]! += normal[3 * v + k]!;
      }
      return sum;
    });
    // Along the line: a line of points 0.25 mm apart would else turn its curtain with every strand it crosses.
    const half = Math.max(1, Math.round(along / step));
    return raw.map((_, i): Vec3 | null => {
      const sum: Vec3 = [0, 0, 0];
      for (let j = -half; j <= half; j++) {
        const o = closed ? (((i + j) % n) + n) % n : i + j;
        if (o < 0 || o >= n) continue;
        const w = half + 1 - Math.abs(j);
        for (let k = 0; k < 3; k++) sum[k]! += w * raw[o]![k]!;
      }
      return Math.hypot(...sum) > 1e-12 ? unit(sum) : null;
    });
  });
}

/**
 * The edge of a choice made even, and the surface divided on it (see the top of this file). Null when there is nothing to make even
 * (no edge on the skin), or when the line could not be laid without changing what is chosen elsewhere: then the choice stays as it is.
 * Where the choice ends at a face made by an earlier cut (source -1), its edge is that of the cut and stays. `end`: there it ends
 * exactly on a plane. `which`: only these stretches of the edge, given by their points; the others stay as they are. `given`: lines on the
 * skin, as drawn by hand: where an edge runs along one of them (`givenMm`), the skin is divided on that line itself.
 */
export function evenSeam(mesh: Local, chosen: Uint8Array, sizes: EvenSeamSizes, end: SeamEnd | null = null, which?: (corners: readonly number[]) => boolean, given?: readonly GivenLine[]): EvenSeam | null {
  if (end) return endedAt(mesh, chosen, sizes, end);
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3);
  const whole = sizes.speckMm2 ? withoutPinholes(mesh, chosen, sizes.speckMm2, near) : chosen;
  for (const by of [1, 0.6, 0.35]) {
    const made = attempt(mesh, whole, { ...sizes, evenMm: by * sizes.evenMm }, near, which, given);
    if (made !== 'no') return made;
  }
  return null;
}

/** How far beyond the plane it ends at the edges beside it are followed, mm, so that they run through it as they do elsewhere. */
const PAST_MM = 6;
/** `evenSeam` of what ends at a plane: its colour is chosen a little beyond, the edges made even, and the surface then divided on the plane. */
function endedAt(mesh: Local, chosen: Uint8Array, sizes: EvenSeamSizes, end: SeamEnd): EvenSeam | null {
  const { positions: p, indices: x, source } = mesh, near = neighboursOf(x, p.length / 3), on = chosen.slice(), todo: number[] = [];
  const over = ({ positions: q }: TriMesh, v: number): number => (q[3 * v]! - end.point[0]) * end.normal[0] + (q[3 * v + 1]! - end.point[1]) * end.normal[1] + (q[3 * v + 2]! - end.point[2]) * end.normal[2];
  // Only what the plane itself goes through, or lies just beyond it, and hangs on what was chosen there.
  const beyond = (t: number): number[] => [0, 1, 2].map((k) => over(mesh, x[3 * t + k]!));
  chosen.forEach((v, t) => { if (v && Math.max(...beyond(t)) > -PAST_MM) todo.push(t); });
  const reached = new Uint8Array(on.length);
  for (const t of todo) reached[t] = 1;
  for (let i = 0; i < todo.length; i++) for (let k = 0; k < 3; k++) {
    const o = near[3 * todo[i]! + k]!;
    if (o < 0 || reached[o] || source[o] === -1 || !end.same(o)) continue;
    const d = beyond(o);
    if (Math.max(...d) < 0 || Math.min(...d) > PAST_MM) continue;
    reached[o] = on[o] = 1;
    todo.push(o);
  }
  const even = evenSeam(mesh, on, sizes), from = even?.mesh ?? { ...mesh, source: Int32Array.from(source, (_, t) => t) }, was = even?.on ?? on;
  // The plane divides only what is chosen now and lies near it: the same colour may go on elsewhere on that side.
  const f = new Float64Array(from.positions.length / 3).fill(NaN), nearPlane = (t: number): boolean => {
    if (!was[t] || (!reached[from.source[t]!] && on[from.source[t]!])) return false;
    // What the even line took in besides counts where it lies near the plane.
    return reached[from.source[t]!] === 1 || [0, 1, 2].some((k) => Math.abs(over(from, from.indices[3 * t + k]!)) < 2 * PAST_MM);
  };
  was.forEach((_, t) => { if (nearPlane(t)) for (let k = 0; k < 3; k++) { const v = from.indices[3 * t + k]!, d = -over(from, v); f[v] = Math.abs(d) < ON_MM ? 0 : d; } });
  const cut = divided(from, f, (t) => was[t]!, nearPlane, (t, s) => (!was[t] ? 0 : nearPlane(t) ? Number(s > 0) : 1));
  if (!cut.on.includes(1)) return even;
  return { mesh: { ...cut.mesh, source: cut.mesh.source.map((t) => from.source[t]!) }, on: cut.on, lines: even?.lines ?? [], offMm: even?.offMm ?? 0 };
}

/** The choice without its specks and pinholes: joined skin that is all chosen, or all not, smaller than `least` and with the other side around it. */
function withoutPinholes({ positions: p, indices: x, source }: Local, chosen: Uint8Array, least: number, near: Int32Array): Uint8Array {
  const out = chosen.slice(), seen = new Uint8Array(chosen.length);
  for (let s = 0; s < chosen.length; s++) {
    if (seen[s] || source[s] === -1) continue;
    const group = [s];
    let sum = 0, other = false;
    seen[s] = 1;
    for (let i = 0; i < group.length; i++) {
      const t = group[i]!;
      sum += triangleArea(p, x, t);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || source[o] === -1) continue;
        if (chosen[o] !== chosen[t]) other = true;
        else if (!seen[o]) { seen[o] = 1; group.push(o); }
      }
    }
    if (other && sum < least) for (const t of group) out[t] = chosen[t] ? 0 : 1;
  }
  return out.includes(1) ? out : chosen;
}

/**
 * A surface divided where `f`, given for its points, is 0: over 0 is the side of what is chosen. Where it is not known (NaN), or `look`
 * says no, nothing is divided. `side`: whether a new triangle is chosen, from the one it lies on and the sum of `f` on its corners.
 * `where`: the share of the way from point `lo` to point `hi` at which the side between them is crossed, given where `f` at its ends puts it;
 * none: there.
 */
export function divided({ positions: p, indices: x }: TriMesh, f: Float64Array, was: (t: number) => number, look: (t: number) => boolean, side: (t: number, s: number) => number = (t, s) => (s ? Number(s > 0) : was(t)), where?: (lo: number, hi: number, s: number) => number): { mesh: Local; on: Uint8Array } {
  const points = p.length / 3, n = x.length / 3;
  // A new point where the line crosses a side: one for the two triangles beside it.
  const more: number[] = [], made = new Map<number, number>(), between = (a: number, b: number): number => {
    const u = f[a]!, v = f[b]!;
    if (!(u * v < 0)) return -1;
    const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * points + hi, known = made.get(key);
    if (known !== undefined) return known;
    const even = f[lo]! / (f[lo]! - f[hi]!), s = where ? where(lo, hi, even) : even, id = points + more.length / 3;
    for (let k = 0; k < 3; k++) more.push(p[3 * lo + k]! + s * (p[3 * hi + k]! - p[3 * lo + k]!));
    made.set(key, id);
    return id;
  };
  const tris: number[] = [], from: number[] = [], on: number[] = [];
  for (let t = 0; t < n; t++) {
    const v = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!] as const, cut = [between(v[0], v[1]), between(v[1], v[2]), between(v[2], v[0])] as const, known = look(t) && v.every((q) => f[q]! === f[q]!);
    const put = (a: number, b: number, c: number, of: readonly number[]): void => {
      tris.push(a, b, c);
      from.push(t);
      const s = known ? of.reduce((sum, q) => sum + f[q]!, 0) : 0;
      on.push(known ? side(t, s) : side(t, 0));
    };
    const hits = cut.filter((q) => q >= 0).length;
    if (!hits) put(...v, v);
    else if (hits === 1) {
      const k = cut.findIndex((q) => q >= 0), a = v[k]!, b = v[(k + 1) % 3]!, c = v[(k + 2) % 3]!, m = cut[k]!;
      put(a, m, c, [a, ...(f[c] === 0 ? [] : [c])]);
      put(m, b, c, [b, ...(f[c] === 0 ? [] : [c])]);
    } else {
      // The corner that lies alone on its side.
      const k = [0, 1, 2].find((i) => cut[i]! >= 0 && cut[(i + 2) % 3]! >= 0)!, a = v[k]!, b = v[(k + 1) % 3]!, c = v[(k + 2) % 3]!, m = cut[k]!, q = cut[(k + 2) % 3]!;
      put(a, m, q, [a]);
      put(m, b, c, [b]);
      put(m, c, q, [c]);
    }
  }
  return { mesh: { positions: Float32Array.from([...p, ...more]), indices: Uint32Array.from(tris), source: Int32Array.from(from) }, on: Uint8Array.from(on) };
}

function attempt(mesh: Local, chosen: Uint8Array, sizes: EvenSeamSizes, near: Int32Array, which?: (corners: readonly number[]) => boolean, given?: readonly GivenLine[]): EvenSeam | null | 'no' {
  const { positions: p, indices: x, source } = mesh, n = x.length / 3, points = p.length / 3, corner = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const all = edgesOf(mesh, chosen, near), edges = which ? all.filter((e) => which(e.corners)) : all, stays = new Set<number>();
  if (!edges.length) return null;
  if (edges.length < all.length) for (const { corners, closed } of all) if (!which!(corners)) corners.forEach((v, i) => { if (closed || i + 1 < corners.length) stays.add(v * points + corners[(i + 1) % corners.length]!); });
  const first = new Int32Array(points + 1);
  for (const v of x) first[v + 1]!++;
  for (let v = 0; v < points; v++) first[v + 1]! += first[v]!;
  const around = new Int32Array(x.length), fill = first.slice();
  x.forEach((v, i) => { around[fill[v]!++] = Math.floor(i / 3); });
  // Whether the surface folds inward at a point of the edge: the skin of both sides around it, and the angle between them. A thin round
  // tail bends outward as much, and hides nothing.
  const folds = (v: number): boolean => {
    const here = corner(v), met = new Set<number>(), list: number[] = [], sides: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]], middles: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]];
    for (let j = first[v]!; j < first[v + 1]!; j++) { met.add(around[j]!); list.push(around[j]!); }
    for (let i = 0; i < list.length; i++) {
      const t = list[i]!, [a, b, c] = [corner(x[3 * t]!), corner(x[3 * t + 1]!), corner(x[3 * t + 2]!)] as [Vec3, Vec3, Vec3], q = cross(sub(b, a), sub(c, a)), side = sides[chosen[t] ? 1 : 0]!, middle: Vec3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], big = Math.hypot(...q);
      if (source[t] === -1 || far(here, middle) > FOLD_MM) continue;
      for (let k = 0; k < 3; k++) { side[k]! += q[k]!; middles[chosen[t] ? 1 : 0]![k]! += big * (middle[k]! - here[k]!); const o = near[3 * t + k]!; if (o >= 0 && !met.has(o)) { met.add(o); list.push(o); } }
    }
    return dot(unit(sides[0]), unit(middles[1])) + dot(unit(sides[1]), unit(middles[0])) > 0 && dot(unit(sides[0]), unit(sides[1])) < Math.cos((sizes.foldDeg * Math.PI) / 180) && Math.hypot(...sides[0]) > 0 && Math.hypot(...sides[1]) > 0;
  };
  // A line drawn by hand that the edge follows is the line; it may lie further from the edge than an even one, as far as the triangles are long.
  const lines = edges.map(({ corners, closed }) => { const edge = corners.map(corner), own = evenLine(edge, closed, sizes, corners.map(folds)); return given?.length && sizes.givenMm ? ontoGiven(own, edge, given, sizes) : own; });
  const reach = Math.max(sizes.mostMm, ...lines.map((l) => (l.given ? l.offMm : 0))) + BAND_MM;
  // The skin around the edge: what lies within reach of it over the surface.
  const band = new Uint8Array(n), at = new Float64Array(points).fill(Infinity), todo: number[] = [];
  for (const { corners } of edges) for (const v of corners) if (at[v] !== 0) { at[v] = 0; todo.push(v); }
  for (let i = 0; i < todo.length; i++) {
    const v = todo[i]!;
    for (let j = first[v]!; j < first[v + 1]!; j++) {
      const t = around[j]!;
      if (source[t] === -1) continue;
      band[t] = 1;
      for (let k = 0; k < 3; k++) {
        const o = x[3 * t + k]!, d = at[v]! + far(corner(v), corner(o));
        if (d < at[o]! && d <= reach) { at[o] = d; todo.push(o); }
      }
    }
  }
  // How far each point there lies from the line, over 0 on the side of what is chosen. Further off than the line may have moved, that is
  // the side it was on; which side of the line it lies on by its place is only asked nearer to it.
  const was = new Int8Array(points), sure = lines.reduce((m, l) => Math.max(m, l.offMm), 0) + 0.1;
  for (let t = 0; t < n; t++) if (band[t]) for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!; if (at[v]! > 0) was[v] = chosen[t] ? 1 : -1; }
  // Points of a stretch that stays belong to both sides: only where they lie says on which side of the line they are.
  if (edges.length < all.length) for (const { corners } of all) if (!which!(corners)) for (const v of corners) was[v] = 0;
  const f = new Float64Array(points).fill(NaN), normal = new Float64Array(p.length);
  for (let t = 0; t < n; t++) if (band[t]) {
    const [a, b, c] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], q = cross(sub(corner(b), corner(a)), sub(corner(c), corner(a)));
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) normal[3 * v + k]! += q[k]!;
  }
  // A curtain hangs from all of the lines, or only from where they lie on a given line.
  const alongGiven = !sizes.curtainMm && sizes.givenCurtainMm && lines.some((l) => l.given) ? sizes.givenCurtainMm : 0;
  const hangs = sizes.curtainMm ? facing(lines, p, normal, at, sizes.curtainMm, sizes.evenMm / 2, sizes.stepMm) : alongGiven ? facing(lines, p, normal, at, alongGiven, sizes.evenMm / 2, sizes.stepMm).map((ups, l) => ups.map((up, i) => (lines[l]!.given?.[i] ? up : null))) : null;
  const stretches = new Stretches(lines, reach + sizes.mostMm, hangs);
  for (let t = 0; t < n; t++) if (band[t]) for (let k = 0; k < 3; k++) {
    const v = x[3 * t + k]!;
    if (f[v]! === f[v]!) continue;
    const d = at[v] === Infinity ? null : stretches.side(corner(v), unit([normal[3 * v]!, normal[3 * v + 1]!, normal[3 * v + 2]!]));
    if (d === null) f[v] = was[v]! * reach || (stays.size ? 0 : NaN);
    else if (sizes.curtainMm || stretches.hung) f[v] = Math.abs(d) < ON_MM ? 0 : was[v] && stretches.least > sure ? was[v]! * stretches.least : d;
    else f[v] = Math.abs(d) < ON_MM ? 0 : was[v] && Math.abs(d) > sure ? was[v]! * Math.abs(d) : d;
  }
  // The ends of a line lie on the edge of a cut face, and stay there.
  edges.forEach(({ corners, closed }) => { if (!closed) f[corners[0]!] = f[corners.at(-1)!] = 0; });
  // Beside a line that bends, how far a point lies from it does not change evenly along a long side of a triangle: the crossing read off the
  // two ends lay up to 0.17 mm beside a given line on triangles 5 mm long. There the place is looked for, between the ends, a few times over.
  const crossing = lines.some((l) => l.given) ? (lo: number, hi: number, even: number): number => {
    const a = corner(lo), b = corner(hi), up = (k: number): number => normal[3 * lo + k]! + normal[3 * hi + k]!, facing = unit([up(0), up(1), up(2)]);
    let s = even, [s0, f0, s1, f1] = [0, f[lo]!, 1, f[hi]!];
    for (let round = 0; round < CROSS_ROUNDS; round++) {
      const d = stretches.side([a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1]), a[2] + s * (b[2] - a[2])], facing);
      if (d === null) return even;
      if (Math.abs(d) < ON_MM / 4) return s;
      if (d * f0 > 0) [s0, f0] = [s, d];
      else [s1, f1] = [s, d];
      // Every other time the middle, so that it also comes near where one end stays far off.
      s = round % 2 ? (s0 + s1) / 2 : s0 + ((s1 - s0) * f0) / (f0 - f1);
    }
    const d = stretches.side([a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1]), a[2] + s * (b[2] - a[2])], facing);
    // Where the ends were only told their side, there may be no such place between them.
    return d !== null && Math.abs(d) < CROSS_MM && s > 0 && s < 1 ? s : even;
  } : undefined;
  const { mesh: out, on: now } = divided(mesh, f, (t) => chosen[t]!, (t) => band[t] === 1, undefined, crossing), from = out.source;
  // In a tight fold, the side of a point on the wall across from the line can be read the wrong way round. What so became an island on the
  // other side, though it was not on it before, goes back.
  const beside = neighboursOf(out.indices, out.positions.length / 3), seen = new Uint8Array(now.length);
  for (let s = 0; s < now.length; s++) {
    if (seen[s] || source[from[s]!] === -1) continue;
    const group = [s], is = now[s]!;
    let stayed = 0, moved = 0;
    seen[s] = 1;
    for (let i = 0; i < group.length; i++) {
      const t = group[i]!, a = triangleArea(out.positions, out.indices, t);
      if (chosen[from[t]!] === is) stayed += a;
      else moved += a;
      for (let k = 0; k < 3; k++) { const o = beside[3 * t + k]!; if (o >= 0 && !seen[o] && now[o] === is && source[from[o]!] !== -1) { seen[o] = 1; group.push(o); } }
    }
    if (moved > stayed) for (const t of group) now[t] = is ? 0 : 1;
  }
  // The choice may end only on the lines, or where it met a cut face before; and it keeps all but what lies between the edge and the line.
  const zero = (v: number): boolean => v >= points || f[v] === 0;
  for (let t = 0; t < now.length; t++) for (let k = 0; k < 3; k++) {
    const o = beside[3 * t + k]!;
    if (o < 0 || now[o] === now[t] || source[from[t]!] === -1 || source[from[o]!] === -1) continue;
    if (stays.size) { const a = out.indices[3 * t + k]!, b = out.indices[3 * t + ((k + 1) % 3)]!; if (a < points && b < points && stays.has(now[t] ? a * points + b : b * points + a)) continue; }
    if (!zero(out.indices[3 * t + k]!) || !zero(out.indices[3 * t + ((k + 1) % 3)]!)) return 'no';
  }
  return { mesh: out, on: now, lines, offMm: lines.reduce((m, l) => Math.max(m, l.offMm), 0) };
}

/** The middle colour of some skin, by area: red, green and blue each on their own. */
function middleColour(list: readonly { rgb: Vec3; area: number }[]): Vec3 {
  const all = list.reduce((s, q) => s + q.area, 0);
  return [0, 1, 2].map((k) => { let sum = 0; return [...list].sort((a, b) => a.rgb[k]! - b.rgb[k]!).find((q) => (sum += q.area) >= all / 2)?.rgb[k] ?? 0; }) as Vec3;
}

/**
 * A part that is all of one colour, the claws of a foot with the strip that joins them: skin that has another colour shows that of the
 * nearest that has it. `own`: whether a triangle of the part is skin of that colour, as far as was chosen; at its edge that has blur of the other
 * colour too, so it counts only with a colour (`rgb`) within `most` of the middle one, by area, and lends only within half of that. Skin that
 * was not chosen at all, the strip and its underside, is of one tint: its large triangles would show each its own. The part as it was when none is.
 */
export function oneColour(mesh: Local, own: (t: number) => boolean, rgb: (source: number) => Vec3, most: number): Int32Array {
  const { positions: p, indices: x, source } = mesh, chosen = [...source.keys()].filter((t) => source[t] !== -1 && own(t));
  if (!chosen.length) return source;
  const mid = middleColour(chosen.map((t) => ({ rgb: rgb(source[t]!), area: triangleArea(p, x, t) }))), from = chosen.filter((t) => far(rgb(source[t]!), mid) <= most), mine = new Uint8Array(source.length);
  if (!from.length) return source;
  for (const t of from) mine[t] = 1;
  const off = new Map(from.map((t) => [t, far(rgb(source[t]!), mid)])), plain = from.reduce((a, b) => (off.get(b)! < off.get(a)! ? b : a)), lends = from.filter((t) => 2 * off.get(t)! <= most), list = lends.length ? lends : from;
  const tree = new TriTree(p, Uint32Array.from(list.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!])));
  return source.map((s, t) => (s === -1 || mine[t] ? s : own(t) ? source[list[tree.near(...middleOf(mesh, t), Infinity)[1]]!]! : source[plain]!));
}

/** What a cut was asked to take off: the surface before the cut, 1 for each triangle that was chosen, and which of the parts are the rest it came off. */
export interface CutChoice { mesh: TriMesh; on: Uint8Array; rest: readonly boolean[] }
/** Skin of a part lies this near to the skin that was chosen when it is part of it, mm: more than rounding moves it. */
const SAME_MM = 0.005;

export interface SeamColours {
  /** For each part, what each triangle is shown as: a triangle of the model, as `source` names it. */
  sources: Int32Array[];
  /** How much was given the colour of its own side, mm2. */
  recolouredMm2: number;
}

const middleOf = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;

/**
 * The colour beside the seams put right (see the top of this file). `parts`: the parts of one cut. `rgb`: the colour of a triangle of
 * the model as `source` names it, null where it has none; `mixed`: whether several colours lie on one. Nothing but what a triangle is
 * shown as changes. `choice`: what was chosen, for a cut that follows a choice. Its seam runs along the edge of the colour, but where the
 * piece could not come out with all of it, the cut left that edge: chosen skin that stayed on the rest keeps its colour. `stray`: of a triangle with
 * several colours the one furthest from its `rgb`: where that is blur, the triangle shows a line of it though its colour as a whole is right.
 */
export function ownColours(parts: readonly Local[], rgb: (source: number) => Vec3 | null, mixed: ((source: number) => boolean) | null, sizes: SeamColourSizes, choice: CutChoice | null = null, stray: ((source: number) => Vec3) | null = null): SeamColours {
  const reach = sizes.sliverMm + sizes.lookMm, model = (s: number): number => Math.max(s, likeOf(s));
  interface Side { mesh: Local; near: Int32Array; /** How far from the seam the middle of a triangle lies, mm; missing beyond `reach`. */ off: Map<number, number>; tree: TriTree | null; deep: number[]; /** The middles of those, by the 2 mm they lie in. */ cells: Map<string, { at: Vec3; rgb: Vec3 }[]>; /** All its triangles within `reach`, in such cells. */ skin: Map<string, number[]> }
  const sides = parts.map((mesh): Side => {
    const { indices: x, source, positions: p } = mesh, near = neighboursOf(x, p.length / 3), off = new Map<number, number>(), wall: number[] = [], todo: number[] = [], met = new Uint8Array(source.length);
    for (let t = 0; t < source.length; t++) if (source[t] !== -1) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || source[o] !== -1) continue;
      wall.push(x[3 * o]!, x[3 * o + 1]!, x[3 * o + 2]!);
      if (!met[t]) { met[t] = 1; todo.push(t); }
    }
    // Outward from the seam over the skin; how far each triangle is from it is measured straight, to the first strip of the cut face.
    const seam = wall.length ? new TriTree(p, Uint32Array.from(wall)) : null;
    for (let i = 0; i < todo.length; i++) {
      const t = todo[i]!, d = seam!.nearest(...middleOf(mesh, t), reach);
      if (d > reach) continue;
      off.set(t, d);
      for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && source[o] !== -1 && !met[o]) { met[o] = 1; todo.push(o); } }
    }
    // What the colour of this side is read from: what lies beyond a sliver, of one colour.
    const all = [...off].filter(([t, d]) => d > sizes.sliverMm && rgb(model(source[t]!))).map(([t]) => t), plain = mixed ? all.filter((t) => !mixed(model(source[t]!))) : all, deep = plain.length ? plain : all;
    const cells = new Map<string, { at: Vec3; rgb: Vec3 }[]>();
    for (const t of deep) { const at = middleOf(mesh, t), key = at.map((v) => Math.floor(v / CELL_MM)).join(), list = cells.get(key), one = { at, rgb: rgb(model(source[t]!))! }; if (list) list.push(one); else cells.set(key, [one]); }
    const beside = new Map<string, number[]>();
    for (const t of off.keys()) if (rgb(model(source[t]!))) { const key = middleOf(mesh, t).map((v) => Math.floor(v / CELL_MM)).join(), list = beside.get(key); if (list) list.push(t); else beside.set(key, [t]); }
    return { mesh, near, off, deep, cells, skin: beside, tree: deep.length ? new TriTree(p, Uint32Array.from(deep.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!]))) : null };
  });
  /** The colour of a side beside a place, and the triangle it is from. */
  const colourOf = (side: Side, q: Vec3): { t: number; rgb: Vec3; far: number } | null => {
    if (!side.tree) return null;
    const [d, i] = side.tree.near(...q, 2 * reach);
    if (i < 0 || d === Infinity) return null;
    const t = side.deep[i]!;
    return { t, rgb: rgb(model(side.mesh.source[t]!))!, far: d };
  };
  /** Whether a side has skin nearer to `is` than to `own` in colour, within so many mm of `q`: two of its colours meet there, and the seam runs through both. */
  const meets = (side: Side, q: Vec3, is: Vec3, own: Vec3, within: number): boolean => {
    const lo = q.map((v) => Math.floor((v - within) / CELL_MM)) as Vec3, hi = q.map((v) => Math.floor((v + within) / CELL_MM)) as Vec3;
    for (let u = lo[0]; u <= hi[0]; u++) for (let v = lo[1]; v <= hi[1]; v++) for (let w = lo[2]; w <= hi[2]; w++) for (const o of side.cells.get(`${u},${v},${w}`) ?? []) if (far(o.at, q) <= within && 2 * far(o.rgb, is) < far(own, is)) return true;
    return false;
  };
  const taken = choice?.rest.includes(true) && choice.on.includes(1) ? new TriTree(choice.mesh.positions, choice.mesh.indices.filter((_, i) => choice.on[Math.floor(i / 3)])) : null;
  /**
   * The triangle that lends its colour to a sliver: the nearest of this side whose colour is as far from the other side's as this side's own is, but
   * for the tint a blurred edge may have. That is the white of an eye right beside it, not the black further in.
   */
  const lender = ({ mesh, skin }: Side, wrong: ReadonlyMap<number, unknown>, q: Vec3, other: Vec3, least: number): number | null => {
    const c = q.map((v) => Math.floor(v / CELL_MM)) as Vec3;
    let best = null, near = Infinity;
    for (let ring = 0; ring <= Math.ceil(reach / CELL_MM) && near > (ring - 1) * CELL_MM; ring++) for (let u = -ring; u <= ring; u++) for (let v = -ring; v <= ring; v++) for (let w = -ring; w <= ring; w++) {
      if (Math.max(Math.abs(u), Math.abs(v), Math.abs(w)) !== ring) continue;
      for (const t of skin.get(`${c[0] + u},${c[1] + v},${c[2] + w}`) ?? []) {
        const d = far(middleOf(mesh, t), q);
        if (d < near && !wrong.has(t) && far(rgb(model(mesh.source[t]!))!, other) >= least) [best, near] = [t, d];
      }
    }
    return best;
  };
  /** Whether a colour is a blur of the two sides beside a seam: see `SeamColourSizes.blur`. */
  const isBlur = (is: Vec3, own: Vec3, other: Vec3): boolean => {
    const { differs, dark, bright, off } = sizes.blur!;
    if (far(is, own) <= differs) return false;
    for (let i = 0; i <= 20; i++) {
      const m = own.map((v, k) => v + (i / 20) * (other[k]! - v)) as Vec3, light = Math.max(dark, Math.min(bright, dot(is, m) / (dot(m, m) || 1)));
      if (far(is, m.map((v) => light * v) as Vec3) <= off) return true;
    }
    return false;
  };
  /** Whether a side has one colour only round a place, as far as its colour is read. */
  const single = (side: Side, q: Vec3, own: Vec3): boolean => {
    const lo = q.map((v) => Math.floor((v - reach) / CELL_MM)) as Vec3, hi = q.map((v) => Math.floor((v + reach) / CELL_MM)) as Vec3;
    for (let u = lo[0]; u <= hi[0]; u++) for (let v = lo[1]; v <= hi[1]; v++) for (let w = lo[2]; w <= hi[2]; w++) for (const o of side.cells.get(`${u},${v},${w}`) ?? []) if (far(o.rgb, own) > sizes.offLine && far(o.at, q) <= reach) return false;
    return true;
  };
  /** The mean colour of a side round a place, from skin of one colour within so many mm. */
  const calm = (side: Side, q: Vec3, mm: number): Vec3 | null => {
    const lo = q.map((v) => Math.floor((v - mm) / CELL_MM)) as Vec3, hi = q.map((v) => Math.floor((v + mm) / CELL_MM)) as Vec3, sum = [0, 0, 0];
    let n = 0;
    for (let u = lo[0]; u <= hi[0]; u++) for (let v = lo[1]; v <= hi[1]; v++) for (let w = lo[2]; w <= hi[2]; w++) for (const o of side.cells.get(`${u},${v},${w}`) ?? []) if (far(o.at, q) <= mm) { n++; for (let k = 0; k < 3; k++) sum[k]! += o.rgb[k]!; }
    return n ? (sum.map((v) => v / n) as Vec3) : null;
  };
  /** The triangle of clean skin that lends its colour where a side has one only: near, and near to the mean colour there (see `SeamColourSizes.blur`). */
  const cleanLender = (side: Side, wrong: ReadonlyMap<number, unknown>, q: Vec3, own: Vec3): number | null => {
    const c = q.map((v) => Math.floor(v / CELL_MM)) as Vec3, { perMm, differs } = sizes.blur!;
    let best = null, least = Infinity;
    for (let ring = 0; ring <= Math.ceil(reach / CELL_MM) && least > (ring - 1) * CELL_MM; ring++) for (let u = -ring; u <= ring; u++) for (let v = -ring; v <= ring; v++) for (let w = -ring; w <= ring; w++) {
      if (Math.max(Math.abs(u), Math.abs(v), Math.abs(w)) !== ring) continue;
      for (const t of side.skin.get(`${c[0] + u},${c[1] + v},${c[2] + w}`) ?? []) {
        const s = model(side.mesh.source[t]!), off = far(rgb(s)!, own), d = off / perMm;
        if (d >= least || off > differs || wrong.has(t) || mixed?.(s)) continue;
        const all = d + far(middleOf(side.mesh, t), q);
        if (all < least) [best, least] = [t, all];
      }
    }
    return best;
  };
  /** The nearest colour of a side within reach that is another than all these. */
  const another = (side: Side, q: Vec3, than: readonly Vec3[]): { rgb: Vec3; far: number } | null => {
    const lo = q.map((v) => Math.floor((v - reach) / CELL_MM)) as Vec3, hi = q.map((v) => Math.floor((v + reach) / CELL_MM)) as Vec3;
    let best: Vec3 | null = null, near = reach;
    for (let u = lo[0]; u <= hi[0]; u++) for (let v = lo[1]; v <= hi[1]; v++) for (let w = lo[2]; w <= hi[2]; w++) for (const o of side.cells.get(`${u},${v},${w}`) ?? []) { const d = far(o.at, q); if (d < near && than.every((c) => far(o.rgb, c) >= sizes.leastDiffers)) [best, near] = [o.rgb, d]; }
    return best && { rgb: best, far: near };
  };
  /** The share of a side's skin along the seam that has another colour than most of it. */
  const parted = sides.map(({ mesh: { positions: p, indices: x, source }, deep }): number => {
    if (!sizes.blur) return 0;
    const list = deep.map((t) => ({ rgb: rgb(model(source[t]!))!, area: triangleArea(p, x, t) })), mid = middleColour(list), all = list.reduce((s, q) => s + q.area, 0);
    return all ? list.reduce((s, q) => s + (far(q.rgb, mid) > sizes.offLine ? q.area : 0), 0) / all : 0;
  }), several = parted.map((share) => share > 0);
  /** The cell a place lies in, and its middle. */
  const cellOf = (q: Vec3): { key: string; at: Vec3 } => { const c = q.map((v) => Math.floor(v / ROUND_MM)); return { key: c.join(), at: c.map((v) => (v + 0.5) * ROUND_MM) as Vec3 }; };
  /** Round a place of a side: its mean colour where it has one only, and the colours that are not its own on the other sides, the nearest first. */
  const roundOf = (me: number, q: Vec3, known: Map<string, { mean: Vec3; theirs: Vec3[] } | null>): { mean: Vec3; theirs: Vec3[] } | null => {
    const { key, at } = cellOf(q), had = known.get(key), side = sides[me]!;
    if (had !== undefined) return had;
    const own = colourOf(side, at), mean = own && single(side, at, own.rgb) ? calm(side, at, own.far + sizes.blur!.calmMm) : null, theirs: Vec3[] = [];
    for (let more: Vec3 | null = mean; more && theirs.length < 2;) {
      more = sides.reduce<{ rgb: Vec3; far: number } | null>((best, o, i) => { const c = i === me || !several[i] ? null : another(o, at, [mean!, ...theirs]); return c && (!best || c.far < best.far) ? c : best; }, null)?.rgb ?? null;
      if (more) theirs.push(more);
    }
    known.set(key, mean && { mean, theirs });
    return mean && { mean, theirs };
  };
  let recolouredMm2 = 0;
  const sources = sides.map((side, me) => {
    const round = new Map<string, { mean: Vec3; theirs: Vec3[] } | null>(), lends = new Map<string, number | null>();
    // On an eye or a mouth nothing tells blur from a detail: a piece has to be of one colour along nearly all of the seam.
    const blur = sizes.blur !== undefined && (choice?.rest[me] === true || parted[me]! <= sizes.blur.others);
    /** The chosen skin on the rest that keeps its colour: patches that go further from the seam than an edge. */
    const wide = new Set<number>(), left = new Set<number>(sizes.blur && taken && choice!.rest[me] ? [...side.off.keys()].filter((t) => taken.nearest(...middleOf(side.mesh, t), SAME_MM) <= SAME_MM) : []);
    for (const first of left) {
      const patch = [first];
      left.delete(first);
      for (let i = 0; i < patch.length; i++) for (let k = 0; k < 3; k++) { const o = side.near[3 * patch[i]! + k]!; if (left.delete(o)) patch.push(o); }
      if (patch.some((t) => side.off.get(t)! > sizes.blur!.edgeMm)) for (const t of patch) wide.add(t);
    }
    const { mesh: { positions: p, indices: x, source }, near, off } = side, wrong = new Map<number, { to: number; own: Vec3; is: Vec3; other: Vec3 }>(), odd = new Map<number, { to: number; is: Vec3; own: Vec3; other: Vec3 }>(), stay = new Set<number>();
    for (const [t, d] of off) {
      const is = d <= sizes.sliverMm ? rgb(model(source[t]!)) : null;
      if (!is) continue;
      const q = middleOf(side.mesh, t), own = colourOf(side, q);
      if (!own) continue;
      const other = sides.reduce<{ rgb: Vec3; far: number } | null>((best, o, i) => { const c = i === me ? null : colourOf(o, q); return c && (!best || c.far < best.far) ? c : best; }, null);
      if (!other) continue;
      const alone = blur ? roundOf(me, q, round) : null;
      if (alone) own.rgb = alone.mean;
      // Beside a corner where three things meet, the other side has two colours, and the nearer one may be that of this side, or not the one that is here.
      const against = [other.rgb, ...(alone?.theirs ?? [])], to = source[own.t]!, v = sub(is, own.rgb), theirs = (): boolean => (sizes.blur ? wide.has(t) : !!taken && choice!.rest[me]! && taken.nearest(...q, SAME_MM) <= SAME_MM);
      let told = false;
      for (let i = 0; i < against.length && !told; i++) {
        const c = against[i]!, way = sub(c, own.rgb), long = Math.hypot(...way);
        if (long >= sizes.leastDiffers) {
          const s = dot(v, way) / (long * long), aside = Math.hypot(v[0] - s * way[0], v[1] - s * way[1], v[2] - s * way[2]);
          // A triangle with several colours counts sooner, as it may lie across the edge; but black and white on one are grey, which leans to every colour.
          const mix = !!mixed?.(model(source[t]!));
          told = true;
          if (s > (mix ? sizes.share / 2 : sizes.share) && aside < (mix ? Math.min(sizes.offLine, (s * long) / 2) : sizes.offLine)) {
            if (meets(side, q, is, own.rgb, own.far + sizes.sliverMm / 2)) stay.add(t);
            else if (!theirs()) wrong.set(t, { to, own: own.rgb, is, other: c });
          }
          else if (alone && (isBlur(is, own.rgb, c) || (stray && isBlur(stray(model(source[t]!)), own.rgb, c))) && !theirs()) wrong.set(t, { to, own: own.rgb, is, other: c });
          else {
            told = false;
            if (!odd.has(t) && Math.hypot(...v) > sizes.leastDiffers) odd.set(t, { to, is, own: own.rgb, other: c });
          }
        }
      }
      if (told) odd.delete(t);
    }
    // A patch is changed whole or not at all: what hangs on one that stays, by enough of its border, stays with it.
    const met = new Set<number>();
    for (const first of stay.size ? [...wrong.keys()] : []) {
      if (met.has(first)) continue;
      const piece = [first];
      let beside = 0, border = 0;
      met.add(first);
      for (let i = 0; i < piece.length; i++) for (let k = 0; k < 3; k++) {
        const t = piece[i]!, o = near[3 * t + k]!;
        if (o < 0 || source[o] === -1) continue;
        if (wrong.has(o)) { if (!met.has(o)) { met.add(o); piece.push(o); } continue; }
        const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!, long = Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
        border += long;
        if (stay.has(o)) beside += long;
      }
      if (beside > sizes.hangs * border) for (const t of piece) wrong.delete(t);
    }
    // A detail that goes on beyond the sliver keeps its color, up to where it meets the seam, and where the cut goes straight through a color (`through`) all along it. A faint tint there is none.
    const middle = (t: number): Vec3 => middleOf(side.mesh, t), kept = new Map<number, number>();
    let todo: number[] = [];
    for (const [t, w] of wrong) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, c = o >= 0 && source[o] !== -1 && ((off.get(o) ?? Infinity) > sizes.sliverMm || (sizes.through && !wrong.has(o))) ? rgb(model(source[o]!)) : null;
      if (c && far(c, w.is) < far(c, w.own) && (!sizes.blur || far(c, w.own) >= sizes.leastDiffers) && !kept.has(t)) { kept.set(t, 0); todo.push(t); }
    }
    while (todo.length) {
      const next: number[] = [];
      for (const t of todo) for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || !wrong.has(o)) continue;
        const d = kept.get(t)! + far(middle(t), middle(o));
        if ((sizes.through || d <= 1.5 * sizes.sliverMm) && d < (kept.get(o) ?? Infinity) - 1e-9) { kept.set(o, d); next.push(o); }
      }
      todo = next;
    }
    const clean = (q: Vec3): number | null => {
      const { key, at } = cellOf(q), alone = roundOf(me, q, round);
      if (alone && !lends.has(key)) lends.set(key, cleanLender(side, wrong, at, alone.mean));
      return lends.get(key) ?? null;
    };
    const out = source.slice(), take = (t: number, { to, own, other }: { to: number; own: Vec3; other: Vec3 }): void => { const least = (1 - sizes.share) * far(own, other), from = (blur ? clean(middle(t)) : null) ?? lender(side, wrong, middle(t), other, least); out[t] = from === null ? to : source[from]!; recolouredMm2 += triangleArea(p, x, t); };
    for (const [t, w] of wrong) if (!kept.has(t)) take(t, w);
    // What is left between them, smaller than one dot of the nozzle and with nothing of its colour beside it, goes along.
    const seen = new Set<number>();
    for (const first of odd.keys()) {
      if (seen.has(first)) continue;
      const crumb = [first];
      let area = 0, beside = false, goesOn = false;
      seen.add(first);
      for (let i = 0; i < crumb.length; i++) {
        const t = crumb[i]!;
        area += triangleArea(p, x, t);
        for (let k = 0; k < 3; k++) {
          const o = near[3 * t + k]!;
          if (o < 0 || source[o] === -1) continue;
          if (wrong.has(o) && !kept.has(o)) beside = true;
          else if (odd.has(o)) { if (!seen.has(o)) { seen.add(o); crumb.push(o); } }
          else { const c = rgb(model(source[o]!)); if (c && far(c, odd.get(t)!.is) < sizes.leastDiffers) goesOn = true; }
        }
      }
      if (beside && !goesOn && area <= sizes.crumbMm2) for (const t of crumb) take(t, odd.get(t)!);
    }
    return out;
  });
  return { sources, recolouredMm2 };
}
