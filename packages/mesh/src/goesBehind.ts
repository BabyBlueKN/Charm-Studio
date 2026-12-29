/**
 * A line round a part where something that is grown together with it stands in the way: an arm before a skirt, a braid before a dress. There is
 * no skin of the part under the front thing, so a line on the skin climbs over it or goes round its end. `bendAcross` tells how the skin of the part would go
 * on behind it between two dots, and `climbsOver` what stands out over that. `sideBehind` gives the skin that comes off when the line goes
 * behind: one side of it, with the front thing whole on the side it is joined to most. The cut along the whole edge of that skin then runs
 * behind the front thing by itself.
 */
import { insideLine, type LineBy, type LineSizes } from './planFix';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface OverSizes {
  /** So far over the bend of the skin something stands out, mm, and as a share of the stretch between the dots. */
  riseMm: number; riseShare: number;
  /** It stands out in a steep step, by this share of all it stands out: so much on one side, or so much on both. The folds of a skirt rise slowly. */
  stepShare: { one: number; both: number };
  /** At least this share of what is covered has to be joined to the part, with no air before it: curls that hang before a skirt can be looked behind. */
  joinedShare: number;
  /** How close it is looked for, mm. */
  stepMm: number;
  /** Pieces of skin smaller than this share of a side go with what is round them. */
  crumbShare: number;
  /** Skin of the part this near to its bend, as a share of the stretch, is told apart by the bend: the folds of a skirt lie deep. */
  reachShare: number;
}
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], long = (a: Vec3): number => Math.hypot(...a);

/** From one end of a stretch to the other in the bend that the skin has there, by which way it faces at both ends (`from`, `to`): `count` points. On a round body it is its arc. */
export function bendAcross(a: Vec3, b: Vec3, from: Vec3, to: Vec3, count: number): Vec3[] {
  const across = sub(b, a), l = long(across);
  const leave = (n: Vec3): Vec3 => {
    const u = long(n) || 1, up = dot(across, n) / u, t = across.map((v, k) => v - (up * n[k]!) / u) as Vec3, m = long(t);
    // Faces along the stretch itself: straight on.
    if (m < 0.2 * l) return across;
    return t.map((v) => (v / m) * l * (2 / (1 + m / Math.max(l, 1e-9)))) as Vec3;
  };
  const s = leave(from), e = leave(to), n = Math.max(2, count);
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1), t2 = t * t, t3 = t2 * t;
    return a.map((v, k) => (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * s[k]! + (3 * t2 - 2 * t3) * b[k]! + (t3 - t2) * e[k]!) as Vec3;
  });
}
export interface Over {
  /** The stretch as it is shown: on the skin of the part, and in its bend where something stands before it. */
  shown: Vec3[];
  /** The same on the outside of the model, over what stands before it. */
  skin: Vec3[];
  /** The way out at each point. */
  out: Vec3[];
  /** The first and the last point that is covered. */
  from: number; to: number;
  /** The covered points that surely lie on what stands before it, the one that stands out most first. */
  on: number[];
  /** Where it stands out most: the point, by how much, and which triangle of the model that is. */
  top: number; riseMm: number; triangle: number;
}
/** So far inside the bend the way out is looked for: skin a little inside of it is found too. */
const INSIDE_MM = 1;
/**
 * What stands out over the bend of the skin between two dots, looked for `stepMm` by `stepMm`; null where nothing does. Not told by the line
 * over the skin: that goes round the end of a short arm, over the elbow of another, or not at all.
 */
export function climbsOver(tree: TriTree, a: Vec3, b: Vec3, from: Vec3, to: Vec3, { riseMm, riseShare, stepShare, joinedShare, stepMm }: OverSizes): Over | null {
  const l = long(sub(b, a)), count = Math.max(5, Math.ceil(l / stepMm) + 1), bend = bendAcross(a, b, from, to, count), high: number[] = [], hit: number[] = [], skin: Vec3[] = [], out: Vec3[] = [], solid: boolean[] = [];
  bend.forEach((q, i) => {
    const t = i / (count - 1), n = from.map((v, k) => (1 - t) * (v / (long(from) || 1)) + t * (to[k]! / (long(to) || 1))) as Vec3, m = long(n);
    let far = Infinity, at = -1, into = Infinity;
    if (m > 0.05) tree.ray(q.map((v, k) => v - (INSIDE_MM * n[k]!) / m), n.map((v) => v / m), (triangle, d, side) => { if (side > 0 && d < far) { far = d; at = triangle; } else if (side < 0) into = Math.min(into, d); });
    solid.push(far < into);
    const h = at < 0 ? 0 : far - INSIDE_MM;
    high.push(h);
    hit.push(at);
    out.push(n);
    skin.push(q.map((v, k) => v + (h * n[k]!) / (m || 1)) as Vec3);
  });
  const top = high.reduce((x, h, i) => (h > high[x]! ? i : x), 0), rise = high[top]!;
  if (rise < Math.max(riseMm, riseShare * l)) return null;
  // Its two sides: the first steep step up and the last one down, so that an arm with a hollow in it is one arm.
  const step = (i: number): number => high[i]! - high[i - 1]!, steep = (i: number): boolean => Math.abs(step(i)) >= Math.max(riseMm / 2, 0.25 * rise);
  let first = -1, last = -1;
  for (let i = 1; i < count; i++) {
    if (i <= top && first < 0 && steep(i) && step(i) > 0) first = i;
    if (i > top && steep(i) && step(i) < 0) last = i - 1;
  }
  // Where it has no step on a side, a dot in the corner beside it, it begins where the skin of the part ends.
  if (first < 0) first = Math.max(0, high.findIndex((h) => h > riseMm / 2));
  if (last < 0) last = Math.max(top, high.reduce((x, h, i) => (h > riseMm / 2 ? i : x), 0));
  let up = 0, down = 0;
  for (let i = Math.max(1, first); i <= Math.min(count - 1, last + 1); i++) if (i <= top) up = Math.max(up, step(i)); else down = Math.max(down, -step(i));
  if (Math.max(up, down) < stepShare.one * rise && Math.min(up, down) < stepShare.both * rise) return null;
  if (solid.slice(first, last + 1).filter(Boolean).length < joinedShare * (last - first + 1)) return null;
  skin[0] = a;
  skin[count - 1] = b;
  return { shown: bend.map((q, i) => (i >= first && i <= last ? q : skin[i]!)), skin, out, from: first, to: last, top, riseMm: rise, triangle: hit[top]!, on: high.flatMap((h, i) => (i >= first && i <= last && h > Math.max(riseMm, rise / 4) ? [i] : [])).sort((i, j) => high[j]! - high[i]!) };
}

/** The pieces of skin with a 1 (or 0) in `on`: which each triangle belongs to, and how large each is. */
function patches(near: Int32Array, on: Uint8Array, v: number, areas: Float64Array): { of: Int32Array; mm2: number[] } {
  const of = new Int32Array(on.length).fill(-1), mm2: number[] = [];
  for (let s = 0; s < on.length; s++) {
    if (on[s] !== v || of[s] !== -1) continue;
    const id = mm2.push(0) - 1, todo = [s];
    of[s] = id;
    while (todo.length) {
      const t = todo.pop()!;
      mm2[id]! += areas[t]!;
      for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && on[o] === v && of[o] === -1) { of[o] = id; todo.push(o); } }
    }
  }
  return { of, mm2 };
}
/**
 * The skin that comes off along a closed line that goes behind `front`: all of the front thing goes with the side it is joined to by the longer
 * edge. `line`: on the skin of the part, and `by` it in its bend where it is covered. The skin is parted without the front thing: a line over that would
 * jump through the air, and there may be none under it. Null where the line does not part the skin, or a side then falls into pieces.
 */
export function sideBehind({ positions: p, indices: x }: Pick<TriMesh, 'positions' | 'indices'>, near: Int32Array, line: readonly Vec3[], by: readonly (LineBy | null)[], front: Uint8Array, { crumbShare }: OverSizes, bands: readonly LineSizes[]): { on: Uint8Array; frontIn: boolean } | null {
  const n = front.length, bare = Array.from({ length: n }, (_, t) => t).filter((t) => !front[t]);
  if (!bare.length || bare.length === n) return null;
  const skin = { positions: p, indices: Uint32Array.from(bare.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!])) }, beside = neighboursOf(skin.indices, p.length / 3), tree = new TriTree(p, skin.indices);
  let sides: Uint8Array | null = null;
  for (const band of bands) if ((sides = insideLine(skin, beside, tree, line, null, band, by))) break;
  if (!sides) return null;
  // What hangs together with the line only through the front thing goes with that.
  const { of: bit } = patches(beside, new Uint8Array(bare.length), 0, new Float64Array(bare.length)), its = new Set(line.filter((_, i) => !by[i]).map((q) => bit[tree.nearestTriangle(...q)]!)), on = new Uint8Array(n), known = new Uint8Array(n);
  bare.forEach((t, i) => { if (its.has(bit[i]!)) { known[t] = 1; on[t] = sides[i]!; } });
  let within = 0, without = 0;
  for (let t = 0; t < n; t++) if (front[t]) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || !known[o]) continue;
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!, l = Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
    if (on[o]) within += l; else without += l;
  }
  let frontIn = within > without;
  for (let t = 0; t < n; t++) if (!known[t]) on[t] = Number(frontIn);
  const areas = Float64Array.from({ length: n }, (_, t) => triangleArea(p, x, t));
  for (const v of [1, 0]) {
    const { of, mm2 } = patches(near, on, v, areas), most = mm2.indexOf(Math.max(...mm2));
    if (most < 0 || mm2.some((a, i) => i !== most && a > crumbShare * mm2[most]!)) return null;
    for (let t = 0; t < n; t++) if (on[t] === v && of[t] !== most) on[t] = 1 - v;
  }
  // The smaller of the two sides comes off.
  let mine = 0, all = 0;
  areas.forEach((a, t) => { all += a; if (on[t]) mine += a; });
  if (mine > all / 2) { on.forEach((v, t) => { on[t] = 1 - v; }); frontIn = !frontIn; }
  return { on, frontIn };
}
