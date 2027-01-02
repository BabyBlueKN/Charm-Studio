/**
 * Check before printing (CX-49): what would go wrong with the parts of a split model, read from their finished shapes alone. Walls too
 * thin for the nozzle, parts that run into each other where they sit, and parts that cannot be pushed into place. Estimates by points
 * on the surfaces, not a slicer and not a proof: it changes nothing, and finding nothing does not mean that a figure will print well.
 *
 * Every surface is covered with points `stepMm` apart or closer, each standing for the piece of a triangle around it.
 *
 * - Thin: from each point straight in, to where the surface on the other side is left. Under `thinMm` the point is thin. The sharp edge
 *   of a part, such as the tapered edge of a cut, is thin as well, but only a narrow strip of it, and a print merely rounds it off. So a
 *   place counts only where nearly all of the surface within `thinReachMm` of a point is thin; and twice as far where it is next to
 *   nothing, as such an edge is and a wall is not.
 *   A flake is looked for the same way with smaller sizes: thinner than `flakeMm` all around a point within `flakeReachMm`. A cut that
 *   grazes a wall leaves such flakes, narrower than the reach of a thin wall. A printer leaves them out or prints them as a loose fin.
 *   Behind the flat face of a joint that tapers in (`floors`) the wall is measured against `wallMm`, as when such a cut is made (edgeTaper.ts, `wallBehind`).
 * - Overlap: points of one part that lie inside another by more than `overlapMm`. Faces that touch, as those of a cut do, are not
 *   inside each other by that much.
 * - Stuck: the figure is taken apart in thought, one part or one group of parts after another, each straight out along the way its cut,
 *   connector or peg goes. Every point of the moving side that looks ahead must not run into the other side, nor the other way round,
 *   by more than `snagMm`, until the faces and the connector where they meet are clear of each other. What can be taken apart so can be
 *   put together in the opposite order. The parts left when nothing comes off any more are the ones that cannot be pushed into place.
 *   A part with a peg has only the way of the peg; one without may come out any way there is. Asked for (`aside`), ways a few
 *   degrees round the planned one are tried last: a braid whose end lies beside the body is led past it so by hand.
 *   Clear of its joint a part is not out yet: another place of the figure may hang over it. Asked for (`leaves`), it is followed until nothing of
 *   the two is beside each other any more, straight on or, from a few places on the way, off to any other side. Only what gets out nowhere is stuck.
 */
import { EDGE_MM, fromSide, sidesOf } from './edgeTaper';
import { AGAINST, type Peg } from './pegs';
import { checkSeams, type SeamSizes } from './seamCheck';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface PartsCheckSizes {
  seam?: SeamSizes;
  /** Points on a surface are at most this far apart, mm. */
  stepMm: number;
  /** A wall thinner than this is too thin: one line of the nozzle, mm. */
  thinMm: number;
  /** How far the surface around a point has to be thin as well, mm. */
  thinReachMm: number;
  /** A flake: thinner than this, mm, for this far around a point, mm. Missing: flakes are not looked for. */
  flakeMm?: number;
  flakeReachMm?: number;
  /** What has to be left behind the flat face of a joint that tapers in, mm (`CheckedPart.floors`). Missing: not looked at. */
  wallMm?: number;
  /** How deep one part has to lie in another, mm, and over how much surface, mm2. Less is the rounding of a cut. */
  overlapMm: number;
  overlapLeastMm2: number;
  /** What stands in the way by less than this gives way or is sanded off, mm; and the least size of what is in the way, mm2, seen along the way. */
  snagMm: number;
  snagLeastMm2: number;
  /** Ways round the planned one, tried last. Only for parts with nothing built in, as that would lead them straight: rings this many degrees from it, the nearest first, and how far apart on a ring, degrees. The limits are the same. Of those that are free, the one that rubs least, where that is by more than `lessMm2`; else the nearest. Missing: none. */
  aside?: { deg: readonly number[]; apartDeg: number; lessMm2: number };
  /** Once clear of its joint a part must also get away from the others: straight on, or from so many places (`lifts`) along as much of the way as it gets, found to `withinMm`, off to another side, first square to the way (`ring`: so many ways), then any. Missing: it counts as out when its joint is clear, as the cuts ask that were made so. */
  leaves?: { lifts: number; withinMm: number; ring: number };
  /** Faces of a cut this near to each other meet, mm: more than the widest room a cut leaves between two parts. */
  nearMm: number;
  /** A part counts as out when what meets is this far clear of each other, mm. */
  clearMm: number;
}
/** `ways`: the ways out that the cuts of the part were planned with, the one to try first in front. */
export interface CheckedPart { mesh: TriMesh; ways: readonly Vec3[]; /** The ways the flat faces look in which the other side of a joint that tapers in sits. */ floors?: readonly Vec3[]; /** Its colors in the file: palette index per original triangle. */ palette?: Uint8Array; /** What each of its own triangles is printed in: goes before `palette`. */ printed?: Uint8Array }
/** Two parts, by number, that loose pegs join. */
export interface CheckedJoint { parts: readonly [number, number]; pegs: readonly Pick<Peg, 'way' | 'lengthMm' | 'apartMm'>[] }

export interface PartsFinding {
  /** `long-seam`: too long to be looked at closely for ragged spots. */
  kind: 'thin' | 'overlap' | 'stuck' | 'ragged' | 'leftover' | 'long-seam';
  part: number;
  /** The part that the place is on: with stuck also the one that is in the way. */
  on: number;
  /** Overlap: the part it runs into. Stuck: the part it belongs into. */
  other?: number;
  /** Stuck: what is in the way, when that is not `other` itself. */
  blocker?: number;
  /** Thin: a flake or an edge that runs out flat, too narrow to count as a thin wall. */
  flake?: true;
  /** Thin: the wall left behind the flat face of a joint. */
  joint?: true;
  /** Stuck, and nothing is in the way: its pegs do not all point one way. The place is then where the two meet. */
  pegs?: true;
  /** Stuck only after its joint is clear: it comes out of its place and then does not get past the others. */
  away?: true;
  /** Ragged: a flat cut made this edge, so a smoother line is no help. */
  flat?: true;
  /** Stuck: the way in that was planned, or the best one there is. */
  way?: Vec3;
  /** Thin: how thick it is there. Overlap: how deep. Stuck: how far something stands in the way. Long seam: how long. Mm. */
  mm: number;
  areaMm2: number;
  /** The place, as triangles in the coordinates of the parts, and its middle. */
  face: { positions: Float32Array; indices: Uint32Array };
  centre: Vec3;
  /** Where to look at it from: a way out along which it is seen, when there is one. What is in the way of a part: from where the part comes. */
  look: Vec3;
}
export interface PartsCheckStage { what: PartsFinding['kind']; done: number; of: number }

/** Thin: the surface on the other side faces the other way, to within 45 degrees. */
const OPPOSITE = 0.7;
/** This much of the surface around a thin point may not be thin, as rough walls and the top of a fin are not. */
const NOT_THIN = 0.12;
/** Thinner than this much of the least wall is taken for an edge that runs out to nothing, as a cut leaves it where it meets the surface at a small angle. */
const EDGE = 0.4;
/** Pieces of one flake are joined over this many steps between points. */
const FLAKE_JOIN = 2.5;
/** Points in one cell this wide that look the same way count as one: for thin walls, and for the checks between parts, mm. */
/** A flat face of a joint looks this nearly the way of the joint; a wall thinner by less than this, mm, is a rounding; and so is a place smaller than this, mm2 (as `SPOT_MM2` in edgeTaper.ts). */
const FLOOR_COS = Math.cos((3 * Math.PI) / 180), WALL_SPARE_MM = 0.02, SPOT_MM2 = 0.3;
const THIN_CELL_MM = 0.5;
const CELL_MM = 0.8;
/** Whole cells of this size are inside or outside another part, when its surface is far from them, mm. */
const COARSE_MM = 4;
/** A point looks ahead when it faces the way of the move at least so much. */
const AHEAD = 0.05;
/** A part goes along its peg: the way may differ by this (cosine). */
const ALONG = 0.999;
/** Ways this near to each other are the same (cosine). A little more would lose the one that is exactly along a slot. */
const SAME_WAY = 0.9999;
/** Parts that meet in less than this do not hold each other, mm2. */
const MEET_MM2 = 1;
/** Ways out tried for a part without a peg when the planned ones are blocked: of this many all round, the best few. */
const ROUND = 80;
const BEST = 8;
/** So many points of a place are looked at from all round. */
const LOOK_POINTS = 16;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const back = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]];
const unit = (a: Vec3): Vec3 | null => {
  const l = Math.hypot(...a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : null;
};

/** Points on a surface: where, the way it faces there, how much of it each stands for, its triangle, and which piece of that. */
interface Points { n: number; at: Float32Array; face: Float32Array; area: Float32Array; tri: Int32Array; piece: Int32Array }
interface Part {
  mesh: TriMesh;
  tree: TriTree;
  box: number[];
  volume: number;
  /** All of them; fewer to look for thin walls; and fewer still for the checks between parts. */
  points: Points;
  some: Points;
  few: Points;
}

type Use = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) => void;
/** The pieces of a triangle with no side longer than `step`, halved across the longest side: always the same ones in the same order. */
function pieces({ positions: p, indices: x }: TriMesh, t: number, step: number, use: Use): void {
  const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, most = step * step;
  const open = [p[a]!, p[a + 1]!, p[a + 2]!, p[b]!, p[b + 1]!, p[b + 2]!, p[c]!, p[c + 1]!, p[c + 2]!];
  while (open.length) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = open.splice(open.length - 9, 9) as [number, number, number, number, number, number, number, number, number];
    const ab = (bx - ax) ** 2 + (by - ay) ** 2 + (bz - az) ** 2, bc = (cx - bx) ** 2 + (cy - by) ** 2 + (cz - bz) ** 2, ca = (ax - cx) ** 2 + (ay - cy) ** 2 + (az - cz) ** 2;
    if (Math.max(ab, bc, ca) <= most) use(ax, ay, az, bx, by, bz, cx, cy, cz);
    else if (ab >= bc && ab >= ca) {
      const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2;
      open.push(ax, ay, az, mx, my, mz, cx, cy, cz, mx, my, mz, bx, by, bz, cx, cy, cz);
    } else if (bc >= ca) {
      const mx = (bx + cx) / 2, my = (by + cy) / 2, mz = (bz + cz) / 2;
      open.push(ax, ay, az, bx, by, bz, mx, my, mz, ax, ay, az, mx, my, mz, cx, cy, cz);
    } else {
      const mx = (ax + cx) / 2, my = (ay + cy) / 2, mz = (az + cz) / 2;
      open.push(ax, ay, az, bx, by, bz, mx, my, mz, mx, my, mz, bx, by, bz, cx, cy, cz);
    }
  }
}

function pointsOf(mesh: TriMesh, step: number): Points {
  let room = Math.max(1024, Math.ceil(mesh.indices.length / 2)), n = 0; // whole also for a piece of a surface, with an odd number of triangles
  let at = new Float32Array(3 * room), face = new Float32Array(3 * room), area = new Float32Array(room), tri = new Int32Array(room), piece = new Int32Array(room);
  const more = <T extends Float32Array | Int32Array>(a: T, size: number): T => { const b = new (a.constructor as new (n: number) => T)(size); b.set(a); return b; };
  for (let t = 0; t < mesh.indices.length / 3; t++) {
    let k = 0;
    pieces(mesh, t, step, (ax, ay, az, bx, by, bz, cx, cy, cz) => {
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz), mine = k++;
      if (!(l > 1e-9)) return; // no size, so it faces no way
      if (n === room) {
        room *= 2;
        [at, face, area, tri, piece] = [more(at, 3 * room), more(face, 3 * room), more(area, room), more(tri, room), more(piece, room)];
      }
      at.set([(ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3], 3 * n);
      face.set([nx / l, ny / l, nz / l], 3 * n);
      area[n] = l / 2;
      tri[n] = t;
      piece[n++] = mine;
    });
  }
  return { n, at: at.subarray(0, 3 * n), face: face.subarray(0, 3 * n), area: area.subarray(0, n), tri: tri.subarray(0, n), piece: piece.subarray(0, n) };
}
const cellOf = (x: number, y: number, z: number, box: readonly number[], size: number): number => (Math.floor((x - box[0]!) / size) * 8192 + Math.floor((y - box[1]!) / size)) * 8192 + Math.floor((z - box[2]!) / size);

/** One point for all in a cell that look the same way, about. */
function fewer(q: Points, box: readonly number[], size: number): Points {
  const first = new Map<number, number>(), keep: number[] = [], area: number[] = [];
  for (let i = 0; i < q.n; i++) {
    const nx = q.face[3 * i]!, ny = q.face[3 * i + 1]!, nz = q.face[3 * i + 2]!, ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const looks = ax >= ay && ax >= az ? (nx > 0 ? 0 : 1) : ay >= az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    const key = 6 * cellOf(q.at[3 * i]!, q.at[3 * i + 1]!, q.at[3 * i + 2]!, box, size) + looks, had = first.get(key);
    if (had === undefined) {
      first.set(key, keep.length);
      keep.push(i);
      area.push(q.area[i]!);
    } else area[had]! += q.area[i]!;
  }
  const pick3 = (a: Float32Array): Float32Array => { const o = new Float32Array(3 * keep.length); keep.forEach((i, k) => o.set(a.subarray(3 * i, 3 * i + 3), 3 * k)); return o; }, pick = (a: Int32Array): Int32Array => Int32Array.from(keep, (i) => a[i]!);
  return { n: keep.length, at: pick3(q.at), face: pick3(q.face), area: Float32Array.from(area), tri: pick(q.tri), piece: pick(q.piece) };
}
const pointAt = (q: Points, i: number): Vec3 => [q.at[3 * i]!, q.at[3 * i + 1]!, q.at[3 * i + 2]!];
const faceAt = (q: Points, i: number): Vec3 => [q.face[3 * i]!, q.face[3 * i + 1]!, q.face[3 * i + 2]!];

function* prepare(mesh: TriMesh, step: number, stage: PartsCheckStage): Generator<PartsCheckStage, Part> {
  const { positions: p, indices: x } = mesh, box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let six = 0;
  for (let i = 0; i < x.length; i++) for (let k = 0; k < 3; k++) {
    const v = p[3 * x[i]! + k]!;
    if (v < box[k]!) box[k] = v;
    if (v > box[k + 3]!) box[k + 3] = v;
  }
  for (let t = 0; t < x.length; t += 3) {
    const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!;
    six += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) + p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  const points = pointsOf(mesh, step);
  yield stage;
  const some = fewer(points, box, THIN_CELL_MM);
  yield stage;
  const few = fewer(points, box, CELL_MM);
  yield stage;
  return { mesh, tree: new TriTree(p, x), box, volume: Math.abs(six) / 6, points, some, few };
}

/** How deep a point has to be looked for inside a part: where a line enters and leaves it, from `from` along `way`, up to `far`. `start`: whether it begins inside. */
function inside(tree: TriTree, from: Vec3, way: Vec3, far: number): [number, number][] {
  const hits: [number, number][] = [];
  tree.ray(from, way, (_, s, side) => { if (s <= far) hits.push([s, side]); }, far);
  if (!hits.length) return [];
  hits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  // Through the edge between two triangles the line meets both.
  const once = hits.filter((h, i) => !hits.slice(Math.max(0, i - 3), i).some((o) => o[1] === h[1] && h[0] - o[0] < 1e-5));
  let deep = 0, least = 0;
  for (const [, side] of once) least = Math.min(least, (deep -= side));
  deep = -least; // how many surfaces it is inside of to begin with
  const out: [number, number][] = [];
  let start = 0;
  for (const [s, side] of once) {
    if (side < 0) { if (deep++ === 0) start = s; } else if (--deep === 0) out.push([start, s]);
  }
  if (deep > 0) out.push([start, far]);
  return out;
}

/* ------------------------------------------------------------------ thin walls */

interface Patch { list: number[]; mm: number; areaMm2: number; flake?: true; joint?: true }

/** The flat faces of joints, each with its rim and how wide the strip along it is that counts as an edge: no wider than half the way to its middle. By triangle. */
function flatFaces(mesh: TriMesh, floors: readonly Vec3[]): (t: number) => { sides: [Vec3, Vec3][]; edgeMm: number } | null {
  const { positions: p, indices: x } = mesh, first = new Map<string, number>(), root = new Map<number, number>(), corners = new Map<number, Vec3[]>();
  const top = (t: number): number => { let r = t; while (root.get(r)! !== r) r = root.get(r)!; root.set(t, r); return r; };
  for (let t = 0; t < x.length / 3; t++) {
    if (!(mesh.source![t]! < 0)) continue;
    const c = [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }), [u, w] = [1, 2].map((k) => c[k]!.map((v, e) => v - c[0]![e]!) as Vec3) as [Vec3, Vec3], n = cross(u, w), l = Math.hypot(...n);
    if (!(l > 0) || !floors.some((f) => dot(f, n) > FLOOR_COS * l)) continue;
    root.set(t, t);
    corners.set(t, c);
    for (const q of c) { const at = q.map((v) => Math.round(v * 1e4)).join(), o = first.get(at); if (o === undefined) first.set(at, t); else root.set(top(t), top(o)); }
  }
  const lists = new Map<number, number[]>(), done = new Map<number, { sides: [Vec3, Vec3][]; edgeMm: number }>();
  for (const t of corners.keys()) { const r = top(t), l = lists.get(r); if (l) l.push(t); else lists.set(r, [t]); }
  return (t) => {
    if (!root.has(t)) return null;
    const r = top(t), had = done.get(r);
    if (had) return had;
    const tris = lists.get(r)!.map((k) => corners.get(k)!), sides = sidesOf(tris);
    // About how far its middle is from the rim: at the middles of its triangles and of all of it, near enough for the width of a strip.
    const centre = [0, 1, 2].map((k) => { const v = sides.map(([a]) => a[k]!); return (Math.min(...v) + Math.max(...v)) / 2; }) as Vec3;
    const deep = Math.max(...[centre, ...tris.map((c) => [0, 1, 2].map((k) => (c[0]![k]! + c[1]![k]! + c[2]![k]!) / 3) as Vec3)].map((q) => sides.reduce((m, [a, b]) => Math.min(m, fromSide(q, a, b)), Infinity)));
    const face = { sides, edgeMm: Math.min(EDGE_MM, deep / 2) };
    done.set(r, face);
    return face;
  };
}

/**
 * Places on the flat faces of joints with less than `wallMm` left behind them. Square to the face: beside it the wall always runs out to nothing at the seam. As when such a
 * cut is made (`wallBehind`), a strip along the rim of the face where the skin leans in under it is an edge and no thin wall.
 */
function jointWalls({ mesh, some: q, tree, box }: Part, floors: readonly Vec3[], wallMm: number, stepMm: number): Patch[] {
  const OFF = 1e-3, near = 2 * stepMm, thin = new Map<number, number>(), cells = new Map<number, number[]>(), low = box.slice(0, 3).map((v) => v - 4 * near);
  const key = (i: number, dx = 0, dy = 0, dz = 0): number => cellOf(q.at[3 * i]! + dx * near, q.at[3 * i + 1]! + dy * near, q.at[3 * i + 2]! + dz * near, low, near);
  for (let i = 0; i < q.n; i++) {
    const n = faceAt(q, i), at = pointAt(q, i), way = back(n);
    if (!(mesh.source![q.tri[i]!]! < 0) || !floors.some((f) => dot(f, n) > FLOOR_COS)) continue;
    let mm = Infinity;
    tree.ray([at[0] + OFF * way[0], at[1] + OFF * way[1], at[2] + OFF * way[2]], way, (_, s, side) => { if (side > 0) mm = Math.min(mm, s + OFF); }, wallMm);
    if (mm >= wallMm - WALL_SPARE_MM) continue;
    thin.set(i, mm);
  }
  if (!thin.size) return [];
  const faces = flatFaces(mesh, floors);
  for (const i of thin.keys()) {
    const face = faces(q.tri[i]!), at = pointAt(q, i);
    if (!face || face.sides.some(([a, b]) => fromSide(at, a, b) <= face.edgeMm)) { thin.delete(i); continue; }
    const k = key(i), c = cells.get(k);
    if (c) c.push(i); else cells.set(k, [i]);
  }
  const seen = new Set<number>(), out: Patch[] = [];
  for (const first of thin.keys()) {
    if (seen.has(first)) continue;
    const list = [first];
    seen.add(first);
    for (let k = 0; k < list.length; k++) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const o of cells.get(key(list[k]!, dx, dy, dz)) ?? []) {
      if (seen.has(o) || Math.hypot(...pointAt(q, o).map((v, c) => v - q.at[3 * list[k]! + c]!)) > near) continue;
      seen.add(o);
      list.push(o);
    }
    const areaMm2 = list.reduce((s, i) => s + q.area[i]!, 0);
    // How thin it is at its thinnest, but for a spot that is a rounding.
    if (areaMm2 >= SPOT_MM2) out.push({ list, areaMm2, joint: true, mm: middle(list.map((i) => [thin.get(i)!, q.area[i]!]), SPOT_MM2 / areaMm2) });
  }
  return out;
}

function* thinPlaces(part: Part, sizes: PartsCheckSizes, tell: (share: number) => PartsCheckStage): Generator<PartsCheckStage, Patch[]> {
  const { thinMm, flakeMm, flakeReachMm } = sizes, { some: q, tree } = part, thick = new Map<number, number>();
  const OFF = 1e-3;
  for (let i = 0; i < q.n; i++) {
    if (i % 4000 === 3999) yield tell(i / q.n);
    const n = faceAt(q, i), at = pointAt(q, i), way = back(n);
    let hits: [number, number, number][] | null = null;
    tree.ray([at[0] + OFF * way[0], at[1] + OFF * way[1], at[2] + OFF * way[2]], way, (t, s, side) => { if (s + OFF < thinMm) (hits ??= []).push([s + OFF, side, t]); }, thinMm);
    if (!hits) continue;
    let deep = 1;
    for (const [s, side, t] of (hits as [number, number, number][]).sort((a, b) => a[0] - b[0])) {
      deep -= side;
      if (deep > 0) continue;
      const { positions: p, indices: x } = part.mesh, a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
      const m = unit([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
      if (m && dot(m, way) >= OPPOSITE) thick.set(i, s);
      break;
    }
  }
  const walls = yield* placesOf(part, thick, sizes.thinMm, sizes.thinReachMm, sizes.stepMm, tell);
  if (!flakeMm || !flakeReachMm) return walls;
  // Flakes: the same with smaller sizes, but for what a thin wall already holds.
  const named = new Set(walls.flatMap((w) => w.list)), thinner = new Map([...thick].filter(([, mm]) => mm < flakeMm));
  // With so short a reach the points that hold one flake together lie further apart than the reach: they are joined from further off.
  const flakes = (yield* placesOf(part, thinner, flakeMm, flakeReachMm, sizes.stepMm, tell, FLAKE_JOIN * sizes.stepMm)).filter((f) => f.list.filter((i) => named.has(i)).length <= f.list.length / 2).map((f): Patch => ({ ...f, flake: true }));
  // Pieces that share points are one flake.
  const one: Patch[] = [];
  for (let now of flakes) {
    for (let k = one.length - 1; k >= 0; k--) {
      const o = one[k]!, mine = new Set(now.list);
      if (!o.list.some((i) => mine.has(i))) continue;
      const list = [...new Set([...o.list, ...now.list])];
      now = { flake: true, list, areaMm2: list.reduce((sum, i) => sum + q.area[i]!, 0), mm: (o.mm * o.areaMm2 + now.mm * now.areaMm2) / (o.areaMm2 + now.areaMm2) };
      one.splice(k, 1);
    }
    one.push(now);
  }
  return [...walls, ...one].sort((a, b) => b.areaMm2 - a.areaMm2);
}
/** Places where nearly all of the surface within `thinReachMm` of a point is among `thick`: the points whose other side is nearer than `thinMm`, with how near. */
function* placesOf(part: Part, thick: Map<number, number>, thinMm: number, thinReachMm: number, stepMm: number, tell: (share: number) => PartsCheckStage, next = Math.max(thinReachMm, 1.5 * stepMm)): Generator<PartsCheckStage, Patch[]> {
  const { some: q, box } = part;
  if (!thick.size) return [];
  // Points by cells as wide as the reach.
  const wide = thinReachMm, low = box.slice(0, 3).map((v) => v - 4 * wide), cells = new Map<number, number[]>();
  const key = (i: number, dx = 0, dy = 0, dz = 0): number => cellOf(q.at[3 * i]! + dx * wide, q.at[3 * i + 1]! + dy * wide, q.at[3 * i + 2]! + dz * wide, low, wide);
  const around = (i: number, use: (o: number) => void, by = 1): void => {
    for (let dx = -by; dx <= by; dx++) for (let dy = -by; dy <= by; dy++) for (let dz = -by; dz <= by; dz++) for (const o of cells.get(key(i, dx, dy, dz)) ?? []) use(o);
  };
  for (let i = 0; i < q.n; i++) { const k = key(i), c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); }
  yield tell(1);
  const far = (a: number, b: number): number => Math.hypot(q.at[3 * a]! - q.at[3 * b]!, q.at[3 * a + 1]! - q.at[3 * b + 1]!, q.at[3 * a + 2]! - q.at[3 * b + 2]!);
  /** Whether nearly all of the surface so many reaches around a point is thin. */
  const allThin = (i: number, by: number): boolean => {
    let thin = 0, not = 0;
    around(i, (o) => { if (far(i, o) <= by * thinReachMm) { if (thick.has(o)) thin += q.area[o]!; else not += q.area[o]!; } }, by);
    return not <= NOT_THIN * (thin + not);
  };
  const core = new Set<number>();
  let count = 0;
  for (const i of thick.keys()) {
    if (count++ % 5000 === 4999) yield tell(1);
    if (allThin(i, 1)) core.add(i);
  }
  // Places: such points that hang together, and what is thin around them.
  const seen = new Set<number>(), out: Patch[] = [], by = Math.ceil(next / thinReachMm);
  for (const start of core) {
    if (seen.has(start)) continue;
    const mine = [start], all = new Set([start]);
    seen.add(start);
    for (let k = 0; k < mine.length; k++) around(mine[k]!, (o) => {
      if (!thick.has(o) || far(mine[k]!, o) > next) return;
      all.add(o);
      if (core.has(o) && !seen.has(o)) {
        seen.add(o);
        mine.push(o);
      }
    }, by);
    const list = [...all], areaMm2 = list.reduce((s, i) => s + q.area[i]!, 0), mm = middle(mine.map((i) => [thick.get(i)!, q.area[i]!]));
    // Next to nothing: the edge where two faces run together at a small angle, unless it goes on for twice as far.
    if (mm >= EDGE * thinMm || mine.some((i) => allThin(i, 2))) out.push({ list, areaMm2, mm });
  }
  return out.sort((a, b) => b.areaMm2 - a.areaMm2);
}
/** The value that half of the weight lies under, or another share of it. */
export function middle(list: [number, number][], share = 0.5): number {
  const all = list.reduce((s, [, w]) => s + w, 0);
  let sum = 0;
  for (const [v, w] of list.sort((a, b) => a[0] - b[0])) if ((sum += w) >= share * all) return v;
  return list.at(-1)?.[0] ?? 0;
}

/* ------------------------------------------------------------------ one part in another */

const meet = (a: readonly number[], b: readonly number[], by: number): boolean => [0, 1, 2].every((k) => a[k]! <= b[k + 3]! + by && b[k]! <= a[k + 3]! + by);
const within = (at: Vec3, box: readonly number[], by: number): boolean => at[0] >= box[0]! - by && at[0] <= box[3]! + by && at[1] >= box[1]! - by && at[1] <= box[4]! + by && at[2] >= box[2]! - by && at[2] <= box[5]! + by;

/** Points of `a` that lie in `b` deeper than `mm`, and how deep. */
function* inOther(a: Part, b: Part, mm: number, stage: PartsCheckStage): Generator<PartsCheckStage, [number, number][]> {
  const { few: q } = a, out: [number, number][] = [], coarse = new Map<number, 'in' | 'out' | 'near'>(), UP: Vec3 = [0.0123, 0.0071, 1];
  const isIn = (at: Vec3): boolean => {
    let sum = 0;
    // As in `inside`: once through an edge between two triangles.
    const hits: [number, number][] = [];
    b.tree.ray(at, UP, (_, s, side) => { if (!hits.some((h) => h[1] === side && Math.abs(h[0] - s) < 1e-5)) hits.push([s, side]); });
    for (const [, side] of hits) sum += side;
    return sum > 0;
  };
  for (let i = 0; i < q.n; i++) {
    if (i % 4000 === 3999) yield stage;
    const at = pointAt(q, i);
    if (!within(at, b.box, -mm)) continue;
    const key = cellOf(at[0], at[1], at[2], b.box, COARSE_MM);
    let place = coarse.get(key);
    if (!place) {
      const mid = [0, 1, 2].map((k) => b.box[k]! + (Math.floor((at[k]! - b.box[k]!) / COARSE_MM) + 0.5) * COARSE_MM) as Vec3, half = (Math.sqrt(3) / 2) * COARSE_MM;
      place = Number.isFinite(b.tree.nearest(mid[0], mid[1], mid[2], half)) ? 'near' : isIn(mid) ? 'in' : 'out';
      coarse.set(key, place);
    }
    if (place === 'out') continue;
    if (place === 'near' && (b.tree.nearest(at[0], at[1], at[2], mm) < mm || !isIn(at))) continue;
    out.push([i, b.tree.nearest(at[0], at[1], at[2])]);
  }
  return out;
}

/* ------------------------------------------------------------------ putting the parts together */

/** Where two parts meet: points of both on those faces. */
interface Mates { mine: [number[], number[]]; area: number }

/** Points of `a` on the faces where a cut parted it from `b`. */
function facing(a: Part, b: Part, nearMm: number): number[] {
  const { few: q } = a, out: number[] = [], cutA = a.mesh.source, cutB = b.mesh.source, { positions: p, indices: x } = b.mesh;
  for (let i = 0; i < q.n; i++) {
    const at = pointAt(q, i);
    if (!within(at, b.box, nearMm)) continue;
    const [, t] = b.tree.near(at[0], at[1], at[2], nearMm);
    if (t < 0 || (cutA && cutB && cutA[q.tri[i]!] !== -1 && cutB[t] !== -1)) continue;
    const u = 3 * x[3 * t]!, v = 3 * x[3 * t + 1]!, w = 3 * x[3 * t + 2]!, ux = p[v]! - p[u]!, uy = p[v + 1]! - p[u + 1]!, uz = p[v + 2]! - p[u + 2]!, vx = p[w]! - p[u]!, vy = p[w + 1]! - p[u + 1]!, vz = p[w + 2]! - p[u + 2]!;
    const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (dot(n, faceAt(q, i)) < -0.5 * Math.hypot(...n)) out.push(i);
  }
  return out;
}

/** Not moved. */
const HERE: Vec3 = [0, 0, 0];
/** What of `a` that looks ahead runs into `b` when it goes `far` along `way`, from where it is or moved by `by`: its points and how deep each gets. Stops when `enough` surface was met. */
function runsInto(a: Part, b: Part, way: Vec3, far: number, snagMm: number, enough: number, exact = false, by: Vec3 = HERE): { area: number; points: [number, number][] } {
  const { few: q } = a, points: [number, number][] = [], box = b.box, lo = [0, 1, 2].map((k) => box[k]! - Math.max(0, far * way[k]!)), hi = [0, 1, 2].map((k) => box[k + 3]! - Math.min(0, far * way[k]!)), swept = [...lo, ...hi];
  let area = 0;
  if (!meet(by === HERE ? a.box : a.box.map((v, k) => v + by[k % 3]!), swept, 0)) return { area, points };
  for (let i = 0; i < q.n; i++) {
    const ahead = q.face[3 * i]! * way[0] + q.face[3 * i + 1]! * way[1] + q.face[3 * i + 2]! * way[2];
    if (ahead < AHEAD) continue;
    const at: Vec3 = [q.at[3 * i]! + by[0], q.at[3 * i + 1]! + by[1], q.at[3 * i + 2]! + by[2]];
    if (!within(at, swept, 0)) continue;
    // From a little behind, so that what it lies against already is met too.
    const from: Vec3 = [at[0] - snagMm * way[0], at[1] - snagMm * way[1], at[2] - snagMm * way[2]];
    let deep = 0;
    for (const [s0, s1] of inside(b.tree, from, way, far + snagMm)) {
      const s = Math.max(s0, snagMm), long = s1 - s;
      // As deep as it is from the surface of the other part, on the way through it: no deeper than half of that way, unless it ends in there.
      if (long < snagMm) continue;
      for (const f of exact ? [0.5, 0.25, 0.75, 0.1, 0.9, 1] : [0.5, 0.2, 0.8, 1]) {
        const d = s + f * long, x = from[0] + d * way[0], y = from[1] + d * way[1], z = from[2] + d * way[2];
        if (b.tree.nearest(x, y, z, snagMm) < snagMm) continue;
        deep = exact ? Math.max(deep, b.tree.nearest(x, y, z)) : snagMm;
        if (!exact) break;
      }
      if (deep && !exact) break;
    }
    if (!deep) continue;
    points.push([i, deep]);
    if ((area += ahead * q.area[i]!) >= enough) break;
  }
  return { area, points };
}

/** The way that lies along all of the given faces as well as can be. */
function slideOf(faces: readonly (readonly [Vec3, number])[]): Vec3 | null {
  const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let all = 0;
  for (const [f, w] of faces) {
    all += w;
    for (let i = 0; i < 9; i++) m[i]! -= w * f[Math.floor(i / 3)]! * f[i % 3]!;
  }
  for (const i of [0, 4, 8]) m[i]! += all;
  // What the faces look along least grows most each time.
  let v: Vec3 | null = [0.53, 0.62, 0.58];
  for (let k = 0; v && k < 200; k++) v = unit([dot([m[0]!, m[1]!, m[2]!], v), dot([m[3]!, m[4]!, m[5]!], v), dot([m[6]!, m[7]!, m[8]!], v)]);
  return v;
}

/** Ways all round, evenly. */
const ALL_ROUND: Vec3[] = Array.from({ length: ROUND }, (_, i) => {
  const z = 1 - (2 * i + 1) / ROUND, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5));
  return [r * Math.cos(a), r * Math.sin(a), z];
});

/** Ways round `way`, ring by ring from the nearest: how far each leans from it, degrees. */
function* roundWay(way: Vec3, { deg, apartDeg }: NonNullable<PartsCheckSizes['aside']>): Generator<{ way: Vec3; deg: number }> {
  const u = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]))!, v = cross(way, u);
  for (const d of deg) {
    const s = Math.sin((d * Math.PI) / 180), c = Math.cos((d * Math.PI) / 180), n = Math.max(6, Math.ceil((360 * s) / apartDeg));
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n, x = s * Math.cos(a), y = s * Math.sin(a);
      yield { way: [0, 1, 2].map((k) => c * way[k]! + x * u[k]! + y * v[k]!) as Vec3, deg: d };
    }
  }
}

/** The figure as it is taken apart. */
class Assembly {
  /** What went off as it was taken apart: along which way, and out of which parts. */
  readonly gone = new Map<number, { way: Vec3; rest: readonly number[] }>();
  private readonly mates = new Map<string, Mates | null>();
  private readonly known = new Map<string, boolean>();
  constructor(readonly parts: readonly Part[], private readonly ways: readonly (readonly Vec3[])[], private readonly joints: readonly CheckedJoint[], readonly sizes: PartsCheckSizes) {}

  /** Where `a` meets `b`, or null when they do not. `mine[0]`: points of `a`, `mine[1]`: of `b`. */
  matesOf(a: number, b: number): Mates | null {
    const [i, j] = a < b ? [a, b] : [b, a], key = `${i} ${j}`;
    let m = this.mates.get(key);
    if (m === undefined) {
      const p = this.parts[i]!, q = this.parts[j]!, { nearMm } = this.sizes;
      m = null;
      if (meet(p.box, q.box, nearMm)) {
        const mine: [number[], number[]] = [facing(p, q, nearMm), facing(q, p, nearMm)], area = Math.max(...mine.map((l, k) => l.reduce((s, o) => s + (k ? q : p).few.area[o]!, 0)));
        if (area >= MEET_MM2) m = { mine, area };
      }
      this.mates.set(key, m);
    }
    return m && (a < b ? m : { mine: [m.mine[1], m.mine[0]], area: m.area });
  }
  private pegs(a: number, b: number): CheckedJoint['pegs'] {
    return this.joints.find(({ parts: [i, j] }) => (i === a && j === b) || (i === b && j === a))?.pegs ?? [];
  }
  /** How far `a` goes along `way` until its faces are clear of those of `b`, and of the pegs between them. */
  private farFrom(a: number, b: number, way: Vec3): number {
    const m = this.matesOf(a, b);
    if (!m) return 0;
    const at = (part: number, list: readonly number[]): number[] => list.map((i) => dot(pointAt(this.parts[part]!.few, i), way));
    const low = at(a, m.mine[0]).reduce((s, v) => Math.min(s, v), Infinity), high = at(b, m.mine[1]).reduce((s, v) => Math.max(s, v), -Infinity);
    return Math.max(0, high - low, ...this.pegs(a, b).map((p) => (p.lengthMm + (p.apartMm ?? 0)) / 2)) + this.sizes.clearMm;
  }
  far(a: number, rest: readonly number[], way: Vec3): number {
    return rest.reduce((s, b) => Math.max(s, this.farFrom(a, b, way)), 0);
  }
  /** Whether `b` keeps `a` from going `far` along `way`. */
  holds(a: number, b: number, way: Vec3, far: number): boolean {
    if (!far) return false;
    const key = `${a} ${b} ${way.map((v) => v.toFixed(4)).join(' ')} ${far.toFixed(2)}`, had = this.known.get(key);
    if (had !== undefined) return had;
    const p = this.parts[a]!, q = this.parts[b]!, { snagMm, snagLeastMm2 } = this.sizes;
    const r = this.pegs(a, b).some((g) => Math.abs(dot(g.way, way)) < ALONG) || runsInto(p, q, way, far, snagMm, snagLeastMm2).area >= snagLeastMm2 || runsInto(q, p, back(way), far, snagMm, snagLeastMm2).area >= snagLeastMm2;
    this.known.set(key, r);
    return r;
  }
  /** How far `a`, moved by `by`, goes along `way` until nothing of it is beside `b` any more, told by their boxes. */
  private apart(a: number, b: number, way: Vec3, by: Vec3 = HERE): number {
    const p = this.parts[a]!.box, q = this.parts[b]!.box;
    // On each side what it has still to go to have left the other behind: what lies ahead of it is not past yet.
    return Math.min(...[0, 1, 2].map((k) => (way[k]! > 0 ? Math.max(0, (q[k + 3]! - p[k]! - by[k]!) / way[k]!) : way[k]! < 0 ? Math.max(0, (q[k]! - p[k + 3]! - by[k]!) / way[k]!) : p[k]! + by[k]! > q[k + 3]! || p[k + 3]! + by[k]! < q[k]! ? 0 : Infinity)));
  }
  /** How far `a` has to go along `way` to be past all of `rest`. */
  past(a: number, rest: readonly number[], way: Vec3): number { return rest.reduce((s, b) => Math.max(s, this.apart(a, b, way)), 0); }
  /** Whether `group`, clear of its joints with `rest` after `far` along `way`, also gets away from them (`leaves` of the sizes). */
  leaves(group: readonly number[], rest: readonly number[], way: Vec3, far: number): boolean {
    const { leaves, snagMm, snagLeastMm2 } = this.sizes;
    if (!leaves || group.every((a) => rest.every((b) => !this.holds(a, b, way, Math.max(far, this.apart(a, b, way)))))) return true;
    const u = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]))!, v = cross(way, u), all = Math.max(...group.map((a) => this.past(a, rest, way)));
    const ring = Array.from({ length: leaves.ring }, (_, i): Vec3 => { const t = (2 * Math.PI * i) / leaves.ring; return [0, 1, 2].map((k) => Math.cos(t) * u[k]! + Math.sin(t) * v[k]!) as Vec3; });
    // How far it gets straight on, and the places spread up to there: under a thick roof the way past everything is many times that, and the room below the roof was stepped over.
    let top = far;
    for (let over = Math.max(far, all); over - top > leaves.withinMm;) {
      const half = (top + over) / 2;
      if (group.some((a) => rest.some((b) => this.holds(a, b, way, half)))) over = half;
      else top = half;
    }
    for (let i = 0; i < (top > far ? leaves.lifts : 1); i++) {
      const lift = far + (i / Math.max(1, leaves.lifts - 1)) * (top - far), by = way.map((w) => lift * w) as Vec3, other = back(by);
      const free = (w: Vec3): boolean => group.every((a) => rest.every((b) => {
        const goes = this.apart(a, b, w, by), p = this.parts[a]!, q = this.parts[b]!;
        return !goes || (runsInto(p, q, w, goes, snagMm, snagLeastMm2, false, by).area < snagLeastMm2 && runsInto(q, p, back(w), goes, snagMm, snagLeastMm2, false, other).area < snagLeastMm2);
      }));
      if (ring.some(free) || ALL_ROUND.some((w) => dot(w, way) > -0.5 && free(w))) return true;
    }
    return false;
  }
  /** The way a cut was planned with for taking `a` out of `rest`, its own or that of the part it meets most; null without one, and where a peg gives the way. */
  planned(a: number, rest: readonly number[]): Vec3 | null {
    const near = rest.map((b) => ({ b, area: this.matesOf(a, b)?.area ?? 0 })).filter((r) => r.area > 0).sort((x, y) => y.area - x.area);
    if (near.some(({ b }) => this.pegs(a, b).length)) return null;
    const own = this.ways[a]![0], other = near.map(({ b }) => this.ways[b]![0]).find((w) => w);
    return own ? unit(own) : other ? unit(back(other)) : null;
  }
  /** How much gets in the way, mm2, of either side of the two that rub most: what `holds` looks at, up to its limit. */
  rubs(a: number, rest: readonly number[], way: Vec3): number {
    const far = this.far(a, rest, way), p = this.parts[a]!, { snagMm, snagLeastMm2 } = this.sizes;
    let most = 0;
    for (const b of rest) for (const [m, n, w] of [[p, this.parts[b]!, way], [this.parts[b]!, p, back(way)]] as const) if ((most = Math.max(most, runsInto(m, n, w, far, snagMm, snagLeastMm2).area)) >= snagLeastMm2) return most;
    return most;
  }
  /** Whether the joint opens along `way`, as a loose peg along it needs: the same as `pegs.ts` asks for. */
  opens(a: number, rest: readonly number[], way: Vec3): boolean {
    const { few } = this.parts[a]!;
    let bad = 0, all = 0;
    for (const b of rest) for (const i of this.matesOf(a, b)?.mine[0] ?? []) {
      all += few.area[i]!;
      if (dot(faceAt(few, i), way) > -AGAINST.steep) bad += few.area[i]!;
    }
    return bad <= AGAINST.share * all;
  }
  /** The ways to try for taking `a` out of `rest`: as planned, then straight off its faces; without a peg also the best of all others. */
  waysFor(a: number, rest: readonly number[]): Vec3[] {
    const out: Vec3[] = [], add = (w: Vec3 | null): void => { if (w && !out.some((o) => dot(o, w) > SAME_WAY)) out.push(w); };
    const near = rest.map((b) => ({ b, m: this.matesOf(a, b) })).filter((r): r is { b: number; m: Mates } => !!r.m).sort((x, y) => y.m.area - x.m.area), few = this.parts[a]!.few;
    // The way a face of `a` looks is the way in: out is the other way.
    const off = (list: readonly number[]): Vec3 | null => unit(list.reduce<Vec3>((s, i) => { const f = faceAt(few, i), w = few.area[i]!; return [s[0] - w * f[0], s[1] - w * f[1], s[2] - w * f[2]]; }, [0, 0, 0]));
    const pegs = near.flatMap(({ b, m }) => this.pegs(a, b).map((g) => { const o = off(m.mine[0]); return o && dot(o, g.way) < 0 ? back(g.way) : g.way; }));
    if (pegs.length) {
      pegs.forEach((w) => add(unit(w)));
      return out;
    }
    for (const w of this.ways[a]!) add(unit(w));
    for (const { b } of near) for (const w of this.ways[b]!) add(unit(back(w)));
    const all = near.flatMap(({ m }) => m.mine[0]);
    add(off(all));
    for (const { m } of near) add(off(m.mine[0]));
    // As a drawer goes: along all of its faces.
    const along = slideOf(all.map((i) => [faceAt(few, i), few.area[i]!]));
    add(along);
    add(along && back(along));
    // How much of its faces would move into what they lie against.
    const against = (w: Vec3): number => all.reduce((s, i) => { const f = faceAt(few, i), d = dot(f, w); return s + (d > 0.05 ? d * few.area[i]! : 0); }, 0);
    ALL_ROUND.map((w) => [against(w), w] as const).sort((x, y) => x[0] - y[0]).slice(0, BEST).forEach(([, w]) => add(w));
    return out;
  }
}

/** The first of `left` that comes off the others along a way a little aside of the planned one, taken out; null when all are held along those too. */
function* asideOf(A: Assembly, left: number[], sizes: PartsCheckSizes['aside'], tell: () => PartsCheckStage): Generator<PartsCheckStage, number | null> {
  if (sizes) for (const a of left) {
    const rest = left.filter((b) => b !== a), planned = A.planned(a, rest);
    if (planned) for (const { way } of roundWay(planned, sizes)) {
      yield tell();
      const far = A.far(a, rest, way);
      if (rest.some((b) => A.holds(a, b, way, far)) || !A.leaves([a], rest, way, far)) continue;
      A.gone.set(a, { way, rest });
      return left.splice(left.indexOf(a), 1)[0]!;
    }
  }
  return null;
}

/**
 * The way `a` comes off `rest` most easily, of the planned one and those round it: one that rubs clearly less than the others, and of those
 * about the same the nearest. Ways along which the joint does not open count only where there is no other. Null when none of them is free.
 */
function easiest(A: Assembly, a: number, rest: readonly number[], aside: NonNullable<PartsCheckSizes['aside']>): { way: Vec3; deg: number } | null {
  const planned = A.planned(a, rest);
  if (!planned) return null;
  const free: { way: Vec3; deg: number; mm2: number; opens: boolean }[] = [];
  for (const w of [{ way: planned, deg: 0 }, ...roundWay(planned, aside)]) {
    const mm2 = A.rubs(a, rest, w.way);
    // Straight is easy enough: nothing round it can be clearly better.
    if (!w.deg && mm2 <= aside.lessMm2) return w;
    if (mm2 < A.sizes.snagLeastMm2) free.push({ ...w, mm2, opens: A.opens(a, rest, w.way) });
  }
  const of = free.some((w) => w.opens) ? free.filter((w) => w.opens) : free, least = of.reduce((s, w) => Math.min(s, w.mm2), Infinity);
  return of.filter((w) => w.mm2 <= least + aside.lessMm2).sort((x, y) => x.deg - y.deg || x.mm2 - y.mm2)[0] ?? null;
}

/** Another way than the planned one is told of a part that is held when it has less than this share in the way. */
const LESS_HELD = 0.5;
/**
 * Of the ways to try for a part that none of them frees, the one along which the least is in the way: there the place shown is what really holds it. The planned
 * one where another is not clearly better, as it is the one the part was made for; planned badly, it goes straight into the rest and marks the whole seat.
 */
function leastHeld(A: Assembly, a: number, rest: readonly number[]): Vec3 | null {
  const ways = A.waysFor(a, rest), { snagMm } = A.sizes, p = A.parts[a]!;
  if (ways.length < 2) return ways[0] ?? null;
  const held = ways.map((way) => { const far = A.far(a, rest, way); return rest.reduce((most, b) => Math.max(most, runsInto(p, A.parts[b]!, way, far, snagMm, Infinity).area, runsInto(A.parts[b]!, p, back(way), far, snagMm, Infinity).area), 0); });
  // Nothing in the way until its joint is clear: what holds it comes later, and that is told of the planned one.
  const least = held.reduce((i, mm2, k) => (mm2 < held[i]! ? k : i), 0);
  return ways[held[least]! < LESS_HELD * held[0]! ? least : 0]!;
}

/** What stays together however it is pulled, as sets of parts. */
function* stuckIn(A: Assembly, set: readonly number[], tell: () => PartsCheckStage): Generator<PartsCheckStage, number[][]> {
  const left = [...set].sort((a, b) => A.parts[a]!.volume - A.parts[b]!.volume);
  for (let on = true; on && left.length > 1;) {
    on = false;
    for (const a of left) {
      const rest = left.filter((b) => b !== a);
      let free = false;
      for (const way of A.waysFor(a, rest).concat(rest.some((b) => A.matesOf(a, b)) ? [] : [[0, 0, 1]])) {
        yield tell();
        const far = A.far(a, rest, way);
        if ((free = !rest.some((b) => A.holds(a, b, way, far)) && A.leaves([a], rest, way, far))) {
          A.gone.set(a, { way, rest });
          break;
        }
      }
      if (!free) continue;
      left.splice(left.indexOf(a), 1);
      on = true;
      break;
    }
    if (!on && (yield* asideOf(A, left, A.sizes.aside, tell)) !== null) on = true;
  }
  if (left.length < 2) return [];
  // No single part comes off: perhaps several at once, as a head with a hat on it. For one way, who takes whom along: a group that takes
  // nobody else along can go.
  const ways: Vec3[] = [];
  if (left.length > 2) for (const w of left.flatMap((a) => A.waysFor(a, left.filter((b) => b !== a)).slice(0, 3))) if (!ways.some((o) => dot(o, w) > SAME_WAY)) ways.push(w);
  for (const way of ways) {
    yield tell();
    const takes = left.map((a) => { const rest = left.filter((b) => b !== a), far = A.far(a, rest, way); return rest.filter((b) => A.holds(a, b, way, far)); });
    for (const start of left) {
      const group = new Set([start]);
      for (const a of group) for (const b of takes[left.indexOf(a)]!) group.add(b);
      if (group.size === left.length) continue;
      const rest = left.filter((a) => !group.has(a));
      if (!A.leaves([...group], rest, way, Math.max(...[...group].map((a) => A.far(a, rest, way))))) continue;
      return [...(yield* stuckIn(A, [...group], tell)), ...(yield* stuckIn(A, rest, tell))];
    }
  }
  return [left];
}

/* ------------------------------------------------------------------ all of it */

/** What to show for some points of a part: the pieces of triangles they stand for. */
function placeOf(mesh: TriMesh, step: number, q: Points, list: readonly number[]): Pick<PartsFinding, 'face' | 'centre'> {
  const want = new Map<number, Set<number>>(), out: number[] = [], centre: Vec3 = [0, 0, 0];
  let all = 0;
  for (const i of list) {
    const t = q.tri[i]!, a = q.area[i]!;
    (want.get(t) ?? want.set(t, new Set()).get(t)!).add(q.piece[i]!);
    all += a;
    for (let k = 0; k < 3; k++) centre[k]! += a * q.at[3 * i + k]!;
  }
  for (const [t, some] of want) {
    let k = 0;
    pieces(mesh, t, step, (...c) => { if (some.has(k++)) out.push(...c); });
  }
  return { face: { positions: Float32Array.from(out), indices: Uint32Array.from({ length: out.length / 3 }, (_, i) => i) }, centre: centre.map((v) => v / (all || 1)) as Vec3 };
}
/**
 * The way along which most of some points of a surface is seen past all parts, rather from the side than from above or below. A thin wall
 * faces two ways, so what its points face on average says nothing. That is taken only when they are hidden from everywhere.
 */
function lookAt(parts: readonly Part[], q: Points, list: readonly number[]): Vec3 {
  const some = list.filter((_, k) => k % Math.ceil(list.length / LOOK_POINTS) === 0), sum: Vec3 = [0, 0, 0];
  for (const i of some) faceAt(q, i).forEach((v, k) => { sum[k]! += q.area[i]! * v; });
  let best = 0, way: Vec3 = unit(sum) ?? [0, -1, 0];
  for (const w of ALL_ROUND) {
    let seen = 0;
    for (const i of some) {
      const f = faceAt(q, i), ahead = dot(f, w), at = pointAt(q, i).map((v, k) => v + 0.02 * f[k]!);
      if (ahead < 0.2) continue;
      let hidden = false;
      for (const p of parts) if (!hidden) p.tree.ray(at, w, () => { hidden = true; });
      if (!hidden) seen += ahead * q.area[i]!;
    }
    const worth = seen * (1 - 0.3 * Math.abs(w[2]));
    if (worth > best) [best, way] = [worth, w];
  }
  return way;
}
/** All points of a part that those of `list`, which are of the fewer ones `q`, stand for: so that a place is shown whole. */
function wholePlace({ points, box }: Part, q: Points, size: number, list: readonly number[]): number[] {
  const near = new Map<number, Vec3[]>();
  for (const i of list) { const at = pointAt(q, i), k = cellOf(at[0], at[1], at[2], box, size); (near.get(k) ?? near.set(k, []).get(k)!).push(faceAt(q, i)); }
  const out: number[] = [];
  for (let i = 0; i < points.n; i++) {
    const at = pointAt(points, i), some = near.get(cellOf(at[0], at[1], at[2], box, size));
    if (some?.some((f) => dot(f, faceAt(points, i)) > 0.5)) out.push(i);
  }
  return out;
}

/** Whether one part cannot be taken off the others, in whatever order they go: only that of all `checkParts` looks for. Pegs that are not made yet are not known. */
export const lockedIn = (given: readonly CheckedPart[], one: number, sizes: PartsCheckSizes): boolean => takenOff(given, one, sizes) === null;
/**
 * The same, with the way it comes off, with `aside` the easiest one (`easiest`): `deg` is how far that leans from the way its cut was planned with. Null when it is locked in. A part
 * that all others came off of, or that goes only with others, has the way of the last that left it, turned round, or none.
 */
export function takenOff(given: readonly CheckedPart[], one: number, sizes: PartsCheckSizes): { way: Vec3 | null; deg: number } | null {
  const stage: PartsCheckStage = { what: 'stuck', done: 0, of: 1 }, parts = given.map(({ mesh }) => { const g = prepare(mesh, sizes.stepMm, stage); for (let r = g.next(); ; r = g.next()) if (r.done) return r.value; });
  const all = parts.map((_, i) => i), A = new Assembly(parts, given.map((q) => q.ways), [], sizes), g = stuckIn(A, all, () => stage);
  for (let r = g.next(); ; r = g.next()) if (r.done) {
    if (r.value.some((set) => set.includes(one))) return null;
    const own = A.gone.get(one), last = own ? ([one, own] as const) : [...A.gone].filter(([a, { rest }]) => rest.includes(one) && A.matesOf(a, one)).at(-1), best = last && ((sizes.aside && easiest(A, last[0], last[1].rest, sizes.aside)?.way) ?? last[1].way), way = best ? (own ? best : back(best)) : null, planned = way && A.planned(one, all.filter((i) => i !== one));
    return { way, deg: way && planned ? (Math.acos(Math.min(1, Math.max(-1, dot(way, planned)))) * 180) / Math.PI : 0 };
  }
}

/**
 * Where part `one` catches on the others when it goes off along `way`: the places on it that run into another part, and those on another
 * part that it runs over, however few. For who changed a part that came off along that way and wants to know where it no longer does.
 */
export function caughtAt(given: readonly CheckedPart[], one: number, way: Vec3, sizes: PartsCheckSizes): Vec3[] {
  const stage: PartsCheckStage = { what: 'stuck', done: 0, of: 1 }, parts = given.map(({ mesh }) => { const g = prepare(mesh, sizes.stepMm, stage); for (let r = g.next(); ; r = g.next()) if (r.done) return r.value; });
  const along = unit(way), out: Vec3[] = [];
  if (!along) return out;
  const A = new Assembly(parts, given.map((q) => q.ways), [], sizes), rest = parts.map((_, i) => i).filter((i) => i !== one), far = A.far(one, rest, along);
  for (const b of rest) for (const [m, n, w] of [[parts[one]!, parts[b]!, along], [parts[b]!, parts[one]!, back(along)]] as const) for (const [i] of runsInto(m, n, w, far, sizes.snagMm, Infinity).points) out.push(pointAt(m.few, i));
  return out;
}

/**
 * Gives up its turn often, with how far it is, so that whoever runs it can show that and stop it. Findings come
 * worst first: parts that do not go together, then those that run into each other, then thin places, the largest first.
 */
export function* checkParts(given: readonly CheckedPart[], joints: readonly CheckedJoint[], sizes: PartsCheckSizes): Generator<PartsCheckStage, PartsFinding[]> {
  const n = given.length, parts: Part[] = [], places: { i: number; p: Patch }[] = [], thin: PartsFinding[] = [], overlap: PartsFinding[] = [], stuck: PartsFinding[] = [], total = given.reduce((s, g) => s + g.mesh.indices.length, 0) || 1, { stepMm } = sizes;
  let done = 0;
  for (const [i, { mesh, floors }] of given.entries()) {
    const share = mesh.indices.length / total, at = done, tell = (f: number): PartsCheckStage => ({ what: 'thin', done: at + share * (0.3 + 0.7 * f), of: 1 });
    const part = yield* prepare(mesh, stepMm, { what: 'thin', done, of: 1 });
    parts.push(part);
    yield tell(0);
    const walls = yield* thinPlaces(part, sizes, tell), known = new Set(walls.flatMap((w) => w.list));
    for (const p of walls) places.push({ i, p });
    // What is too thin for the nozzle as well is told once.
    if (sizes.wallMm && floors?.length && mesh.source) for (const p of jointWalls(part, floors, sizes.wallMm, stepMm)) if (!p.list.some((k) => known.has(k))) places.push({ i, p });
    done += share;
  }
  const seams: PartsFinding[] = [];
  if (sizes.seam && n) {
    const span = Math.max(...[0, 1, 2].map(k => Math.max(...parts.map(p => p.box[k + 3]!)) - Math.min(...parts.map(p => p.box[k]!))));
    for (const [i, part] of given.entries()) {
      yield { what: 'ragged', done: i, of: n };
      for (const finding of checkSeams(part.mesh, part.palette, sizes.seam, span, sizes.thinMm, parts[i]!.tree, part.printed)) {
        if (finding) seams.push({ ...finding, part: i, on: i });
        else yield { what: 'ragged', done: i, of: n };
      }
    }
  }
  for (const { i, p } of places) {
    yield { what: 'thin', done: 1, of: 1 };
    thin.push({ kind: 'thin', part: i, on: i, ...(p.flake && { flake: true as const }), ...(p.joint && { joint: true as const }), mm: p.mm, areaMm2: p.areaMm2, look: lookAt(parts, parts[i]!.some, p.list), ...placeOf(given[i]!.mesh, stepMm, parts[i]!.points, wholePlace(parts[i]!, parts[i]!.some, THIN_CELL_MM, p.list)) });
  }
  const sumOf = (p: Part, list: readonly [number, number][]): number => list.reduce((s, [i]) => s + p.few.area[i]!, 0), deepOf = (p: Part, list: [number, number][]): number => middle(list.map(([i, d]) => [d, p.few.area[i]!]), 0.9);
  const pairs = parts.flatMap((p, a) => parts.slice(a + 1).flatMap((q, k): [number, number][] => (meet(p.box, q.box, 0) ? [[a, a + 1 + k]] : [])));
  for (const [k, [a, b]] of pairs.entries()) {
    const stage: PartsCheckStage = { what: 'overlap', done: k, of: pairs.length };
    yield stage;
    const p = parts[a]!, q = parts[b]!, one = yield* inOther(p, q, sizes.overlapMm, stage);
    yield stage;
    const two = yield* inOther(q, p, sizes.overlapMm, stage), [mine, list, part, other] = sumOf(p, one) >= sumOf(q, two) ? [p, one, a, b] : [q, two, b, a], areaMm2 = sumOf(mine, list);
    if (areaMm2 >= sizes.overlapLeastMm2) overlap.push({ kind: 'overlap', part, on: part, other, mm: deepOf(mine, list), areaMm2, look: lookAt(parts, mine.few, list.map(([i]) => i)), ...placeOf(mine.mesh, stepMm, mine.points, wholePlace(mine, mine.few, CELL_MM, list.map(([i]) => i))) });
  }
  if (n > 1) {
    const A = new Assembly(parts, given.map((g) => g.ways), joints, sizes);
    let step = 0;
    // How much there is to try is not known before: each try gets nearer to the end.
    const tell = (): PartsCheckStage => ({ what: 'stuck', done: 1 - 0.97 ** step++, of: 1 });
    for (const set of yield* stuckIn(A, parts.map((_, i) => i), tell)) {
      const list = [...set].sort((a, b) => parts[a]!.volume - parts[b]!.volume);
      for (const a of list.slice(0, -1)) {
        yield tell();
        const rest = list.filter((b) => b !== a), mates = rest.map((b) => ({ b, area: A.matesOf(a, b)?.area ?? 0 })).sort((x, y) => y.area - x.area), into = mates[0]!.b, way = leastHeld(A, a, rest);
        if (!way) continue;
        // Where its joint opens, what is in the way comes later.
        const clear = A.far(a, rest, way), away = !!sizes.leaves && !rest.some((b) => A.holds(a, b, way, clear)), far = away ? Math.max(clear, A.past(a, rest, way)) : clear;
        let most = { b: -1, area: 0, on: a, list: [] as [number, number][] };
        for (const b of rest) {
          const p = parts[a]!, q = parts[b]!, one = runsInto(p, q, way, far, sizes.snagMm, Infinity, true), two = runsInto(q, p, back(way), far, sizes.snagMm, Infinity, true), area = Math.max(one.area, two.area);
          if (area > most.area) most = one.area > 0.3 * two.area ? { b, area, on: a, list: one.points } : { b, area, on: b, list: two.points };
        }
        const pegs = most.area < sizes.snagLeastMm2;
        if (pegs) most = { b: into, area: mates[0]!.area, on: a, list: A.matesOf(a, into)?.mine[0].map((i): [number, number] => [i, 0]) ?? [] };
        const on = parts[most.on]!;
        stuck.push({ kind: 'stuck', part: a, on: most.on, other: into, ...(most.b !== into && { blocker: most.b }), ...(pegs ? { pegs } : away && { away }), way: back(way), look: way, mm: deepOf(on, most.list), areaMm2: most.area, ...placeOf(on.mesh, stepMm, on.points, wholePlace(on, on.few, CELL_MM, most.list.map(([i]) => i))) });
      }
    }
  }
  const by = (a: PartsFinding, b: PartsFinding): number => b.areaMm2 - a.areaMm2;
  return [...stuck.sort(by), ...overlap.sort(by), ...thin.sort(by), ...seams.sort(by)];
}
