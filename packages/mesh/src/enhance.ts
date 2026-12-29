/**
 * Enhance: finer triangles and a smooth surface for a model that shows its facets.
 *
 * Every triangle becomes four (Loop's rule), as often as it takes. Three things stay as they are:
 * - sharp edges: an edge with a steep angle is a crease, which is smoothed only along itself, and where creases meet is a corner;
 * - faces made by a cut, with their edges: so parts that fitted each other still do;
 * - where the points of the model are: the finer surface is laid through them, not inside them, so a ball keeps its size and small
 *   details keep their height. (Plain smoothing shrinks both.)
 * A triangle's four pieces keep what it was (`source`), and with that its colour.
 *
 * It gives a sound mesh or none. A point moves only in and out of the surface, never sideways over its neighbours, and no further
 * than the thinnest triangle at it allows. What comes out is then looked at: no piece turned over against its triangle, nothing
 * passing through itself that did not before. Where that fails the surface is laid less exactly through the points there, then
 * fewer steps are made, and when nothing helps the model is refused (`unsafe`) rather than handed back folded.
 */
import { roundingOf } from './bodies';
import { crossings } from './crossings';
import type { Local } from './cut';
import { neighboursOf } from './regions';
import { toTriangle, TriTree } from './tree';

export interface EnhanceSizes {
  /** An edge between faces that meet at more than this stays sharp, degrees. */
  creaseDeg: number;
  /** Fine enough: when most edges are flatter than this, degrees. */
  smoothDeg: number;
  /** At most this many times four triangles for one. */
  maxLevels: number;
  /** The most triangles a part may have afterwards. */
  maxTriangles: number;
  /** How often the surface is pulled back to the points of the model. More follows fine noise too. */
  fits: number;
  /** Exactly this many times four triangles for one, whatever the model looks like: what a saved step made before. */
  levels?: number;
}
export interface Enhanced {
  /** Null when it was refused, see `reason`. */
  mesh: Local | null;
  before: number;
  /** With `mesh` null: what it would have made, with the fewest steps it may take. */
  after: number;
  /** How many times four triangles were made for one: fewer than the model asks for when more would not come out sound. */
  levels: number;
  /** How far the surface ends up from a point of the model at most, mm. */
  offMm: number;
  /** Why it was refused. `budget`: more than `maxTriangles`. `unsafe`: the finer surface would fold or pass through itself. */
  reason?: 'budget' | 'unsafe';
}

interface Level {
  points: number;
  indices: Uint32Array;
  source: Int32Array;
  /**
   * Where each point of the finer mesh comes from: points `from[start[i]..start[i + 1]]` of the coarser one. By `weight` it gets
   * its place, and by `lift` how far it then moves along `normal`, the way the surface faces there: in and out, never sideways.
   */
  start: Uint32Array;
  from: Uint32Array;
  weight: Float64Array;
  lift: Float64Array;
  normal: Float64Array;
  /** At each point of the coarser mesh: how wide the thinnest triangle at it is. */
  thin: Float64Array;
  /** For the next level: the sharp edges as pairs of points, and the corners. */
  sharp: Uint32Array;
  corner: Uint8Array;
}

/** A point that shapes the surface moves at most this much of the width of the thinnest triangle it is on, away from the point of the model. */
const REACH = 0.5;
/** And a point of the finer mesh moves at most this much of that width from where it was in the coarser one. */
const MOVE = 0.35;
/** When the finer surface folds somewhere, it is laid less exactly through the points there: by this much, then not at all. */
const LESS = [0.5, 0];
const MOST_CROSSINGS = 100000;

/** `known`: its creases, when they were found already. `stay`: triangles that stay exactly as they are, with their edges, as those made by a cut do. */
export function enhance(whole: Local, sizes: EnhanceSizes, { known: found, stay }: { known?: Creases; stay?: Uint8Array | null } = {}): Enhanced {
  const mesh = stay ? { ...whole, source: whole.source.map((s, t) => (stay[t] ? -1 : s)) } : whole;
  const before = mesh.source.length, n = mesh.positions.length / 3, x = mesh.indices;
  const asked = sizes.levels === undefined ? 0 : Math.max(1, Math.round(sizes.levels));
  const refused = (reason: 'budget' | 'unsafe', levels: number): Enhanced => ({ mesh: null, before, after: before * 4 ** levels, levels: 0, offMm: 0, reason });
  // Refused at once when even one step is too many: the creases of a large part take a while to find.
  if (before * 4 ** (asked || 1) > sizes.maxTriangles) return refused('budget', asked || 1);
  const first = found ?? creases(whole, sizes.creaseDeg);
  let levels = asked;
  if (!levels) {
    levels = Math.min(Math.max(1, Math.ceil(Math.log2(Math.max(first.usualDeg, 1e-9) / sizes.smoothDeg))), sizes.maxLevels);
    while (levels > 0 && before * 4 ** levels > sizes.maxTriangles) levels--;
    if (!levels) return refused('budget', 1);
  }

  // Each step is made on the model as it is, not yet laid through its points: so the steps do not depend on how well it is fitted.
  const model: Float64Array = Float64Array.from(mesh.positions), steps: Level[] = [];
  for (let l = 0, p = model; l < levels; l++) {
    const last = steps.at(-1), s = refine(last ? last.points : n, last ? last.indices : x, last ? last.source : mesh.source, last ? last.sharp : first.sharp, last ? last.corner : first.corner, p);
    steps.push(s);
    if (l + 1 < levels) p = apply(s, p);
  }
  const reach = steps[0]!.thin.map((w) => REACH * w);
  // Where the model passes through itself already, the finer one may too. Looked for only when it is needed.
  const tiny = 4 * roundingOf(mesh.positions);
  let known: Uint8Array | null | undefined;
  const already = (): Uint8Array | null => (known !== undefined ? known : (known = crossed(mesh, tiny)));

  // Fewer steps when the most do not come out sound, unless a number of steps was asked for.
  for (let l = levels; l > 0; l = asked ? 0 : l - 1) {
    const use = steps.slice(0, l), end = use.at(-1)!, gain = new Float64Array(n).fill(1);
    for (let round = 0; round <= LESS.length; round++) {
      // The surface through the points of the model: move the points that shape it until it passes where they were.
      const shape = model.slice(), layers = (most?: number): Float64Array[] => use.reduce<Float64Array[]>((q, s, i) => [...q, apply(s, q.at(-1)!, i + 1 < l ? undefined : most)], [shape]);
      for (let i = 0; i < sizes.fits; i++) {
        const now = layers(n).at(-1)!;
        for (let v = 0; v < n; v++) {
          const dx = shape[3 * v]! - now[3 * v]!, dy = shape[3 * v + 1]! - now[3 * v + 1]!, dz = shape[3 * v + 2]! - now[3 * v + 2]!;
          const far = Math.hypot(dx, dy, dz), f = gain[v]! * (far > reach[v]! ? reach[v]! / far : 1);
          shape[3 * v] = model[3 * v]! + f * dx;
          shape[3 * v + 1] = model[3 * v + 1]! + f * dy;
          shape[3 * v + 2] = model[3 * v + 2]! + f * dz;
        }
      }
      const all = layers(), fine = Float32Array.from(all.at(-1)!), bad = folds(mesh, model, use, all, fine, tiny, already);
      if (!bad) {
        let off = 0;
        for (let i = 0; i < n; i++) off = Math.max(off, Math.hypot(fine[3 * i]! - model[3 * i]!, fine[3 * i + 1]! - model[3 * i + 1]!, fine[3 * i + 2]! - model[3 * i + 2]!));
        return { mesh: { positions: fine, indices: end.indices, source: stay ? end.source.map((_, t) => whole.source[t >> (2 * l)]!) : end.source }, before, after: end.source.length, levels: l, offMm: off };
      }
      if (round === LESS.length) break;
      for (let t = 0; t < before; t++) if (bad[t]) for (let k = 0; k < 3; k++) gain[x[3 * t + k]!] = Math.min(gain[x[3 * t + k]!]!, LESS[round]!);
    }
  }
  return refused('unsafe', asked || 1);
}

/** The triangles of the model at which the finer mesh is not sound, or null when it is sound everywhere. */
function folds(mesh: Local, model: Float64Array, steps: Level[], layers: Float64Array[], fine: Float32Array, tiny: number, already: () => Uint8Array | null): Uint8Array | null {
  const x = mesh.indices, bad = new Uint8Array(x.length / 3), m = [0, 0, 0, 0];
  let any = false;
  /** A triangle's normal, as long as twice its area, into `m`; with it the square of its longest edge. */
  const face = (p: Float64Array, a: number, b: number, c: number): void => {
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    m[0] = uy * vz - uz * vy;
    m[1] = uz * vx - ux * vz;
    m[2] = ux * vy - uy * vx;
    m[3] = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2);
  };
  // Turned over: a piece of a triangle that faces the other way than the triangle did, at first the triangle of the model itself.
  // Slivers thinner than rounding face any way.
  steps.forEach((s, l) => {
    const up = l ? steps[l - 1]!.indices : x, down = s.indices, p = l ? layers[l]! : model, q = layers[l + 1]!;
    for (let t = 0; t < up.length / 3; t++) {
      face(p, 3 * up[3 * t]!, 3 * up[3 * t + 1]!, 3 * up[3 * t + 2]!);
      const nx = m[0]!, ny = m[1]!, nz = m[2]!;
      for (let c = 12 * t; c < 12 * t + 12; c += 3) {
        face(q, 3 * down[c]!, 3 * down[c + 1]!, 3 * down[c + 2]!);
        if (m[0]! * nx + m[1]! * ny + m[2]! * nz >= 0 || m[0]! ** 2 + m[1]! ** 2 + m[2]! ** 2 <= tiny * tiny * m[3]!) continue;
        bad[t >> (2 * l)] = 1;
        any = true;
      }
    }
  });
  const end = steps.at(-1)!.indices, met = meeting(x, steps, fine), some = new Uint32Array(3 * met.length);
  met.forEach((t, i) => some.set(end.subarray(3 * t, 3 * t + 3), 3 * i));
  const cross = met.length ? crossings(fine, some, undefined, MOST_CROSSINGS).filter((c) => c.depthMm > tiny) : [], was = cross.length ? already() : null;
  for (const c of cross) {
    const a = met[c.a]! >> (2 * steps.length), b = met[c.b]! >> (2 * steps.length);
    if (was?.[a] && was[b]) continue;
    bad[a] = bad[b] = 1;
    any = true;
  }
  return any ? bad : null;
}

/** Six times the signed volume of the tetrahedron a, b, c, d, from offsets into `p`: as `crossings` counts it. */
function orient(p: Float32Array, a: number, b: number, c: number, d: number): number {
  const dx = p[d]!, dy = p[d + 1]!, dz = p[d + 2]!;
  const ax = p[a]! - dx, ay = p[a + 1]! - dy, az = p[a + 2]! - dz;
  const bx = p[b]! - dx, by = p[b + 1]! - dy, bz = p[b + 2]! - dz;
  const cx = p[c]! - dx, cy = p[c + 1]! - dy, cz = p[c + 2]! - dz;
  return ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
}
/** Whether the edge p q goes through the triangle a b c. */
function pierces(pos: Float32Array, p: number, q: number, a: number, b: number, c: number): boolean {
  if (p === a || p === b || p === c || q === a || q === b || q === c) return false;
  const s = orient(pos, a, b, c, p), t = orient(pos, a, b, c, q);
  if (!((s > 0 && t < 0) || (s < 0 && t > 0))) return false;
  const x = orient(pos, p, q, a, b), y = orient(pos, p, q, b, c), z = orient(pos, p, q, c, a);
  return (x > 0 && y > 0 && z > 0) || (x < 0 && y < 0 && z < 0);
}

/**
 * The triangles of the finest mesh of which one goes through another. Which goes through which and how
 * deep is then for `crossings` to say; this only finds them faster than looking at all of a large mesh would, by what is known
 * here: the pieces of a triangle lie near it, so two can only meet where the triangles they come from are near each other.
 */
function meeting(x: Uint32Array, steps: Level[], fine: Float32Array): Uint32Array {
  const L = steps.length, list = [x, ...steps.map((s) => s.indices)], boxes = list.map((x) => new Float32Array(2 * x.length));
  // Around each triangle of each mesh, a box with all its pieces in the finest.
  const end = list[L]!, low = boxes[L]!;
  for (let t = 0; t < end.length / 3; t++) for (let k = 0; k < 3; k++) {
    const a = fine[3 * end[3 * t]! + k]!, b = fine[3 * end[3 * t + 1]! + k]!, c = fine[3 * end[3 * t + 2]! + k]!;
    low[6 * t + k] = Math.min(a, b, c);
    low[6 * t + 3 + k] = Math.max(a, b, c);
  }
  for (let l = L - 1; l >= 0; l--) {
    const b = boxes[l]!, c = boxes[l + 1]!;
    for (let t = 0; t < b.length / 6; t++) for (let k = 0; k < 3; k++) {
      b[6 * t + k] = Math.min(c[24 * t + k]!, c[24 * t + 6 + k]!, c[24 * t + 12 + k]!, c[24 * t + 18 + k]!);
      b[6 * t + 3 + k] = Math.max(c[24 * t + 3 + k]!, c[24 * t + 9 + k]!, c[24 * t + 15 + k]!, c[24 * t + 21 + k]!);
    }
  }
  const apart = (p: Float32Array, a: number, q: Float32Array, b: number): boolean => p[a]! > q[b + 3]! || q[b]! > p[a + 3]! || p[a + 1]! > q[b + 4]! || q[b + 1]! > p[a + 4]! || p[a + 2]! > q[b + 5]! || q[b + 2]! > p[a + 5]!;
  const marked = new Uint8Array(end.length / 3);
  const meet = (s: number, t: number): boolean => {
    const a = 3 * end[3 * s]!, b = 3 * end[3 * s + 1]!, c = 3 * end[3 * s + 2]!, d = 3 * end[3 * t]!, e = 3 * end[3 * t + 1]!, f = 3 * end[3 * t + 2]!;
    if (Number(a === d || a === e || a === f) + Number(b === d || b === e || b === f) + Number(c === d || c === e || c === f) > 1) return false;
    // Mostly one lies all on one side of the other: then they cannot.
    const u = orient(fine, a, b, c, d), v = orient(fine, a, b, c, e), w = orient(fine, a, b, c, f);
    if (!((u > 0 || v > 0 || w > 0) && (u < 0 || v < 0 || w < 0))) return false;
    const g = orient(fine, d, e, f, a), h = orient(fine, d, e, f, b), i = orient(fine, d, e, f, c);
    if (!((g > 0 || h > 0 || i > 0) && (g < 0 || h < 0 || i < 0))) return false;
    return pierces(fine, a, b, d, e, f) || pierces(fine, b, c, d, e, f) || pierces(fine, c, a, d, e, f) || pierces(fine, d, e, a, b, c) || pierces(fine, e, f, a, b, c) || pierces(fine, f, d, a, b, c);
  };
  // From two triangles of the model whose boxes touch, down to their pieces whose boxes touch.
  const stack = new Int32Array(3 * (16 * L + 2)), top0 = boxes[0]!;
  const down = (s: number, t: number): void => {
    let top = 0;
    stack[top++] = s;
    stack[top++] = t;
    stack[top++] = 0;
    while (top) {
      const l = stack[--top]!, b = stack[--top]!, a = stack[--top]!;
      if (l === L) {
        if (a !== b && meet(a, b)) marked[a] = marked[b] = 1;
        continue;
      }
      const box = boxes[l + 1]!;
      for (let i = 4 * a; i < 4 * a + 4; i++) for (let j = a === b ? i : 4 * b; j < 4 * b + 4; j++) {
        if (i !== j && apart(box, 6 * i, box, 6 * j)) continue;
        stack[top++] = i;
        stack[top++] = j;
        stack[top++] = l + 1;
      }
    }
  };
  // A tree of those boxes: each as a triangle from its low corner to its high one, which has just that box.
  const T = top0.length / 6, tree = new TriTree(top0, Uint32Array.from({ length: 3 * T }, (_, i) => 2 * Math.floor(i / 3) + (i % 3 === 1 ? 1 : 0)));
  for (let t = 0; t < T; t++) tree.query(top0[6 * t]!, top0[6 * t + 1]!, top0[6 * t + 2]!, top0[6 * t + 3]!, top0[6 * t + 4]!, top0[6 * t + 5]!, (u) => {
    if (u >= t && (u === t || !apart(top0, 6 * t, top0, 6 * u))) down(t, u);
  });
  const met: number[] = [];
  for (let t = 0; t < marked.length; t++) if (marked[t]) met.push(t);
  return Uint32Array.from(met);
}

/** The triangles of a model at or next to a place where it passes through itself; null when there is no such place. */
function crossed({ positions, indices: x }: Local, tiny: number): Uint8Array | null {
  const cross = crossings(positions, x, undefined, MOST_CROSSINGS).filter((c) => c.depthMm > tiny);
  if (!cross.length) return null;
  const point = new Uint8Array(positions.length / 3), out = new Uint8Array(x.length / 3);
  for (const c of cross) for (const t of [c.a, c.b]) for (let k = 0; k < 3; k++) point[x[3 * t + k]!] = 1;
  for (let t = 0; t < out.length; t++) out[t] = point[x[3 * t]!]! | point[x[3 * t + 1]!]! | point[x[3 * t + 2]!]!;
  return out;
}

const keyOf = (a: number, b: number, n: number): number => (a < b ? a * n + b : b * n + a);

/**
 * How far the finer surface of `enhance` lies from the model at most, mm: each piece from the triangle it was made of. A piece is flat, so none
 * of it lies further from that triangle than its corners do.
 */
export function roundedMm({ positions: p, indices: x }: Local, { positions: q, indices: y }: Local): number {
  const pieces = y.length / x.length;
  let most = 0;
  for (let i = 0; i < y.length; i++) {
    const t = 3 * Math.floor(i / 3 / pieces), v = 3 * y[i]!;
    most = Math.max(most, toTriangle(p, 3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!, q[v]!, q[v + 1]!, q[v + 2]!));
  }
  return Math.sqrt(most);
}

/** Triangles nearer to one plane than this lie in one face, degrees; its outline turns where it turns by more than the other. */
const ONE_FACE_DEG = 0.1, TURNS_DEG = 5;
/**
 * The triangles of flat faces that are flat on purpose: faces with `corners` corners or more. What stands for a round surface is made of
 * triangles and of faces with four corners, however these are divided. Null when there is none.
 */
export function flatFaces({ positions: p, indices: x }: Local, corners: number): Uint8Array | null {
  const T = x.length / 3, near = neighboursOf(x, p.length / 3), normal = new Float64Array(3 * T), face = new Int32Array(T).fill(-1), out = new Uint8Array(T), one = Math.cos((ONE_FACE_DEG * Math.PI) / 180), straight = Math.cos((TURNS_DEG * Math.PI) / 180);
  for (let t = 0; t < T; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx, l = Math.hypot(mx, my, mz) || 1;
    normal.set([mx / l, my / l, mz / l], 3 * t);
  }
  let any = false;
  for (let s = 0; s < T; s++) {
    if (face[s]! >= 0) continue;
    const all = [s], ways = new Map<number, number[]>();
    face[s] = s;
    for (let i = 0; i < all.length; i++) for (let k = 0; k < 3; k++) {
      const t = all[i]!, o = near[3 * t + k]!;
      if (o >= 0 && face[o] === s) continue;
      if (o >= 0 && face[o]! < 0 && normal[3 * s]! * normal[3 * o]! + normal[3 * s + 1]! * normal[3 * o + 1]! + normal[3 * s + 2]! * normal[3 * o + 2]! >= one) { face[o] = s; all.push(o); continue; }
      // A side of the outline: which way it leaves its first point and comes to its second.
      for (const v of [x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!]) { const l = ways.get(v); if (l) l.push(3 * t + k); else ways.set(v, [3 * t + k]); }
    }
    if (all.length < corners - 2) continue;
    const way = (h: number): number[] => { const a = 3 * x[h]!, b = 3 * x[h % 3 === 2 ? h - 2 : h + 1]!, d = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], l = Math.hypot(...d) || 1; return d.map((v) => v / l); };
    let turns = 0;
    for (const sides of ways.values()) {
      if (sides.length !== 2) { turns++; continue; }
      const [a, b] = [way(sides[0]!), way(sides[1]!)];
      if (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! < straight) turns++;
    }
    if (turns < corners) continue;
    for (const t of all) out[t] = 1;
    any = true;
  }
  return any ? out : null;
}

/** The angle that nine in ten edges of a model are flatter than, its sharp ones aside, degrees: over `smoothDeg` its facets show. */
export const facetDeg = (mesh: Local, creaseDeg: number): number => creases(mesh, creaseDeg).usualDeg;

export interface Creases { sharp: Uint32Array; corner: Uint8Array; usualDeg: number }
/** The sharp edges and corners of a model as it comes, and the angle that nine in ten of its other edges are flatter than. */
export function creases({ positions: p, indices: x, source }: Local, creaseDeg: number): Creases {
  const n = p.length / 3, T = source.length, normal = new Float64Array(3 * T);
  for (let t = 0; t < T; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx, l = Math.hypot(mx, my, mz);
    if (!(l > 0)) continue;
    normal[3 * t] = mx / l;
    normal[3 * t + 1] = my / l;
    normal[3 * t + 2] = mz / l;
  }
  // Each edge with the first triangle on it; with the second, the angle between the two.
  const seen = new Map<number, number>(), steep = Math.cos((creaseDeg * Math.PI) / 180), sharp: number[] = [], angles: number[] = [];
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, key = keyOf(a, b, n), o = seen.get(key);
    if (o === undefined) { seen.set(key, t); continue; }
    const dot = normal[3 * t]! * normal[3 * o]! + normal[3 * t + 1]! * normal[3 * o + 1]! + normal[3 * t + 2]! * normal[3 * o + 2]!;
    const flat = !(normal[3 * t] || normal[3 * t + 1] || normal[3 * t + 2]) || !(normal[3 * o] || normal[3 * o + 1] || normal[3 * o + 2]);
    if (!flat && dot < steep) sharp.push(a, b);
    else if (!flat && source[t]! >= 0 && source[o]! >= 0) angles.push((Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI);
  }
  // Where exactly two sharp edges meet at a point, and they turn there as steeply, it is a corner too.
  const count = new Uint8Array(n), one = new Int32Array(n).fill(-1), other = new Int32Array(n).fill(-1), corner = new Uint8Array(n);
  for (let i = 0; i < sharp.length; i += 2) for (const [a, b] of [[sharp[i]!, sharp[i + 1]!], [sharp[i + 1]!, sharp[i]!]] as const) {
    if (count[a]! < 255) count[a]!++;
    if (one[a]! < 0) one[a] = b;
    else other[a] = b;
  }
  for (let i = 0; i < n; i++) {
    if (count[i] !== 2) continue;
    const a = [0, 1, 2].map((k) => p[3 * i + k]! - p[3 * one[i]! + k]!), b = [0, 1, 2].map((k) => p[3 * other[i]! + k]! - p[3 * i + k]!), l = Math.hypot(...a) * Math.hypot(...b);
    if (!l || (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) / l < steep) corner[i] = 1;
  }
  angles.sort((a, b) => a - b);
  return { sharp: Uint32Array.from(sharp), corner, usualDeg: angles.length ? angles[Math.floor(0.9 * (angles.length - 1))]! : 0 };
}

/**
 * Four triangles for each one. `sharp`: edges to keep, as pairs of points. `corner`: points that stay where they are. `p`: where
 * the points are now, which decides the weights.
 *
 * Loop's rule moves a point towards the middle of the points around it. Where those lie unevenly, long triangles next to short
 * ones, that pushes it sideways over its neighbours and the surface folds. So a new point starts where it would on the flat
 * triangles (a corner where it is, the point of an edge in the middle) and takes from Loop's rule only the part in and out of
 * the surface. A point on a sharp edge is weighed by how far its two neighbours are, so on a straight edge it does not move.
 */
function refine(n: number, x: Uint32Array, source: Int32Array, sharp: Uint32Array, corner: Uint8Array, p: Float64Array): Level {
  const T = source.length, id = new Map<number, number>(), of = new Uint32Array(3 * T);
  const ends: number[] = [], across: number[] = [], faces: number[] = [], on: number[] = [];
  // How each triangle faces, and each point by the triangles around it (the larger, the more).
  const flat = new Float64Array(3 * T), size = new Float64Array(T), wide = new Float64Array(T), round = new Float64Array(3 * n), thin = new Float64Array(n).fill(Infinity);
  for (let t = 0; t < T; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx, l = Math.hypot(mx, my, mz);
    const w = l > 0 ? l / Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2)) : 0;
    size[t] = l;
    wide[t] = w;
    for (let k = 0; k < 3; k++) {
      const i = 3 * x[3 * t + k]!;
      if (w < thin[i / 3]!) thin[i / 3] = w;
      round[i]! += mx;
      round[i + 1]! += my;
      round[i + 2]! += mz;
    }
    if (!(l > 0)) continue;
    flat[3 * t] = mx / l;
    flat[3 * t + 1] = my / l;
    flat[3 * t + 2] = mz / l;
  }
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, c = x[3 * t + ((k + 2) % 3)]!, key = keyOf(a, b, n);
    let e = id.get(key);
    if (e === undefined) {
      e = faces.length;
      id.set(key, e);
      ends.push(a, b);
      across.push(c, c);
      on.push(t, t);
      faces.push(0);
    } else {
      across[2 * e + 1] = c;
      on[2 * e + 1] = t;
    }
    faces[e]!++;
    of[3 * t + k] = e;
  }
  const E = faces.length, kept = new Uint8Array(E), still = Uint8Array.from({ length: n }, (_, i) => corner[i] ?? 0);
  for (let i = 0; i < sharp.length; i += 2) {
    const e = id.get(keyOf(sharp[i]!, sharp[i + 1]!, n));
    if (e !== undefined) kept[e] = 1;
  }
  for (let e = 0; e < E; e++) if (faces[e] !== 2) kept[e] = 1; // an open edge, or one that more than two faces share
  // A face made by a cut stays exactly as it is: its edges and its points.
  for (let t = 0; t < T; t++) if (source[t]! < 0) for (let k = 0; k < 3; k++) {
    kept[of[3 * t + k]!] = 1;
    still[x[3 * t + k]!] = 1;
  }
  // Around each point: how many edges, how many of them kept, and the two kept ones.
  const around = new Uint32Array(n), keptAt = new Uint8Array(n), one = new Int32Array(n).fill(-1), other = new Int32Array(n).fill(-1);
  for (let e = 0; e < E; e++) for (const [a, b] of [[ends[2 * e]!, ends[2 * e + 1]!], [ends[2 * e + 1]!, ends[2 * e]!]] as const) {
    around[a]!++;
    if (!kept[e]) continue;
    if (keptAt[a]! < 255) keptAt[a]!++;
    if (one[a]! < 0) one[a] = b;
    else other[a] = b;
  }
  const fixed = (i: number): boolean => still[i] === 1 || keptAt[i]! > 2, along = (i: number): boolean => !fixed(i) && keptAt[i] === 2;
  const start = new Uint32Array(n + E + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i]! + (fixed(i) ? 1 : along(i) ? 3 : 1 + around[i]!);
  for (let e = 0; e < E; e++) start[n + e + 1] = start[n + e]! + (kept[e] ? 2 : 4);
  const from = new Uint32Array(start[n + E]!), weight = new Float64Array(start[n + E]!), lift = new Float64Array(start[n + E]!), normal = new Float64Array(3 * (n + E)), at = start.slice(0, n);
  const put = (row: number, i: number, w: number, up = 0): void => {
    from[row] = i;
    weight[row] = w;
    lift[row] = up;
  };
  const face = (i: number, mx: number, my: number, mz: number): void => {
    const l = Math.hypot(mx, my, mz);
    if (!(l > 0)) return;
    normal[3 * i] = mx / l;
    normal[3 * i + 1] = my / l;
    normal[3 * i + 2] = mz / l;
  };
  const far = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
  // Around each point: the sum of the points at the other ends of its edges.
  const share = new Float64Array(n), sum = new Float64Array(3 * n);
  for (let e = 0; e < E; e++) for (let k = 0; k < 3; k++) {
    sum[3 * ends[2 * e]! + k]! += p[3 * ends[2 * e + 1]! + k]!;
    sum[3 * ends[2 * e + 1]! + k]! += p[3 * ends[2 * e]! + k]!;
  }
  /** How much of its way a point may go: all of it, unless that is far for the thinnest triangle it is on, which it would turn over. */
  const part = (width: number, way: number): number => (way > MOVE * width ? (MOVE * width) / way : 1);
  for (let i = 0; i < n; i++) {
    if (fixed(i)) put(at[i]!++, i, 1);
    else if (along(i)) {
      const a = far(i, one[i]!), b = far(i, other[i]!), w = a + b > 0 ? (0.25 * b) / (a + b) : 0.125;
      // Between a long piece of the edge and a short one it is smoothed less: or the long one would bow to round the short one's bend.
      const even = a + b > 0 ? (2 * Math.min(a, b)) / (a + b) : 1;
      const s = even * part(thin[i]!, even * Math.hypot(...[0, 1, 2].map((k) => w * p[3 * one[i]! + k]! + (0.25 - w) * p[3 * other[i]! + k]! - 0.25 * p[3 * i + k]!)));
      put(at[i]!++, i, 1 - 0.25 * s);
      put(at[i]!++, one[i]!, w * s);
      put(at[i]!++, other[i]!, (0.25 - w) * s);
    } else {
      const k = around[i]!, b = (0.625 - (0.375 + 0.25 * Math.cos((2 * Math.PI) / k)) ** 2) / k;
      face(i, round[3 * i]!, round[3 * i + 1]!, round[3 * i + 2]!);
      let up = 0;
      for (let c = 3 * i; c < 3 * i + 3; c++) up += b * normal[c]! * (sum[c]! - k * p[c]!);
      share[i] = b * part(thin[i]!, Math.abs(up));
      put(at[i]!++, i, 1, -k * share[i]!);
    }
  }
  for (let e = 0; e < E; e++) {
    const a = ends[2 * e]!, b = ends[2 * e + 1]!, row = start[n + e]!;
    if (share[a]) put(at[a]!++, b, 0, share[a]!);
    if (share[b]) put(at[b]!++, a, 0, share[b]!);
    put(row, a, 0.5);
    put(row + 1, b, 0.5);
    if (kept[e]) continue;
    // The two points across the edge count by how near it they are: so a far one, on a face that leans only a little, does not
    // lift the edge as if the face were bent all the way.
    const s = on[2 * e]!, t = on[2 * e + 1]!, c = across[2 * e]!, d = across[2 * e + 1]!, both = size[s]! + size[t]!, w = both > 0 ? (0.25 * size[t]!) / both : 0.125;
    face(n + e, flat[3 * s]! + flat[3 * t]!, flat[3 * s + 1]! + flat[3 * t + 1]!, flat[3 * s + 2]! + flat[3 * t + 2]!);
    let up = 0;
    for (let k = 0; k < 3; k++) up += normal[3 * (n + e) + k]! * (w * p[3 * c + k]! + (0.25 - w) * p[3 * d + k]! - 0.125 * (p[3 * a + k]! + p[3 * b + k]!));
    const some = part(Math.min(wide[s]!, wide[t]!), Math.abs(up));
    lift[row] = lift[row + 1] = -0.125 * some;
    put(row + 2, c, 0, w * some);
    put(row + 3, d, 0, (0.25 - w) * some);
  }
  const indices = new Uint32Array(12 * T), parts = new Int32Array(4 * T);
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], [ab, bc, ca] = [n + of[3 * t]!, n + of[3 * t + 1]!, n + of[3 * t + 2]!];
    indices.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], 12 * t);
    parts.fill(source[t]!, 4 * t, 4 * t + 4);
  }
  const next: number[] = [];
  for (let e = 0; e < E; e++) if (kept[e]) next.push(ends[2 * e]!, n + e, n + e, ends[2 * e + 1]!);
  const corners = new Uint8Array(n + E);
  for (let i = 0; i < n; i++) corners[i] = Number(still[i] === 1 || keptAt[i]! > 2);
  return { points: n + E, indices, source: parts, start, from, weight, lift, normal, thin, sharp: Uint32Array.from(next), corner: corners };
}

/** Where the points of the finer mesh are, from those of the coarser one. `most`: only the first so many. */
function apply({ points, start, from, weight, lift, normal }: Level, p: Float64Array, most = points): Float64Array {
  const q = new Float64Array(3 * most);
  for (let i = 0; i < most; i++) {
    const nx = normal[3 * i]!, ny = normal[3 * i + 1]!, nz = normal[3 * i + 2]!;
    let x = 0, y = 0, z = 0, up = 0;
    for (let r = start[i]!; r < start[i + 1]!; r++) {
      const w = weight[r]!, u = lift[r]!, o = 3 * from[r]!;
      x += w * p[o]!;
      y += w * p[o + 1]!;
      z += w * p[o + 2]!;
      up += u * (nx * p[o]! + ny * p[o + 1]! + nz * p[o + 2]!);
    }
    q[3 * i] = x + up * nx;
    q[3 * i + 1] = y + up * ny;
    q[3 * i + 2] = z + up * nz;
  }
  return q;
}
