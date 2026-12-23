/**
 * Pockets for round magnets in parts that were cut apart, so that two parts hold and come apart again (CX-47). Found from the finished
 * parts alone, as pegs are (`pegParts`). A pocket is made for the magnet that was chosen, never a smaller one: where it does not fit, the
 * joint says why and names the largest common size that does.
 */
import type { Manifold } from 'manifold-3d';
import { checkMesh } from './check';
import { concat, prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { pegParts, type PegJoint, type PegOptions, type PegOverride, type PegSizes } from './pegs';
import { volume } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

/** How pockets are laid out, by number, kept with a model so that its pockets are made again the same. 1 (2026-12-22): the first. */
export const MAGNET_LAYOUT = 1;
export interface Magnet { diameterMm: number; thickMm: number }
export interface MagnetSizes {
  common: readonly Magnet[];
  customMm: { diameter: readonly [number, number]; thick: readonly [number, number] };
  /** Room round the magnet on each side, and depth for the glue under it. */
  roomMm: number;
  glueMm: number;
  /** The magnet sits this much below the cut face. */
  belowMm: number;
  /** Material that stays round and behind a pocket. */
  wallMm: number;
  /** How much the face may rise and fall over the mouth of a pocket. */
  flatMm: number;
  /** Cut faces this near each other meet. */
  nearMm: number;
  peg: { widthsMm: readonly number[]; depthMm: number };
}
/**
 * What is asked for one joint. `hold`: 'two' magnets; one and a 'peg'; 'one' alone, which lets the parts turn; or the first of these that
 * fits (missing). 'two' and 'peg' go on to the next as well where they do not fit, and the joint says so.
 */
export interface MagnetAsk { magnet: Magnet; hold?: 'two' | 'peg' | 'one' }
/** A pocket in one part. */
export interface Pocket {
  part: number;
  /** The middle of its mouth, on the lowest place of the cut face there. */
  at: Vec3;
  /** Into the part. */
  way: Vec3;
  diameterMm: number;
  depthMm: number;
  /** The middle of the magnet in it. */
  magnetAt: Vec3;
  /** All magnets are marked on the same pole first (`MAGNET_MARKING`). Whether that mark is seen when this one is in its pocket, or faces the glue. */
  mark: 'seen' | 'hidden';
}
/** Two magnets that pull on each other. `gapMm`: how far apart they are when the parts are together. */
export interface MagnetPair { magnet: Magnet; pockets: [Pocket, Pocket]; gapMm: number }
/**
 * Why no magnet: the parts do not meet in a cut face, or not in a flat one; the face is too small; the wall beside or behind the pocket
 * would be too thin; or the hole, seat or wall of another cut is in the way.
 */
export type NoMagnet = 'apart' | 'not-flat' | 'small-face' | 'thin-beside' | 'thin-behind' | 'cut-near';
export interface MagnetJoint {
  parts: [number, number];
  centre: Vec3;
  magnet: Magnet;
  pairs: MagnetPair[];
  /** What keeps the parts from turning on each other: nothing with a single magnet. */
  hold: 'two' | 'peg' | 'one' | null;
  why: NoMagnet | null;
  /** In plain words: why there is none, or what to know about what there is. Empty when all is as asked. */
  text: string;
  /** Where the magnet does not fit: the largest common one of which one fits. Where two do not: the largest of which two do. */
  largest?: Magnet;
  /** The peg to be made beside a single magnet, for `pegParts`. */
  peg?: PegOverride;
}
export const magnetName = ({ diameterMm, thickMm }: Magnet): string => `${+diameterMm.toFixed(2)} × ${+thickMm.toFixed(2)} mm`;

const TOUCH_MM = 0.01;
/** Cut faces look one way when they are within 8 degrees. */
const SAME_WAY = 0.99;
/** And they are still face, not wall, within 25 degrees, as long as they stay level enough (`flatMm`). */
const NEARLY = 0.9;
/** What lies less than this under the face is the face itself. */
const SKIN_MM = 0.02;
/** Joints of less than this only meet along an edge. */
const LEAST_MM2 = 3;
/** How many places on a face are measured, and how often another is tried when the exact check refuses one. */
const PLACES = 400, CLIMBS = 24, TRIES = 6;
const SIDES = 64;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const corner = (p: Float32Array, v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];

interface Sample { at: Vec3; normal: Vec3; area: number }

/** Points all over the cut faces of one part where the other lies against them, or across from them within `nearMm`. (As `facesOf` in pegs.ts, which keeps it to itself.) */
function samplesOf({ positions: p, indices: x, source }: Local, other: TriTree, box: number[], nearMm: number): Sample[] {
  const tris: { a: Vec3; u: Vec3; v: Vec3; normal: Vec3; area: number }[] = [];
  let all = 0;
  source.forEach((from, t) => {
    if (from >= 0) return;
    const [a, b, c] = [0, 1, 2].map((k) => corner(p, x[3 * t + k]!)) as [Vec3, Vec3, Vec3];
    if ([0, 1, 2].some((k) => Math.max(a[k]!, b[k]!, c[k]!) < box[k]! - nearMm || Math.min(a[k]!, b[k]!, c[k]!) > box[k + 3]! + nearMm)) return;
    const u = along(b, a, -1), v = along(c, a, -1), n = cross(u, v), area = Math.hypot(...n) / 2;
    if (!(area > 0)) return;
    tris.push({ a, u, v, normal: unit(n), area });
    all += area;
  });
  const step = Math.max(0.4, Math.sqrt(all / 4000)), out: Sample[] = [];
  for (const { a, u, v, normal, area } of tris) {
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(...along(u, v, -1))) / step)), share = area / (n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < 2 * (n - i) - 1; j++) {
      const up = j & 1, at = along(along(a, u, (i + (up ? 2 : 1) / 3) / n), v, ((j >> 1) + (up ? 2 : 1) / 3) / n), d = other.nearest(at[0], at[1], at[2], nearMm);
      if (!(d < nearMm)) continue;
      const q = along(at, normal, d);
      if (d < TOUCH_MM || other.nearest(q[0], q[1], q[2], d) < 0.5 * d) out.push({ at, normal, area: share });
    }
  }
  return out;
}

/** The way most of the common face looks, out of the first part, rather near to that of the whole: on a curved face no way has much more of it than others. */
function wayOfFace(samples: readonly Sample[]): Vec3 {
  type Look = { normal: Vec3; area: number };
  // Few normals on flat faces, many on curved ones: those that are nearly the same are looked at once.
  const alike = (list: readonly Look[], parts: number): Look[] => {
    const seen = new Map<string, Look>();
    for (const { normal, area } of list) {
      const key = normal.map((v) => Math.round(v * parts)).join(), had = seen.get(key);
      if (had) {
        had.normal = along(had.normal, normal, area);
        had.area += area;
      } else seen.set(key, { normal: [normal[0] * area, normal[1] * area, normal[2] * area], area });
    }
    return [...seen.values()].map((q) => ({ normal: unit(q.normal), area: q.area }));
  };
  const list = alike(samples, 100), sum = (l: readonly Look[]): Vec3 => unit(l.reduce<Vec3>((s, q) => along(s, q.normal, q.area), [0, 0, 0])), size = (l: readonly Look[]): number => l.reduce((s, q) => s + q.area, 0);
  const whole = sum(list), round = (way: Vec3): Look[] => list.filter((q) => dot(q.normal, way) > SAME_WAY);
  let best = list, most = -1;
  for (const { normal } of alike(list, 12)) {
    const near = round(normal), area = size(near) * Math.max(0, dot(normal, whole)) ** 4;
    if (area > most * (1 + 1e-6)) {
      most = area;
      best = near;
    }
  }
  // A plane among them gives the way exactly.
  if (!best.length) return whole;
  const top = best.reduce((m, q) => (q.area > m.area ? q : m)), exact = round(top.normal).filter((q) => dot(q.normal, top.normal) > 0.9999);
  return sum(size(exact) > 0.5 * size(best) ? exact : best);
}

/** Things on a plane, found by where they are. */
class Bins {
  private readonly cells = new Map<number, number[]>();
  private readonly seen: Int32Array;
  private turn = 0;
  constructor(private readonly size: number, count: number) { this.seen = new Int32Array(count); }
  add(i: number, u0: number, v0: number, u1: number, v1: number): void {
    this.each(u0, v0, u1, v1, (key) => { const had = this.cells.get(key); if (had) had.push(i); else this.cells.set(key, [i]); });
  }
  near(u: number, v: number, r: number, hit: (i: number) => void): void {
    const turn = ++this.turn;
    this.each(u - r, v - r, u + r, v + r, (key) => { for (const i of this.cells.get(key) ?? []) if (this.seen[i] !== turn) { this.seen[i] = turn; hit(i); } });
  }
  private each(u0: number, v0: number, u1: number, v1: number, go: (key: number) => void): void {
    const s = this.size;
    for (let i = Math.floor(u0 / s); i <= Math.floor(u1 / s); i++) for (let j = Math.floor(v0 / s); j <= Math.floor(v1 / s); j++) go(i * 1e6 + j);
  }
}

type Flat = [number, number, number];
/** One point for each 0.4 mm of the face, and a second one where it is not level there: the lowest and the highest. */
function thinned(spots: readonly Flat[]): Flat[] {
  const cells = new Map<string, [Flat, Flat]>();
  for (const q of spots) {
    const key = `${Math.floor(q[0] / 0.4)},${Math.floor(q[1] / 0.4)}`, had = cells.get(key);
    if (!had) cells.set(key, [q, q]);
    else if (q[2] > had[0][2]) had[0] = q;
    else if (q[2] < had[1][2]) had[1] = q;
  }
  return [...cells.values()].flatMap(([low, high]) => (low[2] - high[2] > 1e-4 ? [low, high] : [low]));
}
/** One of the two parts, seen along the joint: u and v across, z into the part. */
interface Side { tris: { p: [Flat, Flat, Flat]; /** Made by a cut. */ cut: boolean; /** Part of the common face, about. */ face: boolean }[]; bins: Bins; /** Where the parts meet, walls too. */ spots: Flat[]; spotBins: Bins; level: Flat[] }

/** How far the part of a triangle between two depths is from the line at (u, v), at most `most`. */
function beside(p: readonly Flat[], u: number, v: number, from: number, to: number, most: number): number {
  let poly: Flat[] = [...p];
  for (const [at, sign] of [[from, 1], [to, -1]] as const) {
    const next: Flat[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length]!, da = sign * (a[2] - at), db = sign * (b[2] - at);
      if (da > 0) next.push(a);
      if (da > 0 !== db > 0) { const f = da / (da - db); next.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), at]); }
    });
    poly = next;
  }
  if (!poly.length) return most;
  let best = most, plus = 0, minus = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!, du = b[0] - a[0], dv = b[1] - a[1], turn = du * (v - a[1]) - dv * (u - a[0]);
    if (turn > 1e-9) plus++;
    if (turn < -1e-9) minus++;
    const f = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1)));
    best = Math.min(best, Math.hypot(u - a[0] - f * du, v - a[1] - f * dv));
  });
  return poly.length > 2 && (plus === 0) !== (minus === 0) ? 0 : best;
}

/** `level`: how deep the face lies there, into each part, at its lowest over the mouth of the pocket. `dip`: how much deeper it still gets over the wall round it. */
interface Place { u: number; v: number; level: [number, number]; dip: [number, number] }
/** How much of a pocket is looked at: only the face; the walls beside it too; the wall behind it too. */
type Upto = 'mouth' | 'beside' | 'behind';

/** The face two parts meet in, and what is in the way under it. Millimetres and exact triangles: no solids are needed. */
class Joint {
  readonly way: Vec3;
  readonly centre: Vec3;
  private readonly u: Vec3;
  private readonly v: Vec3;
  private readonly sides: [Side, Side];
  private readonly places: { u: number; v: number }[] = [];
  /** How far these are from each other. */
  private readonly step: number;

  /** `taken`: pockets made in each of the two already. */
  constructor(parts: [Local, Local], samples: [Sample[], Sample[]], taken: [TriMesh[], TriMesh[]], private readonly sizes: MagnetSizes, reach: { across: number; deep: number }) {
    const way = (this.way = wayOfFace(samples[0])), facing = samples[0].filter((s) => dot(s.normal, way) > SAME_WAY), area = facing.reduce((s, q) => s + q.area, 0);
    this.centre = facing.reduce<Vec3>((s, q) => along(s, q.at, q.area / area), [0, 0, 0]);
    this.u = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    this.v = cross(way, this.u);
    const flat = (p: Vec3, z: 1 | -1): Flat => [dot(p, this.u), dot(p, this.v), z * dot(p, way)];
    this.sides = [0, 1].map((k): Side => {
      const z = k ? 1 : -1, level = thinned(samples[k]!.filter((s) => z * dot(s.normal, way) < -SAME_WAY).map((s) => flat(s.at, z))), spots = thinned(samples[k]!.map((s) => flat(s.at, z)));
      const box = level.reduce((b, q) => [Math.min(b[0]!, q[0]), Math.min(b[1]!, q[1]), Math.min(b[2]!, q[2]), Math.max(b[3]!, q[0]), Math.max(b[4]!, q[1]), Math.max(b[5]!, q[2])], [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
      const lo = [box[0]! - reach.across, box[1]! - reach.across, box[2]!], hi = [box[3]! + reach.across, box[4]! + reach.across, box[5]! + reach.deep];
      const tris: Side['tris'] = [];
      const add = ({ positions: p, indices: x }: TriMesh, source: Int32Array | null): void => {
        for (let t = 0; t < x.length / 3; t++) {
          const world = [0, 1, 2].map((i) => corner(p, x[3 * t + i]!)) as [Vec3, Vec3, Vec3], q = world.map((c) => flat(c, z)) as [Flat, Flat, Flat];
          if ([0, 1, 2].some((i) => Math.max(q[0][i]!, q[1][i]!, q[2][i]!) < lo[i]! || Math.min(q[0][i]!, q[1][i]!, q[2][i]!) > hi[i]!)) continue;
          const cut = !source || source[t]! < 0;
          tris.push({ p: q, cut, face: !!source && cut && z * dot(unit(cross(along(world[1], world[0], -1), along(world[2], world[0], -1))), way) < -NEARLY });
        }
      };
      add(parts[k]!, parts[k]!.source);
      for (const m of taken[k]!) add(m, null);
      const bins = new Bins(1.5, tris.length), spotBins = new Bins(1.5, spots.length);
      tris.forEach(({ p }, i) => bins.add(i, ...([0, 1].map((a) => Math.max(lo[a]!, Math.min(p[0][a]!, p[1][a]!, p[2][a]!))) as [number, number]), ...([0, 1].map((a) => Math.min(hi[a]!, Math.max(p[0][a]!, p[1][a]!, p[2][a]!))) as [number, number])));
      spots.forEach((q, i) => spotBins.add(i, q[0], q[1], q[0], q[1]));
      return { tris, bins, spots, spotBins, level };
    }) as [Side, Side];
    // The middle first, then places evenly over the face.
    const middle = flat(this.centre, 1), step = (this.step = Math.max(0.5, Math.sqrt(area / PLACES))), seen = new Set<string>();
    this.places.push({ u: middle[0], v: middle[1] });
    for (const [u, v] of this.sides[0].level) {
      const key = `${Math.round((u - middle[0]) / step)},${Math.round((v - middle[1]) / step)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      this.places.push({ u, v });
    }
  }
  get flatEnough(): boolean { return this.sides.every((s) => s.level.length > 0); }
  point({ u, v }: { u: number; v: number }, height: number): Vec3 { return along(along(along([0, 0, 0], this.u, u), this.v, v), this.way, height); }
  get side(): Vec3 { return this.u; }

  /** How deep the face lies over the mouth of a pocket in each part; null where it is no face, or not flat enough. */
  private levels(u: number, v: number, radius: number, wall = 0): Pick<Place, 'level' | 'dip'> | null {
    const level: number[] = [], dip: number[] = [];
    for (const { spots, spotBins } of this.sides) {
      let low = -Infinity, high = Infinity, lowest = -Infinity;
      spotBins.near(u, v, radius + wall, (i) => {
        const q = spots[i]!, d = (q[0] - u) ** 2 + (q[1] - v) ** 2;
        if (d <= (radius + wall) ** 2 && q[2] > lowest) lowest = q[2];
        if (d > radius ** 2) return;
        low = Math.max(low, q[2]);
        high = Math.min(high, q[2]);
      });
      if (low === -Infinity || low - high > this.sizes.flatMm) return null;
      level.push(low);
      dip.push(lowest - low);
    }
    return { level, dip } as Pick<Place, 'level' | 'dip'>;
  }
  /** The room round a line, in both parts, down to `deep` under the face; at most `most`. */
  private room({ u, v, level }: Place, deep: number, most: number, skinOnly: boolean): number {
    let best = most;
    this.sides.forEach(({ tris, bins }, k) => bins.near(u, v, most, (i) => {
      const { p, cut, face } = tris[i]!;
      if (skinOnly && cut && !face) return;
      best = Math.min(best, beside(p, u, v, level[k]! + (face ? this.sizes.flatMm : SKIN_MM), level[k]! + deep, best));
    }));
    return best;
  }
  /** Everywhere on the face that a round hole fits: `radius` of its own, `wall` round and behind it. */
  fitting(radius: number, depth: number, wall: number, upto: Upto = 'behind', skinOnly = false): Place[] {
    const need = radius + wall, deep = upto === 'mouth' ? 5 * SKIN_MM : upto === 'beside' ? depth : depth + wall, most = need + 1;
    const measure = (u: number, v: number): { place: Place; room: number } | null => {
      const lies = this.levels(u, v, radius, wall), place = lies && { u, v, ...lies };
      return place && { place, room: this.room(place, deep, most, skinOnly) };
    };
    const ok: Place[] = [], close: { place: Place; room: number }[] = [];
    for (const { u, v } of this.places) {
      const m = measure(u, v);
      if (!m) continue;
      if (m.room >= need) ok.push(m.place);
      else close.push(m);
    }
    // A face that is just large enough has room only between the places looked at: the best of them are moved to where there is more.
    // Moved by some way, a line gains no more room than that: too little at the nearest place looked at is too little all round it.
    close.sort((a, b) => b.room - a.room);
    for (let { place, room } of close.slice(0, CLIMBS)) {
      if (room < need - 1.5 * this.step) break;
      for (let step = 0.5; step > 0.01 && room < need;) {
        let better = false;
        for (let k = 0; k < 8 && room < need; k++) {
          const m = measure(place.u + step * Math.cos((k * Math.PI) / 4), place.v + step * Math.sin((k * Math.PI) / 4));
          if (m && m.room > room + 0.1 * step) {
            ({ place, room } = m);
            better = true;
          }
        }
        if (!better) step /= 2;
      }
      if (room >= need - 1e-6) ok.push(place);
    }
    return ok;
  }
  /** Whether the face is flat enough somewhere for the mouth of a pocket. */
  levelSomewhere(radius: number): boolean { return this.places.some(({ u, v }) => this.levels(u, v, radius)); }
  fromMiddle({ u, v }: Place): number { return Math.hypot(u - this.places[0]!.u, v - this.places[0]!.v); }
}

const pocketOf = (m: Magnet, s: MagnetSizes): { radius: number; depth: number } => ({ radius: m.diameterMm / 2 + s.roomMm, depth: s.belowMm + m.thickMm + s.glueMm });
const apartOf = (a: Place, b: Place): number => Math.hypot(a.u - b.u, a.v - b.v);
/** The two places furthest from each other. */
function furthest(list: readonly Place[]): [Place, Place] | null {
  let out: [Place, Place] | null = null, far = 0;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (apartOf(list[i]!, list[j]!) > far + 1e-9) {
    far = apartOf(list[i]!, list[j]!);
    out = [list[i]!, list[j]!];
  }
  return out;
}
const volumeOf = (m: Magnet): number => m.diameterMm ** 2 * m.thickMm;
const boxOf = ({ positions: p }: TriMesh): number[] => {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    out[i % 3] = Math.min(out[i % 3]!, p[i]!);
    out[(i % 3) + 3] = Math.max(out[(i % 3) + 3]!, p[i]!);
  }
  return out;
};

/** The two parts of a joint in an order of their own, so that all comes out the same in whatever order they are given. */
function inOrder(parts: readonly Local[], a: number, b: number): [number, number] {
  const va = Math.abs(volume(parts[a]!)), vb = Math.abs(volume(parts[b]!));
  if (Math.abs(va - vb) > 1e-6 * Math.max(va, vb)) return va < vb ? [a, b] : [b, a];
  const ca = boxOf(parts[a]!), cb = boxOf(parts[b]!), k = ca.findIndex((v, i) => Math.abs(v - cb[i]!) > 1e-4);
  return k < 0 || ca[k]! < cb[k]! ? [a, b] : [b, a];
}
/** The joint between two parts, or null where they do not meet in a cut face. `most`: the largest magnet to be tried in it. */
function jointOf(parts: readonly Local[], pair: [number, number], trees: (i: number) => TriTree, taken: readonly TriMesh[][], sizes: MagnetSizes, most: readonly Magnet[], pegs: PegSizes | null): Joint | null {
  const [a, b] = pair.map((i) => parts[i]!) as [Local, Local], boxes = [boxOf(a), boxOf(b)];
  if ([0, 1, 2].some((k) => boxes[0]![k]! > boxes[1]![k + 3]! + sizes.nearMm || boxes[1]![k]! > boxes[0]![k + 3]! + sizes.nearMm)) return null;
  const samples: [Sample[], Sample[]] = [samplesOf(a, trees(pair[1]), boxes[1]!, sizes.nearMm), samplesOf(b, trees(pair[0]), boxes[0]!, sizes.nearMm)];
  if (samples.some((s) => s.reduce((n, q) => n + q.area, 0) < LEAST_MM2)) return null;
  const all = [...sizes.common, ...most], peg = pegs ? { across: pegAcross(Math.max(...sizes.peg.widthsMm), pegs) + pegs.wallMm, deep: sizes.peg.depthMm + pegs.endGapMm + pegs.wallMm } : { across: 0, deep: 0 };
  const reach = { across: Math.max(peg.across, ...all.map((m) => pocketOf(m, sizes).radius + sizes.wallMm)) + 2, deep: Math.max(peg.deep, ...all.map((m) => pocketOf(m, sizes).depth + sizes.wallMm)) + 1 };
  return new Joint([a, b], samples, [taken[pair[0]]!, taken[pair[1]]!], sizes, reach);
}
/** From the middle of a square peg to the corners of the mouth of its hole. */
const pegAcross = (widthMm: number, { gapMm, mouthMm, edge }: PegSizes): number => { const half = widthMm / 2 + gapMm + mouthMm; return Math.hypot(half, half - edge * widthMm - (half - widthMm / 2) * 0.586); };
const cutTree = (part: Local): TriTree => {
  const cut: number[] = [];
  part.source.forEach((s, t) => { if (s < 0) cut.push(part.indices[3 * t]!, part.indices[3 * t + 1]!, part.indices[3 * t + 2]!); });
  return new TriTree(part.positions, Uint32Array.from(cut));
};
const lazily = <T>(make: (i: number) => T): ((i: number) => T) => { const had = new Map<number, T>(); return (i) => { if (!had.has(i)) had.set(i, make(i)); return had.get(i)!; }; };

function placesFor(joint: Joint, m: Magnet, sizes: MagnetSizes): { fit: Place[]; two: [Place, Place] | null } {
  const { radius, depth } = pocketOf(m, sizes), fit = joint.fitting(radius, depth, sizes.wallMm), far = furthest(fit);
  return { fit, two: far && apartOf(...far) >= 2 * radius + sizes.wallMm ? far : null };
}
/** For the list a magnet is chosen from: how many of each common size (0, 1 or 2) fit between two parts. By measuring; `magnetParts` has the last word. */
export function magnetChoices(parts: readonly Local[], a: number, b: number, sizes: MagnetSizes): { magnet: Magnet; fit: 0 | 1 | 2 }[] {
  const joint = jointOf(parts, inOrder(parts, a, b), lazily((i) => cutTree(parts[i]!)), parts.map(() => []), sizes, [], null);
  return sizes.common.map((magnet) => {
    const p = joint?.flatEnough ? placesFor(joint, magnet, sizes) : null;
    return { magnet, fit: p?.two ? 2 : p?.fit.length ? 1 : 0 };
  });
}

/** A round solid, with flat sides that lie at `radius`: never narrower than asked. */
function roundOf(engine: Engine, at: Vec3, way: Vec3, side: Vec3, radius: number, from: number, to: number): Manifold {
  const third = cross(way, side), far = radius / Math.cos(Math.PI / SIDES);
  return engine.Manifold.hull([from, to].flatMap((z) => Array.from({ length: SIDES }, (_, i): Vec3 => {
    const a = ((i + 0.5) * 2 * Math.PI) / SIDES;
    return along(along(along(at, way, z), side, far * Math.cos(a)), third, far * Math.sin(a));
  })));
}
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }; };
const sideOf = (way: Vec3): Vec3 => unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));

/**
 * Makes the pockets, joint by joint in the order of the parts. Every pocket is checked against the exact parts and the pockets made
 * before. `asks`: the joints that get magnets, the lower part number first. `pegs`: the sizes of the pegs, where one may stand beside a single magnet; the peg itself
 * is made by `pegParts` afterwards (see `connectParts`).
 */
export function magnetParts(engine: Engine, parts: readonly Local[], sizes: MagnetSizes, asks: (a: number, b: number) => MagnetAsk | undefined, pegs: PegSizes | null = null): { parts: Local[]; joints: MagnetJoint[] } {
  return withSolids((own) => {
    const bodies = lazily((i) => prepare(engine, parts[i]!, own)), trees = lazily((i) => cutTree(parts[i]!));
    const pockets = parts.map((): Manifold[] => []), taken = parts.map((): TriMesh[] => []), joints: MagnetJoint[] = [];
    const common = (a: Manifold, b: Manifold): number => { const m = a.intersect(b), v = m.volume(); m.delete(); return v; };
    for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
      const ask = asks(a, b);
      if (!ask) continue;
      const { magnet } = ask, pair = inOrder(parts, a, b), { customMm: { diameter, thick }, wallMm } = sizes;
      if (!(magnet.diameterMm >= diameter[0] && magnet.diameterMm <= diameter[1] && magnet.thickMm >= thick[0] && magnet.thickMm <= thick[1])) throw new MeshError('bad-pick', `A magnet has to be ${diameter[0]} to ${diameter[1]} mm across and ${thick[0]} to ${thick[1]} mm thick.`);
      const joint = jointOf(parts, pair, trees, taken, sizes, [magnet], pegs), name = magnetName(magnet);
      const none = (why: NoMagnet, text: string, largest?: Magnet): void => { joints.push({ parts: pair, centre: joint?.centre ?? [0, 0, 0], magnet, pairs: [], hold: null, why, text, ...(largest && { largest }) }); };
      if (!joint) { none('apart', 'These two parts do not meet in a cut face, so there is no place for a magnet.'); continue; }
      if (!joint.flatEnough) { none('not-flat', 'These two parts do not meet in a flat face. A magnet needs one.'); continue; }

      /** The exact check: all of the wall is there, in both parts, and no other pocket is in it. */
      const whole = (m: Magnet, p: Place): boolean => {
        const { radius, depth } = pocketOf(m, sizes);
        return pair.every((i, k) => {
          const way = k ? joint.way : along([0, 0, 0], joint.way, -1), at = joint.point(p, k ? p.level[1] : -p.level[0]), r = roundOf(engine, at, way, joint.side, radius + wallMm, Math.min(p.dip[k]!, sizes.flatMm) + SKIN_MM, depth + wallMm);
          const full = r.volume(), inside = bodies(i).bodies.reduce((s, q) => s + common(q.solid(), r), 0), hit = pockets[i]!.some((q) => common(q, r) > 1e-6);
          r.delete();
          return inside >= full * (1 - 1e-4) && !hit;
        });
      };
      /** The first of these places that passes, trying a few. */
      const first = (m: Magnet, list: Place[]): Place | null => {
        let left = list;
        for (let n = 0; n < TRIES && left.length; n++) {
          const p = left[0]!;
          if (whole(m, p)) return p;
          left = left.filter((q) => apartOf(p, q) > 0.25 * m.diameterMm);
        }
        return null;
      };
      const middle = (list: readonly Place[]): Place[] => [...list].sort((p, q) => joint.fromMiddle(p) - joint.fromMiddle(q));
      const two = (m: Magnet, fit: Place[]): [Place, Place] | null => {
        const least = 2 * pocketOf(m, sizes).radius + wallMm;
        let left = fit;
        for (let n = 0; n < TRIES; n++) {
          const far = furthest(left);
          if (!far || apartOf(...far) < least) return null;
          const bad = far.find((p) => !whole(m, p));
          if (!bad) return far;
          left = left.filter((q) => apartOf(bad, q) > 0.25 * m.diameterMm);
        }
        return null;
      };
      const largest = (count: 1 | 2): Magnet | undefined => [...sizes.common].sort((p, q) => volumeOf(q) - volumeOf(p)).find((m) => {
        const { fit } = placesFor(joint, m, sizes);
        return count === 1 ? first(m, middle(fit)) : two(m, fit);
      });

      const { radius, depth } = pocketOf(magnet, sizes), { fit } = placesFor(joint, magnet, sizes), order = ask.hold === 'one' ? ['one'] : ask.hold === 'peg' ? ['peg', 'one'] : ['two', 'peg', 'one'];
      let spots: Place[] = [], hold: MagnetJoint['hold'] = null, peg: PegOverride | undefined;
      for (const way of order) {
        if (way === 'two') spots = two(magnet, fit) ?? [];
        else if (way === 'one') { const p = first(magnet, middle(fit)); spots = p ? [p] : []; }
        else if (pegs) for (const widthMm of sizes.peg.widthsMm) {
          // The magnet as near the middle as a peg still fits beside it.
          const wide = pegAcross(widthMm, pegs), room = joint.fitting(wide, sizes.peg.depthMm + pegs.endGapMm, pegs.wallMm), beside = radius + wide + Math.max(pegs.wallMm, wallMm);
          const p = room.length ? first(magnet, middle(fit).filter((m) => room.some((q) => apartOf(m, q) >= beside))) : null;
          if (!p) continue;
          spots = [p];
          peg = { mode: 'on', widthMm, depthMm: sizes.peg.depthMm };
          break;
        }
        if (spots.length) { hold = way as 'two' | 'peg' | 'one'; break; }
      }
      if (!hold) {
        const best = largest(1), tip = best ? ` The largest common size that fits is ${magnetName(best)}.` : ' None of the common sizes fits.';
        const can = (upto: Upto, skinOnly = false): boolean => joint.fitting(radius, depth, wallMm, upto, skinOnly).length > 0, wall = `${wallMm} mm of wall`;
        const [why, text]: [NoMagnet, string] = !joint.levelSomewhere(radius) ? ['not-flat', `The face where these parts meet is not flat enough for a magnet of ${name}.`]
          : can('behind', true) ? ['cut-near', `A hole, a seat or another cut is in the way of a magnet of ${name} here.`]
          : !can('mouth') ? ['small-face', `The face where these parts meet is too small for a magnet of ${name}: with ${wall} round it, it needs ${+(2 * (radius + wallMm)).toFixed(1)} mm of flat face each way.`]
          : !can('beside') ? ['thin-beside', `The part is too narrow behind this face for a magnet of ${name}: less than ${wall} would be left beside its pocket.`]
          : ['thin-behind', `The part is too thin for a magnet of ${name}: its pocket is ${+depth.toFixed(2)} mm deep, and less than ${wall} would be left behind it.`];
        none(why, text + tip, best);
        continue;
      }
      // Before the pockets are made, which would be in its own way.
      const better = hold !== 'two' && (ask.hold ?? 'two') === 'two' ? largest(2) : undefined;
      const pairs = spots.map((p, n): MagnetPair => {
        const made = pair.map((part, k): Pocket => {
          const way = k ? joint.way : along([0, 0, 0], joint.way, -1), at = joint.point(p, k ? p.level[1] : -p.level[0]);
          const solid = own(roundOf(engine, at, way, joint.side, radius, -sizes.flatMm - 0.5, depth));
          pockets[part]!.push(solid);
          taken[part]!.push(meshOf(solid));
          // The second pair the other way round: turned by half, the parts push each other off and do not go together wrongly.
          return { part, at, way, diameterMm: 2 * radius, depthMm: depth, magnetAt: along(at, way, sizes.belowMm + magnet.thickMm / 2), mark: k === n % 2 ? 'seen' : 'hidden' };
        }) as [Pocket, Pocket];
        return { magnet, pockets: made, gapMm: dot(along(made[1].at, made[0].at, -1), joint.way) + 2 * sizes.belowMm };
      });
      joints.push({ parts: pair, centre: joint.centre, magnet, pairs, hold, why: null, text: textOf(hold, ask, better), ...(better && { largest: better }), ...(peg && hold === 'peg' && { peg }) });
    }
    const out = parts.map((p, i): Local => {
      if (!pockets[i]!.length) return p;
      const { bodies: list, originalId } = bodies(i), tool = own(engine.Manifold.union(pockets[i]!)), t = tool.boundingBox();
      const made = concat(list.map((b) => {
        const q = boxOf(b.part);
        return [0, 1, 2].every((k) => q[k]! <= t.max[k]! && t.min[k]! <= q[k + 3]!) ? read(own(b.solid().subtract(tool)), originalId) : b.part;
      }));
      const mesh = { ...made, source: made.source.map((s) => (s < 0 ? -1 : p.source[s]!)) };
      if (!checkMesh(engine, mesh).ready) throw new MeshError('cut-failed', 'The pockets for the magnets did not pass their checks. The parts are unchanged.');
      return mesh;
    });
    return { parts: out, joints };
  });
}

const TURNS = 'A single magnet lets the parts turn on each other.';
function textOf(hold: 'two' | 'peg' | 'one', ask: MagnetAsk, better?: Magnet): string {
  if (hold === 'two') return '';
  const fewer = ask.hold === 'two' || !ask.hold ? 'There is room for one magnet of this size, not for two. ' : '', tip = better ? ` Two of ${magnetName(better)} would fit.` : '';
  return hold === 'peg' ? `${fewer}A peg beside it keeps the parts from turning.${tip}` : `${fewer}${TURNS}${tip}`;
}

/**
 * Magnets where they are asked for, and pegs in all other joints. The pockets are made first: a magnet has the size it has, and pegs
 * find their place round them. A joint whose magnet does not fit gets what it would have had without. `pegs` null: no pegs at all.
 */
export function connectParts(engine: Engine, parts: readonly Local[], pegs: PegSizes | null, magnets: MagnetSizes, asks: (a: number, b: number) => MagnetAsk | undefined, seated: readonly number[] = [], options: PegOptions = {}): { parts: Local[]; joints: PegJoint[]; magnets: MagnetJoint[] } {
  const made = magnetParts(engine, parts, magnets, asks, pegs);
  if (!pegs) return { parts: made.parts, joints: [], magnets: made.joints };
  const of = <J extends { parts: [number, number] }>(list: readonly J[], a: number, b: number): J | undefined => list.find(({ parts: [x, y] }) => (x === a && y === b) || (x === b && y === a));
  const over = (a: number, b: number): PegOverride | undefined => {
    const j = of(made.joints, a, b);
    return j?.pairs.length ? j.peg ?? { mode: 'off' } : options.joints?.(a, b);
  };
  const done = pegParts(engine, made.parts, pegs, seated, { ...options, joints: over, held: [...(options.held ?? []), ...made.joints.filter((j) => j.pairs.length).map((j) => j.parts)] });
  return {
    ...done,
    // The peg has its own checks: one that would lock the parts, or finds no room after all, is not made.
    magnets: made.joints.map(({ peg, ...j }) => (!peg || of(done.joints, ...j.parts)?.pegs.length ? { ...j, ...(peg && { peg }) } : { ...j, hold: 'one', text: `${TURNS} A peg beside it could not be made here.` })),
  };
}

/** The magnets of a joint as solids, where they sit in the parts. */
export function magnetMeshes(engine: Engine, { pairs }: MagnetJoint): TriMesh[] {
  return withSolids((own) => pairs.flatMap(({ magnet: { diameterMm, thickMm }, pockets }) => pockets.map(({ magnetAt, way }) => meshOf(own(roundOf(engine, magnetAt, way, sideOf(way), diameterMm / 2, -thickMm / 2, thickMm / 2))))));
}

/** A pen mark on each magnet that has it on the side that is seen in its pocket, in the order of `magnetMeshes`; null for the others. `share`: how wide it is, of the magnet. */
export function magnetMarks(engine: Engine, { pairs }: MagnetJoint, share: number): (TriMesh | null)[] {
  return withSolids((own) => pairs.flatMap(({ magnet: { diameterMm, thickMm }, pockets }) => pockets.map(({ magnetAt, way, mark }) => (mark === 'seen' ? meshOf(own(roundOf(engine, magnetAt, way, sideOf(way), (share * diameterMm) / 2, -thickMm / 2 - MARK_MM, -thickMm / 2))) : null))));
}
/** Thick enough to be told from the magnet in a picture. It is only shown. */
const MARK_MM = 0.05;

/** How many magnets to buy of each size, the largest first. */
export function magnetsToBuy(joints: readonly Pick<MagnetJoint, 'pairs'>[]): { magnet: Magnet; count: number }[] {
  const out = new Map<string, { magnet: Magnet; count: number }>();
  for (const { pairs } of joints) for (const { magnet } of pairs) {
    const had = out.get(magnetName(magnet));
    if (had) had.count += 2;
    else out.set(magnetName(magnet), { magnet, count: 2 });
  }
  return [...out.values()].sort((a, b) => volumeOf(b.magnet) - volumeOf(a.magnet));
}
/** How to know which way round each magnet goes, without a compass. `Pocket.mark` says for each pocket whether the mark is seen. */
export const MAGNET_MARKING: readonly string[] = [
  'Look into every pocket first and take out what the printer may have put there for support: the magnet has to go all the way in.',
  'Let all magnets of one size snap together into one stack.',
  'Mark the top of the stack with a pen, take that magnet off, and mark the next one, always on the same side.',
  'Put each magnet in dry first, with its mark as the picture says: seen, or hidden in the pocket. Hold the parts together: they must pull, not push.',
  'Glue one magnet at a time and let it set before the next one, or they jump together. Do not use hot glue: the heat can spoil the magnets.',
  'Wipe off glue that stands out, so that the parts close.',
];

/**
 * An ESTIMATE of how hard one pair of magnets pulls straight on, in newton: worked out, not measured. Each end of a magnet counts as an
 * even disc of poles, as in D. Vokoun et al., "Magnetostatic interactions and forces between cylindrical permanent magnets", J. Magn.
 * Magn. Mater. 321 (2009) 3758, for two alike on one line. Two magnets `gapMm` apart pull as hard as one that is half as far from a thick
 * iron plate, which is what sellers give. What supermagnete.de gives for four discs of 5 mm is a quarter to a third less than this
 * says for contact, and within 5 % of what it says for 0.1 mm from the plate (a test). Against sliding far less holds.
 */
export function magnetHold({ diameterMm, thickMm }: Magnet, gapMm: number, remanenceT: number): number {
  const r = diameterMm / 2, x = Math.max(0, gapMm) / r, l = thickMm / r, far = 200, step = 0.02;
  let sum = 0;
  for (let q = step / 2; q < far; q += step) sum += ((besselJ1(q) ** 2 * (1 - Math.exp(-q * l)) ** 2) / q) * Math.exp(-q * x) * step;
  // What is beyond `far`: there the square of J1 is 1 / (pi q) on average.
  sum += Math.exp(-far * x) / (Math.PI * far);
  return (Math.PI * (r / 1000) ** 2 * remanenceT ** 2 * sum) / (4e-7 * Math.PI);
}
/** The Bessel function J1, to 1e-7 (Abramowitz and Stegun, Handbook of Mathematical Functions, 9.4.4 and 9.4.6). */
function besselJ1(x: number): number {
  const sum = (t: number, c: readonly number[]): number => c.reduceRight((s, k) => s * t + k, 0);
  if (x <= 3) return x * sum((x / 3) ** 2, [0.5, -0.56249985, 0.21093573, -0.03163866, 0.00443319, -0.00031761, 0.00001109]);
  const t = 3 / x;
  return (sum(t, [0.79788456, 0.00000156, 0.01659667, 0.00017105, -0.00249511, 0.00113653, -0.00020033]) * Math.cos(x + sum(t, [-2.35619449, 0.12499612, 0.0000565, -0.00637879, 0.00074348, 0.00079824, -0.00029166]))) / Math.sqrt(x);
}

/**
 * A small block with a pocket for each room round the magnet, marked with one dot more each time, to find out by printing which fits. It
 * lies with the pockets up. A narrow hole goes on through the bottom, to push the magnet out again.
 */
export function magnetTestPiece(engine: Engine, magnet: Magnet, roomsMm: readonly number[], sizes: MagnetSizes): TriMesh {
  const { depth } = pocketOf(magnet, sizes), floor = 2, high = depth + floor, dots = 2, apart = Math.max(magnet.diameterMm + 2 * Math.max(...roomsMm) + 2 * sizes.wallMm + 1, dots * roomsMm.length + 2), half = magnet.diameterMm / 2 + Math.max(...roomsMm) + 2 * sizes.wallMm, deep = 2 * half + 4;
  return withSolids((own) => {
    const tools = roomsMm.flatMap((room, i) => {
      const x = (i + 0.5) * apart, up: Vec3 = [0, 0, 1], side: Vec3 = [1, 0, 0];
      return [
        own(roundOf(engine, [x, half, 0], up, side, magnet.diameterMm / 2 + room, floor, high + 1)),
        own(roundOf(engine, [x, half, 0], up, side, Math.min(1, magnet.diameterMm / 4), -1, floor + 0.5)),
        ...Array.from({ length: i + 1 }, (_, d) => own(roundOf(engine, [x + (d - i / 2) * dots, deep - 2.5, 0], up, side, 0.6, high - 0.6, high + 1))),
      ];
    });
    return meshOf(own(own(engine.Manifold.cube([apart * roomsMm.length, deep, high])).subtract(own(engine.Manifold.union(tools)))));
  });
}
