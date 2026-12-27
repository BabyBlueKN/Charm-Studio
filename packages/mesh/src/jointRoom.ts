/**
 * Room behind the seam of a joint (owner, 2026-12-27: the head of a printed figure "doesn't sit flush on the top while the bottom is
 * tight"). Two parts that touch all over their hidden faces close only as well as the worst place of those faces was printed, and that
 * place is hardly ever at the seam. So they touch in a band along the seam that is seen, and behind it the hidden face of the one that
 * stays (`rest`) stands back from the other, gently, to a room: the seam closes first.
 *
 * One rule for all kinds of cut, as it looks at the two parts and not at how they were cut. `roomFor` tells what a joint gets, from how
 * large it is and how much it is bent: a flat face little, a large bowl such as hair round a head most, a small one nothing at all.
 * `withRoom` takes it off the hidden face of the rest: all that is nearer to the other part than the gap wanted there. That gap goes by
 * how far a place lies under the skin of the rest that is seen, so it is nothing at the seam and stays nothing where the wall is thin.
 * Only where the face runs along the way the part goes on does the rim have its gap right through to the skin: there it would rub all
 * the way in. `measureJoint` says how wide a joint is at its rim and inside, and where the two touch first while one is pushed on.
 */
import { closedParts, sealed } from './cleanSplit';
import { prepare, read, concat, type Local, type Own } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import { edges, triangleArea, volumes } from './topology';
import { frameOf, type PullPeg } from './pull';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';
import type { Manifold } from 'manifold-3d';

export interface JointRoomSizes {
  /** The band along the seam where the two are snug, mm under the skin; behind it the gap grows over so much more, mm. */
  bandMm: number;
  rampMm: number;
  /** Right at the seam they touch over this much, mm; from there the gap of the rim is reached this steeply (rise over run). */
  ledgeMm: number;
  slope: number;
  /** The gap in the band of a bent face, mm; a flat one touches there. A face is bent when its directions spread more than `bentLeast`, and wholly from `bentFull` on (0: a plane, 0.5: half a ball). */
  rimMm: number;
  bentLeast: number;
  bentFull: number;
  /** The room behind the band: of a flat face, and of a large bowl, mm. */
  flatMm: number;
  bowlMm: number;
  /** A joint less wide than this keeps full contact, mm; a bowl has all its room from `largeMm` on. */
  leastAcrossMm: number;
  largeMm: number;
  /** Behind the room the rest stays at least this thick, mm. */
  wallMm: number;
  /** A face counts as running along the way in from this much on, and wholly at the second (how far its direction leans to the way, as a cosine). */
  alongCos: readonly [number, number];
  /** The steps of the tool that takes the room off: a share of the width of the joint, between these, mm. */
  stepShare: number;
  stepMm: readonly [number, number];
}

export type SourcedMesh = TriMesh & { source: Int32Array };
/** A peg that is there already: what stands within it is left alone. A box: its middle, its three directions, and half its size along each. `roomMm`: round it, to beyond the wall of its hole, no face counts for the joint. */
export interface KeptBox { at: Vec3; axes: readonly [Vec3, Vec3, Vec3]; half: Vec3; roomMm: number }
export interface RoomAsk {
  /** The way the part comes off, where it has one. */
  way?: Vec3 | null;
  /** Faces further apart than this are no joint yet, mm. A cut that has room already stands so far apart at most. */
  withinMm?: number;
  keep?: readonly KeptBox[];
}
export interface JointFace { /** Of the hidden face where the two meet, mm2, and how wide that is, mm. */ areaMm2: number; acrossMm: number; /** How far its directions spread: 0 a plane, 0.5 half a ball. */ bent: number }
export interface JointRoom { /** The gap in the band and behind it, mm. */ rimMm: number; roomMm: number }

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const smooth = (t: number): number => { const s = Math.max(0, Math.min(1, t)); return s * s * (3 - 2 * s); };
/** How deep inside the other part the tool reaches, mm: only there to give it some thickness. */
const INTO_MM = 0.8;
/** So far beside the joint the tool goes, mm, and the cells that tell where that is. */
const BESIDE_MM = 1.6, CELL_MM = 0.5;
/** The gap rises no steeper than this, rise over run. */
const STEEP = 0.7;
/** The steps of the tool, and those tried when the rest does not come out closed or in one piece; then a wall between two hidden faces also stays so many times as thick. */
const AGAIN: readonly (readonly [step: number, wall: number])[] = [[1, 1], [0.9, 1.5], [0.8, 2.5]];
/** Behind a flake on the face of a cut, an opening narrower than this is a slit, mm. */
const SLIT_MM = 0.15;
/** Where thin walls hold the gap back it changes no faster than this, rise over run: no step in the hidden face, and no bite. */
const GENTLE = 0.4;
/** So far two corners at one place are moved apart, mm. */
const HAIR_MM = 0.002;
/** Thicker than any room needs, mm. */
const PLENTY_MM = 9;
/** What a tool leaves loose goes when it is this small, mm3, or a flake: thinner than a printer can lay down, mm, and not large, mm3. */
const SPECK_MM3 = 0.05, FLAKE_MM = 0.3, FLAKE_MM3 = 3;

/** What a joint gets: null where it stays as it is, touching all over. */
export function roomFor({ acrossMm, bent }: JointFace, s: JointRoomSizes): JointRoom | null {
  if (acrossMm < s.leastAcrossMm) return null;
  const bow = Math.max(0, Math.min(1, (bent - s.bentLeast) / (s.bentFull - s.bentLeast))), large = Math.max(0, Math.min(1, (acrossMm - s.leastAcrossMm) / (s.largeMm - s.leastAcrossMm)));
  return { rimMm: bent > s.bentLeast ? s.rimMm : 0, roomMm: s.flatMm + (s.bowlMm - s.flatMm) * bow * large };
}
/** The gap wanted `under` mm below the skin that is seen. `along`: 0 where the face lies across the way in, 1 where it runs along it. Less than nothing: the tool stays clear of the face. */
export function gapAt(under: number, along: number, { rimMm, roomMm }: JointRoom, s: JointRoomSizes): number {
  const inner = Math.min(roomMm, Math.max(rimMm, under - s.wallMm));
  if (!rimMm) return Math.max(-0.1, Math.min(inner, s.slope * (under - s.bandMm)));
  return Math.max(-0.1, Math.min(rimMm + (inner - rimMm) * smooth((under - s.bandMm) / s.rampMm), s.slope * (under - s.ledgeMm) + along));
}

/** Only these triangles, with their own points. */
function only({ positions: p, indices: x }: TriMesh, list: readonly number[]): { positions: Float32Array; indices: Uint32Array } {
  const at = new Map<number, number>(), pos: number[] = [], idx = new Uint32Array(3 * list.length);
  list.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const v = x[3 * t + k]!;
      let to = at.get(v);
      if (to === undefined) { at.set(v, (to = pos.length / 3)); pos.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); }
      idx[3 * i + k] = to;
    }
  });
  return { positions: Float32Array.from(pos), indices: idx };
}
type Box = [number, number, number, number, number, number];
const boxOf = (m: TriMesh, yes: (t: number) => boolean, more: number): Box => {
  const b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], { positions: p, indices: x } = m;
  for (let t = 0; 3 * t < x.length; t++) if (yes(t)) for (let i = 0; i < 9; i++) { const k = i % 3, v = p[3 * x[3 * t + Math.floor(i / 3)]! + k]!; b[k] = Math.min(b[k]!, v - more); b[k + 3] = Math.max(b[k + 3]!, v + more); }
  return b;
};
const within = ({ positions: p, indices: x }: TriMesh, b: Box, yes: (t: number) => boolean): number[] => {
  const out: number[] = [];
  for (let t = 0; 3 * t < x.length; t++) {
    if (!yes(t)) continue;
    const i = 3 * x[3 * t]!, j = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!;
    let off = false;
    for (let c = 0; c < 3 && !off; c++) off = (p[i + c]! < b[c]! && p[j + c]! < b[c]! && p[k + c]! < b[c]!) || (p[i + c]! > b[c + 3]! && p[j + c]! > b[c + 3]! && p[k + c]! > b[c + 3]!);
    if (!off) out.push(t);
  }
  return out;
};
const normalOf = (p: Float32Array, x: Uint32Array, t: number): Vec3 => {
  const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  return unit([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
};
/** Points spread evenly over triangles, each standing for the same share of the triangle: about one for every `mm2`. */
function* spread(p: Float32Array, x: Uint32Array, t: number, mm2: number): Generator<{ at: Vec3; mm2: number }> {
  const area = triangleArea(p, x, t), many = Math.max(1, Math.min(4000, Math.ceil(area / mm2))), a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
  for (let i = 0; i < many; i++) {
    let g = many === 1 ? 1 / 3 : (0.5 + i * 0.7548776662466927) % 1, h = many === 1 ? 1 / 3 : (0.5 + i * 0.5698402909980532) % 1;
    if (g + h > 1) [g, h] = [1 - g, 1 - h];
    yield { at: [0, 1, 2].map((k) => p[a + k]! + g * (p[b + k]! - p[a + k]!) + h * (p[c + k]! - p[a + k]!)) as Vec3, mm2: area / many };
  }
}

/** How far a place is outside a surface; less than nothing inside. By the direction of the face, side or corner that is nearest, each with that of all faces that meet there. */
class Signed {
  readonly tree: TriTree;
  private readonly face: Float32Array;
  private readonly corner: Float32Array;
  private readonly side = new Map<number, Vec3>();
  private readonly along: Float32Array | null;
  constructor(private readonly p: Float32Array, private readonly x: Uint32Array, way: Vec3 | null, cos: readonly [number, number]) {
    this.tree = new TriTree(p, x);
    const many = x.length / 3;
    this.face = new Float32Array(3 * many);
    this.corner = new Float32Array(p.length);
    const lean = way && new Float32Array(p.length), n = p.length / 3;
    for (let t = 0; t < many; t++) {
      const f = normalOf(p, x, t), area = triangleArea(p, x, t);
      this.face.set(f, 3 * t);
      for (let k = 0; k < 3; k++) {
        const v = x[3 * t + k]!, a = x[3 * t + ((k + 1) % 3)]!, b = x[3 * t + ((k + 2) % 3)]!, u = unit([0, 1, 2].map((c) => p[3 * a + c]! - p[3 * v + c]!) as Vec3), w = unit([0, 1, 2].map((c) => p[3 * b + c]! - p[3 * v + c]!) as Vec3), turn = Math.acos(Math.max(-1, Math.min(1, dot(u, w))));
        const key = Math.min(v, a) * n + Math.max(v, a), s = this.side.get(key);
        for (let c = 0; c < 3; c++) { this.corner[3 * v + c]! += turn * f[c]!; if (lean) lean[3 * v + c]! += area * f[c]!; }
        if (s) for (let c = 0; c < 3; c++) s[c]! += f[c]!;
        else this.side.set(key, [...f]);
      }
    }
    // How much the face runs along the way in, evened over the points around, so that a rough triangle does not decide.
    if (way && lean) {
      let from = lean;
      for (let round = 0; round < 4; round++) {
        const to = from.slice();
        for (let t = 0; t < many; t++) for (let k = 0; k < 3; k++) for (const o of [1, 2]) for (let c = 0; c < 3; c++) to[3 * x[3 * t + k]! + c]! += 0.5 * from[3 * x[3 * t + ((k + o) % 3)]! + c]!;
        from = to;
      }
      this.along = Float32Array.from({ length: n }, (_, i) => { const q = unit([from[3 * i]!, from[3 * i + 1]!, from[3 * i + 2]!]); return smooth((cos[0] - Math.abs(dot(q, way))) / (cos[0] - cos[1])); });
    } else this.along = null;
  }
  /** That distance alone, `reach` when nothing is near. */
  far(v: Vec3, reach: number): number { return this.at(v, reach)?.[0] ?? reach; }
  /** That distance, and how much the face there runs along the way in, 0 to 1; null when nothing is near. */
  at(v: Vec3, reach: number): [number, number] | null {
    const [far, t] = this.tree.near(v[0], v[1], v[2], reach);
    if (t < 0) return null;
    const { p, x } = this, i = x[3 * t]!, j = x[3 * t + 1]!, k = x[3 * t + 2]!, [g, h] = nearestOn(p, 3 * i, 3 * j, 3 * k, v), f = 1 - g - h, e = 1e-6, off: Vec3 = [0, 0, 0];
    for (let c = 0; c < 3; c++) off[c] = v[c]! - (f * p[3 * i + c]! + g * p[3 * j + c]! + h * p[3 * k + c]!);
    const n = p.length / 3, sideOf = (a: number, b: number): Vec3 => this.side.get(Math.min(a, b) * n + Math.max(a, b))!, cornerOf = (a: number): ArrayLike<number> => this.corner.subarray(3 * a, 3 * a + 3);
    const out = f > 1 - e ? cornerOf(i) : g > 1 - e ? cornerOf(j) : h > 1 - e ? cornerOf(k) : f < e ? sideOf(j, k) : g < e ? sideOf(i, k) : h < e ? sideOf(i, j) : this.face.subarray(3 * t, 3 * t + 3);
    return [dot(off, out) < 0 ? -far : far, this.along ? f * this.along[i]! + g * this.along[j]! + h * this.along[k]! : 0];
  }
}
/** The place on a triangle nearest to a point, as shares of its second and third corner. */
function nearestOn(p: Float32Array, a: number, b: number, c: number, v: Vec3): [number, number] {
  const u: Vec3 = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], w: Vec3 = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!], q: Vec3 = [v[0] - p[a]!, v[1] - p[a + 1]!, v[2] - p[a + 2]!];
  const d1 = dot(u, q), d2 = dot(w, q);
  if (d1 <= 0 && d2 <= 0) return [0, 0];
  const uu = dot(u, u), uw = dot(u, w), ww = dot(w, w), d3 = d1 - uu, d4 = d2 - uw, d5 = d1 - uw, d6 = d2 - ww;
  if (d3 >= 0 && d4 <= d3) return [1, 0];
  if (d6 >= 0 && d5 <= d6) return [0, 1];
  const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return [d1 / (d1 - d3 || 1), 0];
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return [0, d2 / (d2 - d6 || 1)];
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const h = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1); return [1 - h, h]; }
  const sum = va + vb + vc;
  return [vb / sum, vc / sum];
}
/** The square pegs of a part that comes straight off (`cutPull`), as boxes that the tool leaves alone. */
export function pegBoxes({ way, pegs }: { way: Vec3; pegs: readonly PullPeg[] }, gapMm: number, endGapMm: number): KeptBox[] {
  const [u, v, w] = frameOf(way);
  return pegs.map(({ at, deg, widthMm, from, to }) => {
    const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), mid = (from + to + endGapMm) / 2, half = widthMm / 2 + 0.02, on = (a: number, b: number, h: number): Vec3 => [0, 1, 2].map((k) => a * u[k]! + b * v[k]! + h * w[k]!) as Vec3;
    return { at: on(at[0], at[1], mid), axes: [on(c, s, 0), on(-s, c, 0), w], half: [half, half, (to + endGapMm - from) / 2], roomMm: gapMm + 0.05 };
  });
}
/** At a peg: on it, or on the wall or the floor of its hole. */
const atPeg = ({ at, axes, half, roomMm }: KeptBox, v: Vec3): boolean => { const q: Vec3 = [v[0] - at[0], v[1] - at[1], v[2] - at[2]]; return axes.every((a, k) => Math.abs(dot(q, a)) <= half[k]! + roomMm); };

interface Contact extends JointFace { samples: Vec3[]; /** The direction of the face at each. */ out: Vec3[]; box: Box }
/** Where the hidden face of a part lies against that of the other: only faces made by a cut (`source` -1) count. */
function contactOf(part: SourcedMesh, rest: SourcedMesh, reach: number, keep: readonly KeptBox[]): Contact | null {
  const made = (m: SourcedMesh) => (t: number): boolean => m.source[t] === -1;
  if (!part.source.includes(-1) || !rest.source.includes(-1)) return null;
  const mine = boxOf(part, made(part), reach), theirs = within(rest, mine, made(rest));
  if (!theirs.length) return null;
  const face = only(rest, theirs), tree = new TriTree(face.positions, face.indices), list = within(part, boxOf(face, () => true, reach), made(part)), { positions: p, indices: x } = part;
  const sum: Vec3 = [0, 0, 0], samples: Vec3[] = [], out: Vec3[] = [], box: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let area = 0;
  for (const t of list) {
    const n = normalOf(p, x, t);
    for (const { at, mm2 } of spread(p, x, t, 0.3)) {
      if (tree.nearest(at[0], at[1], at[2], reach) === Infinity || keep.some((b) => atPeg(b, at))) continue;
      area += mm2;
      for (let k = 0; k < 3; k++) { sum[k]! += mm2 * n[k]!; box[k] = Math.min(box[k]!, at[k]!); box[k + 3] = Math.max(box[k + 3]!, at[k]!); }
      samples.push(at);
      out.push(n);
    }
  }
  return area > 0 ? { areaMm2: area, acrossMm: Math.sqrt((4 * area) / Math.PI), bent: Math.max(0, 1 - Math.hypot(...sum) / area), samples, out, box } : null;
}
/** How large and how bent the joint of two parts is; null when their hidden faces do not meet. */
export function jointFace(part: SourcedMesh, rest: SourcedMesh, { withinMm = 0.5, keep = [] }: RoomAsk = {}): JointFace | null {
  const c = contactOf(part, rest, withinMm, keep);
  return c && { areaMm2: c.areaMm2, acrossMm: c.acrossMm, bent: c.bent };
}

/** A part could lie on a joint that has so much of it in one plane, mm2, within so much of its lowest place, mm. */
const LIES_MM2 = 10, LEVEL_MM = 0.05;
/** The ways down with which a part would lie on its joint with another: flat places of that joint with nothing of the part beyond them. */
export function liesFlat(part: SourcedMesh, other: SourcedMesh, withinMm = 0.5): Vec3[] {
  const c = contactOf(part, other, withinMm, []);
  if (!c) return [];
  const each = c.areaMm2 / c.samples.length, bins = new Map<string, Vec3>(), p = part.positions, x = part.indices, out: Vec3[] = [];
  for (const n of c.out) { const key = n.map((v) => Math.round(20 * v)).join(), s = bins.get(key); if (s) for (let k = 0; k < 3; k++) s[k]! += each * n[k]!; else bins.set(key, n.map((v) => each * v) as Vec3); }
  for (const sum of [...bins.values()].filter((s) => Math.hypot(...s) > LIES_MM2 / 4).sort((a, b) => Math.hypot(...b) - Math.hypot(...a)).slice(0, 8)) {
    const n = unit(sum);
    if (out.some((o) => dot(o, n) > 0.999)) continue;
    let low = -Infinity, flat = 0;
    for (const v of x) low = Math.max(low, p[3 * v]! * n[0] + p[3 * v + 1]! * n[1] + p[3 * v + 2]! * n[2]);
    c.samples.forEach((q, i) => { if (dot(q, n) > low - LEVEL_MM && dot(c.out[i]!, n) > 0.99) flat += each; });
    if (flat > LIES_MM2) out.push(n);
  }
  return out;
}

export type NoRoomWhy = /** The two do not meet. */ 'apart' | /** Too small a joint: it touches all over. */ 'small' | /** It would not have come out sound. */ 'unsafe' | /** All of it is band. */ 'narrow';
export type RoomMade<M> = { mesh: M; why: null; face: JointFace; room: JointRoom; takenMm3: number } | { mesh: M; why: NoRoomWhy; face: JointFace | null };
/** The rest with room behind the seam where a part lies against it. As it was, and why, where that cannot be had: nothing is ever half done. */
export function withRoom<M extends SourcedMesh>(engine: Engine, rest: M, part: SourcedMesh, sizes: JointRoomSizes, ask: RoomAsk = {}): RoomMade<M> {
  const { withinMm = 0.5, keep = [] } = ask, way = ask.way ? unit(ask.way) : null, contact = contactOf(part, rest, withinMm, keep);
  if (!contact) return { mesh: rest, why: 'apart', face: null };
  const face: JointFace = { areaMm2: contact.areaMm2, acrossMm: contact.acrossMm, bent: contact.bent }, room = roomFor(face, sizes);
  if (!room) return { mesh: rest, why: 'small', face };
  const stop = (why: NoRoomWhy): RoomMade<M> => ({ mesh: rest, why, face });
  const most = Math.max(room.rimMm, room.roomMm), pad = INTO_MM + 2 * CELL_MM, box = contact.box.map((v, i) => (i < 3 ? v - pad : v + pad)) as Box, deep = sizes.bandMm + sizes.rampMm + sizes.wallMm;
  const near = only(part, within(part, box.map((v, i) => (i < 3 ? v - 2 : v + 2)) as Box, () => true)), wide = box.map((v, i) => (i < 3 ? v - 3 : v + 3)) as Box, back = within(rest, wide, () => true), behind = only(rest, back), wall = new TriTree(behind.positions, behind.indices);
  const thick = (from: Vec3, out: Vec3): number => {
    const met: { s: number; t: number; side: number }[] = [];
    wall.ray(from.map((v, k) => v - 0.02 * out[k]!), out, (t, s, side) => { met.push({ s, t, side }); }, 3);
    met.sort((a, b) => a.s - b.s);
    // From the first way in to the way out of it; without a way in within the reach of a joint it is none of this one's. A cut leaves flakes on
    // its face, thinner than a printer can lay down, with a slit behind: what lies behind that is what has to hold.
    let first = met.findIndex((m) => m.side < 0), end = met.findIndex((m) => m.side >= 0);
    for (let next = 0; end >= 0; ) {
      next = met.findIndex((m, i) => i > end && m.side < 0);
      const into = first >= 0 && first < end ? met[first]!.s : 0;
      if (next < 0 || met[end]!.s - into >= FLAKE_MM || met[next]!.s - met[end]!.s >= SLIT_MM) break;
      first = next;
      end = met.findIndex((m, i) => i > next && m.side >= 0);
    }
    if (end < 0) return !met.length || (first >= 0 && met[first]!.s <= withinMm + 0.5) ? 3 : PLENTY_MM;
    // A way out through skin that is seen: how far that is under it tells (`gapAt`).
    if (rest.source[back[met[end]!.t]!] !== -1) return PLENTY_MM;
    return Math.max(0, met[end]!.s - (first >= 0 && first < end ? met[first]!.s : 0));
  };
  const solid = new Signed(near.positions, near.indices, way, sizes.alongCos);
  const seen = within(rest, box.map((v, i) => (i < 3 ? v - deep : v + deep)) as Box, (t) => rest.source[t] !== -1), skin = only(rest, seen), under = new TriTree(skin.positions, skin.indices);
  // What gap is wanted where, on the corners of a grid of small cells: read evenly between them, and nowhere rising steeply. A gap that jumps from one
  // place to the next, as the two parts themselves have it at every edge, makes a tool that runs through itself.
  const n = [0, 1, 2].map((k) => Math.ceil((box[k + 3]! - box[k]!) / CELL_MM) + 2) as Vec3, line = n[0], slab = n[0] * n[1], round = Math.ceil((BESIDE_MM + INTO_MM) / CELL_MM), beside = new Float32Array(slab * n[2]).fill(Infinity), walls = new Float32Array(slab * n[2]).fill(PLENTY_MM);
  let inner = 0;
  for (const [s, q] of contact.samples.entries()) {
    // The least of the places around counts, so that a narrow bridge is not missed between two.
    const wall = thick(q, contact.out[s]!);
    if (gapAt(under.nearest(q[0], q[1], q[2], deep), 0, room, sizes) > room.rimMm + 0.02) inner++;
    const [x, y, z] = [0, 1, 2].map((c) => (q[c]! - box[c]!) / CELL_MM) as Vec3, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    for (let c = Math.max(0, k - round + 1); c <= Math.min(n[2] - 1, k + round); c++) for (let b = Math.max(0, j - round + 1); b <= Math.min(n[1] - 1, j + round); b++) for (let a = Math.max(0, i - round + 1); a <= Math.min(n[0] - 1, i + round); a++) {
      const o = c * slab + b * line + a, d = (a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2;
      if (d < beside[o]!) beside[o] = d;
      if (d < 1.5 && wall < walls[o]!) walls[o] = wall;
    }
  }
  if (inner / contact.samples.length < 0.02 && !room.rimMm) return stop('narrow');
  const first = Math.max(sizes.stepMm[0], Math.min(sizes.stepMm[1], sizes.stepShare * face.acrossMm)), long = [0, 1, 2].map((k) => box[k + 3]! - box[k]!), X = long.indexOf(Math.max(...long)), Y = (X + 1) % 3, Z = (X + 2) % 3, v: Vec3 = [0, 0, 0];
  // Nowhere wanted: so much less than nothing that there is no tool at all.
  const wished = beside.map((d) => Math.max(-INTO_MM - CELL_MM, BESIDE_MM - CELL_MM * Math.sqrt(d)));
  for (let c = 0, o = 0; c < n[2]; c++) for (let b = 0; b < n[1]; b++) for (let a = 0; a < n[0]; a++, o++) {
    if (wished[o]! <= -INTO_MM) continue;
    const q: Vec3 = [box[0] + a * CELL_MM, box[1] + b * CELL_MM, box[2] + c * CELL_MM], found = solid.at(q, 2 * INTO_MM);
    if (found) wished[o] = Math.min(wished[o]!, gapAt(under.nearest(q[0], q[1], q[2], deep), found[1], room, sizes));
  }
  const before = [-1, 0, 1].flatMap((c) => [-1, 0, 1].flatMap((b) => [-1, 0, 1].map((a) => [a, b, c] as Vec3))).slice(0, 13).map((q) => ({ o: q[2] * slab + q[1] * line + q[0], mm: CELL_MM * Math.hypot(...q) }));
  /** Nowhere rising faster than `steep`. There and back over the grid, each corner from the 13 beside it that were there before. */
  const eased = (out: Float32Array, steep: number): Float32Array => {
    for (const to of [1, -1]) for (let c = 1; c < n[2] - 1; c++) for (let b = 1; b < n[1] - 1; b++) for (let a = 1; a < n[0] - 1; a++) {
      const o = to > 0 ? c * slab + b * line + a : out.length - 1 - (c * slab + b * line + a);
      let v = out[o]!;
      for (const w of before) v = Math.min(v, out[o + to * w.o]! + steep * w.mm);
      out[o] = v;
    }
    return out;
  };
  /** The gap wanted at each corner where a wall between two hidden faces keeps `wallMm`: both faces may give way, each half of what it can spare. */
  const gaps = (wallMm: number): Float32Array => {
    const spare = eased(walls.map((v) => Math.max(0, (v - wallMm) / 2) - 0.05), GENTLE);
    return eased(wished.map((v, o) => Math.min(v, spare[o]!)), STEEP);
  };
  let wanted = gaps(sizes.wallMm);
  let step = first;
  // More than nothing: goes off the rest, for all it has there.
  const field = (q: Vec3): number => {
    v[X] = q[0]; v[Y] = q[1]; v[Z] = q[2];
    const x = (v[0] - box[0]) / CELL_MM, y = (v[1] - box[1]) / CELL_MM, z = (v[2] - box[2]) / CELL_MM, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    if (i < 0 || j < 0 || k < 0 || i >= n[0] - 1 || j >= n[1] - 1 || k >= n[2] - 1) return -step;
    const g = x - i, h = y - j, on = (e: number): number => wanted[e]! + g * (wanted[e + 1]! - wanted[e]!), flat = (e: number): number => on(e) + h * (on(e + line) - on(e)), o = k * slab + j * line + i, low = flat(o), gap = low + (z - k) * (flat(o + slab) - low);
    if (gap <= -INTO_MM - 0.01) return -step;
    const far = solid.far(v, Math.max(INTO_MM, gap) + step);
    return Math.min(far + INTO_MM, gap - far);
  };
  try {
    return withSolids((own: Own): RoomMade<M> => {
      const { originalId, bodies } = prepare(engine, rest, own), pegs = keep.map(({ at, axes: [u, w, z], half }) => own(own(engine.Manifold.cube([2 * half[0], 2 * half[1], 2 * half[2]], true)).transform([...u, 0, ...w, 0, ...z, 0, ...at, 1] as Parameters<Manifold['transform']>[0])));
      // Where the steps of the tool meet the edge of a face just so, two corners come to lie at one place: other steps do not.
      for (const [share, more] of AGAIN) {
        step = share * first;
        if (more > 1) wanted = gaps(more * sizes.wallMm);
        const made = own(engine.Manifold.levelSet(field, { min: [box[X]!, box[Y]!, box[Z]!], max: [box[X + 3]!, box[Y + 3]!, box[Z + 3]!] }, step, 0, 0.03 * step)), back = new Array<number>(16).fill(0);
        back[X] = back[4 + Y] = back[8 + Z] = back[15] = 1;
        const whole = own(made.transform(back as Parameters<Manifold['transform']>[0])), tool = pegs.length ? own(whole.subtract(pegs.length > 1 ? own(engine.Manifold.union(pegs)) : pegs[0]!)) : whole, reach = tool.boundingBox();
        let taken = 0;
        const all = bodies.map(({ part: own1, solid: whole, volume }): Local | null => {
          const b = boxOf(own1, () => true, 0);
          if ([0, 1, 2].some((k) => b[k]! > reach.max[k]! || b[k + 3]! < reach.min[k]!)) return own1;
          const left = own(whole().subtract(tool)), mesh = withoutSpecks(read(left, originalId), own1);
          if (mesh) taken += volume - left.volume();
          return mesh;
        });
        if (all.includes(null)) continue;
        const mesh = concat(all as Local[]), skinOf = (m: TriMesh, yes: (t: number) => boolean): number => { let s = 0; for (let t = 0; 3 * t < m.indices.length; t++) if (yes(t)) s += triangleArea(m.positions, m.indices, t); return s; };
        // Of the skin only a hair may go, along the seam where the face runs along the way in.
        const lost = skinOf(rest, (t) => rest.source[t] !== -1) - skinOf(mesh, (t) => mesh.source[t]! >= 0 && rest.source[mesh.source[t]!] !== -1);
        if (lost > 0.05 + 2 * room.rimMm * seamLength(rest, box) || !(taken > 0) || taken > 1.5 * most * face.areaMm2 + 1) return stop('unsafe');
        // Next to nothing in the way: it had this room already.
        if (taken < 0.002 * most * face.areaMm2) return stop('narrow');
        // Closed also as it will be saved, where the rest was.
        const free = sealed(mesh) ? mesh : untouched(mesh, new Set([...mesh.source.keys()].filter((t) => mesh.source[t]! < 0)), rest), done = sealed(free) ? free : (closedParts(rest, [{ mesh }])?.[0]?.mesh ?? null);
        if (!done) continue;
        return { mesh: { ...rest, positions: done.positions, indices: done.indices, source: done.source.map((t) => (t < 0 ? -1 : rest.source[t]!)) }, why: null, face, room, takenMm3: taken };
      }
      return stop('unsafe');
    });
  } catch (e) {
    if (isFatal(e)) throw e;
    return stop('unsafe');
  }
}
/** Two corners that came to lie at one place, as numbers of a file are that, moved apart by a hair: a file joins them to one, and the part would touch itself there. Only new corners move. */
function untouched(mesh: Local, made: ReadonlySet<number>, before: TriMesh): Local {
  const { indices: x } = mesh, p = mesh.positions.slice(), keyOf = (q: ArrayLike<number>, v: number): string => `${q[3 * v]! + 0},${q[3 * v + 1]! + 0},${q[3 * v + 2]! + 0}`, first = new Map<string, number>(), twins = new Set<number>();
  for (let v = 0; 3 * v < p.length; v++) { const key = keyOf(p, v), o = first.get(key); if (o === undefined) first.set(key, v); else { twins.add(v); twins.add(o); } }
  if (!twins.size) return mesh;
  const old = new Set<string>(), at = new Set([...twins].map((v) => keyOf(p, v))), fresh = new Set<number>(), beside = new Map<number, Vec3>();
  for (let v = 0; 3 * v < before.positions.length; v++) { const key = keyOf(before.positions, v); if (at.has(key)) old.add(key); }
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    if (!twins.has(v)) continue;
    if (made.has(Math.floor(i / 3))) fresh.add(v);
    const t = i - (i % 3), sum = beside.get(v) ?? beside.set(v, [0, 0, 0]).get(v)!;
    for (const o of [1, 2]) { const w = x[t + (((i % 3) + o) % 3)]!; for (let c = 0; c < 3; c++) sum[c]! += p[3 * w + c]! - p[3 * v + c]!; }
  }
  const stays = new Set<string>();
  for (const v of twins) {
    const key = keyOf(mesh.positions, v), sum = beside.get(v), l = sum ? Math.hypot(...sum) : 0;
    // One of them stays where it is: one that was there before, or else the first.
    if (!fresh.has(v) || !l || (!old.has(key) && !stays.has(key))) { stays.add(key); continue; }
    for (let c = 0; c < 3; c++) p[3 * v + c]! += (HAIR_MM * sum![c]!) / l;
  }
  return { ...mesh, positions: p };
}
/** How long the line between skin and cut face is inside a box, mm. */
function seamLength({ positions: p, indices: x, source }: SourcedMesh, box: Box): number {
  const made = new Set<number>(), n = p.length / 3;
  for (const t of within({ positions: p, indices: x }, box, (q) => source[q] === -1)) for (let k = 0; k < 3; k++) made.add(x[3 * t + k]! * n + x[3 * t + ((k + 1) % 3)]!);
  let long = 0;
  for (const t of within({ positions: p, indices: x }, box, (q) => source[q] !== -1)) for (let k = 0; k < 3; k++) { const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!; if (made.has(b * n + a)) long += Math.hypot(...[0, 1, 2].map((c) => p[3 * a + c]! - p[3 * b + c]!)); }
  return long;
}
/** Without what the tool left loose; null when that is more than specks, or when the part is not closed any more. */
function withoutSpecks(mesh: Local, before: TriMesh): Local | null {
  const e = edges(mesh.indices);
  if (e.open.length || e.nonManifold.length || e.flipped.length) return null;
  const was = edges(before.indices).shells;
  if (e.shells === was) return mesh;
  const each = volumes(mesh, e.shell, e.shells), area = new Float64Array(e.shells), drop = new Set<number>();
  mesh.source.forEach((_, t) => { area[e.shell[t]!]! += triangleArea(mesh.positions, mesh.indices, t); });
  each.forEach((v, s) => { if (Math.abs(v) < SPECK_MM3 || (Math.abs(v) < FLAKE_MM3 && 2 * Math.abs(v) < FLAKE_MM * area[s]!)) drop.add(s); });
  if (e.shells - drop.size > was) return null;
  const stay = [...mesh.source.keys()].filter((t) => !drop.has(e.shell[t]!));
  return { ...only(mesh, stay), source: Int32Array.from(stay, (t) => mesh.source[t]!) };
}

export interface JointMeasure extends JointFace {
  /** The gap in the band behind the ledge of the seam, and behind the ramp: the middle one of all places, and the narrowest twentieth, mm. Null where there is no such place. */
  rimMm: number | null;
  insideMm: number | null;
  insideLeastMm: number | null;
  /** Pushed on along its way: how far it still goes until something in the band touches, and until something behind it does, mm; null when nothing would within 3 mm. */
  touchRimMm: number | null;
  touchInsideMm: number | null;
  /** Where that is. */
  insideAt: Vec3 | null;
}
/** How a joint closes, measured on the parts themselves. `way`: the way the part comes off. */
export function measureJoint(part: SourcedMesh, rest: SourcedMesh, sizes: Pick<JointRoomSizes, 'bandMm' | 'rampMm' | 'ledgeMm'>, { way = null, withinMm = 0.6, keep = [] }: RoomAsk = {}): JointMeasure | null {
  const c = contactOf(part, rest, withinMm, []);
  if (!c) return null;
  const deep = sizes.bandMm + sizes.rampMm, pad = deep + 1, box = c.box.map((v, i) => (i < 3 ? v - pad : v + pad)) as Box;
  const treeOf = (m: SourcedMesh, yes: (t: number) => boolean): TriTree => { const q = only(m, within(m, box, yes)); return new TriTree(q.positions, q.indices); };
  const skins = [part, rest].map((m) => treeOf(m, (t) => m.source[t] !== -1)), wholes = [part, rest].map((m) => treeOf(m, () => true));
  const under = (v: Vec3): number => Math.min(...skins.map((s) => s.nearest(...v, deep + 0.01)));
  const rim: number[] = [], inside: number[] = [];
  let touchRim = Infinity, touchInside = Infinity, insideAt: Vec3 | null = null;
  const pushed = (v: Vec3, onto: TriTree, dir: Vec3, b: number): void => {
    // From a hair behind the face, so that two that touch are met; what is met first counts.
    let first = Infinity;
    onto.ray([0, 1, 2].map((k) => v[k]! - 0.02 * dir[k]!), dir, (_, s, side) => { if (side < 0) first = Math.min(first, s - 0.02); }, 3);
    if (b <= deep) touchRim = Math.min(touchRim, Math.max(0, first));
    else if (first < touchInside) { touchInside = Math.max(0, first); insideAt = v; }
  };
  const w = way && unit(way), into = w && (w.map((q) => -q) as Vec3);
  const each = (m: SourcedMesh, other: number, samples: Iterable<Vec3>, dir: Vec3 | null): void => {
    for (const v of samples) {
      const b = under(v), d = wholes[other]!.nearest(...v, 2), pegs = keep.some((q) => atPeg(q, v));
      if (!pegs && b > 1.5 * sizes.ledgeMm + 0.2 && b < sizes.bandMm) rim.push(d);
      if (!pegs && b >= deep) inside.push(d);
      if (dir) pushed(v, wholes[other]!, dir, b);
    }
  };
  each(part, 1, c.samples, into);
  const back = contactOf(rest, part, withinMm, []);
  if (back) each(rest, 0, back.samples, w);
  const at = (list: number[], share: number): number | null => (list.length ? list.sort((a, b) => a - b)[Math.floor(share * (list.length - 1))]! : null), far = (v: number): number | null => (v === Infinity ? null : v);
  return { areaMm2: c.areaMm2, acrossMm: c.acrossMm, bent: c.bent, rimMm: at(rim, 0.5), insideMm: at(inside, 0.5), insideLeastMm: at(inside, 0.05), touchRimMm: far(touchRim), touchInsideMm: far(touchInside), insideAt };
}

/** A joint that touches behind its seam before the seam closes, for the check before printing. */
export interface InsideFirst { kind: 'inside-first'; part: number; on: number; other: number; /** How far the seam still stands open then, mm. */ mm: number; areaMm2: number; face: { positions: Float32Array; indices: Uint32Array }; centre: Vec3; look: Vec3 }
/** Rounding of a cut, and what a printer cannot tell apart, mm: less than this ahead of the seam is no fault. */
const AHEAD_MM = 0.05;
/** Around the place where it touches, this much is shown, mm. */
const SHOW_MM = 1.5;
/** All joints of the parts of a figure along the ways they go on. Gives up its turn between two of them. */
export function* insideFirst(parts: readonly { mesh: SourcedMesh; ways: readonly Vec3[] }[], sizes: Pick<JointRoomSizes, 'bandMm' | 'rampMm' | 'ledgeMm' | 'leastAcrossMm'>): Generator<void, InsideFirst[]> {
  const out: InsideFirst[] = [], boxes = parts.map(({ mesh }) => boxOf(mesh, (t) => mesh.source[t] === -1, 0.6));
  for (const [i, { mesh, ways }] of parts.entries()) for (const [k, other] of parts.entries()) {
    const way = ways[0];
    if (!way || i === k || [0, 1, 2].some((c) => !(boxes[i]![c]! <= boxes[k]![c + 3]! && boxes[k]![c]! <= boxes[i]![c + 3]!))) continue;
    yield;
    const m = measureJoint(mesh, other.mesh, sizes, { way });
    if (!m || m.acrossMm < sizes.leastAcrossMm || m.touchInsideMm === null || !m.insideAt || m.touchRimMm === null || m.touchRimMm - m.touchInsideMm < AHEAD_MM) continue;
    const at = m.insideAt, near = within(mesh, [...at, ...at].map((v, c) => v + (c < 3 ? -SHOW_MM : SHOW_MM)) as Box, (t) => mesh.source[t] === -1), list = near.length ? near : null;
    if (!list) continue;
    out.push({ kind: 'inside-first', part: i, on: i, other: k, mm: m.touchRimMm - m.touchInsideMm, areaMm2: list.reduce((s, t) => s + triangleArea(mesh.positions, mesh.indices, t), 0), face: only(mesh, list), centre: at, look: way.map((v) => -v) as Vec3 });
  }
  return out;
}
