/**
 * The flat face two cut parts meet in, measured: where a round hole has room in both. Shared by the pockets for magnets (`magnetParts`)
 * and the round pins (`pinsIn`).
 */
import type { Manifold } from 'manifold-3d';
import type { Local } from './cut';
import type { Engine } from './engine';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

/** `flatMm`: how much the face may rise and fall over the mouth of a hole. `nearMm`: cut faces this near each other meet. */
export interface FaceSizes { flatMm: number; nearMm: number }

const TOUCH_MM = 0.01;
/** Cut faces look one way when they are within 8 degrees. */
const SAME_WAY = 0.99;
/** And they are still face, not wall, within 25 degrees, as long as they stay level enough (`flatMm`). */
const NEARLY = 0.9;
/** What lies less than this under the face is the face itself. */
export const SKIN_MM = 0.02;
/** Joints of less than this only meet along an edge. */
const LEAST_MM2 = 3;
/** How many places on a face are measured. */
const PLACES = 400, CLIMBS = 24;
const SIDES = 64;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const corner = (p: Float32Array, v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];

/**
 * The parts as pegs and magnets saw them before peg layout 7: skin that was repainted, simplified or repaired (`source` below -1) counted as
 * the face of a cut. Only so are those of a split kept then made again where they were; from 7 on it is skin.
 */
export const seenBefore = (parts: readonly Local[]): Local[] => parts.map((p) => ({ ...p, source: p.source.map((s) => Math.max(s, -1)) }));

interface Sample { at: Vec3; normal: Vec3; area: number }

/** Points all over the cut faces of one part where the other lies against them, or across from them within `nearMm`. (As `facesOf` in pegs.ts, which keeps it to itself.) */
function samplesOf({ positions: p, indices: x, source }: Local, other: TriTree, box: number[], nearMm: number): Sample[] {
  const tris: { a: Vec3; u: Vec3; v: Vec3; normal: Vec3; area: number }[] = [];
  let all = 0;
  source.forEach((from, t) => {
    if (from !== -1) return;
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
export interface Place { u: number; v: number; level: [number, number]; dip: [number, number] }
/** How much of a pocket is looked at: only the face; the walls beside it too; the wall behind it too. */
export type Upto = 'mouth' | 'beside' | 'behind';

/** The face two parts meet in, and what is in the way under it. Millimetres and exact triangles: no solids are needed. */
export class Joint {
  readonly way: Vec3;
  readonly centre: Vec3;
  private readonly u: Vec3;
  private readonly v: Vec3;
  private readonly sides: [Side, Side];
  private readonly places: { u: number; v: number }[] = [];
  /** How far these are from each other. */
  private readonly step: number;

  /** `taken`: pockets made in each of the two already. */
  constructor(parts: [Local, Local], samples: [Sample[], Sample[]], taken: [TriMesh[], TriMesh[]], private readonly sizes: FaceSizes, reach: { across: number; deep: number }) {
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
          const cut = !source || source[t] === -1;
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
  private room({ u, v, level }: Place, deep: readonly [number, number], most: number, skinOnly: boolean): number {
    let best = most;
    this.sides.forEach(({ tris, bins }, k) => bins.near(u, v, most, (i) => {
      const { p, cut, face } = tris[i]!;
      if (skinOnly && cut && !face) return;
      best = Math.min(best, beside(p, u, v, level[k]! + (face ? this.sizes.flatMm : SKIN_MM), level[k]! + deep[k]!, best));
    }));
    return best;
  }
  /** Everywhere on the face that a round hole fits: `radius` of its own, `wall` round and behind it. `depth`: for both parts, or for each. */
  fitting(radius: number, depth: number | readonly [number, number], wall: number, upto: Upto = 'behind', skinOnly = false): Place[] {
    const need = radius + wall, deep = (typeof depth === 'number' ? [depth, depth] : depth).map((d) => (upto === 'mouth' ? 5 * SKIN_MM : upto === 'beside' ? d : d + wall)) as [number, number], most = need + 1;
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
  /** The same for one place by itself: null where it does not fit there. */
  placeAt(u: number, v: number, radius: number, depth: readonly [number, number], wall: number): Place | null {
    const lies = this.levels(u, v, radius, wall), place = lies && { u, v, ...lies }, need = radius + wall;
    return place && this.room(place, [depth[0] + wall, depth[1] + wall], need + 1, false) >= need - 1e-6 ? place : null;
  }
  /** A point seen along the joint. */
  seen(p: Vec3): { u: number; v: number } { return { u: dot(p, this.u), v: dot(p, this.v) }; }
  /** Whether the face is flat enough somewhere for the mouth of a pocket. */
  levelSomewhere(radius: number): boolean { return this.places.some(({ u, v }) => this.levels(u, v, radius)); }
  /** The long middle line of the face: a point on it and the way it runs, of length 1. */
  longLine(): { u: number; v: number; du: number; dv: number } {
    const spots = this.sides[0].level, n = spots.length, u = spots.reduce((s, q) => s + q[0], 0) / n, v = spots.reduce((s, q) => s + q[1], 0) / n;
    let uu = 0, uv = 0, vv = 0;
    for (const [a, b] of spots) { uu += (a - u) ** 2; uv += (a - u) * (b - v); vv += (b - v) ** 2; }
    const turn = Math.atan2(2 * uv, uu - vv) / 2;
    return { u, v, du: Math.cos(turn), dv: Math.sin(turn) };
  }
  fromMiddle({ u, v }: Place): number { return Math.hypot(u - this.places[0]!.u, v - this.places[0]!.v); }
}

export const apartOf = (a: Place, b: Place): number => Math.hypot(a.u - b.u, a.v - b.v);
/** The two places furthest from each other. */
export function furthest(list: readonly Place[]): [Place, Place] | null {
  let out: [Place, Place] | null = null, far = 0;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (apartOf(list[i]!, list[j]!) > far + 1e-9) {
    far = apartOf(list[i]!, list[j]!);
    out = [list[i]!, list[j]!];
  }
  return out;
}
export const boxOf = ({ positions: p }: TriMesh): number[] => {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    out[i % 3] = Math.min(out[i % 3]!, p[i]!);
    out[(i % 3) + 3] = Math.max(out[(i % 3) + 3]!, p[i]!);
  }
  return out;
};

/** A round solid, with flat sides that lie at `radius`: never narrower than asked. */
export function roundOf(engine: Engine, at: Vec3, way: Vec3, side: Vec3, radius: number, from: number, to: number): Manifold {
  const third = cross(way, side), far = radius / Math.cos(Math.PI / SIDES);
  return engine.Manifold.hull([from, to].flatMap((z) => Array.from({ length: SIDES }, (_, i): Vec3 => {
    const a = ((i + 0.5) * 2 * Math.PI) / SIDES;
    return along(along(along(at, way, z), side, far * Math.cos(a)), third, far * Math.sin(a));
  })));
}
export const sideOf = (way: Vec3): Vec3 => unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));

/**
 * The two ways a connector is moved on its cut (CX-57): to the right and up, as seen from before the figure; on a level cut up is away from
 * there. The same whichever of the two parts it is seen from.
 */
export function acrossOf(way: Vec3): { right: Vec3; up: Vec3 } {
  const level = Math.abs(way[2]) > 0.9, start: Vec3 = level ? [1, 0, 0] : [0, 0, 1], first = unit(along(start, way, -dot(start, way)));
  let other = unit(cross(way, first));
  if (level ? other[1] < 0 : other[0] < -1e-6 || (Math.abs(other[0]) <= 1e-6 && other[1] < 0)) other = [-other[0], -other[1], -other[2]];
  return level ? { right: first, up: other } : { right: other, up: first };
}
/** A connector at a slant: `deg` out of the way square to the face, `toward` which side: 0 is right, 90 is up (`acrossOf`). */
export interface Tilt { deg: number; toward: number }
/** The way a connector goes that leaves the face along `way` with this tilt: the way its two parts go together. */
export function axisOf({ way, tilt }: { way: Vec3; tilt?: Tilt | undefined }): Vec3 {
  if (!tilt?.deg) return way;
  const { right, up } = acrossOf(way), t = (tilt.deg * Math.PI) / 180, s = (tilt.toward * Math.PI) / 180;
  return unit([0, 1, 2].map((k) => Math.cos(t) * way[k]! + Math.sin(t) * (Math.cos(s) * right[k]! + Math.sin(s) * up[k]!)) as Vec3);
}
/** How far a point lies from another one, to the right and up. */
export const placeFrom = (middle: Vec3, p: Vec3, way: Vec3): [number, number] => { const { right, up } = acrossOf(way), d = along(p, middle, -1); return [dot(d, right), dot(d, up)]; };
/** The face between two parts, or null where they do not meet in one. `trees`: the cut faces of each part. `taken`: holes made in each already. `reach`: how far beside and under it things can be in the way. */
export function faceOf(parts: readonly Local[], pair: readonly [number, number], trees: (i: number) => TriTree, taken: readonly TriMesh[][], sizes: FaceSizes, reach: { across: number; deep: number }): Joint | null {
  const [a, b] = pair.map((i) => parts[i]!) as [Local, Local], boxes = [boxOf(a), boxOf(b)];
  if ([0, 1, 2].some((k) => boxes[0]![k]! > boxes[1]![k + 3]! + sizes.nearMm || boxes[1]![k]! > boxes[0]![k + 3]! + sizes.nearMm)) return null;
  const samples: [Sample[], Sample[]] = [samplesOf(a, trees(pair[1]), boxes[1]!, sizes.nearMm), samplesOf(b, trees(pair[0]), boxes[0]!, sizes.nearMm)];
  if (samples.some((s) => s.reduce((n, q) => n + q.area, 0) < LEAST_MM2)) return null;
  return new Joint([a, b], samples, [taken[pair[0]]!, taken[pair[1]]!], sizes, reach);
}
