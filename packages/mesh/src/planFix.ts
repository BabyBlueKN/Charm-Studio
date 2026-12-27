/**
 * Corrections to a plan of parts (Go over the parts): which triangle belongs to which part, changed by a click, a brush, a line or by so
 * many millimetres, before anything is cut. All of it is lists of 0 and 1 for each triangle of the same mesh, so that a change is there at once.
 *
 * The parts stand in the order they are cut in, and a triangle that is in two of them comes off with the first: an eye lies on a face, and
 * the face has the skin under it as well. So what is taken off an eye goes to the face by itself.
 */
import type { Vec3 } from './types';
import { scaleOf, snapEdge, type RegionTree } from './regions';
import type { TriTree } from './tree';

interface Skin { positions: Float32Array; indices: Uint32Array }
/** One list for each part, null for one that is not in the plan. */
export type Masks = readonly (Uint8Array | null)[];

const corner = ({ positions: p, indices: x }: Skin, t: number, k: number): Vec3 => { const v = 3 * x[3 * t + (k % 3)]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; };
const middle = (m: Skin, t: number): Vec3 => { const [a, b, c] = [corner(m, t, 0), corner(m, t, 1), corner(m, t, 2)]; return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]; };
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const facing = (m: Skin, t: number): Vec3 => cross(sub(corner(m, t, 1), corner(m, t, 0)), sub(corner(m, t, 2), corner(m, t, 0)));
const areaOf = (m: Skin, t: number): number => Math.hypot(...facing(m, t)) / 2;
const sideOf = (m: Skin, t: number, k: number): number => Math.hypot(...sub(corner(m, t, k), corner(m, t, k + 1)));
/** The place on a stretch from `a` to `b` that is nearest to `q`. */
function onStretch(q: Vec3, a: Vec3, b: Vec3): Vec3 {
  const d = sub(b, a), l = dot(d, d), f = l ? Math.max(0, Math.min(1, dot(sub(q, a), d) / l)) : 0;
  return [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
}
const far = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Which part each triangle comes off with, -1 for what stays on the body. */
export function ownersOf(masks: Masks, count: number): Int32Array {
  const owner = new Int32Array(count).fill(-1);
  for (let i = masks.length - 1; i >= 0; i--) masks[i]?.forEach((v, t) => { if (v) owner[t] = i; });
  return owner;
}
/**
 * An area given to a part, or to the body (-1): it leaves the part it is seen on, and all that would be cut before the new one. Where the new
 * part is cut first and lies all in the old one, an eye that grows in a face, the face keeps the skin under it, as the plan has it: what
 * smoothing leaves of it at the seam is then face and not body.
 */
export function giveTo(near: Int32Array, masks: Masks, area: Uint8Array, to: number): (Uint8Array | null)[] {
  const owner = ownersOf(masks, area.length), out = masks.map((m) => m && m.slice()), goes = Uint8Array.from(area, (v, t) => (v && owner[t] !== to ? 1 : 0));
  for (const bit of bitsOf(near, goes, (a, b) => owner[a] === owner[b])) {
    const was = owner[bit[0]!]!, under = to >= 0 && was > to && bit.every((t) => [0, 1, 2].every((k) => { const o = near[3 * t + k]!; return o < 0 || owner[o] === was || owner[o] === to; }));
    for (const t of bit) {
      out.forEach((m, i) => { if (m && i !== to && (to < 0 || i < to || (i === was && !under))) m[t] = 0; });
      if (to >= 0) out[to]![t] = 1;
    }
  }
  return out;
}
/** Bits of an area that hang together, each as its triangles. `same`: what else has to be alike to go on over a side. */
export function bitsOf(near: Int32Array, area: Uint8Array, same: (a: number, b: number) => boolean = () => true): number[][] {
  const done = new Uint8Array(area.length), bits: number[][] = [];
  for (let t = 0; t < area.length; t++) {
    if (!area[t] || done[t]) continue;
    const bit = [t];
    done[t] = 1;
    for (let i = 0; i < bit.length; i++) for (let k = 0; k < 3; k++) {
      const o = near[3 * bit[i]! + k]!;
      if (o >= 0 && area[o] && !done[o] && same(bit[i]!, o)) { done[o] = 1; bit.push(o); }
    }
    bits.push(bit);
  }
  return bits;
}
/** What lies round a bit: how long its border with each other part is, mm. */
function beside(mesh: Skin, near: Int32Array, bit: readonly number[], owner: Int32Array, inBit: Uint8Array): Map<number, number> {
  const long = new Map<number, number>();
  for (const t of bit) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o >= 0 && !inBit[o]) long.set(owner[o]!, (long.get(owner[o]!) ?? 0) + sideOf(mesh, t, k));
  }
  return long;
}
/** An area taken off a part: each bit of it goes to what lies beside it, the one it has the longest border with. A bit in the middle of the part, with nothing else beside it, goes to the body. */
export function takeFrom(mesh: Skin, near: Int32Array, masks: Masks, area: Uint8Array, from: number): (Uint8Array | null)[] {
  const owner = ownersOf(masks, area.length), mine = Uint8Array.from(area, (v, t) => (v && owner[t] === from ? 1 : 0));
  let out = masks.map((m) => m);
  for (const bit of bitsOf(near, mine)) {
    const [to] = [...beside(mesh, near, bit, owner, mine)].filter(([i]) => i !== from).sort((a, b) => b[1] - a[1])[0] ?? [-1];
    const one = new Uint8Array(area.length);
    for (const t of bit) one[t] = 1;
    out = giveTo(near, out, one, to);
  }
  return out;
}

/** What a stroke of the brush goes over: the skin within `radiusMm` of it that is turned to the eye, never the far side of something thin. */
export function brushed(mesh: Skin, near: Int32Array, tree: TriTree, eye: Vec3, ways: readonly Vec3[], radiusMm: number): Uint8Array {
  const on = new Uint8Array(mesh.indices.length / 3), at: Vec3[] = [], from: number[] = [];
  for (const w of ways) {
    const t = seen(tree, eye, w);
    if (t < 0) continue;
    const c = corner(mesh, t, 0), n = facing(mesh, t), f = dot(sub(c, eye), n) / dot(w, n);
    at.push([eye[0] + f * w[0], eye[1] + f * w[1], eye[2] + f * w[2]]);
    from.push(t);
  }
  // By dabs: the skin near each is walked from where it was hit. Dabs that lie almost on the last one add nothing.
  let last: Vec3 | null = null;
  at.forEach((q, i) => {
    if (last && far(last, q) < radiusMm / 8 && i < at.length - 1) return;
    last = q;
    const todo = [from[i]!], met = new Set(todo);
    on[from[i]!] = 1;
    while (todo.length) {
      const t = todo.pop()!;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || met.has(o)) continue;
        met.add(o);
        const c = middle(mesh, o);
        if (far(c, q) > radiusMm || dot(facing(mesh, o), sub(eye, c)) <= 0) continue;
        on[o] = 1;
        todo.push(o);
      }
    }
  });
  return on;
}
export interface SettleSizes { /** How far a hand slips, mm: the edge moves so far at most. */ slipMm: number; /** And at most this share of how wide a part is. */ widthShare: number; /** A part that would keep less than this share of itself is left as it was painted. */ keepShare: number }
/**
 * After a stroke of the brush, the edge of the part it was for settles into the groove or on the line of colour beside it (`snapEdge`): only where was
 * painted, `area`, and a little round it. How far it may go follows from how wide the parts there are, so that an eye does not go under. The parts as
 * they are then; as they were painted where nothing is found, or where a part would lose too much.
 */
export function settle(mesh: Skin, tree: RegionTree, masks: Masks, area: Uint8Array, part: number, { slipMm, widthShare, keepShare }: SettleSizes, locked: readonly number[] = []): (Uint8Array | null)[] {
  const near = tree.neighbours, n = area.length, owner = ownersOf(masks, n), round = fromEdge(mesh, near, area, slipMm), may = Uint8Array.from(area, (v, t) => (v || round[t]! <= slipMm ? 1 : 0));
  const there = new Set<number>([part]);
  may.forEach((v, t) => { if (v && owner[t]! >= 0) there.add(owner[t]!); });
  let band = slipMm;
  for (const i of there) band = Math.min(band, widthShare * widthOf(mesh, near, Uint8Array.from(owner, (o) => (o === i ? 1 : 0)), slipMm / widthShare));
  owner.forEach((o, t) => { if (locked.includes(o)) may[t] = 0; });
  const on = Uint8Array.from(owner, (o) => (o === part ? 1 : 0)), now = snapEdge(tree, on, band * scaleOf(mesh.positions), may);
  let out = giveTo(near, masks, Uint8Array.from(now, (v, t) => (v && !on[t] ? 1 : 0)), part);
  out = takeFrom(mesh, near, out, Uint8Array.from(on, (v, t) => (v && !now[t] ? 1 : 0)), part);
  const after = ownersOf(out, n), size = (of: Int32Array, i: number): number => of.reduce((s, o, t) => (o === i ? s + areaOf(mesh, t) : s), 0);
  return [...there].some((i) => size(after, i) < keepShare * size(owner, i)) || locked.some((i) => after.some((o, t) => (o === i) !== (owner[t] === i))) ? masks.map((m) => m) : out;
}
/** How wide an area is where it is widest, mm; no more than `mostMm` is told. */
export function widthOf(mesh: Skin, near: Int32Array, on: Uint8Array, mostMm: number): number {
  let wide = 0;
  const far = fromEdge(mesh, near, on, mostMm / 2, true);
  for (let t = 0; t < on.length; t++) if (on[t]) { if (far[t] === Infinity) return mostMm; wide = Math.max(wide, far[t]!); }
  return 2 * wide;
}

/** The triangle a ray meets first, from its outside; -1 for none. */
export function seen(tree: TriTree, eye: Vec3, way: Vec3): number {
  let first = Infinity, hit = -1;
  tree.ray(eye, way, (t, d, side) => { if (side < 0 && d < first) { first = d; hit = t; } });
  return hit;
}

/**
 * How far the triangles beside the edge of an area lie from it, over the skin, mm; Infinity beyond `mostMm`. Outside the area those round it, or
 * with `inside` those in it. Each is measured straight to the nearest stretch of the edge, so the way over the triangles does not lengthen it.
 */
export function fromEdge(mesh: Skin, near: Int32Array, on: Uint8Array, mostMm: number, inside = false): Float32Array {
  const n = on.length, out = new Float32Array(n).fill(Infinity), its = new Int32Array(n).fill(-1), side = inside ? 1 : 0;
  // A row of buckets by distance is quick, and near enough in order.
  const step = Math.max(mostMm / 200, 1e-3), rows: number[][] = Array.from({ length: Math.ceil(mostMm / step) + 2 }, () => []);
  const put = (t: number, edge: number): void => {
    const d = far(middle(mesh, t), onStretch(middle(mesh, t), corner(mesh, Math.floor(edge / 3), edge % 3), corner(mesh, Math.floor(edge / 3), (edge % 3) + 1)));
    if (d > mostMm || d >= out[t]! - 1e-5) return; // kept in 32 bits: without the margin the same way seemed shorter again and again
    out[t] = d;
    its[t] = edge;
    rows[Math.floor(d / step)]!.push(t);
  };
  for (let t = 0; t < n; t++) if ((on[t] ? 1 : 0) === side) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && (on[o] ? 1 : 0) !== side) put(t, 3 * t + k); }
  for (const row of rows) for (let i = 0; i < row.length; i++) {
    const t = row[i]!;
    for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && (on[o] ? 1 : 0) === side) put(o, its[t]!); }
  }
  return out;
}

/** The skin of one colour round a triangle, no further than the part it is seen on. */
export function patchAt(near: Int32Array, owner: Int32Array, paint: Uint8Array | null, at: number): Uint8Array {
  const on = new Uint8Array(owner.length), todo = [at];
  on[at] = 1;
  while (todo.length) {
    const t = todo.pop()!;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && !on[o] && owner[o] === owner[at] && (!paint || paint[o] === paint[at])) { on[o] = 1; todo.push(o); }
    }
  }
  return on;
}

/** Skin this near to a line is told apart by the side of the line it lies on, mm; what lies further goes with it. */
const BAND_MM = 1;
/**
 * The area on one side of a closed line on the skin. With `was`, the area as it is now, the line is where a stretch of its edge goes to:
 * other edges of the area, a hole for an ear, stay as they are. Without it, the smaller of the two sides. Null where the line does not part the skin.
 */
export function insideLine(mesh: Skin, near: Int32Array, tree: TriTree, line: readonly Vec3[], was: Uint8Array | null): Uint8Array | null {
  const n = mesh.indices.length / 3, side = new Int8Array(n), best = new Float32Array(n).fill(Infinity), its = new Int32Array(n).fill(-1), points: Vec3[] = [];
  line.forEach((a, i) => { const b = line[(i + 1) % line.length]!, k = Math.max(1, Math.ceil(far(a, b) / 0.25)); for (let j = 0; j < k; j++) points.push([0, 1, 2].map((c) => a[c]! + (j / k) * (b[c]! - a[c]!)) as Vec3); });
  if (points.length < 3) return null;
  const todo: number[] = [];
  const put = (t: number, i: number): void => {
    // The nearest stretch of the line, looked for from the one its neighbour lies at.
    const m = middle(mesh, t);
    let at = i, d = Infinity;
    for (let k = -4; k <= 4; k++) { const j = (i + k + points.length) % points.length, e = far(m, onStretch(m, points[j]!, points[(j + 1) % points.length]!)); if (e < d) { d = e; at = j; } }
    if (d >= best[t]! - 1e-6) return;
    best[t] = d;
    its[t] = at;
    todo.push(t);
  };
  const crossed = new Uint8Array(n);
  points.forEach((q, i) => { const t = tree.nearestTriangle(q[0], q[1], q[2]); if (t >= 0) { crossed[t] = 1; put(t, i); } });
  for (let i = 0; i < todo.length; i++) for (let k = 0; k < 3; k++) {
    const o = near[3 * todo[i]! + k]!;
    if (o < 0) continue;
    const near3 = Math.min(...[0, 1, 2].map((c) => { const j = its[todo[i]!]!; return far(corner(mesh, o, c), onStretch(corner(mesh, o, c), points[j]!, points[(j + 1) % points.length]!)); }));
    if (near3 <= BAND_MM) put(o, its[todo[i]!]!);
  }
  for (let t = 0; t < n; t++) if (its[t]! >= 0) {
    // A little before and after the nearest place, so that a small bend in the line does not turn the side round.
    const j = its[t]!, a = points[(j - 1 + points.length) % points.length]!, b = points[(j + 2) % points.length]!, m = middle(mesh, t), q = onStretch(m, points[j]!, points[(j + 1) % points.length]!);
    side[t] = dot(cross(sub(b, a), sub(m, q)), facing(mesh, t)) >= 0 ? 1 : -1;
  }
  // The rest: what hangs together, also not over the edge as it is now, goes with the side it lies against.
  const rest = Uint8Array.from(side, (v) => (v ? 0 : 1)), out = was ? was.slice() : new Uint8Array(n), bits = bitsOf(near, rest, was ? (a, b) => was[a] === was[b] : undefined);
  const lies = bits.map((bit) => { let left = 0, right = 0; for (const t of bit) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && side[o]) { if (side[o]! > 0) left += sideOf(mesh, t, k); else right += sideOf(mesh, t, k); } } return { left, right }; });
  const made = (inner: 1 | -1): Uint8Array => {
    const on = out.slice();
    side.forEach((v, t) => { if (v) on[t] = v === inner ? 1 : 0; });
    bits.forEach((bit, i) => { const { left, right } = lies[i]!; if (left || right) { const yes = left >= right === (inner > 0) ? 1 : 0; for (const t of bit) on[t] = yes; } });
    return on;
  };
  const of = (on: Uint8Array, not: Uint8Array | null): number => on.reduce((s, v, t) => s + ((v ? 1 : 0) !== (not?.[t] ? 1 : 0) ? areaOf(mesh, t) : 0), 0), one = made(1), two = made(-1);
  // One piece of skin against both sides of the line: it does not go all the way round.
  if (!was && lies.some(({ left, right }) => Math.min(left, right) > 0.25 * Math.max(left, right))) return null;
  const on = of(one, was) <= of(two, was) ? one : two;
  return on.includes(1) && on.includes(0) ? on : null;
}
/** The edges of an area, each as a closed line, the longest first. */
export function edgesOfArea(mesh: Skin, near: Int32Array, on: Uint8Array): Vec3[][] {
  const next = new Map<number, number[]>(), x = mesh.indices;
  for (let t = 0; t < on.length; t++) if (on[t]) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !on[o]) { const a = x[3 * t + k]!, l = next.get(a); if (l) l.push(x[3 * t + ((k + 1) % 3)]!); else next.set(a, [x[3 * t + ((k + 1) % 3)]!]); } }
  const lines: { points: Vec3[]; long: number }[] = [];
  for (const first of next.keys()) while (next.get(first)?.length) {
    const points: Vec3[] = [];
    let long = 0;
    for (let v: number | undefined = first; v !== undefined;) {
      const q: Vec3 = [mesh.positions[3 * v]!, mesh.positions[3 * v + 1]!, mesh.positions[3 * v + 2]!];
      if (points.length) long += far(points.at(-1)!, q);
      points.push(q);
      v = next.get(v)?.pop();
    }
    if (points.length > 3) lines.push({ points: points.slice(0, -1), long });
  }
  return lines.sort((a, b) => b.long - a.long).map((l) => l.points);
}

export interface PlanBitSizes {
  /** Smaller bits are not named, mm2. */
  leastMm2: number;
  /** A bit is stray up to this share of the part it lies on. */
  mostShare: number;
  /** It has at least this share of its border with the part it seems to belong to. */
  besideShare: number;
}
/** `why`: it has the main colour of the part beside it (`colour`), or hangs loose from the rest of its part (`loose`). */
export interface PlanBit { from: number; to: number; why: 'colour' | 'loose'; mm2: number; triangles: number[] }
/** Bits that seem to belong to the part beside them, largest first: skin on the edge of the hair, a scrap of a sleeve that hangs on nothing. */
export function planBits(mesh: Skin, near: Int32Array, masks: Masks, paint: Uint8Array | null, sizes: PlanBitSizes): PlanBit[] {
  const n = mesh.indices.length / 3, owner = ownersOf(masks, n), all = new Uint8Array(n).fill(1), mm2 = new Map<number, number>(), by = new Map<number, Map<number, number>>(), found: PlanBit[] = [], size = Float32Array.from({ length: n }, (_, t) => areaOf(mesh, t));
  for (let t = 0; t < n; t++) {
    const i = owner[t]!, c = paint?.[t] ?? 255;
    mm2.set(i, (mm2.get(i) ?? 0) + size[t]!);
    if (c !== 255) { let of = by.get(i); if (!of) by.set(i, (of = new Map())); of.set(c, (of.get(c) ?? 0) + size[t]!); }
  }
  const main = new Map([...by].map(([i, of]) => [i, [...of].sort((a, b) => b[1] - a[1])[0]![0]]));
  const look = (bits: number[][], why: PlanBit['why']): void => {
    const inBit = new Uint8Array(n);
    for (const bit of bits) {
      const from = owner[bit[0]!]!, own = bit.reduce((s, t) => s + size[t]!, 0);
      if (own < sizes.leastMm2 || own > sizes.mostShare * mm2.get(from)!) continue;
      for (const t of bit) inBit[t] = 1;
      const round = beside(mesh, near, bit, owner, inBit), whole = [...round.values()].reduce((a, b) => a + b, 0), c = paint?.[bit[0]!] ?? 255;
      const [to, long] = [...round].filter(([i]) => i !== from && (why === 'loose' || (c !== main.get(from) && c === main.get(i)))).sort((a, b) => b[1] - a[1])[0] ?? [from, 0];
      if (to !== from && long >= sizes.besideShare * whole) found.push({ from, to, why, mm2: own, triangles: bit });
      for (const t of bit) inBit[t] = 0;
    }
  };
  // Parts that lie in several places by themselves, two cuffs as one part, have no small loose bit among them.
  look(bitsOf(near, all, (a, b) => owner[a] === owner[b]), 'loose');
  const loose = new Uint8Array(n);
  for (const b of found) for (const t of b.triangles) loose[t] = 1;
  if (paint) look(bitsOf(near, Uint8Array.from(loose, (v, t) => (v || paint[t] === 255 ? 0 : 1)), (a, b) => owner[a] === owner[b] && paint[a] === paint[b]), 'colour');
  return found.sort((a, b) => b.mm2 - a.mm2);
}
/** Where to look at a part from: its middle, the way its skin faces on the whole, and how far it reaches. */
export function lookAt(mesh: Skin, on: Uint8Array): { at: Vec3; way: Vec3; radiusMm: number; mm2: number } | null {
  const at: Vec3 = [0, 0, 0], way: Vec3 = [0, 0, 0];
  let mm2 = 0, radiusMm = 0;
  on.forEach((v, t) => { if (v) { const a = areaOf(mesh, t), m = middle(mesh, t), f = facing(mesh, t); mm2 += a; for (let k = 0; k < 3; k++) { at[k]! += a * m[k]!; way[k]! += f[k]!; } } });
  if (!mm2) return null;
  for (let k = 0; k < 3; k++) at[k]! /= mm2;
  on.forEach((v, t) => { if (v) radiusMm = Math.max(radiusMm, far(middle(mesh, t), at)); });
  const l = Math.hypot(...way);
  return { at, way: l > 0.05 * mm2 ? (way.map((v) => v / l) as Vec3) : [0, -1, 0], radiusMm, mm2 };
}
