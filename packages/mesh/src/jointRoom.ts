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
 * the way in. A part that is printed on a hidden flat face comes out wider at the edge of it, as a first layer does: `plate` gives the other
 * more room just there. `measureJoint` says how wide a joint is at its rim and inside, and where the two touch first while one is pushed on.
 */
import { closedParts, sealed } from './cleanSplit';
import { prepare, read, concat, type Local, type Own } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import { edges, triangleArea, volumes } from './topology';
import { frameOf, type PullPeg } from './pull';
import { toTriangle, TriTree } from './tree';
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
  /** The gap round the edge of a flat face that the other part is printed on: within so far of that edge, mm, and how wide, mm; evenly in between, and nothing beyond the last. */
  plateMm: readonly (readonly [within: number, gap: number])[];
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
  /** The rest as it was cut, when it was finished since (holes, pegs, a room inside): there the two parts meet, and the skin is known by it. */
  plain?: SourcedMesh;
  /** What the two were cut from. Only by that is a flake on the face known to be one that the cut made; without it every sheet is a wall. */
  before?: TriMesh;
  /** Pegs, pins and tapers that the rest got since: they are left alone, with what they stand on. */
  solids?: readonly TriMesh[];
  /** The way down of the part, which is printed on a face of this joint: only the room round the edge of that face is made then (`plateMm`), beside what the joint has already. */
  plate?: Vec3;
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
/** A flake that a cut made on its face is thinner than this, mm, and has a slit narrower than that behind it. */
const THIN_MM = 0.1, SLIT_MM = 0.15;
/** A face whose far side leans away from it by more than this (a cosine) is no wall but the edge of a wedge, so near the seam as a wall has to be thick, and a little. */
const WEDGE_COS = 0.8, WEDGE_SHARE = 1.25;
/** The places looked at on a face lie no further apart than this, mm; for the size and bend of a very large joint so many are enough. */
const PLACE_MM = 0.8, ENOUGH_MM2 = 60000, COARSE = 100000;
/** So many corners of a grid and steps of a tool at most at once, about 300 MB with all that belongs to them: enough for a joint of 11 cm each way. One that needs more goes tile by tile, each so large, mm. */
const MOST_CELLS = 1.2e7, MOST_STEPS = 8e6, TILE_MM = 32;
/** A joint larger than this gets no room, mm2: more than half a ball as wide as the plate of the printers, 256 mm, and what the memory was measured for. */
const MOST_FACE_MM2 = 130000;
/** Tiles reach this far beyond a step of the tool into each other, mm, as the tool of each closes within the last step before its edge and is thin there; and they see so much more around: further than one place has a say in the gap at another. Each goes a hair deeper than the last, so that no two surfaces lie in one another. */
const OVER_MM = 0.3, AROUND_MM = 3.5, HAIR_DEEP_MM = 0.001;
/** A tile that is nowhere near skin that is seen has cells so many times as large: its gap is even, and the rim is not touched there. Its steps stay, or the thin tool would get holes. */
const COARSER_CELL = 2;
/** The tool of a tile is this exact, mm, and loses corners that change it by less; less exact where the tile is nowhere near skin that is seen. */
const EVEN_MM = 0.01, EVEN_INSIDE_MM = 0.03;
/** So much of a joint has to go without room, because the wall behind it is thin, before that is said. */
const HELD_SHARE = 0.2, MOST_LACKS = 0.9;
/** Where thin walls hold the gap back it changes no faster than this, rise over run: no step in the hidden face, and no bite. */
const GENTLE = 0.4;
/** What was made is looked at again: where a wall thinner than it may be was still carved, by more than so much, mm, it is made once more with nothing taken so far around it, mm, each time further.
 * Only at the pointed edge of a seam, where no wall can be so thick, dust is passed over, a triangle under so much, mm2, and what is left at the end may add up to a spot of 0.2 by 0.2 mm, half as wide as a line that is printed. Everywhere else every triangle counts, and nothing may be left but rounding. */
const BITTEN_MM = 0.003, BITTEN_MM2 = 0.002, LEFT_MM2 = 0.05, ROUNDING_MM2 = 1e-4, AROUND_BITE_MM = [0.6, 0.9, 1.3, 1.8, 1.8, 1.8, 1.8, 1.8] as const;
/** So far beside a place its wall is looked at once more, mm. */
const ASIDE_MM = 0.01;
/** So far two corners at one place are moved apart, mm. */
const HAIR_MM = 0.002;
/** Thicker than any room needs, mm. */
const PLENTY_MM = 9;
/** Less than this off the whole face, mm on average, is next to nothing: the joint stays as it was. Whatever room is wanted, or a smaller one would count for more. */
const NOTHING_MM = 0.0007;
/** What a tool leaves loose goes when it is this small, mm3, or a flake: this thin, mm, and not large, mm3. Never when it has skin that was there before, more than so much, mm2. */
const SPECK_MM3 = 0.05, FLAKE_MM = 0.3, FLAKE_MM3 = 3, SKIN_MM2 = 0.05;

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

/** The gap wanted round the edge of the face that the other part is printed on, `off` mm from that edge and `under` mm from the seam that is seen: the band along the seam stays as it is. */
export function plateGapAt(off: number, under: number, s: JointRoomSizes): number {
  const list = s.plateMm, i = list.findIndex(([mm]) => off <= mm), [far, gap] = list[i] ?? [0, -0.1], [near, wide] = list[i - 1] ?? [0, gap];
  return Math.max(-0.1, Math.min(i > 0 ? wide + ((gap - wide) * (off - near)) / (far - near) : gap, under - s.wallMm, s.slope * (under - s.bandMm)));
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
const ALL: Box = [-Infinity, -Infinity, -Infinity, Infinity, Infinity, Infinity];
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
/** A triangle in pieces with no side longer than `mm`: the middle of each, its size, and its corners. Of one that is partly outside `box`, only what may lie in it. */
function* pieces(p: Float32Array, x: Uint32Array, t: number, mm: number, box?: Box): Generator<{ at: Vec3; mm2: number; q: number[] }> {
  const work: number[][] = [[0, 1, 2].flatMap((k) => { const v = 3 * x[3 * t + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; })];
  for (let q = work.pop(); q; q = work.pop()) {
    const o = q;
    if (box && [0, 1, 2].some((c) => Math.max(o[c]!, o[c + 3]!, o[c + 6]!) < box[c]! || Math.min(o[c]!, o[c + 3]!, o[c + 6]!) > box[c + 3]!)) continue;
    const long = [0, 3, 6].map((a) => { const b = (a + 3) % 9; return Math.hypot(o[a]! - o[b]!, o[a + 1]! - o[b + 1]!, o[a + 2]! - o[b + 2]!); }), most = Math.max(...long);
    if (most <= mm) {
      const [ux, uy, uz, vx, vy, vz] = [o[3]! - o[0]!, o[4]! - o[1]!, o[5]! - o[2]!, o[6]! - o[0]!, o[7]! - o[1]!, o[8]! - o[2]!];
      yield { at: [(o[0]! + o[3]! + o[6]!) / 3, (o[1]! + o[4]! + o[7]!) / 3, (o[2]! + o[5]! + o[8]!) / 3], mm2: Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2, q: o };
      continue;
    }
    // Halved across its longest side: the corner opposite goes to both.
    const a = 3 * long.indexOf(most), b = (a + 3) % 9, c = (a + 6) % 9, A = o.slice(a, a + 3), B = o.slice(b, b + 3), C = o.slice(c, c + 3), M = A.map((v, k) => (v + B[k]!) / 2);
    work.push([...A, ...M, ...C], [...M, ...B, ...C]);
  }
}
/** Whether a place is inside a closed surface. */
function insideOf(tree: TriTree, v: Vec3): boolean {
  let near = Infinity, out = false;
  tree.ray(v, [0.5773, 0.5211, 0.6286], (_, s, side) => { if (s < near) { near = s; out = side >= 0; } }, 1e5);
  return near < Infinity && out;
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

/** Two faces belong to one joint only when they look at each other: the way of one is against that of the other by this much at least (a cosine). */
const FACING_COS = 0.5;
/** Whether a face lies against another one near a place, that looks at it. One that is as near but looks elsewhere is of another cut, or the far side of a thin wall. */
function facedBy(face: TriMesh, reach: number): (at: Vec3, out: Vec3) => boolean {
  const { positions: p, indices: x } = face, tree = new TriTree(p, x), ways = Array.from({ length: x.length / 3 }, (_, t) => normalOf(p, x, t));
  return (at, out) => {
    const [, t] = tree.near(at[0], at[1], at[2], reach);
    if (t < 0) return false;
    if (dot(ways[t]!, out) < -FACING_COS) return true;
    let met = false;
    tree.query(at[0] - reach, at[1] - reach, at[2] - reach, at[0] + reach, at[1] + reach, at[2] + reach, (o) => { if (!met && dot(ways[o]!, out) < -FACING_COS && toTriangle(p, 3 * x[3 * o]!, 3 * x[3 * o + 1]!, 3 * x[3 * o + 2]!, at[0], at[1], at[2]) < reach * reach) met = true; });
    return met;
  };
}
interface Contact extends JointFace { samples: Vec3[]; /** The direction of the face at each, and how much of it each stands for, mm2. */ out: Vec3[]; each: number[]; /** How far apart they are at most, mm. */ apart: number; box: Box }
/** Where the hidden face of a part lies against that of the other: only faces made by a cut (`source` -1) that look at each other count. */
function contactOf(part: SourcedMesh, rest: SourcedMesh, reach: number, keep: readonly KeptBox[]): Contact | null {
  const made = (m: SourcedMesh) => (t: number): boolean => m.source[t] === -1;
  if (!part.source.includes(-1) || !rest.source.includes(-1)) return null;
  const mine = boxOf(part, made(part), reach), theirs = within(rest, mine, made(rest));
  if (!theirs.length) return null;
  const face = only(rest, theirs), faced = facedBy(face, reach), list = within(part, boxOf(face, () => true, reach), made(part)), { positions: p, indices: x } = part;
  const whole = list.reduce((s, t) => s + triangleArea(p, x, t), 0), apart = whole > ENOUGH_MM2 ? Math.max(PLACE_MM, Math.sqrt((2 * whole) / COARSE)) : PLACE_MM;
  const sum: Vec3 = [0, 0, 0], samples: Vec3[] = [], out: Vec3[] = [], each: number[] = [], box: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let area = 0;
  for (const t of list) {
    const n = normalOf(p, x, t);
    for (const { at, mm2, q } of pieces(p, x, t, apart)) {
      if (!faced(at, n) || keep.some((b) => atPeg(b, at))) continue;
      area += mm2;
      for (let k = 0; k < 3; k++) { sum[k]! += mm2 * n[k]!; box[k] = Math.min(box[k]!, q[k]!, q[k + 3]!, q[k + 6]!); box[k + 3] = Math.max(box[k + 3]!, q[k]!, q[k + 3]!, q[k + 6]!); }
      samples.push(at);
      out.push(n);
      each.push(mm2);
    }
  }
  return area > 0 ? { each, apart, areaMm2: area, acrossMm: Math.sqrt((4 * area) / Math.PI), bent: Math.max(0, 1 - Math.hypot(...sum) / area), samples, out, box } : null;
}
/** Only what of it is so near to a line; null when nothing is. */
function nearOnly(c: Contact, line: TriTree, mm: number): Contact | null {
  const yes = c.samples.flatMap((q, i) => (line.nearest(q[0], q[1], q[2], mm) < mm ? [i] : [])), box: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const i of yes) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k]!, c.samples[i]![k]! - c.apart); box[k + 3] = Math.max(box[k + 3]!, c.samples[i]![k]! + c.apart); }
  return yes.length ? { ...c, box, samples: yes.map((i) => c.samples[i]!), out: yes.map((i) => c.out[i]!), each: yes.map((i) => c.each[i]!), areaMm2: yes.reduce((s, i) => s + c.each[i]!, 0) } : null;
}
/** How large and how bent the joint of two parts is; null when their hidden faces do not meet. */
export function jointFace(part: SourcedMesh, rest: SourcedMesh, { withinMm = 0.5, keep = [] }: RoomAsk = {}): JointFace | null {
  const c = contactOf(part, rest, withinMm, keep);
  return c && { areaMm2: c.areaMm2, acrossMm: c.acrossMm, bent: c.bent };
}

/** What lies within the first layer over the plate, mm, and looks at it, is printed on it; so much of a joint there counts, mm2. A support this near holds a face, mm. */
const LAYER_MM = 0.2, DOWN_COS = 0.9, LIES_MM2 = 2, HELD_MM = 0.6;
/**
 * Whether a part is printed on the face of its joint with another: on the plate, `down` being its way down, or on a support of its own (`support`,
 * where it is beside the part). Room there would leave a thin rim to print on, with all the rest in the air above it.
 */
export function liesOnJoint(part: SourcedMesh, other: SourcedMesh, down: Vec3, withinMm = 0.5, support?: TriMesh): boolean {
  const c = contactOf(part, other, withinMm, []);
  if (!c) return false;
  const n = unit(down), p = part.positions, held = support?.indices.length ? new TriTree(support.positions, support.indices) : null;
  let low = -Infinity, on = 0;
  for (const v of part.indices) low = Math.max(low, p[3 * v]! * n[0] + p[3 * v + 1]! * n[1] + p[3 * v + 2]! * n[2]);
  c.samples.forEach((q, i) => { if ((dot(q, n) > low - LAYER_MM && dot(c.out[i]!, n) > DOWN_COS) || (held && held.nearest(q[0], q[1], q[2], HELD_MM) < HELD_MM)) on += c.each[i]!; });
  return on > LIES_MM2;
}

/**
 * The edge of the face a part is printed on, where that face and the one beside it are both hidden: the first layer comes out wider there, and
 * what comes out wider jams. Null when it does not stand on such a face. A peg it stands on is no such face (`keep`).
 */
function plateEdge(part: SourcedMesh, down: Vec3, keep: readonly KeptBox[]): TriTree | null {
  const { positions: p, indices: x, source } = part, d = unit(down), n = p.length / 3, on = new Set<number>(), sides = new Set<number>(), pos: number[] = [];
  let low = -Infinity, area = 0;
  for (const v of x) low = Math.max(low, p[3 * v]! * d[0] + p[3 * v + 1]! * d[1] + p[3 * v + 2]! * d[2]);
  source.forEach((from, t) => {
    if (from !== -1 || [0, 1, 2].some((k) => { const v = 3 * x[3 * t + k]!; return p[v]! * d[0] + p[v + 1]! * d[1] + p[v + 2]! * d[2] < low - LAYER_MM; })) return;
    const mid = [0, 1, 2].map((c) => [0, 1, 2].reduce((s, k) => s + p[3 * x[3 * t + k]! + c]! / 3, 0)) as Vec3;
    if (keep.some((b) => atPeg(b, mid))) return;
    on.add(t);
    if (dot(normalOf(p, x, t), d) > DOWN_COS) area += triangleArea(p, x, t);
    for (let k = 0; k < 3; k++) sides.add(x[3 * t + k]! * n + x[3 * t + ((k + 1) % 3)]!);
  });
  if (area < LIES_MM2) return null;
  source.forEach((from, t) => {
    if (from !== -1 || on.has(t)) return;
    for (let k = 0; k < 3; k++) { const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!; if (sides.has(b * n + a)) sliver(pos, p, a, b, x[3 * t + ((k + 2) % 3)]!); }
  });
  return treeOfSlivers(pos);
}

export type NoRoomWhy = /** The two do not meet. */ 'apart' | /** Too small a joint: it touches all over. */ 'small' | /** It would not have come out sound. */ 'unsafe' | /** All of it is band. */ 'narrow' | /** The wall behind it is as thin as it may be. */ 'thin' | /** Larger than there is memory for. */ 'large';
export type RoomMade<M> = { mesh: M; why: null; face: JointFace; room: JointRoom; takenMm3: number; /** A good part of it stays snug, as the wall there is as thin as it may be. */ thin?: true } | { mesh: M; why: NoRoomWhy; face: JointFace | null };
/** The rest with room behind the seam where a part lies against it. As it was, and why, where that cannot be had: nothing is ever half done. */
export function withRoom<M extends SourcedMesh>(engine: Engine, rest: M, part: SourcedMesh, sizes: JointRoomSizes, ask: RoomAsk = {}): RoomMade<M> {
  const { withinMm = 0.5, keep = [], plain = rest, before, solids = [] } = ask, way = ask.way ? unit(ask.way) : null, whole = contactOf(part, plain, withinMm, keep);
  if (!whole) return { mesh: rest, why: 'apart', face: null };
  const foot = ask.plate ? plateEdge(part, ask.plate, keep) : null, footMm = ask.plate ? Math.max(...sizes.plateMm.map(([mm]) => mm)) : 0, contact = foot ? nearOnly(whole, foot, footMm) : whole;
  const face: JointFace = { areaMm2: contact?.areaMm2 ?? whole.areaMm2, acrossMm: whole.acrossMm, bent: whole.bent }, usual = roomFor(face, sizes);
  if (!usual) return { mesh: rest, why: 'small', face };
  if (!contact || (ask.plate && !foot)) return { mesh: rest, why: 'narrow', face };
  const room: JointRoom = foot ? { rimMm: 0, roomMm: Math.max(...sizes.plateMm.map(([, mm]) => mm)) } : usual;
  const stop = (why: NoRoomWhy): RoomMade<M> => ({ mesh: rest, why, face });
  if (face.areaMm2 > MOST_FACE_MM2) return stop('large');
  const most = Math.max(room.rimMm, room.roomMm), pad = INTO_MM + 2 * CELL_MM, box = contact.box.map((v, i) => (i < 3 ? v - pad : v + pad)) as Box, deep = sizes.bandMm + sizes.rampMm + sizes.wallMm;
  const near = only(part, within(part, box.map((v, i) => (i < 3 ? v - 2 : v + 2)) as Box, () => true)), wide = box.map((v, i) => (i < 3 ? v - 3 : v + 3)) as Box, back = within(rest, wide, () => true), behind = only(rest, back), wall = new TriTree(behind.positions, behind.indices), had: Behind = { tree: wall, mesh: behind, hidden: (t) => rest.source[back[t]!] === -1 };
  const seam = seamOf(plain, box), was = before && lazy(() => { const list = within(before, wide, () => true); return { tree: new TriTree(before.positions, before.indices), any: list.length > 0 }; });
  /** Within the pointed edge of the seam. */
  const bySeam = (q: Vec3): boolean => !!seam && seam.nearest(q[0], q[1], q[2], WEDGE_SHARE * sizes.wallMm) < WEDGE_SHARE * sizes.wallMm;
  /** How thick the wall is behind a place on the face, as if both of its faces gave way and it stayed `wallMm`: then each can spare half of what is more. */
  const thick = (at: Vec3, out: Vec3, of = had): number => {
    const [u, w] = frameOf(out), found = thickAt(at, out, of);
    // A ray that goes just through the side between two triangles may miss both, and see no far side where there is one: another, a hair beside it, does not.
    return found.far ? found.mm : Math.min(found.mm, thickAt([0, 1, 2].map((k) => at[k]! + ASIDE_MM * (u[k]! + 0.61 * w[k]!)) as Vec3, out, of).mm);
  };
  const thickAt = (from: Vec3, out: Vec3, { tree, mesh, hidden: made }: Behind): { mm: number; far: boolean } => {
    const met: { s: number; t: number; side: number }[] = [];
    tree.ray(from.map((v, k) => v - 0.02 * out[k]!) as Vec3, out, (t, s, side) => { met.push({ s, t, side }); }, 3);
    met.sort((a, b) => a.s - b.s);
    const hidden = (m: { t: number }): boolean => made(m.t);
    // From the first way in to the way out of it; without a way in within the reach of a joint it is none of this one's. A cut leaves flakes on
    // its face with a slit behind: what lies behind that is what has to hold. It is one only when the slit was solid before the cut.
    let first = met.findIndex((m) => m.side < 0), end = met.findIndex((m) => m.side >= 0);
    for (let next = 0; end >= 0 && was; ) {
      next = met.findIndex((m, i) => i > end && m.side < 0);
      const into = first >= 0 && first < end ? met[first]!.s : 0;
      if (next < 0 || met[end]!.s - into >= THIN_MM || met[next]!.s - met[end]!.s >= SLIT_MM || !hidden(met[end]!) || !hidden(met[next]!)) break;
      const slit = (met[end]!.s + met[next]!.s) / 2 - 0.02;
      if (!was().any || !insideOf(was().tree, from.map((v, k) => v + slit * out[k]!) as Vec3)) break;
      first = next;
      end = met.findIndex((m, i) => i > next && m.side >= 0);
    }
    if (end < 0) return { mm: !met.length || (first >= 0 && met[first]!.s <= withinMm + 0.5) ? 3 : PLENTY_MM, far: false };
    const far = met[end]!, lean = Math.abs(dot(normalOf(mesh.positions, mesh.indices, far.t), out)), mm = Math.max(0, far.s - (first >= 0 && first < end ? met[first]!.s : 0)) * lean;
    if (hidden(far)) return { mm, far: true };
    // A way out through skin that is seen: that stays where it is, so this face alone can spare all that is more. The edge of a wedge, where skin
    // and face run together at the seam, is no wall.
    if (lean < WEDGE_COS && bySeam(from)) return { mm: PLENTY_MM, far: true };
    return { mm: 2 * mm - sizes.wallMm, far: true };
  };
  /** A fold no thicker than a flake where the tools of two tiles cross, over a wall that was more than thick enough for all of the room: it holds nothing. */
  const foldAt = (q: Vec3, mm: number): boolean => {
    if (mm >= THIN_MM || tiles.length < 2) return false;
    const [, t] = wall.near(q[0], q[1], q[2], most + 0.5);
    return t >= 0 && thick(q, normalOf(behind.positions, behind.indices, t).map((v) => -v) as Vec3) > sizes.wallMm + 2 * most;
  };
  /** Where what was made has a wall thinner than it may be that was carved: places between those looked at first, in folds and at narrow bridges. */
  const bitten = (made: Local): { at: Vec3[]; atSeam: number; away: number } => {
    const list = within(made, wide, () => true), mesh = only(made, list), now: Behind = { tree: new TriTree(mesh.positions, mesh.indices), mesh, hidden: (t) => { const from = made.source[list[t]!]!; return from < 0 || rest.source[from] === -1; } }, at: Vec3[] = [];
    let atSeam = 0, away = 0;
    const found = (q: Vec3, a: number, dust: boolean): void => {
      if (!bySeam(q)) away += a;
      else if (dust) return;
      else atSeam += a;
      at.push(q);
    };
    list.forEach((from, t) => {
      const dust = triangleArea(mesh.positions, mesh.indices, t) < BITTEN_MM2;
      // From the other side as well: a groove there may be so narrow that no place on this one lies behind it.
      if (made.source[from]! >= 0) {
        const into = normalOf(mesh.positions, mesh.indices, t).map((v) => -v) as Vec3;
        for (const { at: q, mm2: a } of pieces(mesh.positions, mesh.indices, t, PLACE_MM)) {
          let end = sizes.wallMm - BITTEN_MM, on = -1;
          now.tree.ray(q.map((v, k) => v + ASIDE_MM * into[k]!) as Vec3, into, (o, far, side) => { if (side >= 0 && far + ASIDE_MM < end) { end = far + ASIDE_MM; on = o; } }, end);
          if (on < 0 || made.source[list[on]!]! >= 0) continue;
          const there = q.map((v, k) => v + end * into[k]!) as Vec3, lean = Math.abs(dot(normalOf(mesh.positions, mesh.indices, on), into));
          if ((lean < WEDGE_COS && bySeam(there)) || wall.nearest(there[0], there[1], there[2], BITTEN_MM) < BITTEN_MM) continue;
          // The underside of a flake that the cut made: what has to hold lies behind the slit.
          if (end < THIN_MM && rest.source[made.source[from]!] === -1 && thick(there, normalOf(mesh.positions, mesh.indices, on).map((v) => -v) as Vec3, now) >= sizes.wallMm - BITTEN_MM) continue;
          found(there, a, dust);
        }
        return;
      }
      const out = normalOf(mesh.positions, mesh.indices, t).map((v) => -v) as Vec3;
      for (const { at: q, mm2: a } of pieces(mesh.positions, mesh.indices, t, PLACE_MM)) {
        if (wall.nearest(q[0], q[1], q[2], BITTEN_MM) < BITTEN_MM) continue;
        const mm = thick(q, out, now);
        if (mm < sizes.wallMm - BITTEN_MM && !foldAt(q, mm)) found(q, a, dust);
      }
    });
    return { at, atSeam, away };
  };
  // Round the edge of a face on the plate it goes by how far the seam is, not the skin: the hair behind a head may be thin all over, and `thick` looks after what a wall can spare.
  const line = foot && seamOf(plain, box.map((v, i) => (i < 3 ? v - deep : v + deep)) as Box);
  /** The gap wanted at a place. */
  const wantAt = (q: Vec3, along: number): number => (foot ? plateGapAt(foot.nearest(q[0], q[1], q[2], footMm + 0.01), line?.nearest(q[0], q[1], q[2], deep) ?? Infinity, sizes) : gapAt(under.nearest(q[0], q[1], q[2], deep), along, room, sizes));
  const solid = new Signed(near.positions, near.indices, way, sizes.alongCos);
  const seen = within(plain, box.map((v, i) => (i < 3 ? v - deep : v + deep)) as Box, (t) => plain.source[t] !== -1), skin = only(plain, seen), under = new TriTree(skin.positions, skin.indices);
  let inner = 0, wants = 0, snug = 0;
  const thicks = contact.samples.map((q, i) => {
    const gap = wantAt(q, 0), mm = thick(q, contact.out[i]!);
    if (gap > room.rimMm + 0.02) inner += contact.each[i]!;
    if (gap > 0.03) { wants += contact.each[i]!; if ((mm - sizes.wallMm) / 2 - 0.05 < gap / 2) snug += contact.each[i]!; }
    return mm;
  }), first = Math.max(sizes.stepMm[0], Math.min(sizes.stepMm[1], sizes.stepShare * face.acrossMm));
  if (inner / face.areaMm2 < 0.02 && !room.rimMm) return stop('narrow');
  // Nothing to be had anywhere: the wall is as thin as it may be behind all of it.
  if (snug > 0.98 * wants) return stop('thin');
  const tiles = tilesOf(part, box, first, contact);
  /** How much of the room that was wanted is not there in what was made, whatever kept it, as a share: less than half of the gap counts as none. */
  const lacking = (made: Local): number => {
    const face = only(made, within(made, wide, (t) => { const from = made.source[t]!; return from < 0 || rest.source[from] === -1; })), tree = new TriTree(face.positions, face.indices);
    let all = 0, none = 0;
    contact.samples.forEach((q, i) => {
      const gap = wantAt(q, 0);
      if (gap <= 0.03 || keep.some((b) => atPeg(b, q))) return;
      all += contact.each[i]!;
      if (tree.nearest(q[0], q[1], q[2], gap) < gap / 2) none += contact.each[i]!;
    });
    return all ? none / all : 0;
  };
  /** What a tile takes off: more than nothing goes, for all the rest has there. Null where no room is wanted. */
  const fieldOf = (tile: Tile, bites: readonly Bite[]): { box: Box; exact: number; step: number; field: (q: Vec3) => number; axes: [number, number, number]; again: (step: number, wall: number) => void } | null => {
    const { box, own: core, deeper } = tile, places = tile.list ? placesOf(part, tile.list, box, plain, withinMm, keep, thick) : { samples: contact.samples, outs: contact.out, thicks };
    if (!places.samples.length) return null;
    // What gap is wanted where, on the corners of a grid of small cells: read evenly between them, and nowhere rising steeply. A gap that jumps from one
    // place to the next, as the two parts themselves have it at every edge, makes a tool that runs through itself.
    const inner = tile.list !== undefined && places.samples.every((q) => under.nearest(q[0], q[1], q[2], deep + BESIDE_MM + INTO_MM) > deep + BESIDE_MM + INTO_MM - 0.01), cell = CELL_MM * (inner ? COARSER_CELL : 1), aside = BESIDE_MM + cell - CELL_MM; // the corners of a larger cell are further off the face
    const n = [0, 1, 2].map((k) => Math.ceil((box[k + 3]! - box[k]!) / cell) + 2) as Vec3, line = n[0], slab = n[0] * n[1], round = Math.ceil((aside + INTO_MM) / cell), beside = new Float32Array(slab * n[2]).fill(Infinity), walls = new Float32Array(slab * n[2]).fill(Infinity), nearest = new Float32Array(slab * n[2]).fill(PLENTY_MM);
    for (const [s, q] of places.samples.entries()) {
      // The least of the places around counts, so that a narrow bridge is not missed between two.
      const wall = places.thicks[s]!, [u, v, w] = places.outs[s]!, x = (q[0] - box[0]) / cell, y = (q[1] - box[1]) / cell, z = (q[2] - box[2]) / cell, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
      const a0 = Math.max(0, i - round + 1), a1 = Math.min(n[0] - 1, i + round);
      for (let c = Math.max(0, k - round + 1); c <= Math.min(n[2] - 1, k + round); c++) for (let b = Math.max(0, j - round + 1); b <= Math.min(n[1] - 1, j + round); b++) for (let a = a0, o = c * slab + b * line + a, e = (b - y) ** 2 + (c - z) ** 2; a <= a1; a++, o++) {
        const d = (a - x) ** 2 + e;
        if (d < beside[o]!) { beside[o] = d; nearest[o] = wall; }
        if (wall < walls[o]! && d < WALL_ALONG2 + WALL_ACROSS2) { const off = (a - x) * u + (b - y) * v + (c - z) * w; if (off * off < WALL_ACROSS2 && d - off * off < WALL_ALONG2) walls[o] = wall; }
      }
    }
    // Beside the joint the wall goes on as it is at its edge.
    walls.forEach((v, o) => { if (v === Infinity) walls[o] = nearest[o]!; });
    const none: number[] = [];
    for (const { at: q, mm, bare } of bites) {
      const lo = q.map((v, k) => Math.max(0, Math.ceil((v - mm - box[k]!) / cell))), hi = q.map((v, k) => Math.min(n[k]! - 1, Math.floor((v + mm - box[k]!) / cell)));
      for (let c = lo[2]!; c <= hi[2]!; c++) for (let b = lo[1]!; b <= hi[1]!; b++) for (let a = lo[0]!; a <= hi[0]!; a++) if (Math.hypot(box[0] + a * cell - q[0], box[1] + b * cell - q[1], box[2] + c * cell - q[2]) <= mm) { const o = c * slab + b * line + a; walls[o] = 0; if (bare) none.push(o); }
    }
    const long = [0, 1, 2].map((k) => core[k + 3]! - core[k]!), X = long.indexOf(Math.max(...long)), Y = (X + 1) % 3, Z = (X + 2) % 3, v: Vec3 = [0, 0, 0];
    // Nowhere wanted: so much less than nothing that there is no tool at all.
    const wished = beside.map((d) => Math.max(-INTO_MM - cell, aside - cell * Math.sqrt(d))), live: number[] = [];
    for (let c = 0, o = 0; c < n[2]; c++) for (let b = 0; b < n[1]; b++) for (let a = 0; a < n[0]; a++, o++) {
      if (wished[o]! <= -INTO_MM - cell) continue;
      if (a && b && c && a < n[0] - 1 && b < n[1] - 1 && c < n[2] - 1) live.push(o);
      if (wished[o]! <= -INTO_MM) continue;
      const q: Vec3 = [box[0] + a * cell, box[1] + b * cell, box[2] + c * cell], found = solid.at(q, 2 * INTO_MM);
      if (found) wished[o] = Math.min(wished[o]!, wantAt(q, found[1]));
    }
    const before = [-1, 0, 1].flatMap((c) => [-1, 0, 1].flatMap((b) => [-1, 0, 1].map((a) => [a, b, c] as Vec3))).slice(0, 13).map((q) => ({ o: q[2] * slab + q[1] * line + q[0], mm: cell * Math.hypot(...q) }));
    /** Nowhere rising faster than `steep`. There and back over the corners that matter, each from the 13 beside it that were there before. */
    const eased = (out: Float32Array, steep: number): Float32Array => {
      for (const to of [1, -1]) for (let i = 0; i < live.length; i++) {
        const o = live[to > 0 ? i : live.length - 1 - i]!;
        let v = out[o]!;
        for (const w of before) v = Math.min(v, out[o + to * w.o]! + steep * w.mm);
        out[o] = v;
      }
      return out;
    };
    /** The gap wanted at each corner where a wall keeps `wallMm`: of one between two hidden faces both may give way, each half of what it can spare. */
    const gaps = (wallMm: number): Float32Array => {
      const spare = eased(walls.map((v) => Math.max(0, (v - wallMm) / 2) - 0.05), GENTLE);
      const gap = wished.map((v, o) => Math.min(v, spare[o]!));
      for (const o of none) gap[o] = -INTO_MM - cell;
      return eased(gap, STEEP);
    };
    let wanted = gaps(sizes.wallMm), step = first;
    const made = {
      exact: !tile.list ? 0.03 * first : inner ? EVEN_INSIDE_MM : EVEN_MM,
      box: [core[X]!, core[Y]!, core[Z]!, core[X + 3]!, core[Y + 3]!, core[Z + 3]!] as Box, step, axes: [X, Y, Z] as [number, number, number],
      again: (by: number, wallMm: number): void => { step = by; made.step = step; if (wallMm > sizes.wallMm) wanted = gaps(wallMm); },
      field: (q: Vec3): number => {
        v[X] = q[0]; v[Y] = q[1]; v[Z] = q[2];
        const x = (v[0] - box[0]) / cell, y = (v[1] - box[1]) / cell, z = (v[2] - box[2]) / cell, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
        if (i < 0 || j < 0 || k < 0 || i >= n[0] - 1 || j >= n[1] - 1 || k >= n[2] - 1) return -step;
        const g = x - i, h = y - j, on = (e: number): number => wanted[e]! + g * (wanted[e + 1]! - wanted[e]!), flat = (e: number): number => on(e) + h * (on(e + line) - on(e)), o = k * slab + j * line + i, low = flat(o), gap = low + (z - k) * (flat(o + slab) - low);
        if (gap <= -INTO_MM - 0.01) return -step;
        const far = solid.far(v, Math.max(INTO_MM, gap) + step);
        return Math.min(far + INTO_MM, gap - (gap > deeper ? deeper : 0) - far);
      },
    };
    return made;
  };
  const old = seamOf(rest, ALL), held = new Held(), /** Skin this far from the seam may go, where the rim is open right through to it: a face that meets the skin at 30 degrees. */ edge = 2 * room.rimMm + SKIN_MM;
  try {
    return withSolids((own: Own): RoomMade<M> => {
      const { originalId, bodies } = prepare(engine, rest, own), stay = solids.flatMap((m) => { const one = own(new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }))); return onto(m, contact).map((v) => own(one.translate(v))); }), pegs = [...stay, ...keep.map(({ at, axes: [u, w, z], half }) => own(own(engine.Manifold.cube([2 * half[0], 2 * half[1], 2 * half[2]], true)).transform([...u, 0, ...w, 0, ...z, 0, ...at, 1] as Parameters<Manifold['transform']>[0])))];
      // Where the steps of the tool meet the edge of a face just so, two corners come to lie at one place: other steps do not.
      const bites = new Bites();
      let last: { share: number; tools: (Manifold | null)[]; seen: number } | null = null;
      for (let i = 0, round = 0; i < AGAIN.length; ) {
        const [share, more] = AGAIN[i]!, same: typeof last = last?.share === share ? last : null;
        // One tile after the other, so that only its own grids are there at a time; and what is made anew goes before the next one.
        if (last && !same) for (const m of last.tools) held.free(m);
        const tools: (Manifold | null)[] = tiles.map((tile, k) => {
          // Only the tiles that a new bite lies in are made anew.
          if (same && !bites.all.some(({ at: q, mm }, b) => b >= same.seen && q.every((v, c) => v > tile.box[c]! - mm && v < tile.box[c + 3]! + mm))) return same.tools[k]!;
          held.free(same?.tools[k] ?? null);
          const f = fieldOf(tile, bites.all);
          if (!f) return null;
          const [X, Y, Z] = f.axes, to = new Array<number>(16).fill(0), [x0, y0, z0, x1, y1, z1] = f.box;
          f.again(share * first, more * sizes.wallMm);
          to[X] = to[4 + Y] = to[8 + Z] = to[15] = 1;
          return withSolids((now) => {
            const raw = now(engine.Manifold.levelSet(f.field, { min: [x0, y0, z0], max: [x1, y1, z1] }, f.step, 0, f.exact)), even = tile.list ? now(raw.simplify(f.exact)) : raw;
            return held.own(even.transform(to as Parameters<Manifold['transform']>[0]));
          });
        }), made = tools.filter((m) => m !== null);
        last = { share, tools, seen: bites.all.length };
        if (!made.length) return stop('narrow');
        let taken = 0;
        const loose: Vec3[] = [], all = withSolids((now) => {
          const whole = made.length > 1 ? now(engine.Manifold.union(made)) : made[0]!, tool = pegs.length ? now(whole.subtract(pegs.length > 1 ? now(engine.Manifold.union(pegs)) : pegs[0]!)) : whole, reach = tool.boundingBox();
          return bodies.map(({ part: own1, solid, volume }): Local | null => {
            const b = boxOf(own1, () => true, 0);
            if ([0, 1, 2].some((k) => b[k]! > reach.max[k]! || b[k + 3]! < reach.min[k]!)) return own1;
            const left = now(solid().subtract(tool)), mesh = withoutSpecks(read(left, originalId), own1, rest.source);
            if (Array.isArray(mesh)) { loose.push(...mesh); return null; }
            if (mesh) taken += volume - left.volume();
            return mesh;
          });
        });
        if (loose.length && round < AROUND_BITE_MM.length) {
          for (const at of loose) bites.add({ at, mm: AROUND_BITE_MM[round]!, bare: true });
          round++;
          continue;
        }
        if (all.includes(null)) { i++; continue; }
        const mesh = concat(all as Local[]), { at: still, atSeam, away } = bitten(mesh), gone = skinGone(rest, mesh, seam, edge, old);
        if (atSeam > LEFT_MM2 || away > ROUNDING_MM2 || gone.length) {
          if (round === AROUND_BITE_MM.length) return stop(gone.length ? 'unsafe' : 'thin');
          const mm = AROUND_BITE_MM[round]!, next: Bite[] = [...still.map((at) => ({ at, mm, bare: bites.near(at) })), ...gone.map((at) => ({ at, mm, bare: true }))];
          next.forEach((b) => bites.add(b));
          round++;
          continue;
        }
        const skinOf = (m: TriMesh, yes: (t: number) => boolean): number => { let s = 0; for (let t = 0; 3 * t < m.indices.length; t++) if (yes(t)) s += triangleArea(m.positions, m.indices, t); return s; };
        // Of the skin only a hair may go, along the seam where the face runs along the way in.
        const lost = skinOf(rest, (t) => rest.source[t] !== -1) - skinOf(mesh, (t) => mesh.source[t]! >= 0 && rest.source[mesh.source[t]!] !== -1);
        if (lost > 0.05 + 2 * room.rimMm * seamLength(rest, box) || !(taken > 0) || taken > 1.5 * most * face.areaMm2 + 1) return stop('unsafe');
        // Next to nothing in the way: it had this room already.
        if (taken < NOTHING_MM * face.areaMm2) return stop('narrow');
        // Closed also as it will be saved, where the rest was.
        const free = sealed(mesh) ? mesh : untouched(mesh, new Set([...mesh.source.keys()].filter((t) => mesh.source[t]! < 0)), rest), done = sealed(free) ? free : (closedParts(rest, [{ mesh }])?.[0]?.mesh ?? null);
        // What was mended is looked at once more: mending may not cost any skin either.
        if (!done || (done !== mesh && skinGone(rest, done, seam, edge, old).length)) { i++; continue; }
        const lacks = lacking(mesh);
        if (lacks > MOST_LACKS) return stop('thin');
        return { mesh: { ...rest, positions: done.positions, indices: done.indices, source: done.source.map((t) => (t < 0 ? -1 : rest.source[t]!)) }, why: null, face, room, takenMm3: taken, ...((snug > HELD_SHARE * wants || lacks > HELD_SHARE) && { thin: true as const }) };
      }
      return stop('unsafe');
    });
  } catch (e) {
    if (isFatal(e)) throw e;
    return stop('unsafe');
  } finally {
    held.freeAll();
  }
}
/** Solids that go one by one, as soon as others take their place: the library has no room to keep them all. */
class Held {
  private readonly all = new Set<Manifold>();
  own(m: Manifold): Manifold { this.all.add(m); return m; }
  free(m: Manifold | null): void { if (m && this.all.delete(m)) m.delete(); }
  freeAll(): void { for (const m of this.all) m.delete(); this.all.clear(); }
}
/** Corners of a grid within this many cells of a place have its wall, squared: along the face, so that none beside it is without one, and across it, as far as the corners of a cell it goes through are off it. */
const WALL_ALONG2 = 1.25 ** 2, WALL_ACROSS2 = 4;
/** The solid behind a face, and which of its triangles a cut made. */
interface Behind { tree: TriTree; mesh: TriMesh; hidden: (t: number) => boolean }
/** Where no gap may be so far around, mm. `bare`: no tool either, as without a gap something still went: the two parts run into each other there. */
interface Bite { at: Vec3; mm: number; bare: boolean }
/** All of them, and whether a place lies in one: found by cells as large as the largest, not one after the other. */
class Bites {
  readonly all: Bite[] = [];
  private readonly cells = new Map<string, Bite[]>();
  private readonly mm = Math.max(...AROUND_BITE_MM);
  add(b: Bite): void {
    this.all.push(b);
    const key = b.at.map((v) => Math.floor(v / this.mm)).join(), list = this.cells.get(key);
    if (list) list.push(b);
    else this.cells.set(key, [b]);
  }
  near(q: Vec3): boolean {
    const [i, j, k] = q.map((v) => Math.floor(v / this.mm)) as Vec3;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (let c = k - 1; c <= k + 1; c++) if (this.cells.get(`${a},${b},${c}`)?.some((o) => Math.hypot(o.at[0] - q[0], o.at[1] - q[1], o.at[2] - q[2]) < o.mm)) return true;
    return false;
  }
}
/** A place of the skin is still there when what was made lies this near to it, mm; a triangle of which less than this share is left is gone; places looked at lie so far apart, mm. */
const SKIN_MM = 0.02, SAME_MM = 0.005, GONE_SHARE = 0.01, LOOK_MM = 0.15;
/**
 * Where skin that was seen is gone, further than `edge` from the seam: such a place is in no joint, however little it is. `made` numbers its
 * triangles by those of `rest`. What went has an edge where the skin now ends, and that has to lie by the seam, or be one that was there (`old`: all lines where skin ended before); triangles that went whole are looked at themselves.
 */
export function skinGone(rest: SourcedMesh, made: Local, seam: TriTree | null, edge: number, old = seamOf(rest, ALL)): Vec3[] {
  const { positions: p, indices: x, source } = made, n = p.length / 3, left = new Float64Array(rest.source.length), cut = new Set<number>(), out: Vec3[] = [], far = (q: Vec3): boolean => !seam || seam.nearest(q[0], q[1], q[2], edge) >= edge;
  const seen = (t: number): boolean => source[t]! >= 0 && rest.source[source[t]!] !== -1;
  source.forEach((from, t) => { if (seen(t)) left[from]! += triangleArea(p, x, t); else for (let k = 0; k < 3; k++) cut.add(x[3 * t + k]! * n + x[3 * t + ((k + 1) % 3)]!); });
  source.forEach((_, t) => {
    if (seen(t)) for (let k = 0; k < 3; k++) {
      const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!;
      if (!cut.has(b * n + a)) continue;
      const from = [0, 1, 2].map((c) => p[3 * a + c]!), way = [0, 1, 2].map((c) => p[3 * b + c]! - from[c]!), many = Math.ceil(Math.hypot(...way) / LOOK_MM) || 1;
      for (let i = 0; i <= many; i++) { const q = from.map((v, c) => v + (i / many) * way[c]!) as Vec3; if (far(q) && !(old && old.nearest(q[0], q[1], q[2], SAME_MM) < SAME_MM)) out.push(q); }
    }
  });
  const whole = [...left.keys()].filter((t) => rest.source[t] !== -1 && left[t]! <= GONE_SHARE * triangleArea(rest.positions, rest.indices, t));
  if (!whole.length) return out;
  const near = only(made, within(made, boxOf(only(rest, whole), () => true, SKIN_MM), seen)), tree = new TriTree(near.positions, near.indices);
  for (const t of whole) for (const { at } of pieces(rest.positions, rest.indices, t, Math.max(LOOK_MM, Math.sqrt(triangleArea(rest.positions, rest.indices, t)) / 10))) if (tree.nearest(at[0], at[1], at[2], SAME_MM) >= SAME_MM && far(at)) out.push(at);
  return out;
}
const lazy = <T>(make: () => T): (() => T) => { let made: { v: T } | null = null; return () => (made ??= { v: make() }).v; };
/** The line between skin and cut face, as slivers to be near to; null without one. */
function seamOf({ positions: p, indices: x, source }: SourcedMesh, box: Box): TriTree | null {
  const made = new Set<number>(), n = p.length / 3, pos: number[] = [];
  for (const t of within({ positions: p, indices: x }, box, (q) => source[q] === -1)) for (let k = 0; k < 3; k++) made.add(x[3 * t + k]! * n + x[3 * t + ((k + 1) % 3)]!);
  for (const t of within({ positions: p, indices: x }, box, (q) => source[q] !== -1)) for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, c = x[3 * t + ((k + 2) % 3)]!;
    if (made.has(b * n + a)) sliver(pos, p, a, b, c);
  }
  return treeOfSlivers(pos);
}
/** The side of a triangle from `a` to `b`, as a sliver of it. */
function sliver(pos: number[], p: Float32Array, a: number, b: number, c: number): void {
  for (const v of [0, 1, 2].map((i) => p[3 * a + i]!).concat([0, 1, 2].map((i) => p[3 * b + i]!), [0, 1, 2].map((i) => p[3 * a + i]! + 0.01 * (p[3 * c + i]! - p[3 * a + i]!)))) pos.push(v);
}
const treeOfSlivers = (pos: number[]): TriTree | null => (pos.length ? new TriTree(Float32Array.from(pos), Uint32Array.from({ length: pos.length / 3 }, (_, i) => i)) : null);
/** A piece of a joint that is worked on at once. `box`: its grid; `own`: what its tool covers; `deeper`: so much shallower than the first, mm. `list`: the triangles of the face there; missing: it is the whole joint. */
interface Tile { box: Box; own: Box; deeper: number; list?: number[] }
/** One for all where that fits into memory, else tiles where the joint is, and none where it is not. */
function tilesOf({ positions: p, indices: x, source }: SourcedMesh, box: Box, step: number, contact: Contact): Tile[] {
  const many = (mm: number): number => [0, 1, 2].reduce((s, k) => s * ((box[k + 3]! - box[k]!) / mm + 2), 1);
  if (many(CELL_MM) <= MOST_CELLS && many(step) <= MOST_STEPS) return [{ box, own: box, deeper: 0 }];
  const pad = INTO_MM + 2 * CELL_MM, reach = contact.apart, at = new Map<string, Vec3>();
  for (const q of contact.samples) {
    const lo = q.map((v, k) => Math.floor((v - reach - pad - box[k]!) / TILE_MM)), hi = q.map((v, k) => Math.floor((v + reach + pad - box[k]!) / TILE_MM));
    for (let c = lo[2]!; c <= hi[2]!; c++) for (let b = lo[1]!; b <= hi[1]!; b++) for (let a = lo[0]!; a <= hi[0]!; a++) at.set(`${a},${b},${c}`, [a, b, c]);
  }
  return [...at.values()].map((i): Tile => {
    const own = [...i.map((v, k) => box[k]! + v * TILE_MM - step - OVER_MM), ...i.map((v, k) => box[k]! + (v + 1) * TILE_MM + step + OVER_MM)] as Box, around = own.map((v, k) => (k < 3 ? v - AROUND_MM : v + AROUND_MM)) as Box;
    return { own, box: around, deeper: HAIR_DEEP_MM * i.reduce((s, v, k) => s + (Math.abs(v) % 2) * 2 ** k, 0), list: within({ positions: p, indices: x }, around, (t) => source[t] === -1) };
  });
}
/** The places of a joint in one tile, near to one another, with the wall behind each. */
function placesOf(part: SourcedMesh, list: readonly number[], box: Box, rest: SourcedMesh, reach: number, keep: readonly KeptBox[], thick: (at: Vec3, out: Vec3) => number): { samples: Vec3[]; outs: Vec3[]; thicks: number[] } {
  const { positions: p, indices: x } = part, face = only(rest, within(rest, box.map((v, k) => (k < 3 ? v - reach : v + reach)) as Box, (t) => rest.source[t] === -1)), samples: Vec3[] = [], outs: Vec3[] = [], thicks: number[] = [];
  if (!face.indices.length) return { samples, outs, thicks };
  const faced = facedBy(face, reach);
  for (const t of list) {
    const n = normalOf(p, x, t);
    for (const { at } of pieces(p, x, t, PLACE_MM, box)) {
      if (!faced(at, n) || keep.some((b) => atPeg(b, at))) continue;
      samples.push(at);
      outs.push(n);
      thicks.push(thick(at, n));
    }
  }
  return { samples, outs, thicks };
}
/** Where a peg is left alone: where it is, and a little in and out along the face it stands on, so that its foot keeps what carries it. */
function onto({ positions: p }: TriMesh, { samples, out }: Contact): Vec3[] {
  const mid: Vec3 = [0, 0, 0], many = p.length / 3;
  for (let i = 0; i < p.length; i++) mid[i % 3]! += p[i]! / many;
  let near = Infinity, n: Vec3 = [0, 0, 1];
  samples.forEach((q, i) => { const d = Math.hypot(q[0] - mid[0], q[1] - mid[1], q[2] - mid[2]); if (d < near) { near = d; n = out[i]!; } });
  return [-0.6, 0, 0.6].map((mm) => n.map((v) => mm * v) as Vec3);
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
/** Places of what came loose, this far apart, mm. */
const LOOSE_MM = 0.3;
/** Without what the tool left loose. Where that is more than specks, such as the thin edge of a skin that is seen, the places where it was cut free: the tool has to stay clear of them. Null when the part is not closed any more. */
export function withoutSpecks(mesh: Local, before: Local, source: Int32Array): Local | Vec3[] | null {
  const e = edges(mesh.indices);
  if (e.open.length || e.nonManifold.length || e.flipped.length) return null;
  const was = edges(before.indices).shells;
  if (e.shells === was) return mesh;
  const each = volumes(mesh, e.shell, e.shells), area = new Float64Array(e.shells), skin = new Float64Array(e.shells), drop = new Set<number>();
  mesh.source.forEach((from, t) => { const mm2 = triangleArea(mesh.positions, mesh.indices, t); area[e.shell[t]!]! += mm2; if (from >= 0 && source[from] !== -1) skin[e.shell[t]!]! += mm2; });
  each.forEach((v, s) => { if (skin[s]! > SKIN_MM2) return; if (Math.abs(v) < SPECK_MM3 || (Math.abs(v) < FLAKE_MM3 && 2 * Math.abs(v) < FLAKE_MM * area[s]!)) drop.add(s); });
  if (e.shells - drop.size > was) {
    const main = new Set([...each.keys()].sort((a, b) => Math.abs(each[b]!) - Math.abs(each[a]!)).slice(0, was)), at = new Map<string, Vec3>();
    mesh.source.forEach((from, t) => {
      if (from >= 0 || drop.has(e.shell[t]!) || main.has(e.shell[t]!)) return;
      const c = [0, 1, 2].map((k) => [0, 1, 2].reduce((sum, v) => sum + mesh.positions[3 * mesh.indices[3 * t + v]! + k]! / 3, 0)) as Vec3;
      at.set(c.map((v) => Math.round(v / LOOSE_MM)).join(), c);
    });
    return at.size ? [...at.values()] : null;
  }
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
/** A seam that does not touch where the inside does is looked for up to this far apart, mm. */
const OPEN_MM = 3;
/** How a joint closes, measured on the parts themselves. `way`: the way the part comes off. */
export function measureJoint(part: SourcedMesh, rest: SourcedMesh, sizes: Pick<JointRoomSizes, 'bandMm' | 'rampMm' | 'ledgeMm'>, { way = null, withinMm = 0.6, keep = [] }: RoomAsk = {}): JointMeasure | null {
  const c = contactOf(part, rest, withinMm, []);
  if (!c) return null;
  const deep = sizes.bandMm + sizes.rampMm, pad = deep + 1;
  let box = c.box.map((v, i) => (i < 3 ? v - pad : v + pad)) as Box;
  const treeOf = (m: SourcedMesh, yes: (t: number) => boolean): TriTree => { const q = only(m, within(m, box, yes)); return new TriTree(q.positions, q.indices); };
  const treesOf = (): [skins: TriTree[], wholes: TriTree[]] => [[part, rest].map((m) => treeOf(m, (t) => m.source[t] !== -1)), [part, rest].map((m) => treeOf(m, () => true))];
  let [skins, wholes] = treesOf();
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
  // Something behind the seam touches and the seam itself does not: it may stand open further than faces of a joint are apart.
  if (into && touchRim === Infinity && touchInside < Infinity) for (const [m, o, other, dir] of [[part, rest, 1, into], [rest, part, 0, w!]] as const) {
    const open = contactOf(m, o, OPEN_MM, []);
    if (!open) continue;
    box = open.box.map((v, i) => (i < 3 ? v - pad - OPEN_MM : v + pad + OPEN_MM)) as Box;
    [skins, wholes] = treesOf();
    for (const v of open.samples) { const b = under(v); if (b <= deep) pushed(v, wholes[other]!, dir, b); }
  }
  const at = (list: number[], share: number): number | null => (list.length ? list.sort((a, b) => a - b)[Math.floor(share * (list.length - 1))]! : null), far = (v: number): number | null => (v === Infinity ? null : v);
  return { areaMm2: c.areaMm2, acrossMm: c.acrossMm, bent: c.bent, rimMm: at(rim, 0.5), insideMm: at(inside, 0.5), insideLeastMm: at(inside, 0.05), touchRimMm: far(touchRim), touchInsideMm: far(touchInside), insideAt };
}

/** A joint that touches behind its seam before the seam closes, for the check before printing. */
export interface InsideFirst { kind: 'inside-first'; part: number; on: number; other: number; /** How far the seam still stands open then, mm. */ mm: number; areaMm2: number; face: { positions: Float32Array; indices: Uint32Array }; centre: Vec3; look: Vec3 }
/** Rounding of a cut, and what a printer cannot tell apart, mm: less than this ahead of the seam is no fault. */
const AHEAD_MM = 0.05;
/** Around the place where it touches, this much is shown, mm. */
const SHOW_MM = 1.5;
/** All joints of the parts of a figure, each along its own way on: `wayOf` gives the way part `i` comes off part `k`, null where it does not or that is not known. Gives up its turn between two of them. */
export function* insideFirst(parts: readonly { mesh: SourcedMesh }[], wayOf: (i: number, k: number) => Vec3 | null, sizes: Pick<JointRoomSizes, 'bandMm' | 'rampMm' | 'ledgeMm' | 'leastAcrossMm'>): Generator<void, InsideFirst[]> {
  const out: InsideFirst[] = [], boxes = parts.map(({ mesh }) => boxOf(mesh, (t) => mesh.source[t] === -1, 0.6));
  for (const [i, { mesh }] of parts.entries()) for (const [k, other] of parts.entries()) {
    const way = i === k ? null : wayOf(i, k);
    if (!way || [0, 1, 2].some((c) => !(boxes[i]![c]! <= boxes[k]![c + 3]! && boxes[k]![c]! <= boxes[i]![c + 3]!))) continue;
    yield;
    const m = measureJoint(mesh, other.mesh, sizes, { way });
    if (!m || m.acrossMm < sizes.leastAcrossMm || m.touchInsideMm === null || !m.insideAt || m.touchRimMm === null || m.touchRimMm - m.touchInsideMm < AHEAD_MM) continue;
    const at = m.insideAt, near = within(mesh, [...at, ...at].map((v, c) => v + (c < 3 ? -SHOW_MM : SHOW_MM)) as Box, (t) => mesh.source[t] === -1), list = near.length ? near : null;
    if (!list) continue;
    out.push({ kind: 'inside-first', part: i, on: i, other: k, mm: m.touchRimMm - m.touchInsideMm, areaMm2: list.reduce((s, t) => s + triangleArea(mesh.positions, mesh.indices, t), 0), face: only(mesh, list), centre: at, look: way.map((v) => -v) as Vec3 });
  }
  return out;
}
