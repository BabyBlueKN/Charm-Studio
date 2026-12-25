/**
 * A line drawn roughly along an edge of the model, put onto that edge: a groove (a hem, a fold, where hair lies on a face) or the border
 * between two colours. The whole line is looked at together: at every place along it the ways to an edge nearby are weighed, a near edge
 * before a far one, and the line keeps to one edge instead of jumping between two. Where there is no edge it stays where it was drawn,
 * and is only made even. Small slips of the hand are taken out first: a dot far out and back again, and a small loop in the line.
 */
import { onSkin, type SeamSkin } from './seam';
import type { Vec3 } from './types';

export interface SnapSizes {
  /** The line goes no further than this to an edge, mm; between dots that lie far apart, up to `farMm`: `farShare` of the way between them. */
  nearMm: number; farMm: number; farShare: number;
  /** The line is looked at every so far, mm. */
  stepMm: number;
  /** How hollow the skin is, is read over this far round a place, mm; so hollow (the mean rise of the skin round it, as a slope) is a groove in full, and under `leastEdge` of that is none. */
  hollowMm: number; hollowFull: number; leastEdge: number;
  /** What it weighs to lie as far from the drawn line as allowed, against 1 for lying on no edge at all; and to change that distance by a whole step. */
  awayWeight: number; turnWeight: number;
  /** Rounds of evening out. */
  rounds: number;
}

/** What is the same for every line on one part: how the skin faces at each point, and which points lie between two colours. */
export interface EdgeMarks { normal: Float32Array; /** At a border of two colours how much they differ, 0 to 1; 0 elsewhere. */ colour: Float32Array; /** What was found out about points so far (`edgeAt`): the next line on the same part begins with it. */ known: Map<number, number> }

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec3, f: number, b: Vec3): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * `paint`: which colour each triangle of the skin has, 255 for none (the face of a cut); null for a model without colours. `differ`: how much
 * two of the colours differ, 0 to 1: the soft edge of a blush on a cheek draws the line less than the edge of the eye above it.
 */
export function edgeMarks({ positions: p, indices: x }: Pick<SeamSkin, 'positions' | 'indices'>, paint: Uint8Array | null, differ: (a: number, b: number) => number = () => 1): EdgeMarks {
  const n = p.length / 3, normal = new Float32Array(3 * n), colour = new Float32Array(n), first = new Int16Array(n).fill(-1);
  for (let t = 0; t < x.length / 3; t++) {
    const v = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], at = v.map((i): Vec3 => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]) as [Vec3, Vec3, Vec3], w = cross(sub(at[1], at[0]), sub(at[2], at[0])), c = paint?.[t] ?? 255;
    for (const i of v) {
      for (let k = 0; k < 3; k++) normal[3 * i + k]! += w[k]!;
      if (c === 255) continue;
      if (first[i]! < 0) first[i] = c;
      else if (first[i] !== c) colour[i] = Math.max(colour[i]!, differ(first[i]!, c));
    }
  }
  return { normal, colour, known: new Map() };
}

/** By which walk each point of a skin was last met: a set made anew for every walk took most of the time on a dense model. */
const walks = new WeakMap<SeamSkin, { met: Int32Array; walk: number }>();
/** The points of the skin within `mm` of one of them, reached over the skin: not the other side of a gap. */
function round(skin: SeamSkin, from: number, at: Vec3, mm: number): number[] {
  const { positions: p, next } = skin, list = [from];
  let w = walks.get(skin);
  if (!w) walks.set(skin, (w = { met: new Int32Array(p.length / 3), walk: 0 }));
  const { met } = w, me = ++w.walk;
  met[from] = me;
  for (let i = 0; i < list.length; i++) for (const o of next[list[i]!]!) {
    if (met[o] === me) continue;
    met[o] = me;
    if ((p[3 * o]! - at[0]) ** 2 + (p[3 * o + 1]! - at[1]) ** 2 + (p[3 * o + 2]! - at[2]) ** 2 <= mm * mm) list.push(o);
  }
  return list;
}

/** How much of an edge a point of the skin lies on, 0 to 1; worked out where it is asked for, and kept in `known`. */
function edgeAt(skin: SeamSkin, marks: EdgeMarks, v: number, sizes: SnapSizes): number {
  const { known } = marks, had = known.get(v);
  if (had !== undefined) return had;
  const p = skin.positions, at: Vec3 = [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], near = round(skin, v, at, sizes.hollowMm), way: Vec3 = [0, 0, 0];
  for (const o of near) for (let k = 0; k < 3; k++) way[k]! += marks.normal[3 * o + k]!;
  const l = Math.hypot(...way) || 1;
  let rise = 0, n = 0;
  for (const o of near) {
    const d: Vec3 = [p[3 * o]! - at[0], p[3 * o + 1]! - at[1], p[3 * o + 2]! - at[2]], far = Math.hypot(...d);
    if (far < sizes.hollowMm / 2) continue;
    rise += dot(d, way) / l / far;
    n++;
  }
  // Where the triangles are as large as the round looked at, too few points lie in it to tell by. There a groove is where they themselves
  // bend inward, which on a dense model is only how rough it is.
  const beside = skin.next[v]!, large = beside.reduce((s, o) => s + Math.hypot(p[3 * o]! - at[0], p[3 * o + 1]! - at[1], p[3 * o + 2]! - at[2]), 0) >= (beside.length * sizes.hollowMm) / 2;
  const hollow = Math.max(n ? Math.max(0, Math.min(1, rise / n / sizes.hollowFull)) : 0, large ? skin.deep[v]! : 0), colour = marks.colour[v]!;
  // A border that lies in a groove is the best of all; a border alone counts as a clear groove does.
  const edge = Math.min(1, Math.max(hollow, 0.85 * colour) + 0.15 * Math.min(hollow, colour)), is = edge < sizes.leastEdge ? 0 : edge;
  known.set(v, is);
  return is;
}

/** Points along a line about `stepMm` apart, with how far each may move: further in the middle of a long way between two dots than beside a dot. */
function sampled(dots: readonly Vec3[], closed: boolean, sizes: SnapSizes, lineOf: (i: number) => readonly Vec3[]): { points: Vec3[]; reach: number[] } {
  const points: Vec3[] = [], reach: number[] = [], legs = closed ? dots.length : dots.length - 1;
  for (let i = 0; i < legs; i++) {
    const leg = lineOf(i), at = [0];
    for (let k = 1; k < leg.length; k++) at.push(at[k - 1]! + apart(leg[k]!, leg[k - 1]!));
    const long = at[at.length - 1]!, steps = Math.max(1, Math.round(long / sizes.stepMm)), wide = Math.max(sizes.nearMm, Math.min(sizes.farMm, sizes.farShare * long));
    for (let s = 0, k = 1; s < steps; s++) {
      const f = s / steps, to = f * long;
      while (k < leg.length - 1 && at[k]! < to) k++;
      points.push(leg.length > 1 ? plus(leg[k - 1]!, (to - at[k - 1]!) / (at[k]! - at[k - 1]! || 1), sub(leg[k]!, leg[k - 1]!)) : leg[0]!);
      reach.push(sizes.nearMm + (wide - sizes.nearMm) * 4 * f * (1 - f));
    }
  }
  if (!closed) { points.push(dots[dots.length - 1]!); reach.push(sizes.nearMm); }
  return { points, reach };
}

/** Ways looked at for each place of the line, and how far they lie from each other at least, mm. */
const MOST_WAYS = 28, WAYS_APART_MM = 0.35;
interface Way { at: Vec3; edge: number; cost: number }

/** The best of all lines past `points`, each no further away than its `reach`. */
function besides(skin: SeamSkin, marks: EdgeMarks, points: readonly Vec3[], reach: readonly number[], closed: boolean, sizes: SnapSizes): Way[] {
  const p = skin.positions, n = points.length, place = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const ways = points.map((q, i): Way[] => {
    const on = onSkin(skin, q), all: Way[] = [], here = round(skin, on.corner, on.at, reach[i]!);
    const add = (at: Vec3, edge: number): void => void all.push({ at, edge, cost: 1 - edge + sizes.awayWeight * (apart(at, on.at) / reach[i]!) ** 2 });
    for (const v of here) {
      const edge = edgeAt(skin, marks, v, sizes);
      if (edge) add(place(v), edge);
    }
    // Between large triangles an edge runs on where no point of the skin is near: the place on it that is nearest.
    for (const v of on.triangle < 0 ? here : new Set([...here, ...[0, 1, 2].map((k) => skin.indices[3 * on.triangle + k]!)])) for (const o of skin.next[v]!) {
      const a = place(v), u = sub(place(o), a), long = Math.hypot(...u);
      if (long <= sizes.hollowMm) continue;
      const f = Math.max(0, Math.min(1, dot(sub(on.at, a), u) / long ** 2)), at = plus(a, f, u);
      if (apart(at, on.at) > reach[i]!) continue;
      const edge = Math.min(edgeAt(skin, marks, v, sizes), edgeAt(skin, marks, o, sizes));
      if (edge) add(at, edge);
    }
    all.sort((a, b) => a.cost - b.cost);
    const kept: Way[] = [{ at: on.at, edge: 0, cost: 1 }];
    for (const w of all) {
      if (kept.length >= MOST_WAYS) break;
      if (kept.every((k, j) => !j || apart(k.at, w.at) >= WAYS_APART_MM)) kept.push(w);
    }
    return kept;
  });
  const turn = (i: number, a: Way, b: Way): number => {
    const j = (i + 1) % n, g = sub(points[j]!, points[i]!), step = Math.max(sizes.stepMm / 2, Math.hypot(...g)), d = sub(sub(b.at, a.at), g);
    return sizes.turnWeight * (dot(d, d) / step ** 2);
  };
  // Of a closed line the best is found by going round three times and keeping the round in the middle.
  const rounds = closed ? 3 : 1, all = rounds * n, from: Int32Array[] = [];
  let sum = ways[0]!.map((w) => w.cost);
  for (let s = 1; s < all; s++) {
    const was = ways[(s - 1) % n]!, now = ways[s % n]!, back = new Int32Array(now.length);
    sum = now.map((w, k) => {
      let least = Infinity;
      was.forEach((v, j) => { const c = sum[j]! + turn((s - 1) % n, v, w); if (c < least) { least = c; back[k] = j; } });
      return least + w.cost;
    });
    from.push(back);
  }
  const line = new Array<Way>(n);
  let k = sum.indexOf(Math.min(...sum));
  for (let s = all - 1; s >= 0; s--) {
    if (!closed || Math.floor(s / n) === 1) line[s % n] = ways[s % n]![k]!;
    if (s) k = from[s - 1]![k]!;
  }
  return line;
}

/**
 * A stretch of up to so many places that ends within so many steps of where it began, having gone at least so many times as far, is a hook;
 * not where the line as it was drawn turns back there itself, by so much of the same: the end of a thin shape is meant.
 */
const HOOK_PLACES = 8, HOOK_ENDS = 1.6, HOOK_LONGER = 1.8, DRAWN_LONGER = 1.5;
/** The line without hooks: where it changes from one edge to another it may go out along the first and back again. */
function withoutHooks(line: readonly Way[], drawn: readonly Vec3[], stepMm: number): { line: Way[]; drawn: Vec3[] } {
  let now = line.map((w, i) => ({ ...w, drawn: drawn[i]! }));
  for (let i = 0; i < now.length;) {
    const n = now.length;
    let cut = 0;
    for (let k = Math.min(HOOK_PLACES, n - 4); k >= 2 && !cut; k--) {
      let long = 0, meant = 0;
      for (let j = 0; j < k; j++) { const a = now[(i + j) % n]!, b = now[(i + j + 1) % n]!; long += apart(a.at, b.at); meant += apart(a.drawn, b.drawn); }
      const ends = apart(now[i]!.at, now[(i + k) % n]!.at);
      if (ends <= HOOK_ENDS * stepMm && long >= HOOK_LONGER * ends && long > 2 * stepMm && meant <= DRAWN_LONGER * apart(now[i]!.drawn, now[(i + k) % n]!.drawn)) cut = k;
    }
    if (!cut) { i++; continue; }
    const gone = new Set(Array.from({ length: cut - 1 }, (_, j) => (i + j + 1) % n));
    now = now.filter((_, j) => !gone.has(j));
    if (i + cut > n) break; // it went over the end of the round
  }
  return { line: now, drawn: now.map((w) => w.drawn) };
}

/** Evened out without drawing it in: each round a step towards the neighbours and then one a little larger away again. Less where it lies on an edge. */
function evened(skin: SeamSkin, line: readonly Way[], closed: boolean, rounds: number): Vec3[] {
  const n = line.length;
  let now = line.map((w) => w.at);
  for (let r = 0; r < 2 * rounds; r++) {
    const by = r % 2 ? -0.53 : 0.5;
    now = now.map((q, i) => {
      if (!closed && (i === 0 || i === n - 1)) return q;
      const a = now[(i - 1 + n) % n]!, b = now[(i + 1) % n]!, f = by * (1 - 0.5 * line[i]!.edge);
      return plus(q, f, sub(plus(a, 0.5, sub(b, a)), q));
    });
    if (r % 2) now = now.map((q) => onSkin(skin, q).at);
  }
  return now;
}

/** A dot this much out and back again, degrees of turn, is a slip; a loop in the line of up to this share of it is one. */
const BACK_DEG = 155, LOOP_SHARE = 0.2;
/** Fewer dots than this are all meant: a slip could not be told from the line. */
const LEAST_DOTS = 6;
/** Where two stretches of a line cross on the skin they lie so near to each other, mm. */
const CROSS_MM = 2;

/** The way the skin faces at a place on it. */
export const facing = (skin: SeamSkin) => (q: Vec3): Vec3 => {
  const { triangle: t } = onSkin(skin, q), [a, b, c] = [0, 1, 2].map((k): Vec3 => { const v = 3 * (skin.indices[3 * t + k] ?? 0); return [skin.positions[v]!, skin.positions[v + 1]!, skin.positions[v + 2]!]; }) as [Vec3, Vec3, Vec3];
  return cross(sub(b, a), sub(c, a));
};
/**
 * The dots of a closed line without slips of the hand: two at one place, one far out and back again, a small loop. In the order they were put.
 * `faces`: the way the skin faces at a place: the front and the back of something thin lie near each other too, and a line there does not cross itself.
 */
export function withoutSlips(dots: readonly Vec3[], sameMm: number, faces?: (q: Vec3) => Vec3): Vec3[] {
  let now = dots.filter((q, i) => apart(q, dots[(i + 1) % dots.length]!) > sameMm);
  if (now.length < 3) return [...dots];
  const back = Math.cos((BACK_DEG * Math.PI) / 180);
  for (let i = 0; i < now.length && now.length >= LEAST_DOTS;) {
    const n = now.length, a = now[(i - 1 + n) % n]!, q = now[i]!, b = now[(i + 1) % n]!, u = sub(q, a), v = sub(b, q);
    // Past a slip the line goes on the way it went before; past the tip of a thin leaf it comes back.
    const on = dot(sub(a, now[(i - 2 + n) % n]!), sub(now[(i + 2) % n]!, b)) > 0;
    if (on && dot(u, v) <= back * Math.hypot(...u) * Math.hypot(...v) && apart(a, b) < 0.5 * Math.min(Math.hypot(...u), Math.hypot(...v))) { now = now.filter((_, k) => k !== i); i = 0; } else i++;
  }
  for (let again = true; again && now.length >= LEAST_DOTS;) {
    again = false;
    const n = now.length, long = now.map((q, i) => apart(q, now[(i + 1) % n]!)), all = long.reduce((s, l) => s + l, 0);
    search: for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (!crosses(now[i]!, now[i + 1]!, now[j]!, now[(j + 1) % n]!, faces)) continue;
      const between = long.slice(i + 1, j).reduce((s, l) => s + l, 0) + (long[i]! + long[j]!) / 2, inside = j - i, small = Math.min(between, all - between);
      if (small > LOOP_SHARE * all) continue;
      const left = between <= all - between ? now.filter((_, k) => k <= i || k > j) : now.filter((_, k) => k > i && k <= j);
      if (left.length < 3 || inside < 1) continue;
      now = left;
      again = true;
      break search;
    }
  }
  return now;
}

/** Whether two short stretches cross, seen square to both, and lie at one place there. */
function crosses(a: Vec3, b: Vec3, c: Vec3, d: Vec3, faces?: (q: Vec3) => Vec3): boolean {
  const u = sub(b, a), v = sub(d, c), w = sub(a, c), uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), uw = dot(u, w), vw = dot(v, w), det = uu * vv - uv * uv;
  if (!(det > 1e-9 * uu * vv)) return false;
  const s = (uv * vw - vv * uw) / det, t = (uu * vw - uv * uw) / det;
  if (!(s > 0 && s < 1 && t > 0 && t < 1)) return false;
  const p = plus(a, s, u), q = plus(c, t, v);
  return apart(p, q) <= CROSS_MM && (!faces || dot(faces(p), faces(q)) > 0);
}

export interface Snapped {
  /** The line, on the skin, in even steps; a closed one does not repeat its first point. */
  points: Vec3[];
  /** Of an open line: where each dot lies on it now, its place among `points`. */
  at: number[];
  /** The share of the line that lies on an edge. */
  onEdge: number;
}

/**
 * The line through `dots`, on the edges near it. `lineOf(i)`: the way over the skin from dot `i` to the next. A second look from where the line
 * lies then goes no further than a step: it settles on the middle of the edge it found.
 */
export function snapLine(skin: SeamSkin, marks: EdgeMarks, dots: readonly Vec3[], closed: boolean, sizes: SnapSizes, lineOf: (i: number) => readonly Vec3[]): Snapped {
  const { points, reach } = sampled(dots, closed, sizes, lineOf), at: number[] = [];
  for (let i = 0, k = 0; i < dots.length; i++) {
    at.push(Math.min(k, points.length - 1));
    if (i < (closed ? dots.length : dots.length - 1)) {
      const leg = lineOf(i), long = leg.reduce((s, q, j) => (j ? s + apart(q, leg[j - 1]!) : 0), 0);
      k += Math.max(1, Math.round(long / sizes.stepMm));
    }
  }
  const first = besides(skin, marks, points, reach, closed, sizes);
  // The dots of an open line are told by their places on it, so nothing is taken out of it.
  const clean = closed ? withoutHooks(first, points, sizes.stepMm) : { line: first, drawn: points };
  const again = besides(skin, marks, clean.line.map((w) => w.at), clean.line.map(() => Math.min(sizes.nearMm, sizes.stepMm)), closed, sizes), line = closed ? withoutHooks(again, clean.drawn, sizes.stepMm).line : again;
  return { points: evened(skin, line, closed, sizes.rounds), at, onEdge: line.filter((w) => w.edge > 0).length / line.length };
}

/** One place moved onto the edge near it, if there is one within `mm`: the nearer the better. */
export function snapPlace(skin: SeamSkin, marks: EdgeMarks, q: Vec3, mm: number, sizes: SnapSizes): Vec3 {
  return besides(skin, marks, [q], [mm], false, sizes).reduce((_, w) => w.at, q);
}
