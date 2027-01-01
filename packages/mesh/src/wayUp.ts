/** How a part is best laid on the plate: how much support it needs each way, and which way needs least. Nothing is changed; numbers are estimates on a grid. */
import { MeshError, type TriMesh, type Vec3 } from './types';
import { connect, edges, triangleArea, volumes } from './topology';
import { standing, type StandSizes } from './stand';

export interface WaySizes {
  /** A surface leaning over more than this, from upright, needs support. */
  overhangDeg: number;
  /** The least that another way has to save before a part is turned, mm3 and as a share. */
  leastMm3: number;
  leastShare: number;
  /** How much more support counts that rests on the finished surface than on a hidden face, such as a cut face. Missing: 1. */
  visibleTimes?: number;
  /** What share of the space under overhangs a slicer fills with support, as it counts against the rest. Missing: 1. */
  supportShare?: number;
  /** What each mm of height counts, in mm3 of support: a tall part takes longer to print and stands less firmly. Missing: 0. */
  perMm?: number;
  /** Support does not fit where the part's own surface lies nearer than this below an overhang, as in a groove: a slicer leaves that alone, mm. Missing: only the least gap counts. */
  roomMm?: number;
  /** Around how many of the best ways it is looked closer, so that a better way beside the second best is found too. Missing: 1. */
  closer?: number;
  /**
   * The way that needs least support by these sizes stays, unless another takes at least `fewerShare` and `fewerMm2` of the marks off
   * what shows: the look does not come near enough to a slicer to tell less apart. Missing: the way that counts least is taken.
   */
  stays?: WaySizes;
  fewerShare?: number;
  fewerMm2?: number;
}
type Counts = Pick<WaySizes, 'visibleTimes' | 'supportShare' | 'perMm'>;
export interface WayUp {
  /** What points down to the plate, in the part as it is. */
  down: Vec3;
  /** Space below overhanging surfaces, mm3: what a slicer fills with support, loosely. */
  supportMm3: number;
  /** Surface that rests on support, mm2: it comes out rougher. */
  touchedMm2: number;
  /** Of that, the finished surface: not a hidden face. */
  skinTouchedMm2: number;
  /** Of the finished surface, what is seen only from below (2 in `hidden`). Missing without any. */
  underTouchedMm2?: number;
  /** Surface that lies flat on the plate, mm2. */
  contactMm2: number;
  heightMm: number;
  /** Support that would be shut in inside, mm3: it can't be taken out. */
  shutInMm3: number;
  /** All of it together, to compare one way with another: in mm3 of support. */
  costMm3: number;
}

/** Cells across the longest side of a part. */
const CELLS = 110;
/** Gaps lower than this need no support. */
const LOW_MM = 0.3;
/** What lies this near to the plate lies on it. */
const ON_PLATE_MM = 0.15;

type Seen = Omit<WayUp, 'costMm3'> & { shadeMm2: number };
interface Ready { p: Float32Array; x: Uint32Array; n: Float32Array; inner: Uint8Array; hidden: Uint8Array | null; cell: number }

function readyFor(mesh: TriMesh, care = 1, hidden: Uint8Array | null = null, open = false): Ready {
  const { positions: p, indices: x } = mesh, tris = x.length / 3, n = new Float32Array(x.length), inner = new Uint8Array(tris), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  if (!tris) throw new MeshError('bad-file', 'This part is empty.');
  for (let i = 0; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, p[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, p[i]!);
  }
  for (let t = 0; t < tris; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    n[3 * t] = nx / l;
    n[3 * t + 1] = ny / l;
    n[3 * t + 2] = nz / l;
  }
  // A piece of skin that is not closed has no rooms inside to look for.
  const { shell, shells } = open ? { shell: new Int32Array(0), shells: 1 } : edges(x);
  if (shells > 1) {
    const space = volumes(mesh, shell, shells);
    for (let t = 0; t < tris; t++) inner[t] = Number(space[shell[t]!]! < 0);
  }
  return { p, x, n, inner, hidden, cell: Math.max(0.25, Math.max(...hi.map((v, k) => v - lo[k]!)) / (CELLS * Math.max(0.5, care))) };
}

/** Two directions across `up`. */
function across(up: Vec3): [Vec3, Vec3] {
  const k = Math.abs(up[0]) < 0.6 ? 0 : 1, e: Vec3 = k ? [0, 1, 0] : [1, 0, 0], d = up[k]!, u = e.map((v, i) => v - d * up[i]!) as Vec3, l = Math.hypot(...u);
  const a = u.map((v) => v / l) as Vec3;
  return [a, [up[1] * a[2] - up[2] * a[1], up[2] * a[0] - up[0] * a[2], up[0] * a[1] - up[1] * a[0]]];
}

/** The surfaces above each cell of the plate when a part stands with `down` to it: the same however they are counted. */
interface View { down: Vec3; first: Int32Array; next: number[]; height: number[]; lean: number[]; kind: number[]; heightMm: number; cell: number }

function view({ p, x, n, inner, hidden, cell }: Ready, down: Vec3): View {
  const up = down.map((v) => -v) as Vec3, [u, v] = across(up), points = p.length / 3, a = new Float32Array(points), b = new Float32Array(points), h = new Float32Array(points);
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, h0 = Infinity, h1 = -Infinity;
  for (let i = 0; i < points; i++) {
    const X = p[3 * i]!, Y = p[3 * i + 1]!, Z = p[3 * i + 2]!;
    const A = (a[i] = X * u[0] + Y * u[1] + Z * u[2]), B = (b[i] = X * v[0] + Y * v[1] + Z * v[2]), H = (h[i] = X * up[0] + Y * up[1] + Z * up[2]);
    if (A < a0) a0 = A;
    if (A > a1) a1 = A;
    if (B < b0) b0 = B;
    if (B > b1) b1 = B;
    if (H < h0) h0 = H;
    if (H > h1) h1 = H;
  }
  // Cell middles, a hair off so that no edge of a technical part runs through them.
  const wide = Math.ceil((a1 - a0) / cell) + 1, deep = Math.ceil((b1 - b0) / cell) + 1, ox = a0 + 0.5037 * cell, oy = b0 + 0.4981 * cell;
  const first = new Int32Array(wide * deep).fill(-1), next: number[] = [], height: number[] = [], lean: number[] = [], kind: number[] = [];
  for (let t = 0; t < x.length / 3; t++) {
    const i = x[3 * t]!, j = x[3 * t + 1]!, k = x[3 * t + 2]!, A = a[i]!, B = b[i]!, C = a[j]!, D = b[j]!, E = a[k]!, F = b[k]!, det = (C - A) * (F - B) - (E - A) * (D - B);
    if (!det) continue;
    const x0 = Math.ceil((Math.min(A, C, E) - ox) / cell), x1 = Math.floor((Math.max(A, C, E) - ox) / cell), y0 = Math.ceil((Math.min(B, D, F) - oy) / cell), y1 = Math.floor((Math.max(B, D, F) - oy) / cell);
    if (x0 > x1 || y0 > y1) continue;
    // How far it leans over, as a sine: under 0 it looks up.
    const over = -(n[3 * t]! * up[0] + n[3 * t + 1]! * up[1] + n[3 * t + 2]! * up[2]);
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      const X = ox + gx * cell - A, Y = oy + gy * cell - B, s = (X * (F - B) - Y * (E - A)) / det, q = (Y * (C - A) - X * (D - B)) / det;
      if (s < 0 || q < 0 || s + q > 1) continue;
      const c = gy * wide + gx;
      next.push(first[c]!);
      first[c] = height.length;
      height.push(h[i]! + s * (h[j]! - h[i]!) + q * (h[k]! - h[i]!) - h0);
      lean.push(over);
      // 4: flat, 8: of a room inside, 16: hidden, 32: seen only from below.
      kind.push((over > 0.99 ? 4 : 0) + 8 * inner[t]! + (hidden?.[t] ? (hidden[t] === 2 ? 32 : 16) : 0));
    }
  }
  return { down, first, next, height, lean, kind, heightMm: h1 - h0, cell };
}

function count({ down, first, next, height, lean, kind, heightMm, cell }: View, overhangDeg: number, roomMm = LOW_MM): Seen {
  const steep = Math.sin((overhangDeg * Math.PI) / 180);
  let support = 0, touched = 0, skin = 0, below = 0, contact = 0, shutIn = 0, shade = 0;
  const list: number[] = [];
  for (let c = 0; c < first.length; c++) {
    if (first[c]! < 0) continue;
    shade++;
    list.length = 0;
    for (let i = first[c]!; i >= 0; i = next[i]!) list.push(i);
    list.sort((i, j) => height[i]! - height[j]!);
    let floor = 0, solid = 0;
    for (const i of list) {
      const k = kind[i]!, z = height[i]!;
      if (lean[i]! <= 0) {
        if (--solid <= 0) floor = z;
        continue;
      }
      if (solid++ > 0) continue; // inside another piece
      if (z <= ON_PLATE_MM && k & 4) contact++;
      const gap = z - floor;
      if (lean[i]! <= steep || gap <= LOW_MM) continue;
      if (k & 8) shutIn += gap;
      else if (floor > 0 && gap <= roomMm) continue;
      else {
        support += gap;
        touched++;
        if (!(k & 16)) skin++;
        if (k & 32) below++;
      }
    }
  }
  const one = cell * cell;
  return { down, supportMm3: support * one, touchedMm2: touched * one, skinTouchedMm2: skin * one, ...(below && { underTouchedMm2: below * one }), contactMm2: contact * one, shutInMm3: shutIn * one, shadeMm2: shade * one, heightMm };
}
const look = (ready: Ready, down: Vec3, overhangDeg: number, roomMm?: number): Seen => count(view(ready, down), overhangDeg, roomMm);

/** Support, a rough surface, support that stays inside, and hardly anything that holds the part on the plate, worse the taller it is: in mm3 of support. */
const cost = (w: Seen, { visibleTimes = 1, supportShare = 1, perMm = 0 }: Counts = {}): number => supportShare * w.supportMm3 + perMm * w.heightMm + w.touchedMm2 + (visibleTimes - 1) * w.skinTouchedMm2 + 20 * w.shutInMm3 + (w.heightMm / 2) * Math.max(0, Math.min(0.05 * w.shadeMm2, 100) - w.contactMm2);

/** What a part needs when a side of it points down. `care` and `hidden` as for `bestWayUp`. */
export function wayOf(mesh: TriMesh, down: Vec3, sizes: Pick<WaySizes, 'overhangDeg' | 'roomMm'> & Counts, care = 1, hidden: Uint8Array | null = null): WayUp {
  return plain(look(readyFor(mesh, care, hidden), down, sizes.overhangDeg, sizes.roomMm), sizes);
}
/**
 * What a piece of skin needs when it stands with `down` to the plate, the plate at its lowest point: for judging a part before it is cut,
 * from the triangles it will have. The skin need not be closed; the face it stands on can be missing.
 */
export function supportOf(skin: TriMesh, down: Vec3, { overhangDeg }: Pick<WaySizes, 'overhangDeg'>): WayUp {
  return plain(look(readyFor(skin, 1, null, true), down, overhangDeg));
}
const plain = (w: Seen, counts?: Counts): WayUp => ({ down: w.down, supportMm3: w.supportMm3, touchedMm2: w.touchedMm2, skinTouchedMm2: w.skinTouchedMm2, ...(w.underTouchedMm2 && { underTouchedMm2: w.underTouchedMm2 }), contactMm2: w.contactMm2, heightMm: w.heightMm, shutInMm3: w.shutInMm3, costMm3: cost(w, counts) });

/**
 * The part as it stands, and the way that needs least support; the same one when turning it would save little. `care`: less than 1 looks less closely, 0 only at its six sides.
 * `hidden`: 1 for each triangle that will not be seen, such as a cut face.
 */
export function bestWayUp(mesh: TriMesh, sizes: WaySizes, care = 1, hidden: Uint8Array | null = null): { now: WayUp; best: WayUp } {
  const ready = readyFor(mesh, care, hidden), { stays, fewerShare = 0, fewerMm2 = 0 } = sizes;
  if (!stays) return closest(ready, around(ready, [sizes], care)[0]!, care);
  const [bySupport, byMarks] = around(ready, [stays, sizes], care) as [Found, Found], least = plain(look(ready, closest(ready, bySupport, care).best.down, sizes.overhangDeg, sizes.roomMm), sizes);
  // Hardly a mark to win: it needs no closer look.
  if (least.skinTouchedMm2 < fewerMm2) return { now: plain(byMarks.now, sizes), best: least };
  const { now, best } = closest(ready, byMarks, care), fewer = least.skinTouchedMm2 - best.skinTouchedMm2;
  return { now, best: fewer >= Math.max(fewerMm2, fewerShare * least.skinTouchedMm2) && best.costMm3 < least.costMm3 ? best : least };
}

export interface FlatSizes {
  /** A way lies flat when so much of what it covers of the plate touches it, and at least so many mm2. */
  flatShare: number;
  flatMm2: number;
  /** A part whose longest side is at least so long keeps its hollow side down when so much of its surface is hidden: hair, not a small sleeve. */
  bigMm: number;
  hiddenShare: number;
  /** It is no hollow, but a solid part cut flat, when so much of what is hidden is one flat face, level to `cutLevelMm`, and nothing that shows stands out past it by `cutRimMm`: a rim makes it a hollow. */
  cutShare: number;
  cutLevelMm: number;
  cutRimMm: number;
  /** The least cosine between the hollow side and the plate; and between its foot and the plate for a part that lies much as it stands in the figure. */
  hollowDown: number;
  /** The most that a hollow part may be turned over, as the cosine between what was its top and the plate, unless it needs no support that way. */
  over: number;
  /** Turned over it needs no support at all. So little, mm3 and mm2, is in doubt, and looked at `finer` times as finely before it is believed. */
  doubtMm3: number;
  doubtMm2: number;
  finer: number;
  /** What it lies on turned over is truly flat: at least `levelShare` of what touches the plate lies in one plane, to so many mm. */
  levelMm: number;
  levelShare: number;
  /** For whether it stands firmly turned over (`standing`). Missing: it is never turned over. */
  stand?: StandSizes;
  /** A big hollow part lies no higher than this where that costs at most `lowTimes` as much: the head of a printer passes over it, so more fits on a plate. */
  lowMm: number;
  lowTimes: number;
  /** A band, such as a hair band, is at most so narrow against how long and deep its curve is, and fills at most so much of its box. */
  bandShare: number;
  bandFill: number;
  /** Seen from its narrow side it is open: it covers at most so much of its outline there. */
  bandOpen: number;
}
/** The side of a thin curved band that faces the back of a figure (+y), as a direction. Null: it is no such band, or its narrow sides look elsewhere, as those of a collar do. */
export function bandBack(mesh: TriMesh, { bandShare, bandFill, bandOpen }: Pick<FlatSizes, 'bandShare' | 'bandFill' | 'bandOpen'>): Vec3 | null {
  const { positions: p, indices: x } = mesh;
  const wide = (d: Vec3): number => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < p.length; i += 3) { const h = p[i]! * d[0] + p[i + 1]! * d[1] + p[i + 2]! * d[2]; if (h < lo) lo = h; if (h > hi) hi = h; } return hi - lo; };
  let n: Vec3 = [0, 1, 0], narrow = wide(n);
  // Within 60 degrees of straight back, closer and closer around the narrowest.
  for (const step of [0.35, 0.17, 0.08, 0.04, 0.02]) for (let more = true; more;) {
    more = false;
    const [u, v] = across(n), at = n;
    for (let k = 0; k < 8; k++) {
      const c = step * Math.cos((k * Math.PI) / 4), s = step * Math.sin((k * Math.PI) / 4), d = at.map((q, i) => q + c * u[i]! + s * v[i]!) as Vec3, l = Math.hypot(...d), to = d.map((q) => q / l) as Vec3, w = to[1] >= 0.5 ? wide(to) : Infinity;
      if (w < narrow - 1e-3) { n = to; narrow = w; more = true; }
    }
  }
  const [u, v] = across(n);
  let area = Infinity, short = 0;
  for (let k = 0; k < 18; k++) { const c = Math.cos((k * Math.PI) / 36), s = Math.sin((k * Math.PI) / 36), a = wide(u.map((q, i) => c * q + s * v[i]!) as Vec3), b = wide(u.map((q, i) => c * v[i]! - s * q) as Vec3); if (a * b < area) { area = a * b; short = Math.min(a, b); } }
  let volume = 0;
  for (let t = 0; t < x.length; t += 3) { const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!; volume += (p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) + p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)) / 6; }
  if (narrow > bandShare * short || Math.abs(volume) > bandFill * area * narrow) return null;
  // Open where the head goes through: a bowl that was pressed flat is as thin, but closed there.
  return look(readyFor(mesh, 1, null, true), n, 90).shadeMm2 <= bandOpen * area ? n : null;
}
/** Where the hollow of a part opens, such as hair over a head: the mean normal of its hidden faces. Null: it has none, or it is small. */
export function hollowSide(mesh: TriMesh, hidden: Uint8Array | null, { bigMm, hiddenShare }: Pick<FlatSizes, 'bigMm' | 'hiddenShare'>): Vec3 | null {
  if (!hidden) return null;
  const { p, x, n } = readyFor(mesh, 1, hidden, true), sum: Vec3 = [0, 0, 0], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3]!, p[i]!); hi[i % 3] = Math.max(hi[i % 3]!, p[i]!); }
  if (Math.max(...hi.map((v, k) => v - lo[k]!)) < bigMm) return null;
  let covered = 0, all = 0;
  for (let t = 0; t < x.length / 3; t++) {
    const area = triangleArea(p, x, t);
    all += area;
    if (hidden[t] !== 1) continue;
    covered += area;
    for (let k = 0; k < 3; k++) sum[k] = sum[k]! + area * n[3 * t + k]!;
  }
  const l = Math.hypot(...sum);
  return covered >= hiddenShare * all && l ? sum.map((v) => v / l) as Vec3 : null;
}
/** Whether what is hidden is a flat cut through a solid part, with or without a pin or a hole in it, and no hollow. `side`: where it looks. */
function cutFlat({ positions: p, indices: x }: TriMesh, hidden: Uint8Array, side: Vec3, { cutShare, cutLevelMm, cutRimMm }: Pick<FlatSizes, 'cutShare' | 'cutLevelMm' | 'cutRimMm'>): boolean {
  const high = (v: number): number => p[3 * v]! * side[0] + p[3 * v + 1]! * side[1] + p[3 * v + 2]! * side[2], faces: { at: number; area: number }[] = [];
  let all = 0, past = -Infinity;
  for (let t = 0; t < x.length / 3; t++) {
    const at = [high(x[3 * t]!), high(x[3 * t + 1]!), high(x[3 * t + 2]!)] as const, top = Math.max(...at);
    if (hidden[t] !== 1) { past = Math.max(past, top); continue; }
    const area = triangleArea(p, x, t);
    all += area;
    if (top - Math.min(...at) <= cutLevelMm) faces.push({ at: top, area });
  }
  // The height that half of the level faces lie below: on the cut face, when that is most of what is hidden.
  faces.sort((a, b) => a.at - b.at);
  let sum = 0;
  const half = faces.reduce((s, f) => s + f.area, 0) / 2, face = faces.find((f) => (sum += f.area) >= half)?.at;
  return face !== undefined && past - face <= cutRimMm && faces.reduce((s, f) => s + (Math.abs(f.at - face) <= cutLevelMm ? f.area : 0), 0) >= cutShare * all;
}
/** The truly flat face that a part lies on with about `down` to the plate: where it looks, and how much of it lies in one plane, mm2. Null: it touches the plate with none. */
function levelFace({ p, x, n }: Ready, down: Vec3, levelMm: number): { down: Vec3; areaMm2: number } | null {
  const along = (d: Vec3, v: number): number => p[3 * v]! * d[0] + p[3 * v + 1]! * d[1] + p[3 * v + 2]! * d[2], flat: number[] = [];
  let far = -Infinity, seed = -1, most = 0;
  for (let v = 0; v < p.length / 3; v++) far = Math.max(far, along(down, v));
  for (let t = 0; t < x.length / 3; t++) {
    if (n[3 * t]! * down[0] + n[3 * t + 1]! * down[1] + n[3 * t + 2]! * down[2] < 0.99 || [0, 1, 2].some((k) => along(down, x[3 * t + k]!) < far - LOW_MM)) continue;
    const area = triangleArea(p, x, t);
    flat.push(t);
    if (area > most) { most = area; seed = t; }
  }
  if (seed < 0) return null;
  const way = [0, 1, 2].map((k) => n[3 * seed + k]!) as Vec3, at = along(way, x[3 * seed]!);
  return { down: way, areaMm2: flat.reduce((s, t) => s + ([0, 1, 2].every((k) => Math.abs(along(way, x[3 * t + k]!) - at) <= levelMm) ? triangleArea(p, x, t) : 0), 0) };
}
/** A place that begins in the air: how high above the plate, how far it goes up by itself before it meets what already stands (Infinity: never), how much room is under it, and its lowest point in the part as it is.
 * `mm2`: how wide it is by the time it meets it, seen from below; Infinity where that was not asked. */
export interface AirStart { atMm: number; aloneMm: number; roomMm: number; point: Vec3; mm2: number }
/**
 * What begins in the air with `down` to the plate, such as the tip of a lock beside the flat top: however steep it is, its first layer has nothing below it.
 * From the lowest point up: each new lowest place that grows by more than `aloneMm` before it meets what already stands, the one that grows furthest first.
 * One that joins sooner counts too where it is as wide as `wideMm2` by then, seen from below: a petal that hangs a little is laid down over nothing just the same.
 * Of those that meet it within `areaWithinMm` also their area is looked at (`mm2`): a spot of 1 mm2 is not a petal.
 * What begins inside another shell of the part, or right on its skin, does not begin in the air. Many ways of one part are looked at faster with the function this gives.
 */
export function airStarts(mesh: TriMesh, aloneMm = LOW_MM, wideMm2 = Infinity, areaWithinMm = 0): (down: Vec3) => AirStart[] {
  const { positions: p, indices: x } = connect(mesh), points = p.length / 3, normals = new Float64Array(x.length), used = new Uint8Array(points), next = new Int32Array(x.length), first = new Int32Array(points).fill(-1);
  for (let i = 0; i < x.length; i += 3) {
    const [a, b, c] = [3 * x[i]!, 3 * x[i + 1]!, 3 * x[i + 2]!] as const, u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
    normals[i] = u[1]! * v[2]! - u[2]! * v[1]!; normals[i + 1] = u[2]! * v[0]! - u[0]! * v[2]!; normals[i + 2] = u[0]! * v[1]! - u[1]! * v[0]!;
    for (let k = 0; k < 3; k++) { const q = x[i + k]!; used[q] = 1; next[i + k] = first[q]!; first[q] = i + k; }
  }
  const all = Uint32Array.from({ length: points }, (_, v) => v).filter((v) => used[v]);
  return (down) => {
    const h = new Float64Array(points), root = new Int32Array(points).fill(-1), found: { v: number; aloneMm: number }[] = [];
    for (let v = 0; v < points; v++) h[v] = -(p[3 * v]! * down[0] + p[3 * v + 1]! * down[1] + p[3 * v + 2]! * down[2]);
    const order = all.slice().sort((a, b) => h[a]! - h[b]!), low = order.length ? h[order[0]!]! : 0;
    /** Of each piece so far, by its lowest point: twice the skin of it that looks down, mm2 as seen from below. */
    const wide = new Float64Array(wideMm2 < Infinity ? points : 0);
    const of = (v: number): number => { while (root[v] !== v) v = root[v] = root[root[v]!]!; return v; };
    /** How far the faces at a point look down: at the bottom of a hole they look up. */
    const looksDown = (v: number): boolean => { let l = 0; for (let i = first[v]!; i >= 0; i = next[i]!) { const t = i - (i % 3); l += normals[t]! * down[0] + normals[t + 1]! * down[1] + normals[t + 2]! * down[2]; } return l > 0; };
    /** Its lowest point begins above the plate, and it stands by itself up to `at`. */
    const says = (v: number, at: number): void => { if (h[v]! - low > LOW_MM && (at - h[v]! > aloneMm || (at - h[v]! > LOW_MM && wide[v]! >= 2 * wideMm2)) && looksDown(v)) found.push({ v, aloneMm: at - h[v]! }); };
    for (const v of order) {
      root[v] = v;
      for (let i = first[v]!; i >= 0; i = next[i]!) for (let k = 1; k < 3; k++) {
        const o = x[i - (i % 3) + ((i + k) % 3)]!;
        if (root[o]! < 0) continue;
        const a = of(o), b = of(v);
        if (a === b) continue;
        const [older, younger] = h[a]! < h[b]! || (h[a] === h[b] && a < b) ? [a, b] : [b, a];
        says(younger, h[v]!);
        root[younger] = older;
        if (wide.length) wide[older]! += wide[younger]!;
      }
      // The triangles that end here belong to it now.
      if (wide.length) for (let i = first[v]!; i >= 0; i = next[i]!) {
        const t = i - (i % 3), l = normals[t]! * down[0] + normals[t + 1]! * down[1] + normals[t + 2]! * down[2];
        if (l > 0 && root[x[t]!]! >= 0 && root[x[t + 1]!]! >= 0 && root[x[t + 2]!]! >= 0) wide[of(v)]! += l;
      }
    }
    // A piece by itself that never meets the rest.
    for (const v of order) if (root[v] === v) says(v, Infinity);
    if (!found.length) return [];
    // What is straight below each: how often the skin is crossed, and how far away it is.
    const [u, w] = across(down), at = found.map(({ v }) => { const q = [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!] as Vec3; return { u: q[0] * u[0] + q[1] * u[1] + q[2] * u[2] + 1e-5, w: q[0] * w[0] + q[1] * w[1] + q[2] * w[2] + 2e-5, h: h[v]! - LOW_MM / 3, inside: 0, room: h[v]! - low, point: q }; });
    const flat = new Float64Array(2 * points);
    for (let v = 0; v < points; v++) { flat[2 * v] = p[3 * v]! * u[0] + p[3 * v + 1]! * u[1] + p[3 * v + 2]! * u[2]; flat[2 * v + 1] = p[3 * v]! * w[0] + p[3 * v + 1]! * w[1] + p[3 * v + 2]! * w[2]; }
    for (let i = 0; i < x.length; i += 3) {
      const a = x[i]!, b = x[i + 1]!, c = x[i + 2]!, ax = flat[2 * a]!, ay = flat[2 * a + 1]!, bx = flat[2 * b]!, by = flat[2 * b + 1]!, cx = flat[2 * c]!, cy = flat[2 * c + 1]!, det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (!det) continue;
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
      for (const q of at) {
        if (q.u < x0 || q.u > x1 || q.w < y0 || q.w > y1) continue;
        const X = q.u - ax, Y = q.w - ay, s = (X * (cy - ay) - Y * (cx - ax)) / det, t = (Y * (bx - ax) - X * (by - ay)) / det;
        if (s < 0 || t < 0 || s + t > 1) continue;
        const z = h[a]! + s * (h[b]! - h[a]!) + t * (h[c]! - h[a]!);
        if (z < q.h) { q.inside += Math.sign(det); q.room = Math.min(q.room, q.h + LOW_MM / 3 - z); }
      }
    }
    /** The skin of the piece that looks down, from its lowest point up to `top`, as seen from below. A triangle that goes on further up counts up to there. */
    const seenFrom = (start: number, top: number): number => {
      const seen = new Set([start]), open = [start], done = new Set<number>();
      let twice = 0;
      for (let v = open.pop(); v !== undefined; v = open.pop()) for (let i = first[v]!; i >= 0; i = next[i]!) {
        const t = i - (i % 3);
        if (done.has(t)) continue;
        done.add(t);
        for (let k = 0; k < 3; k++) { const o = x[t + k]!; if (!seen.has(o) && h[o]! < top) { seen.add(o); open.push(o); } }
        const l = normals[t]! * down[0] + normals[t + 1]! * down[1] + normals[t + 2]! * down[2];
        if (l <= 0) continue;
        const [a, b, c] = [h[x[t]!]!, h[x[t + 1]!]!, h[x[t + 2]!]!].sort((q, w) => q - w) as Vec3;
        twice += l * (top >= c ? 1 : top >= b ? 1 - (c - top) ** 2 / ((c - a) * (c - b)) : top > a ? (top - a) ** 2 / ((b - a) * (c - a)) : 0);
      }
      return twice / 2;
    };
    return found.flatMap(({ v, aloneMm: alone }, i) => (at[i]!.inside || at[i]!.room <= LOW_MM ? [] : [{ atMm: h[v]! - low, aloneMm: alone, roomMm: at[i]!.room, point: at[i]!.point, mm2: alone <= areaWithinMm ? seenFrom(v, h[v]! + alone) : Infinity }])).sort((a, b) => b.aloneMm - a.aloneMm);
  };
}

/** A strip and the wall beside it are looked at in the middle of each layer above, where it is drawn; what is closer to an edge than `EDGE_MM` is not told apart, and air narrower than `CLOSES_MM`, half a printed line, closes. */
const LAYER_MM = 0.2, EDGE_MM = 0.05, CLOSES_MM = 0.2, BEHIND_MM = 0.5;
/** `mm2`: the largest ceiling over nothing. `outMm`: how far one sticks out past the last place that holds it, with nothing on its other side: a shelf, or a peg that lies level. */
export interface Ceiling { mm2: number; outMm: number }
/** Which ceilings are asked how far they stick out: from `leastMm2` up to `mostMm2`. None where one is larger, as that side needs something under it anyway. One is held where the skin goes on down by `dropMm` or to the plate, not at a bead or a little step on its underside. What rises by more than `riseDeg` on its way out is not counted: each layer of it lies mostly on the one before, like the lowest edge of a wheel. `farMm`: what sticks out further than this is measured to the nearest skin `dropMm` below it, too, if it is one with that no more than `joinMm` further up: so a narrow strip along a wall, joined below at one end only. A shelf that ends short of a wall, or runs beside one, is not. */
export interface OutSizes { leastMm2: number; mostMm2: number; dropMm: number; riseDeg: number; farMm?: number; joinMm?: number }
/**
 * Skin that hangs over nothing with `down` to the plate, leaning out by more than `deg` from upright: nearly flat, like the ceiling of a hollow. A small one is bridged from side to side, a large one
 * sags without something under it, and one that is held on one side only hangs down at its free end however small it is. What lies on the plate does not count.
 */
export function ceilings(mesh: TriMesh, deg: number, out: OutSizes | null = null): (down: Vec3) => Ceiling {
  const { positions: p, indices: x } = connect(mesh), points = p.length / 3, n = x.length / 3, faces = new Float64Array(5 * n), flat = Math.sin((deg * Math.PI) / 180);
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!] as const, u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
    const N = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...N);
    if (l) for (let k = 0; k < 3; k++) faces[5 * t + k] = N[k]! / l;
    faces[5 * t + 3] = l / 2;
  }
  /** The faces round each corner, made when first asked. */
  let round: { from: Uint32Array; faces: Uint32Array } | null = null;
  const facesRound = (): NonNullable<typeof round> => {
    if (round) return round;
    const from = new Uint32Array(points + 1), faces = new Uint32Array(x.length);
    for (const v of x) from[v + 1]!++;
    for (let v = 0; v < points; v++) from[v + 1]! += from[v]!;
    const next = from.slice();
    for (let i = 0; i < x.length; i++) faces[next[x[i]!]!++] = (i / 3) | 0;
    return (round = { from, faces });
  };
  return (down) => {
    const [X, Y, Z] = down, root = new Int32Array(points).fill(-1), area = new Float64Array(points), of = (v: number): number => { while (root[v] !== v) v = root[v] = root[root[v]!]!; return v; }, on = out ? new Uint8Array(n) : null;
    const deepOf = (v: number): number => p[3 * v]! * X + p[3 * v + 1]! * Y + p[3 * v + 2]! * Z, leans = (t: number, way: readonly number[]): number => faces[5 * t]! * way[0]! + faces[5 * t + 1]! * way[1]! + faces[5 * t + 2]! * way[2]!;
    let low = -Infinity, mm2 = 0;
    for (const v of x) low = Math.max(low, deepOf(v));
    for (let t = 0; t < n; t++) {
      if (faces[5 * t]! * X + faces[5 * t + 1]! * Y + faces[5 * t + 2]! * Z <= flat) continue;
      if (low - (deepOf(x[3 * t]!) + deepOf(x[3 * t + 1]!) + deepOf(x[3 * t + 2]!)) / 3 < LOW_MM) continue;
      for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!; if (root[v]! < 0) root[v] = v; }
      const a = of(x[3 * t]!);
      for (let k = 1; k < 3; k++) { const o = of(x[3 * t + k]!); if (o !== a) { root[o] = a; area[a] = area[a]! + area[o]!; } }
      area[a] = area[a]! + faces[5 * t + 3]!;
      mm2 = Math.max(mm2, area[a]!);
      if (on) on[t] = 1;
    }
    return { mm2, outMm: out && on && mm2 >= out.leastMm2 && mm2 <= out.mostMm2 ? longestOut(down) : 0 };
    function longestOut(way: Vec3): number {
      const [u, v] = across(way), flatOf = (i: number): [number, number] => [0, 1].map((k) => { const d = k ? v : u; return p[3 * i]! * d[0]! + p[3 * i + 1]! * d[1]! + p[3 * i + 2]! * d[2]!; }) as [number, number];
      const asked = (i: number): number => { if (root[i]! < 0) return -1; const a = of(i); return area[a]! >= out!.leastMm2 && area[a]! <= out!.mostMm2 ? a : -1; };
      const { from, faces } = facesRound();
      /** Whether one comes to the plate from there, or `dropMm` further down than a ceiling may lean over that way, always going down or level along the skin and not over that ceiling itself; the steepest way first. Level too, as a slope may be made of little steps. */
      const goesDown = (start: number, deep: number, own: number): boolean => {
        const [su, sv] = flatOf(start), seen = new Set([start]), open = [start];
        for (let at = open.pop(); at !== undefined; at = open.pop()) {
          const here = deepOf(at);
          if (low - here < LOW_MM) return true;
          if (here - deep >= out!.dropMm) { const [hu, hv] = flatOf(at); if (here - deep - Math.hypot(hu - su, hv - sv) / Math.tan((deg * Math.PI) / 180) >= out!.dropMm) return true; }
          const next: number[] = [];
          for (let i = from[at]!; i < from[at + 1]!; i++) for (let k = 0; k < 3; k++) { const o = x[3 * faces[i]! + k]!; if (!seen.has(o) && deepOf(o) > here - 1e-6 && (root[o]! < 0 || of(o) !== own)) { seen.add(o); next.push(o); } }
          open.push(...next.sort((q, w) => deepOf(q) - deepOf(w)));
        }
        return false;
      };
      /** Of each ceiling the corners of its rim, and the edges it is held at. */
      const all = new Map<number, { corners: Set<number>; held: [number, number, number, number, number, number][] }>();
      for (let t = 0; t < n; t++) {
        const key = on![t] ? asked(x[3 * t]!) : -1;
        if (key < 0) continue;
        const at = all.get(key) ?? { corners: new Set<number>(), held: [] };
        all.set(key, at);
        for (let k = 0; k < 3; k++) {
          const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!;
          // The face on the other side of that edge, and its third corner.
          let next = -1, f = -1;
          for (let i = from[b]!; i < from[b + 1]! && next < 0; i++) for (let q = 0; q < 3; q++) if (x[3 * faces[i]! + q] === b && x[3 * faces[i]! + ((q + 1) % 3)] === a) { next = faces[i]!; f = x[3 * next + ((q + 2) % 3)]!; }
          if (next >= 0 && on![next]) continue;
          at.corners.add(a).add(b);
          if (next < 0) continue;
          // Held where that face goes on down, away from the edge. A wall beside an underside that rises has lower corners too, further back, and goes up from it.
          const e = [0, 1, 2].map((i) => p[3 * b + i]! - p[3 * a + i]!), g = [0, 1, 2].map((i) => p[3 * f + i]! - p[3 * a + i]!), along = (e[0]! * g[0]! + e[1]! * g[1]! + e[2]! * g[2]!) / (e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2 || 1);
          if ((g[0]! - along * e[0]!) * X + (g[1]! - along * e[1]!) * Y + (g[2]! - along * e[2]!) * Z > 1e-5 && (root[f]! < 0 || of(f) !== key) && goesDown(f, Math.max(deepOf(a), deepOf(b)), key)) at.held.push([...flatOf(a), ...flatOf(b), deepOf(a), deepOf(b)]);
        }
      }
      const steepest = Math.tan((out!.riseDeg * Math.PI) / 180);
      let lies: Float64Array | null = null;
      /** The faces that reach into each millimeter of height, as far down as `low`. */
      const bands: number[][] = [];
      const flats = (): Float64Array => {
        if (!lies) { lies = new Float64Array(3 * points); for (let i = 0; i < points; i++) { const [a, b] = flatOf(i); lies[3 * i] = a; lies[3 * i + 1] = b; lies[3 * i + 2] = deepOf(i); }
          for (let t = 0; t < x.length; t += 3) {
            const [a, b, c] = [lies[3 * x[t]! + 2]!, lies[3 * x[t + 1]! + 2]!, lies[3 * x[t + 2]! + 2]!];
            for (let k = Math.floor(low - Math.max(a, b, c)), top = Math.floor(low - Math.min(a, b, c)); k <= top; k++) (bands[k] ??= []).push(t);
          }
        }
        return lies;
      };
      /** Each face that crosses that height: the two ends of the line it has there. */
      const crossing = (at: number, each: (t: number, a: number, b: number, e: number, f: number) => void): void => {
        const L = flats();
        for (const t of bands[Math.floor(low - at)] ?? []) {
          const i = 3 * x[t]!, j = 3 * x[t + 1]!, k = 3 * x[t + 2]!, di = L[i + 2]! - at, dj = L[j + 2]! - at, dk = L[k + 2]! - at;
          if (di > 0 === dj > 0 && dj > 0 === dk > 0) continue;
          // The corner that is alone on its side, and where the two edges from it cross that height.
          const alone = di > 0 === dj > 0 ? k : di > 0 === dk > 0 ? j : i, [o, q] = alone === i ? [j, k] : alone === j ? [i, k] : [i, j], d = L[alone + 2]! - at, s = d / (d - (L[o + 2]! - at)), w = d / (d - (L[q + 2]! - at));
          each(t / 3, L[alone]! + s * (L[o]! - L[alone]!), L[alone + 1]! + s * (L[o + 1]! - L[alone + 1]!), L[alone]! + w * (L[q]! - L[alone]!), L[alone + 1]! + w * (L[q + 1]! - L[alone + 1]!));
        }
      };
      /** The first that is solid at that height on the way from one place to another, from where to where, `aside` of the straight line: an edge of the part may lie just on it. */
      const firstOn = (at: number, U: number, V: number, [du, dv]: readonly [number, number], long: number, aside: number): [number, number] | null => {
        const D = [0, 1, 2].map((k) => du * u[k]! + dv * v[k]!), met: [number, number][] = [];
        crossing(at, (t, a, b, e, f) => {
          const one = (a - U) * dv - (b - V) * du - aside, two = (e - U) * dv - (f - V) * du - aside;
          if (one > 0 === two > 0) return;
          const s = one / (one - two);
          met.push([(a + s * (e - a) - U) * du + (b + s * (f - b) - V) * dv, leans(t, D) < 0 ? 1 : -1]);
        });
        let inside = 0, from = 0, first: [number, number] | null = null;
        for (const [s, by] of [...met.sort((a, b) => a[0] - b[0]), [long, 0] as const]) {
          const to = Math.max(0, Math.min(s, long));
          if (inside > 0 && to > from + 1e-3) { if (!first) first = [from, to]; else if (from - first[1] < CLOSES_MM) first[1] = to; else return first; }
          from = to;
          inside += by;
        }
        return first;
      };
      /** Whether a strip grows into the wall beside it: followed up from its corner layer by layer, each lying on the one before, as its outer edge may lean in. A shelf that ends short of a wall has nothing there to follow. */
      const grows = (c: number, U: number, V: number, way: readonly [number, number], far: number, aside: number): boolean => {
        // From a little behind the corner: at the edge that faces the wall the strip lies there.
        const long = far + BEHIND_MM;
        let below: [number, number] = [0, BEHIND_MM + CLOSES_MM];
        for (let up = LAYER_MM / 2; up <= (out!.joinMm ?? 0) + 1e-6; up += LAYER_MM) {
          const on = firstOn(deepOf(c) - up, U - BEHIND_MM * way[0], V - BEHIND_MM * way[1], way, long, aside);
          if (!on || on[0] > below[1]) return false;
          if (on[1] > long - CLOSES_MM) return true;
          below = on;
        }
        return false;
      };
      /** How far it is, level, from a corner to the nearest skin `dropMm` below it, squared, if the two are one a little further up; or else `near`. */
      const beside = (c: number, U: number, V: number, near: number): number => {
        let least = near, hu = 0, hv = 0;
        crossing(deepOf(c) + out!.dropMm, (_, a, b, e, f) => {
          const du = e - a, dv = f - b, r = Math.max(0, Math.min(1, ((U - a) * du + (V - b) * dv) / (du * du + dv * dv || 1))), x = a + r * du - U, y = b + r * dv - V, d = x * x + y * y;
          if (d < least) { least = d; hu = x; hv = y; }
        });
        const long = Math.sqrt(least);
        if (least >= near || !long) return least;
        return [EDGE_MM, -EDGE_MM].some((aside) => grows(c, U, V, [hu / long, hv / long], long, aside)) ? least : near;
      };
      let most = 0;
      // Held nowhere, it begins in the air: that is looked for elsewhere.
      for (const { corners, held } of all.values()) if (held.length) for (const c of corners) {
        const [U, V] = flatOf(c);
        let near = Infinity, hu = 0, hv = 0, deep = 0;
        for (const [a, b, e, f, da, db] of held) {
          const du = e - a, dv = f - b, s = Math.max(0, Math.min(1, ((U - a) * du + (V - b) * dv) / (du * du + dv * dv || 1))), x = U - a - s * du, y = V - b - s * dv, d = x * x + y * y;
          if (d < near) { near = d; hu = x; hv = y; deep = da + s * (db - da); if (near <= most * most) break; }
        }
        if (near <= most * most || deep - deepOf(c) > Math.sqrt(near) * steepest) continue;
        // Further on the same way, within 60 degrees, something holds it again: then it is a bridge.
        if (!held.some(([a, b, e, f]) => { const du = (a + e) / 2 - U, dv = (b + f) / 2 - V; return du * hu + dv * hv > 0.5 * Math.hypot(du, dv) * Math.sqrt(near); })) most = Math.max(most, Math.sqrt(out!.farMm !== undefined && near > out!.farMm ** 2 ? beside(c, U, V, near) : near));
      }
      return most;
    }
  };
}
/** The largest ceiling alone, mm2. */
export function hangsOver(mesh: TriMesh, deg: number): (down: Vec3) => number { const of = ceilings(mesh, deg); return (down) => of(down).mm2; }
/** Which rule a split was laid by: 1 until 2026-12-29, when a flat side was taken whatever it needed; 2 since then. A saved split keeps its own. */
export type FlatRule = 1 | 2;
/**
 * How a part lies for printing without help: a thin curved band on the side that faces the back; another part on a flat side when it has one, the best of those; any other part the way that costs least. A hollow
 * part, such as hair, lies with its hollow side down, and tilted where its flat rim would need support on what shows and a tilt needs none there. Turned
 * over, upside down on a top that was cut flat, it lies only where that top is truly flat, needs no support at all, and stands firmly (owner, 2026-12-28);
 * one that stands as in the figure, such as a dress on its hem, is not turned over. A solid part that was cut flat is not hollow: any flat side will do,
 * so that its pin may lie. Of ways that are alike the one that costs least by `sizes`.
 */
export function flatWayUp(mesh: TriMesh, sizes: WaySizes, flat: FlatSizes, hidden: Uint8Array | null = null, rule: FlatRule = 2): WayUp {
  const ready = readyFor(mesh, 1, hidden), found = around(ready, [{ ...sizes, closer: Math.max(2, sizes.closer ?? 1) }], 1)[0]!, least = (list: readonly Seen[]): Seen => list.reduce((a, b) => (cost(b, sizes) < cost(a, sizes) ? b : a));
  const even = found.seen.filter((w) => w.contactMm2 >= flat.flatMm2 && w.contactMm2 >= flat.flatShare * w.shadeMm2).sort((a, b) => cost(a, sizes) - cost(b, sizes));
  if (rule === 1 && even.length) return plain(even[0]!, sizes);
  const side = hollowSide(mesh, hidden, flat), fits = ({ down }: Seen): boolean => !side || (down.reduce((s, v, k) => s + v * side[k]!, 0) >= flat.hollowDown && down[2] <= flat.over);
  const solid = !side || cutFlat(mesh, hidden!, side, flat);
  let fine: Ready | undefined;
  const closely = (down: Vec3): Seen => look((fine ??= readyFor(mesh, flat.finer, hidden)), down, sizes.overhangDeg, sizes.roomMm);
  /** Turned over it lies on a face that is truly flat, needs no support at all and stands firmly. */
  const over = (w: Seen): Seen | null => {
    if (!flat.stand || w.supportMm3 > flat.doubtMm3 || w.touchedMm2 > flat.doubtMm2 || w.shutInMm3 > flat.doubtMm3) return null;
    const face = levelFace(ready, w.down, flat.levelMm);
    if (!face || face.areaMm2 < flat.levelShare * w.contactMm2) return null;
    const exact = closely(face.down);
    if (exact.supportMm3 || exact.shutInMm3 || airStarts(mesh)(face.down).length) return null;
    return standing({ ...mesh, positions: laid(mesh.positions, layDown(mesh.positions, face.down)) }, flat.stand).verdict === 'stands' ? exact : null;
  };
  let lies: Seen | null = null;
  // Not turned over: its hollow side is down, or it stands much as in the figure.
  if (rule === 2) for (const w of even) if ((lies = solid || fits(w) || w.down[2] <= -flat.hollowDown ? w : over(w))) break;
  /** The best of these, with a closer look a little to every side of it. */
  const near = (of: (w: Seen) => boolean): Seen | null => {
    const some = found.seen.filter(of);
    if (!some.length) return null;
    const best = least(some), at: Found = { ...found, best, seen: [best] };
    closest(ready, at, 1);
    return least(at.seen.filter(of));
  };
  // Before any flat side: a band by itself. A split saved with the first rule lies as it did.
  const back = rule === 2 ? bandBack(mesh, flat) : null;
  if (back) {
    found.seen.push(look(ready, back, sizes.overhangDeg, sizes.roomMm));
    return plain(near(({ down }) => down.reduce((s, v, k) => s + v * back[k]!, 0) >= 0.95)!, sizes);
  }
  if (lies) {
    // Support on what shows: rather a tilt that needs none there.
    const tilt = !solid && fits(lies) && lies.skinTouchedMm2 > flat.doubtMm2 ? near((w) => fits(w) && w.skinTouchedMm2 <= flat.doubtMm2) : null;
    return plain(tilt && cost(tilt, sizes) < cost(lies, sizes) && !closely(tilt.down).skinTouchedMm2 ? tilt : lies, sizes);
  }
  const best = near(fits) ?? found.best, low = side && best.heightMm > flat.lowMm ? near((w) => fits(w) && w.heightMm <= flat.lowMm) : null;
  return plain(low && cost(low, sizes) <= flat.lowTimes * cost(best, sizes) ? low : best, sizes);
}

export type WayGoal = 'least' | 'none' | { force: Vec3 };

/** Acute angle to the layer plane. Pulling and pressing along the same line are equivalent. */
export function layerAngle(down: Vec3, force: Vec3): number {
  const length = Math.hypot(...force);
  if (!length) throw new MeshError('bad-file', 'Choose two different points.');
  return Math.asin(Math.min(1, Math.abs(down.reduce((s, v, i) => s + v * force[i]!, 0)) / length)) * 180 / Math.PI;
}

export function wayChoices(mesh: TriMesh, sizes: WaySizes, goal: WayGoal) {
  const all: WayUp[] = [];
  const ready = readyFor(mesh), { now, best } = closest(ready, around(ready, [sizes], 1, all)[0]!, 1, all);
  const angle = (w: WayUp) => typeof goal === 'object' ? layerAngle(w.down, goal.force) : 0;
  all.sort((a, b) => angle(a) - angle(b) || a.costMm3 - b.costMm3 || a.heightMm - b.heightMm);
  // Keep the Splitter's minimum saving rule for Least support, including ties.
  if (goal === 'least') {
    const first = all.findIndex(w => w.down === best.down);
    if (first > 0) all.unshift(...all.splice(first, 1));
  }
  const eligible = goal === 'none' ? all.filter(w => w.supportMm3 < sizes.leastMm3 && !w.shutInMm3) : all;
  const picks = eligible.slice(0, 3);
  if (!picks.length) picks.push(all[0]!);
  return { now, best, unavailable: !eligible.length, picks: picks.map(w => ({ ...w, angle: angle(w) })) };
}

/** Every way that is looked at for a part, not only the best, each counted by `sizes`; in `hidden` 2 is skin that shows, but only from below; and `more`: other ways, counted the same. */
export function waysAround(mesh: TriMesh, sizes: WaySizes, hidden: Uint8Array | null = null): { all: WayUp[]; more(downs: readonly Vec3[]): WayUp[] } {
  const ready = readyFor(mesh, 1, hidden), all: WayUp[] = [];
  around(ready, [sizes], 1, all);
  return { all, more: (downs) => downs.map((d) => plain(look(ready, d, sizes.overhangDeg, sizes.roomMm), sizes)) };
}

/** The ways looked at so far, counted by one kind of sizes. */
interface Found { sizes: WaySizes; now: Seen; best: Seen; seen: Seen[] }

function attempt(ready: Ready, down: Vec3, by: Found[], candidates?: WayUp[]): void {
  const v = view(ready, down);
  for (const f of by) {
    const w = count(v, f.sizes.overhangDeg, f.sizes.roomMm);
    if ((f.sizes.closer ?? 1) > 1) f.seen.push(w);
    candidates?.push(plain(w, f.sizes));
    if (cost(w, f.sizes) < cost(f.best, f.sizes)) f.best = w;
  }
}

/** The part as it stands, on its flat sides and all around: each way is looked at once, and counted by every kind of sizes. */
function around(ready: Ready, kinds: WaySizes[], care: number, candidates?: WayUp[]): Found[] {
  const stands = view(ready, [0, 0, -1]), found = kinds.map((sizes): Found => { const now = count(stands, sizes.overhangDeg, sizes.roomMm); return { sizes, now, best: now, seen: [now] }; }), same = (a: Vec3, b: Vec3, cos: number): boolean => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > cos;
  // The flat sides, such as cut faces: the normals that most of the surface shares.
  const bins = new Map<number, { area: number; sum: Vec3 }>();
  let all = 0;
  for (let t = 0; t < ready.x.length / 3; t++) {
    const area = triangleArea(ready.p, ready.x, t), m = [0, 1, 2].map((k) => ready.n[3 * t + k]!) as Vec3, name = m.reduce((s, q) => 100 * s + Math.round(20 * q) + 20, 0), b = bins.get(name) ?? { area: 0, sum: [0, 0, 0] as Vec3 };
    b.area += area;
    all += area;
    m.forEach((q, k) => { b.sum[k] = b.sum[k]! + q * area; });
    bins.set(name, b);
  }
  const ways: Vec3[] = [], add = (d: Vec3, cos: number): void => {
    const l = Math.hypot(...d), w = d.map((q) => q / l) as Vec3;
    if (l && !same(w, [0, 0, -1], 0.99999) && !ways.some((o) => same(o, w, cos))) ways.push(w);
  };
  if (!care) for (const d of [[0, 0, 1], [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0]] as Vec3[]) add(d, 1);
  else for (const { area, sum } of [...bins.values()].sort((a, b) => b.area - a.area).slice(0, 16)) if (area > 0.004 * all) add(sum, 0.9999);
  // And all around, evenly.
  const N = Math.round(72 * care);
  for (let i = 0; i < N; i++) {
    const z = 1 - (2 * i + 1) / N, r = Math.sqrt(1 - z * z), f = i * Math.PI * (3 - Math.sqrt(5));
    add([r * Math.cos(f), r * Math.sin(f), z], 0.995);
  }
  for (const f of found) candidates?.push(plain(f.now, f.sizes));
  for (const d of ways) attempt(ready, d, found, candidates);
  return found;
}

/** Also a little to every side of the best, unless it lies on a flat side. The part stays as it stands when turning it would save little. */
function closest(ready: Ready, f: Found, care: number, candidates?: WayUp[]): { now: WayUp; best: WayUp } {
  const { sizes, now } = f, { leastMm3, leastShare, closer = 1 } = sizes;
  if (care) for (const lean of [0.16, 0.07]) for (const from of closer > 1 ? f.seen.slice().sort((a, b) => cost(a, sizes) - cost(b, sizes)).slice(0, closer) : [f.best]) if (from.contactMm2 < 0.2 * from.shadeMm2) {
    const at = from.down, [u, v] = across(at);
    for (let i = 0; i < 6; i++) {
      const d = at.map((q, k) => q + lean * (Math.cos((i * Math.PI) / 3) * u[k]! + Math.sin((i * Math.PI) / 3) * v[k]!)) as Vec3, l = Math.hypot(...d);
      attempt(ready, d.map((q) => q / l) as Vec3, [f], candidates);
    }
  }
  const saved = cost(now, sizes) - cost(f.best, sizes);
  return { now: plain(now, sizes), best: plain(saved >= leastMm3 && saved >= leastShare * cost(now, sizes) ? f.best : now, sizes) };
}

/** Puts a part on the plate: `down` points down, its lowest point is at 0, its footprint is as small as it can be turned, the longer side along x, the middle at 0. */
export function layDown(positions: Float32Array, down: Vec3): { turn: [Vec3, Vec3, Vec3]; move: Vec3; size: Vec3 } {
  const up = down.map((q) => -q) as Vec3, [u, v] = across(up);
  let best = { area: Infinity, turn: [u, v, up] as [Vec3, Vec3, Vec3], lo: [0, 0], hi: [0, 0] };
  // Upright already: it is not turned for nothing.
  const upright = up[2] > 0.99999, step = 3;
  for (let deg = 0; deg < (upright ? 1 : 180); deg += step) {
    const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), a = u.map((q, k) => c * q + s * v[k]!) as Vec3, b = v.map((q, k) => c * q - s * u[k]!) as Vec3, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
      const A = positions[i]! * a[0] + positions[i + 1]! * a[1] + positions[i + 2]! * a[2], B = positions[i]! * b[0] + positions[i + 1]! * b[1] + positions[i + 2]! * b[2];
      if (A < lo[0]!) lo[0] = A;
      if (A > hi[0]!) hi[0] = A;
      if (B < lo[1]!) lo[1] = B;
      if (B > hi[1]!) hi[1] = B;
    }
    const area = (hi[0]! - lo[0]!) * (hi[1]! - lo[1]!);
    if (area < best.area * 0.999 && (upright || hi[0]! - lo[0]! >= hi[1]! - lo[1]! - 1e-6)) best = { area, turn: [a, b, up], lo, hi };
  }
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const H = positions[i]! * up[0] + positions[i + 1]! * up[1] + positions[i + 2]! * up[2];
    if (H < low) low = H;
    if (H > high) high = H;
  }
  const { turn, lo, hi } = best;
  return { turn, move: [-(lo[0]! + hi[0]!) / 2, -(lo[1]! + hi[1]!) / 2, -low], size: [hi[0]! - lo[0]!, hi[1]! - lo[1]!, high - low] };
}

/** The points of a part laid down. */
export function laid(positions: Float32Array, { turn, move }: { turn: readonly [Vec3, Vec3, Vec3]; move: Vec3 }): Float32Array {
  const out = new Float32Array(positions.length);
  for (let i = 0; i < out.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = positions[i]! * turn[k]![0] + positions[i + 1]! * turn[k]![1] + positions[i + 2]! * turn[k]![2] + move[k]!;
  return out;
}
