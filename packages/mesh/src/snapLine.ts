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
export interface EdgeMarks { normal: Float32Array; /** At a border of two colours how much they differ, 0 to 1; 0 elsewhere. */ colour: Float32Array; /** What was found out about points so far (`edgeAt`): NaN where nothing is known yet; the next line on the same part begins with it. */ known: Float32Array;
  /** The ways to an edge near places of lines drawn before, by the place and how far they go: with one more dot only its own stretch is new. */
  ways: Map<string, Way[]>;
  /** Of each point at a border of two colours the points it goes on to along that border, and how much the two differ there. */
  border: Map<number, [to: number, differ: number][]>;
  /** The ways along an edge found before, by the places of the line they stand for. */
  stretches: Map<string, { way: number[] | null; steps: number }>;
  /** The open line made last, before and after it was moved onto the middle of its edge. */
  last?: { given: readonly Vec3[]; made: readonly Vec3[] } }

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec3, f: number, b: Vec3): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * `paint`: which colour each triangle of the skin has, 255 for none (the face of a cut); null for a model without colours. `differ`: how much
 * two of the colours differ, 0 to 1: the soft edge of a blush on a cheek draws the line less than the edge of the eye above it.
 */
export function edgeMarks({ positions: p, indices: x, beyond }: Pick<SeamSkin, 'positions' | 'indices' | 'beyond'>, paint: Uint8Array | null, differ: (a: number, b: number) => number = () => 1): EdgeMarks {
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
  const border: EdgeMarks['border'] = new Map(), goes = (v: number, to: number, d: number): void => { const l = border.get(v); if (l) l.push([to, d]); else border.set(v, [[to, d]]); };
  if (paint) for (let i = 0; i < x.length; i++) {
    const o = beyond[i]!, t = Math.floor(i / 3);
    if (o <= t || paint[t] === paint[o] || paint[t] === 255 || paint[o] === 255) continue;
    const a = x[i]!, b = x[3 * t + ((i + 1) % 3)]!, d = differ(paint[t]!, paint[o]!);
    goes(a, b, d);
    goes(b, a, d);
  }
  return { normal, colour, known: new Float32Array(n).fill(NaN), ways: new Map(), stretches: new Map(), border };
}

/** What every walk over a skin needs: which points lie beside each, in one row, and by which walk each was last met. Made anew for every walk it took most of the time on a dense model. */
interface Walks { from: Int32Array; to: Int32Array; met: Int32Array; walk: number; list: Int32Array }
const walks = new WeakMap<SeamSkin, Walks>();
function walksOf(skin: SeamSkin): Walks {
  let w = walks.get(skin);
  if (!w) {
    const { next } = skin, n = next.length, from = new Int32Array(n + 1);
    for (let v = 0; v < n; v++) from[v + 1] = from[v]! + next[v]!.length;
    const to = new Int32Array(from[n]!);
    for (let v = 0; v < n; v++) to.set(next[v]!, from[v]);
    walks.set(skin, (w = { from, to, met: new Int32Array(n), walk: 0, list: new Int32Array(n) }));
  }
  return w;
}
/** The points of the skin within `mm` of one of them, reached over the skin: not the other side of a gap. */
function round(skin: SeamSkin, start: number, at: Vec3, mm: number): Int32Array {
  const p = skin.positions, w = walksOf(skin), { from, to, met, list } = w, me = ++w.walk, [x, y, z] = at, far = mm * mm;
  met[start] = me;
  list[0] = start;
  let n = 1;
  for (let i = 0; i < n; i++) for (let v = list[i]!, k = from[v]!, end = from[v + 1]!; k < end; k++) {
    const o = to[k]!;
    if (met[o] === me) continue;
    met[o] = me;
    const a = p[3 * o]! - x, b = p[3 * o + 1]! - y, c = p[3 * o + 2]! - z;
    if (a * a + b * b + c * c <= far) list[n++] = o;
  }
  return list.slice(0, n);
}

/** A point of the skin that faces so far away from a place of the line (the cosine) lies on the other side of something thin: an ear, the rim of a lock of hair. */
const FACES_AWAY = -0.2;
/** The way the triangle at a place faces, of length 1; none where there is no triangle. */
function faceOf(skin: SeamSkin, t: number): Vec3 {
  if (t < 0) return [0, 0, 0];
  const p = skin.positions, [a, b, c] = [0, 1, 2].map((k): Vec3 => { const v = 3 * skin.indices[3 * t + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; }) as [Vec3, Vec3, Vec3], w = cross(sub(b, a), sub(c, a)), l = Math.hypot(...w) || 1;
  return [w[0] / l, w[1] / l, w[2] / l];
}
/** Whether a point of the skin faces away from the way `face` does. */
const awayFrom = ({ normal: m }: EdgeMarks, v: number, face: Vec3): boolean => {
  const x = m[3 * v]!, y = m[3 * v + 1]!, z = m[3 * v + 2]!;
  return x * face[0] + y * face[1] + z * face[2] < FACES_AWAY * Math.sqrt(x * x + y * y + z * z);
};
/** How much of an edge a point of the skin lies on, 0 to 1; worked out where it is asked for, and kept in `known`. */
function edgeAt(skin: SeamSkin, marks: EdgeMarks, v: number, sizes: SnapSizes): number {
  const { known, normal } = marks, had = known[v]!;
  if (had === had) return had;
  const p = skin.positions, x = p[3 * v]!, y = p[3 * v + 1]!, z = p[3 * v + 2]!, near = round(skin, v, [x, y, z], sizes.hollowMm);
  let wx = 0, wy = 0, wz = 0;
  for (const o of near) { wx += normal[3 * o]!; wy += normal[3 * o + 1]!; wz += normal[3 * o + 2]!; }
  const l = Math.hypot(wx, wy, wz) || 1;
  let rise = 0, n = 0;
  for (const o of near) {
    const a = p[3 * o]! - x, b = p[3 * o + 1]! - y, c = p[3 * o + 2]! - z, far = Math.sqrt(a * a + b * b + c * c);
    if (far < sizes.hollowMm / 2) continue;
    rise += (a * wx + b * wy + c * wz) / l / far;
    n++;
  }
  // Where the triangles are as large as the round looked at, too few points lie in it to tell by. There a groove is where they themselves
  // bend inward, which on a dense model is only how rough it is.
  const beside = skin.next[v]!, large = beside.reduce((s, o) => s + Math.hypot(p[3 * o]! - x, p[3 * o + 1]! - y, p[3 * o + 2]! - z), 0) >= (beside.length * sizes.hollowMm) / 2;
  const hollow = Math.max(n ? Math.max(0, Math.min(1, rise / n / sizes.hollowFull)) : 0, large ? skin.deep[v]! : 0), colour = marks.colour[v]!;
  // A border that lies in a groove is the best of all; a border alone counts as a clear groove does.
  const edge = Math.min(1, Math.max(hollow, 0.85 * colour) + 0.15 * Math.min(hollow, colour));
  return (known[v] = edge < sizes.leastEdge ? 0 : edge);
}

/** A stretch that was put on an edge by hand moves no further than this, mm. */
const HELD_MM = 0.5;
/** Points along a line about `stepMm` apart, with how far each may move: further in the middle of a long way between two dots than beside a dot. */
function sampled(dots: readonly Vec3[], closed: boolean, sizes: SnapSizes, lineOf: (i: number) => readonly Vec3[], held?: (i: number) => boolean): { points: Vec3[]; reach: number[]; /** Between which dots each lies. */ leg: number[] } {
  const points: Vec3[] = [], reach: number[] = [], own: number[] = [], legs = closed ? dots.length : dots.length - 1;
  for (let i = 0; i < legs; i++) {
    const leg = lineOf(i), at = [0];
    for (let k = 1; k < leg.length; k++) at.push(at[k - 1]! + apart(leg[k]!, leg[k - 1]!));
    const long = at[at.length - 1]!, steps = Math.max(1, Math.round(long / sizes.stepMm)), wide = Math.max(sizes.nearMm, Math.min(sizes.farMm, sizes.farShare * long));
    for (let s = 0, k = 1; s < steps; s++) {
      const f = s / steps, to = f * long;
      while (k < leg.length - 1 && at[k]! < to) k++;
      points.push(leg.length > 1 ? plus(leg[k - 1]!, (to - at[k - 1]!) / (at[k]! - at[k - 1]! || 1), sub(leg[k]!, leg[k - 1]!)) : leg[0]!);
      own.push(i);
      reach.push(held?.(i) ? HELD_MM : sizes.nearMm + (wide - sizes.nearMm) * 4 * f * (1 - f));
    }
  }
  if (!closed) { points.push(legs ? lineOf(legs - 1).at(-1)! : dots[0]!); reach.push(legs && held?.(legs - 1) ? HELD_MM : sizes.nearMm); own.push(Math.max(0, legs - 1)); }
  return { points, reach, leg: own };
}

/** Ways looked at for each place of the line, and how far they lie from each other at least, mm. */
const MOST_WAYS = 28, WAYS_APART_MM = 0.35;
/** The places whose ways are kept: a few long loops. */
const MOST_KNOWN = 4000;
interface Way { at: Vec3; edge: number; cost: number }

/** The ways to an edge from a place, no further away than `far`, the best first after the first of all: staying where it is. */
function waysAt(skin: SeamSkin, marks: EdgeMarks, q: Vec3, far: number, sizes: SnapSizes): Way[] {
  const p = skin.positions, place = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const key = `${q.join()},${far}`, had = marks.ways.get(key);
  if (had) return had;
  // One that stays where it was drawn.
  if (!(far > 0)) return [{ at: q, edge: 0, cost: 1 }];
  const on = onSkin(skin, q), all: Way[] = [], face = faceOf(skin, on.triangle), here = round(skin, on.corner, on.at, far).filter((v) => !awayFrom(marks, v, face)), costOf = (at: Vec3, edge: number): number => 1 - edge + sizes.awayWeight * (apart(at, on.at) / far) ** 2;
  const add = (at: Vec3, edge: number): void => void all.push({ at, edge, cost: costOf(at, edge) });
  for (const v of here) {
    const edge = edgeAt(skin, marks, v, sizes);
    if (edge) add(place(v), edge);
  }
  // Between large triangles an edge runs on where no point of the skin is near: the place on it that is nearest.
  const { from: first, to } = walksOf(skin), wide = (v: number): void => {
    for (let k = first[v]!; k < first[v + 1]!; k++) {
      const o = to[k]!, x = p[3 * o]! - p[3 * v]!, y = p[3 * o + 1]! - p[3 * v + 1]!, z = p[3 * o + 2]! - p[3 * v + 2]!, long = x * x + y * y + z * z;
      if (long <= sizes.hollowMm ** 2 || awayFrom(marks, o, face)) continue;
      const a = place(v), u: Vec3 = [x, y, z], f = Math.max(0, Math.min(1, dot(sub(on.at, a), u) / long)), at = plus(a, f, u);
      if (apart(at, on.at) > far) continue;
      const edge = Math.min(edgeAt(skin, marks, v, sizes), edgeAt(skin, marks, o, sizes));
      if (edge) add(at, edge);
    }
  };
  here.forEach(wide);
  if (on.triangle >= 0) for (let k = 0; k < 3; k++) { const v = skin.indices[3 * on.triangle + k]!; if (!here.includes(v) && !awayFrom(marks, v, face)) wide(v); }
  all.sort((a, b) => a.cost - b.cost);
  const kept: Way[] = [{ at: on.at, edge: 0, cost: 1 }];
  for (const w of all) {
    if (kept.length >= MOST_WAYS) break;
    let free = true;
    for (let k = 1; k < kept.length && free; k++) free = apart(kept[k]!.at, w.at) >= WAYS_APART_MM;
    if (free) kept.push(w);
  }
  if (marks.ways.size >= MOST_KNOWN) marks.ways.clear();
  marks.ways.set(key, kept);
  return kept;
}
/** The best of all lines past `points`, each no further away than its `reach`. */
function besides(skin: SeamSkin, marks: EdgeMarks, points: readonly Vec3[], reach: readonly number[], closed: boolean, sizes: SnapSizes): Way[] {
  const n = points.length, ways = points.map((q, i) => waysAt(skin, marks, q, reach[i]!, sizes));
  // Of a closed line the best is found by going round three times and keeping the round in the middle.
  const rounds = closed ? 3 : 1, all = rounds * n, from: Int32Array[] = [];
  let sum = ways[0]!.map((w) => w.cost);
  for (let s = 1; s < all; s++) {
    const i = (s - 1) % n, j = s % n, was = ways[i]!, now = ways[j]!, back = new Int32Array(now.length), g = sub(points[j]!, points[i]!), much = sizes.turnWeight / Math.max(sizes.stepMm / 2, Math.hypot(...g)) ** 2;
    sum = now.map((w, k) => {
      const x = w.at[0] - g[0], y = w.at[1] - g[1], z = w.at[2] - g[2];
      let least = Infinity;
      for (let o = 0; o < was.length; o++) { const v = was[o]!.at, c = sum[o]! + much * ((x - v[0]) ** 2 + (y - v[1]) ** 2 + (z - v[2]) ** 2); if (c < least) { least = c; back[k] = o; } }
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
function withoutHooks(line: readonly Way[], drawn: readonly Vec3[], stepMm: number): { line: Way[]; drawn: Vec3[]; /** Which of the line before each one is. */ was: number[] } {
  let now = line.map((w, i) => ({ ...w, drawn: drawn[i]!, was: i }));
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
  return { line: now, drawn: now.map((w) => w.drawn), was: now.map((w) => w.was) };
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

/** The finished line has a point every so far, mm. */
const FINE_MM = 0.5;
/** What pulls a point of the line to the middle of its edge lies this near to it, across the line and along it, mm; the second and later times nearer. */
const PULLS_MM = [0.6, 0.45, 0.45] as const, ALONG_MM = 0.7;
/** A point is moved by what lies no more than so many points further along the line. */
const REACHES = 8;
/**
 * The line moved onto the very middle of the edge it lies on, between the points of the skin too: each point goes across the line to where the edge
 * has its weight there, the border of two colours or, where there is none, the deepest of the groove. The weight is taken over a little more than
 * a triangle along the line, so that the corners of the triangles do not show in it.
 */
function centred(skin: SeamSkin, marks: EdgeMarks, line: readonly Vec3[], closed: boolean, sizes: SnapSizes, keep = true): Vec3[] {
  const p = skin.positions, n = line.length, place = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  // With one more dot, or while the last one is moved, a line begins as it did: only from there on it is new.
  const was = keep ? marks.last : undefined;
  let same = 0;
  if (!closed && was) while (same < n && same < was.given.length && was.given[same]!.every((v, k) => v === line[same]![k])) same++;
  const from = Math.max(0, same - REACHES), start = from ? Math.max(0, from - REACHES) : 0;
  let now = line.slice(start);
  const m = now.length;
  for (const wide of PULLS_MM) {
    const pulled = new Uint8Array(m), at = now.map((q, i): Vec3 => {
      const a = now[closed ? (i - 1 + m) % m : Math.max(0, i - 1)]!, b = now[closed ? (i + 1) % m : Math.min(m - 1, i + 1)]!, on = onSkin(skin, q), l = apart(a, b);
      if (!l || on.triangle < 0) return q;
      const way = sub(b, a).map((v) => v / l) as Vec3, up: Vec3 = [0, 0, 0];
      for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) up[c]! += marks.normal[3 * skin.indices[3 * on.triangle + k]! + c]!;
      const across = cross(up, way), w = Math.hypot(...across);
      if (!(w > 0)) return q;
      const side = across.map((v) => v / w) as Vec3, near = round(skin, on.corner, q, Math.hypot(wide, ALONG_MM) + 0.2);
      let sum = 0, mass = 0;
      const add = (x: number, y: number, z: number, much: number): void => {
        const s = (x * side[0] + y * side[1] + z * side[2]) / wide, t = (x * way[0] + y * way[1] + z * way[2]) / ALONG_MM;
        if (s >= 1 || s <= -1 || t >= 1 || t <= -1) return;
        const much2 = much * (1 - s * s) * (1 - t * t);
        sum += much2 * s * wide;
        mass += much2;
      };
      for (const v of near) for (const [o, differ] of marks.border.get(v) ?? []) if (differ >= sizes.leastEdge) {
        const f = place(v), to = place(o), long = apart(f, to), steps = Math.max(1, Math.ceil(long / 0.15));
        // Every stretch is met from both its ends.
        for (let k = 0; k < steps; k++) { const e = plus(f, (k + 0.5) / steps, sub(to, f)); add(e[0] - q[0], e[1] - q[1], e[2] - q[2], (differ * long) / steps / 2); }
      }
      if (mass < 0.1) {
        sum = mass = 0;
        for (const v of near) { const e = edgeAt(skin, marks, v, sizes); if (e) add(p[3 * v]! - q[0], p[3 * v + 1]! - q[1], p[3 * v + 2]! - q[2], e ** 4); }
      }
      if (!(mass > 0)) return q;
      pulled[i] = 1;
      return plus(q, sum / mass, side);
    });
    // Even, but where the edge itself bends.
    now = at.map((q, i) => {
      if (!closed && (i === 0 || i === m - 1)) return onSkin(skin, q).at;
      const a = at[(i - 1 + m) % m]!, b = at[(i + 1) % m]!;
      return onSkin(skin, plus(q, pulled[i] ? 0.25 : 0.5, sub(plus(a, 0.5, sub(b, a)), q))).at;
    });
  }
  const made = from ? [...was!.made.slice(0, from), ...now.slice(from - start)] : now;
  if (!closed && keep) marks.last = { given: line, made };
  return made;
}
/** A loop that is this much shorter once it follows the edges has closed up on itself. */
const LEAST_LEFT = 0.6;
/** An edge is followed from one of these places of the line to the next, that many steps on, and is looked for no further from the line than this, mm. */
const FOLLOW_STEPS = 6, FOLLOW_MM = 1.6;
/** What a mm along an edge in full costs, against 1 beside it. */
const ALONG_COST = 0.06;
/** So much of a way has to lie on an edge for the line to take it. */
const FOLLOW_SHARE = 0.75;
/** A line is looked at in rows of so many pieces, each in a ball: a row that cannot come nearer is passed over. */
const ROW = 6;
/**
 * The way along the edge between two places of the line, corner by corner over the skin: the line itself goes past the edge in steps, and would cut
 * off its sharp bends. Null where it finds none.
 */
function followed(skin: SeamSkin, marks: EdgeMarks, line: readonly Vec3[], a: number, b: number, sizes: SnapSizes, wide = FOLLOW_MM, least = ALONG_COST, aside = 1): number[] | null {
  const faces: Vec3[] = [], face = (i: number): Vec3 => (faces[i] ??= faceOf(skin, onSkin(skin, line[i]!).triangle));
  const p = skin.positions, { from, to } = walksOf(skin), balls = Array.from({ length: Math.ceil((line.length - 1) / ROW) }, (_, r) => {
    const part = line.slice(r * ROW, (r + 1) * ROW + 1), mid = part.reduce<Vec3>((s, q) => plus(s, 1 / part.length, q), [0, 0, 0]);
    return { mid, wide: Math.max(...part.map((q) => apart(q, mid))) };
  });
  let last = 0;
  /** How far a point lies from the line; endlessly far where that is more than `wide`, or on the other side of something thin. */
  const near = (v: number): number => {
    const px = p[3 * v]!, py = p[3 * v + 1]!, pz = p[3 * v + 2]!;
    let least = wide * wide * (1 + 1e-9), by = 0;
    // First where the point before it was nearest.
    for (let k = 0; k <= balls.length && balls.length; k++) {
      const r = k ? k - 1 : last, { mid, wide: ball } = balls[r]!, off = Math.sqrt((px - mid[0]) ** 2 + (py - mid[1]) ** 2 + (pz - mid[2]) ** 2) - ball;
      if ((k && r === last) || (off > 0 && off * off >= least)) continue;
      for (let i = r * ROW + 1; i < line.length && i <= (r + 1) * ROW; i++) {
        const o = line[i - 1]!, q = line[i]!, dx = q[0] - o[0], dy = q[1] - o[1], dz = q[2] - o[2], x = px - o[0], y = py - o[1], z = pz - o[2], f = Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz || 1)));
        const far = (x - f * dx) ** 2 + (y - f * dy) ** 2 + (z - f * dz) ** 2;
        if (far < least) { least = far; by = i; }
      }
    }
    if (!by || (awayFrom(marks, v, face(by)) && awayFrom(marks, v, face(by - 1)))) return Infinity;
    last = Math.floor((by - 1) / ROW);
    return Math.sqrt(least);
  };
  const spent = new Map<number, number>([[a, 0]]), back = new Map<number, number>(), away = new Map<number, number>(), done = new Set<number>(), heap = new Nearest();
  heap.add(0, a);
  for (let v = heap.take(); v >= 0; v = heap.take()) {
    if (v === b) break;
    if (done.has(v)) continue;
    done.add(v);
    const d = spent.get(v)!, border = marks.border.get(v), hollow = edgeAt(skin, marks, v, sizes);
    for (let k = from[v]!; k < from[v + 1]!; k++) {
      const o = to[k]!;
      if (done.has(o)) continue;
      let off = away.get(o);
      if (off === undefined) away.set(o, (off = near(o)));
      if (off > wide) continue;
      // Across the skin beside a border both ends may lie on it: only the border itself is the edge there.
      const on = border?.find((e) => e[0] === o)?.[1] ?? 0, groove = marks.colour[v] || marks.colour[o] ? 0 : Math.min(hollow, edgeAt(skin, marks, o, sizes)), edge = Math.max(on, groove);
      const e = d + Math.hypot(p[3 * o]! - p[3 * v]!, p[3 * o + 1]! - p[3 * v + 1]!, p[3 * o + 2]! - p[3 * v + 2]!) * (1 - (1 - least) * edge) * (1 + aside * (off / wide) ** 2);
      if (e < (spent.get(o) ?? Infinity)) { spent.set(o, e); back.set(o, v); heap.add(e, o); }
    }
  }
  if (!back.has(b)) return a === b ? [a] : null;
  const way = [b];
  while (way[way.length - 1] !== a) way.push(back.get(way[way.length - 1]!)!);
  return way.reverse();
}
/** Between two dots the way along an edge is looked for as far beside the straight way as this share of it, and at least so far, mm; a mm along an edge costs this there. */
const LEG_SHARE = 0.4, LEG_MM = 3, LEG_COST = 0.2, LEG_ASIDE = 0.3;
/**
 * A border that runs through the middle of triangles goes to and fro like a saw, and is far longer than it looks: along the smooth other side of a narrow
 * strip and over to this one may seem shorter. Where the way leaves the edge for so long, mm, it is looked for once more with the edge at this cost;
 * that one is taken when it is no longer as seen in steps of so many mm, over the teeth.
 */
const BARE_MM = 0.8, SAW_COST = 0.05, TEETH_MM = 1;
/**
 * The way from one dot to the next where an edge leads from the one to the other, as round the bend of a small shape the straight way would cut
 * across; else the `straight` way as it is. It begins and ends on the edge beside the dots.
 */
export function edgeLeg(skin: SeamSkin, marks: EdgeMarks, straight: readonly Vec3[], sizes: SnapSizes): readonly Vec3[] {
  const p = skin.positions, a = straight[0]!, b = straight[straight.length - 1]!, long = straight.reduce((s, q, i) => (i ? s + apart(q, straight[i - 1]!) : 0), 0);
  if (long < 2 * sizes.nearMm) return straight;
  const find = (cost: number): { points: Vec3[]; edge: boolean[] } | null => {
    const way = followed(skin, marks, straight, onSkin(skin, a).corner, onSkin(skin, b).corner, sizes, Math.max(LEG_MM, LEG_SHARE * long), cost, LEG_ASIDE);
    return way && way.length > 2 ? { points: way.map((v): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]), edge: way.map((v) => edgeAt(skin, marks, v, sizes) > 0) } : null;
  };
  let found = find(LEG_COST);
  if (found && bareOf(found) > BARE_MM) {
    const own = find(SAW_COST);
    if (own && bareOf(own) < bareOf(found) && overTeeth(own.points) <= overTeeth(found.points)) found = own;
  }
  if (!found) return straight;
  let on = 0, all = 0;
  const { points, edge } = found;
  for (let i = 1; i < points.length; i++) { const l = apart(points[i]!, points[i - 1]!); all += l; if (edge[i] && edge[i - 1]) on += l; }
  // The dots lie beside the edge, and the way there and back is on none: it begins and ends where it comes to the edge.
  if (on < FOLLOW_SHARE * Math.max(0, all - 2 * sizes.nearMm) || on <= 0.5 * all) return straight;
  const first = edge.indexOf(true), last = edge.lastIndexOf(true);
  return [...(apart(points[first]!, a) > sizes.nearMm ? [a] : []), ...points.slice(first, last + 1), ...(apart(points[last]!, b) > sizes.nearMm ? [b] : [])];
}
/** The longest stretch of a way between two places on an edge that lies on none, mm. */
function bareOf({ points, edge }: { points: readonly Vec3[]; edge: readonly boolean[] }): number {
  let most = 0, now = 0;
  for (let i = edge.indexOf(true) + 1; i > 0 && i <= edge.lastIndexOf(true); i++) { now = edge[i] && edge[i - 1] ? 0 : now + apart(points[i]!, points[i - 1]!); most = Math.max(most, now); }
  return most;
}
/** How long a way is in steps of `TEETH_MM`. */
function overTeeth(points: readonly Vec3[]): number {
  let at = points[0]!, long = 0;
  points.forEach((q, i) => { const d = apart(q, at); if (d >= TEETH_MM || i === points.length - 1) { long += d; at = q; } });
  return long;
}
/** Numbers handed out by what they cost, the least first. */
class Nearest {
  private readonly cost: number[] = [];
  private readonly of: number[] = [];
  add(cost: number, v: number): void {
    let i = this.cost.length;
    for (; i > 0; ) { const j = (i - 1) >> 1; if (this.cost[j]! <= cost) break; this.cost[i] = this.cost[j]!; this.of[i] = this.of[j]!; i = j; }
    this.cost[i] = cost;
    this.of[i] = v;
  }
  take(): number {
    const { cost, of } = this;
    if (!cost.length) return -1;
    const top = of[0]!, c = cost.pop()!, v = of.pop()!, n = cost.length;
    if (n) {
      let i = 0;
      for (;;) { let j = 2 * i + 1; if (j >= n) break; if (j + 1 < n && cost[j + 1]! < cost[j]!) j++; if (cost[j]! >= c) break; cost[i] = cost[j]!; of[i] = of[j]!; i = j; }
      cost[i] = c;
      of[i] = v;
    }
    return top;
  }
}
/** A corner of the skin further from a place of the line than this is not taken for it, mm: between large triangles the next one may lie far along the edge. */
const CORNER_MM = 4;
/** The line with the edge itself in place of its steps wherever it lies on one; `own`: where each place of the line is in it. */
function along(skin: SeamSkin, marks: EdgeMarks, line: readonly Way[], closed: boolean, sizes: SnapSizes): { points: Vec3[]; own: number[] } {
  const p = skin.positions, n = line.length, place = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], points: Vec3[] = [], own: number[] = [], last = closed ? n : n - 1;
  /** The point of the edge nearest to a place of the line that lies on one, or -1. */
  const corner = (i: number): number => {
    const w = line[i % n]!;
    if (!(w.edge > 0)) return -1;
    let best = -1, least = Infinity;
    const on = onSkin(skin, w.at);
    for (const v of round(skin, on.corner, w.at, 1)) { if (apart(place(v), w.at) > CORNER_MM) continue; const d = apart(place(v), w.at) - 0.6 * (marks.border.has(v) ? 1 : edgeAt(skin, marks, v, sizes)); if (edgeAt(skin, marks, v, sizes) && d < least) [best, least] = [v, d]; }
    return best;
  };
  /** The share of a way that lies on an edge. */
  const onIt = (way: readonly number[]): number => way.reduce((s, v) => s + (marks.border.has(v) || edgeAt(skin, marks, v, sizes) ? 1 : 0), 0) / way.length;
  for (let i = 0; i < last;) {
    // A stretch from one place on the edge to another; a step or two between them may have cut off a bend of it. Otherwise one step as it is.
    let to = i, way: number[] | null = null;
    const a = line[i]!.edge > 0 ? corner(i) : -1;
    const most = a < 0 ? 0 : Math.min(FOLLOW_STEPS, last - i), key = Array.from({ length: most + 1 }, (_, j) => line[(i + j) % n]!.at.join()).join(), had = most ? marks.stretches.get(key) : null;
    if (had) [way, to] = [had.way, i + had.steps];
    else for (let k = most; k > 0 && !way; k--) if (line[(i + k) % n]!.edge > 0) {
      const b = corner(i + k), found = b < 0 ? null : followed(skin, marks, Array.from({ length: k + 1 }, (_, j) => line[(i + j) % n]!.at), a, b, sizes);
      if (found && onIt(found) >= FOLLOW_SHARE) [way, to] = [found, i + k];
    }
    if (most && !had) { if (marks.stretches.size >= MOST_KNOWN) marks.stretches.clear(); marks.stretches.set(key, { way, steps: to - i }); }
    if (!way) { own.push(points.length); points.push(line[i]!.at); i++; continue; }
    const first = points.length;
    for (const v of way) {
      const q = place(v);
      // Out to a place beside the edge and back again: gone.
      let twice = -1;
      for (let k = points.length - 1; k >= Math.max(0, points.length - 12) && twice < 0; k--) if (apart(points[k]!, q) < 1e-6) twice = k;
      if (twice >= 0) points.length = twice + 1; else points.push(q);
    }
    for (let k = i; k < to; k++) own.push(Math.min(points.length - 1, first + Math.round(((k - i) / (to - i)) * (points.length - first))));
    i = to;
  }
  if (!closed) { own.push(points.length); points.push(line[n - 1]!.at); }
  return { points, own: own.map((k) => Math.min(k, points.length - 1)) };
}

/** A line with points between its own, `FINE_MM` apart at most, so that it begins the same when more is added at its end; and where each of its own lies among them. */
function finer(line: readonly Vec3[], closed: boolean): { points: Vec3[]; own: number[] } {
  const points: Vec3[] = [], own: number[] = [];
  line.forEach((q, i) => {
    own.push(points.length);
    points.push(q);
    if (i === line.length - 1 && !closed) return;
    const to = line[(i + 1) % line.length]!, steps = Math.ceil(apart(q, to) / FINE_MM);
    for (let k = 1; k < steps; k++) points.push(plus(q, k / steps, sub(to, q)));
  });
  return { points, own };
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
  /** Where a second edge beside the line is as good, that one, and which stretch of `points` it could take the place of (past the start of a closed line `to` is the smaller). */
  others: { points: Vec3[]; from: number; to: number }[];
  /** Stretches of `points` that go to and fro, so that a cut along them would come out ragged. */
  ragged: { from: number; to: number }[];
}
/** What `snapLine` is asked for: `held`: the way from dot i to the next lies on the edge that was chosen by hand, and stays there. `others`: look for second edges and ragged stretches as well, beside these ways from dot to dot: those that were drawn, not led along an edge. */
export interface SnapAsked { held?: (i: number) => boolean; others?: (i: number) => readonly Vec3[]; /** The straight ways, not led along an edge: what a stretch is when it has to stay as drawn. */ drawn?: (i: number) => readonly Vec3[] }

/** A loop that comes so near to itself, mm, further along it than `SELF_ALONG_MM`, meets itself. */
const SELF_MM = 0.1, SELF_ALONG_MM = 3;
/** Of two stretches that meet, one counts as drawn across the edge when it runs along it so much less than the other, 0 to 1. */
const ACROSS = 0.1;
/** Where a closed line crosses itself or runs along itself: pairs of its points. */
export function meetsItself(line: readonly Vec3[]): [number, number][] {
  const n = line.length, along = [0], found: [number, number][] = [], cell = 1, grid = new Map<string, number[]>();
  for (let i = 1; i <= n; i++) along.push(along[i - 1]! + apart(line[i % n]!, line[i - 1]!));
  const all = along[n]!, most = line.reduce((m, q, i) => Math.max(m, apart(q, line[(i + 1) % n]!)), 0), wide = Math.ceil((most + SELF_MM) / cell);
  line.forEach((q, i) => { const key = q.map((v) => Math.floor(v / cell)).join(), l = grid.get(key); if (l) l.push(i); else grid.set(key, [i]); });
  for (let i = 0; i < n; i++) {
    const [x, y, z] = line[i]!.map((v) => Math.floor(v / cell)) as Vec3;
    for (let a = -wide; a <= wide; a++) for (let b = -wide; b <= wide; b++) for (let c = -wide; c <= wide; c++) for (const j of grid.get(`${x + a},${y + b},${z + c}`) ?? []) {
      if (j <= i) continue;
      const d = along[j]! - along[i]!;
      if (Math.min(d, all - d) >= SELF_ALONG_MM && nearBy(line[i]!, line[(i + 1) % n]!, line[j]!, line[(j + 1) % n]!) < SELF_MM) found.push([i, j]);
    }
  }
  return found;
}
/** How near two short straight stretches come to each other, mm. */
function nearBy(a: Vec3, b: Vec3, c: Vec3, d: Vec3): number {
  const u = sub(b, a), v = sub(d, c), w = sub(a, c), uu = dot(u, u), vv = dot(v, v), uv = dot(u, v), uw = dot(u, w), vw = dot(v, w), k = uu * vv - uv * uv, clamp = (f: number): number => Math.max(0, Math.min(1, f || 0));
  let s = k > 1e-9 * uu * vv ? clamp((uv * vw - vv * uw) / k) : 0;
  const t = clamp((uv * s + vw) / vv);
  s = clamp((uv * t - uw) / uu);
  return apart(plus(a, s, u), plus(c, t, v));
}
/** The place in a list that goes up of the first one not before `i`, or the last. */
const placeOf = (was: readonly number[], i: number): number => { const k = was.findIndex((w) => w >= i); return k < 0 ? was.length - 1 : k; };
/** The line through these points fitted to the edges, each point no further away than its `reach`; `ends`: where each lies on it; `line`, `was`: its steps, and which point each was. */
function fitted(skin: SeamSkin, marks: EdgeMarks, points: readonly Vec3[], reach: readonly number[], closed: boolean, sizes: SnapSizes): { points: Vec3[]; ends: number[]; line: Way[]; was: number[] } {
  if (!reach.some((v) => v > 0)) {
    const as = finer(points, closed);
    return { points: as.points, ends: as.own, line: points.map((at) => ({ at, edge: 0, cost: 1 })), was: points.map((_, i) => i) };
  }
  const first = besides(skin, marks, points, reach, closed, sizes), /** What is held on an edge stays there in the second look too. */ may = new Map(points.map((q, i) => [q, reach[i]!]));
  // The dots of an open line are told by their places on it, so nothing is taken out of it.
  const whole = points.map((_, i) => i), clean = closed ? withoutHooks(first, points, sizes.stepMm) : { line: first, drawn: points, was: whole };
  const again = besides(skin, marks, clean.line.map((w) => w.at), clean.drawn.map((q) => Math.min(sizes.nearMm, sizes.stepMm, may.get(q)!)), closed, sizes), twice = closed ? withoutHooks(again, clean.drawn, sizes.stepMm) : { line: again, was: clean.was.map((_, i) => i) };
  const line = twice.line, was = twice.was.map((i) => clean.was[i]!);
  const even = evened(skin, line, closed, sizes.rounds), long = (l: readonly Vec3[]): number => l.reduce((s, q, i) => (i || closed ? s + apart(q, l[(i - 1 + l.length) % l.length]!) : s), 0);
  let edge = along(skin, marks, line, closed, sizes);
  // Out along an edge and back along the same: no loop any more. Then it stays as it was found.
  if (closed && long(edge.points) < LEAST_LEFT * long(even)) edge = { points: even, own: even.map((_, i) => i) };
  const fine = finer(edge.points, closed);
  return { points: centred(skin, marks, fine.points, closed, sizes), ends: whole.map((i) => fine.own[edge.own[placeOf(was, i)]!]!), line, was };
}
/**
 * The line through `dots`, on the edges near it. `lineOf(i)`: the way over the skin from dot `i` to the next. A second look from where the line
 * lies then goes no further than a step: it settles on the middle of the edge it found.
 */
export function snapLine(skin: SeamSkin, marks: EdgeMarks, dots: readonly Vec3[], closed: boolean, sizes: SnapSizes, lineOf: (i: number) => readonly Vec3[], { held, others, drawn }: SnapAsked = {}): Snapped {
  // Both sides of something narrow may go to the one edge between them, and the loop would lie on itself: of two such stretches from dot to dot the
  // one drawn across it, or else further away from it, stays as drawn, and all of them where only that helps.
  const stay = new Set<number>(), legs = closed ? dots.length : dots.length - 1, wayOf = (i: number): readonly Vec3[] => (stay.has(i) ? (drawn ?? lineOf)(i) : lineOf(i));
  const fit = () => { const q = sampled(dots, closed, sizes, wayOf, held), free = q.reach.map((v, i) => (stay.has(q.leg[i]!) ? 0 : v)); return { ...q, fit: fitted(skin, marks, q.points, free, closed, sizes) }; };
  let now = fit();
  while (closed && stay.size < legs) {
    const meets = meetsItself(now.fit.points);
    if (!meets.length) break;
    const { ends, points } = now.fit, legAt = (k: number): number => { let i = ends.findIndex((e) => e > k) - 1; if (i < 0) i = ends.length - 1; return now.leg[i]!; };
    const off = (k: number, leg: number): number => Math.min(...(drawn ?? lineOf)(leg).map((q) => apart(q, points[k]!))), before = new Set(stay);
    /** How well a stretch was drawn the way the line runs at this place: 1 along it, 0 across. */
    const runs = (k: number, leg: number): number => { const way = (drawn ?? lineOf)(leg), u = sub(way.at(-1)!, way[0]!), v = sub(points[(k + 1) % points.length]!, points[k]!); return Math.abs(dot(u, v)) / (Math.hypot(...u) * Math.hypot(...v) || 1); };
    for (const [i, j] of meets) {
      const m = legAt(i), n = legAt(j);
      // One of the two stays from now on: whether they still meet is seen in the next round.
      if ((stay.has(m) && !before.has(m)) || (stay.has(n) && !before.has(n)) || (before.has(m) && before.has(n))) continue;
      const across = runs(j, n) - runs(i, m);
      stay.add(before.has(n) || (!before.has(m) && (Math.abs(across) > ACROSS ? across > 0 : off(i, m) >= off(j, n))) ? m : n);
    }
    if (stay.size === before.size) {
      // What still meets was drawn so, a slip of the hand. All as drawn if that helps; else only those stretches lose their edge, not the whole loop.
      const best = now;
      for (let i = 0; i < legs; i++) stay.add(i);
      now = fit();
      if (meetsItself(now.fit.points).length) now = best;
      break;
    }
    now = fit();
  }
  const { line, points: made } = now.fit, at: number[] = [];
  for (let i = 0, k = 0; i < dots.length; i++) {
    at.push(Math.min(k, now.points.length - 1));
    while (k < now.leg.length && now.leg[k] === i) k++;
  }
  const ends = at.map((i) => now.fit.ends[i]!), kept = at.map((i) => placeOf(now.fit.was, i));
  /** The points of the line that belong to these stretches from dot to dot. */
  const between = (first: number, last: number): [number, number] => [ends[Math.max(0, first)]!, ends[last + 1] ?? made.length - 1];
  return {
    points: made, at: ends, onEdge: line.filter((w) => w.edge > 0).length / line.length,
    others: others ? secondEdges(skin, marks, sampled(dots, closed, sizes, others, held), line, kept, closed, sizes).map((o) => ({ points: o.points, from: nearestOf(made, o.points[0]!, ...between(o.legs[0], o.legs[0] + 1)), to: nearestOf(made, o.points.at(-1)!, ...between(o.legs[1] - 1, o.legs[1])) })) : [],
    ragged: others ? raggedOf(made, closed) : [],
  };
}
/** The point of a line from its place `from` to `to` that lies nearest: another stretch of it may run by closer. */
function nearestOf(line: readonly Vec3[], q: Vec3, from: number, to: number): number {
  let best = from;
  for (let i = from; i <= to; i++) if (apart(line[i]!, q) < apart(line[best]!, q)) best = i;
  return best;
}

/** A second edge counts when it is so much of the first one, lies at least so far from it all along, mm, and the way there costs no more than this above. */
const SECOND_SHARE = 0.8, SECOND_APART_MM = 0.7, SECOND_COST = 0.25;
/** It is shown when it goes on for so many places of the line, and no more than so many of them. */
const SECOND_PLACES = 4, MOST_SECONDS = 4;
/** Between two places it may come so much nearer or go so much further, as a share of the step: else it is another edge again. */
const SECOND_TURN = 0.8;
/** Edges as good as the one the line took, seen from where it was drawn (`points`). */
function secondEdges(skin: SeamSkin, marks: EdgeMarks, { points, reach, leg }: { points: readonly Vec3[]; reach: readonly number[]; leg: readonly number[] }, line: readonly Way[], dotAt: readonly number[], closed: boolean, sizes: SnapSizes): { points: Vec3[]; legs: [number, number] }[] {
  // How far from the line, all of it, and at which place: the edge has to run beside this stretch and the same way, not beside where the line comes back along the other side of a narrow shape.
  const n = points.length, m = line.length, off = (q: Vec3): { mm: number; by: number } => {
    let mm = Infinity, by = 0;
    for (let k = 0; k < (closed ? m : m - 1); k++) {
      const a = line[k]!.at, b = line[(k + 1) % m]!.at, d = sub(b, a), l = dot(d, d);
      const far = apart(q, plus(a, l ? Math.max(0, Math.min(1, dot(sub(q, a), d) / l)) : 0, d));
      if (far < mm) [mm, by] = [far, k];
    }
    return { mm, by };
  };
  const byOf = new Map<Way, number>(), found: { way: Way[]; at: number }[] = [], ats = line.map((w) => w.at);
  let run: { ways: Way[]; sum: number[]; back: number[][] } | null = null, chain: Way[][] = [], from = 0;
  const end = (): void => {
    if (run && chain.length >= SECOND_PLACES) {
      let k = run.sum.indexOf(Math.min(...run.sum));
      const way: Way[] = [];
      for (let s = chain.length - 1; s >= 0; s--) { way.push(chain[s]![k]!); if (s) k = run.back[s - 1]![k]!; }
      found.push({ way: way.reverse(), at: from });
    }
    run = null;
    chain = [];
  };
  const beside = (w: Way, near: number): boolean => {
    const { mm, by } = off(w.at), far = Math.abs(by - near);
    byOf.set(w, by);
    return mm >= SECOND_APART_MM && (closed ? Math.min(far, m - far) : far) <= SECOND_PLACES;
  };
  for (let i = 0; i < n; i++) {
    const q = points[i]!, near = nearestOf(ats, q, dotAt[leg[i]!]!, dotAt[leg[i]! + 1] ?? m - 1), own = line[near]!, cost = 1 - own.edge + sizes.awayWeight * Math.min(1, apart(own.at, q) / reach[i]!) ** 2;
    const good = own.edge > 0 ? waysAt(skin, marks, q, reach[i]!, sizes).filter((w) => w.edge >= SECOND_SHARE * own.edge && w.cost <= cost + SECOND_COST && beside(w, near)) : [];
    const step = i ? sub(points[i]!, points[i - 1]!) : null, long = step ? Math.max(sizes.stepMm / 2, Math.hypot(...step)) : 1;
    const sum: number[] = [], back: number[] = [], ways: Way[] = [];
    if (run && step) for (const w of good) {
      let least = Infinity, best = -1;
      run.ways.forEach((v, k) => { const on = byOf.get(w)! - byOf.get(v)!; if (closed ? on < -1 && on > -m / 2 : on < -1) return; const d = sub(sub(w.at, v.at), step), c = Math.hypot(...d) / long; if (c <= SECOND_TURN && run!.sum[k]! + c * c * sizes.turnWeight < least) { least = run!.sum[k]! + c * c * sizes.turnWeight; best = k; } });
      if (best >= 0) { ways.push(w); sum.push(least + w.cost); back.push(best); }
    }
    if (ways.length) { run!.ways = ways; run!.sum = sum; run!.back.push(back); chain.push(ways); continue; }
    end();
    if (!good.length) continue;
    run = { ways: good, sum: good.map((w) => w.cost), back: [] };
    chain = [good];
    from = i;
  }
  end();
  return found.sort((a, b) => b.way.length - a.way.length).slice(0, MOST_SECONDS).map(({ way, at }) => {
    const edge = along(skin, marks, way, false, sizes);
    return { points: centred(skin, marks, finer(edge.points, false).points, false, sizes, false), legs: [leg[at]!, leg[at + way.length - 1]!] };
  });
}

/** A line is compared with itself evened out over so much of it, mm: three turns to either side by turns, each this far from that, mm, and no further apart than this, mm, are ragged. */
const RAGGED_OVER_MM = 4, RAGGED_OFF_MM = 0.25, RAGGED_NEXT_MM = 6;
/** Where a line goes to and fro, by its points. */
export function raggedOf(line: readonly Vec3[], closed: boolean): { from: number; to: number }[] {
  const n = line.length, far = [0], at = (i: number): Vec3 => line[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!;
  for (let i = 1; i < n; i++) far.push(far[i - 1]! + apart(line[i]!, line[i - 1]!));
  const step = far[n - 1]! / Math.max(1, n - 1), half = Math.max(1, Math.round(RAGGED_OVER_MM / 2 / step));
  if (n < 4 * half) return [];
  const off = line.map((q, i): Vec3 => {
    if (!closed && (i < half || i >= n - half)) return [0, 0, 0];
    let sum: Vec3 = [0, 0, 0];
    for (let k = -half; k <= half; k++) sum = plus(sum, 1 / (2 * half + 1), at(i + k));
    // Only how far it lies to the side: the points are not evenly far apart along the line.
    const way = sub(at(i + half), at(i - half)), l = Math.hypot(...way) || 1, d = sub(q, sum);
    return plus(d, -dot(d, way) / l / l, way);
  });
  // The furthest place of each turn to one side.
  const peaks: number[] = [];
  for (let i = 0; i < n; i++) if (Math.hypot(...off[i]!) >= RAGGED_OFF_MM) {
    const last = peaks.at(-1);
    if (last !== undefined && dot(off[last]!, off[i]!) > 0) { if (Math.hypot(...off[i]!) > Math.hypot(...off[last]!)) peaks[peaks.length - 1] = i; } else peaks.push(i);
  }
  const found: { from: number; to: number; turns: number }[] = [];
  peaks.forEach((k, j) => {
    const last = found.at(-1);
    if (last && far[k]! - far[peaks[j - 1]!]! <= RAGGED_NEXT_MM && dot(off[k]!, off[peaks[j - 1]!]!) < 0) { last.to = k; last.turns++; } else found.push({ from: k, to: k, turns: 1 });
  });
  // One bend and the next the other way are the shape of the edge; three turns in a row are not.
  return found.filter((f) => f.turns >= 3).map(({ from, to }) => ({ from, to }));
}

/** Whether a place of the skin lies on an edge. */
export const liesOnEdge = (skin: SeamSkin, marks: EdgeMarks, q: Vec3, sizes: SnapSizes): boolean => edgeAt(skin, marks, onSkin(skin, q).corner, sizes) > 0;

/** One place moved onto the edge near it, if there is one within `mm`: the nearer the better. */
export function snapPlace(skin: SeamSkin, marks: EdgeMarks, q: Vec3, mm: number, sizes: SnapSizes): Vec3 {
  return besides(skin, marks, [q], [mm], false, sizes).reduce((_, w) => w.at, q);
}
