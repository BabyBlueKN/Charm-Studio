/**
 * Bends a leg, lifts an arm or turns a head (docs/design/POSE_TOOL.md): one place where the movement starts, one place that moves.
 *
 * What moves: a flat ring round the model near the first place, the narrowest that parts the end from the rest. All beyond it goes along, told by
 * how the triangles hang together and never by what is near, so a hand beside a skirt does not take the skirt with it. When no ring parts them,
 * the end has grown together with the rest at another place, and that is said.
 *
 * How it bends: like a tube. From the ring on, over `softMm`, each flat section stays as it is and is only turned, a little more than the one before,
 * along a middle line that keeps its length. So no elbow is pinched and the volume stays. Beyond that all goes along stiff, to the last detail.
 * Only points move: triangles, colours and painting stay, and everything before the ring stays to the last bit.
 */
import { neighboursOf } from './regions';
import { crossingDepth } from './crossings';
import { TriTree } from './tree';
import { type TriMesh, type Vec3 } from './types';

export interface PoseSizes {
  /** How far the joint reaches, in halves of the width of the limb: usual, and the least and most a person can choose. */
  soft: { usual: number; least: number; most: number };
  /** The limb may get so much wider within the joint; there it ends, so that a chin or a chest keeps its shape. */
  widens: number;
  /** The inside of a bend keeps at least this share of its length. */
  keepsInside: number;
  /** When a limb is part of a loop: a ring round it so much narrower than the one that parts it, and with at least this cosine to the way to the end, parts nothing. */
  loop: { narrower: number; along: number; /** A ring that leans more than this cosine and is so much longer than a circle of its size is none. */ across: number; ragged: number };
  /** The most it can be turned about its own length, degrees. */
  mostTurnDeg: number;
}
export interface PosePlace { triangle: number; at: Vec3 }
/** `grown`: no ring parts the end from the rest. `apart`: the two are on separate pieces. `near`: too close to each other. */
export type PoseWhy = 'grown' | 'apart' | 'near';

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long = (a: Vec3): number => Math.sqrt(dot(a, a));
const unit = (a: Vec3): Vec3 => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];

/** Turns `v` by the rotation vector `r`: about its direction, by its length in radians. */
export function turned(r: Vec3, v: Vec3): Vec3 {
  const a = long(r);
  if (a < 1e-12) return [...v];
  const k = unit(r), c = Math.cos(a), s = Math.sin(a), x = cross(k, v), d = dot(k, v) * (1 - c);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}
/** The rotation vector of first `a`, then `b`. */
export function thenTurned(a: Vec3, b: Vec3): Vec3 {
  const q = (r: Vec3): [number, Vec3] => { const l = long(r), s = l < 1e-12 ? 0.5 : Math.sin(l / 2) / l; return [Math.cos(l / 2), [r[0] * s, r[1] * s, r[2] * s]]; };
  const [w1, v1] = q(b), [w2, v2] = q(a), w = w1 * w2 - dot(v1, v2), v = add(add(cross(v1, v2), v2, w1), v1, w2), l = long(v);
  if (l < 1e-12) return [0, 0, 0];
  const angle = 2 * Math.atan2(l, w);
  return unit(v).map((c) => c * (angle > Math.PI ? angle - 2 * Math.PI : angle)) as Vec3;
}
/** The shortest way to turn one direction into another. */
export function shortestTurn(from: Vec3, to: Vec3): Vec3 {
  const a = unit(from), b = unit(to), x = cross(a, b), l = long(x);
  if (l < 1e-9) return [0, 0, 0];
  return unit(x).map((c) => c * Math.atan2(l, dot(a, b))) as Vec3;
}

/** The share of the turn at `t` of the way through the joint: even, with soft ends. Its steepest place is `STEEPEST` times the even one. */
const END = 0.2;
export const STEEPEST = 1 / (1 - END);
export function shareAt(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const k = STEEPEST;
  return t < END ? (k * t * t) / (2 * END) : t > 1 - END ? 1 - (k * (1 - t) * (1 - t)) / (2 * END) : k * (t - END / 2);
}
/** So many places along the joint are worked out; between two it is even. The graphics card has the same table. */
export const POSE_STEPS = 32;
export interface PoseTable {
  softMm: number;
  /** For each place, the turn there, as x y z w. */
  turns: Float32Array;
  /** For each place, where the middle line is, from the ring. */
  middles: Float32Array;
}
/** `way`: that of the middle line, for each mm of the joint. */
export function poseTable(way: Vec3, turn: Vec3, softMm: number): PoseTable {
  const turns = new Float32Array(4 * (POSE_STEPS + 1)), middles = new Float32Array(3 * (POSE_STEPS + 1)), fine = 8;
  let at: Vec3 = [0, 0, 0];
  for (let i = 0; i <= POSE_STEPS; i++) {
    const w = shareAt(i / POSE_STEPS), r = turn.map((v) => v * w) as Vec3, a = long(r), s = a < 1e-12 ? 0.5 : Math.sin(a / 2) / a;
    turns.set([r[0] * s, r[1] * s, r[2] * s, Math.cos(a / 2)], 4 * i);
    middles.set(at, 3 * i);
    if (i < POSE_STEPS) for (let j = 0; j < fine; j++) {
      const share = shareAt((i + (j + 0.5) / fine) / POSE_STEPS);
      at = add(at, turned(turn.map((v) => v * share) as Vec3, way), softMm / POSE_STEPS / fine);
    }
  }
  return { softMm, turns, middles };
}

/** A ring round the model: the triangles a flat cut goes through, all in one row. */
interface Ring { triangles: number[]; centre: Vec3; along: Vec3; aroundMm: number; /** Half its width, as if it were round. */ halfMm: number }

/** What is known of a joint without the model: enough to follow a pointer. */
export interface JointFacts { centre: Vec3; along: Vec3; middleWay: Vec3; halfMm: number; mostMm: number; end: Vec3; wide: number[] }
export class PoseJoint {
  centre: Vec3 = [0, 0, 0];
  /** Square to the sections. */
  along: Vec3 = [0, 0, 1];
  /** The way of the middle line of the limb, for each mm along `along`. */
  middleWay: Vec3 = [0, 0, 1];
  /** Half the width of the limb, as if it were round. */
  halfMm = 1;
  /** The furthest the joint can reach before the limb gets wide or ends, mm. */
  mostMm = 1;
  end: Vec3 = [0, 0, 1];
  /** How wide the joint is in each of 48 directions round its middle line. */
  protected wide: number[] = new Array<number>(48).fill(0);
  protected sideX: Vec3 = [1, 0, 0];
  protected sideY: Vec3 = [0, 1, 0];
  constructor(protected readonly sizes: PoseSizes, facts?: JointFacts) { if (facts) { const { wide, along, ...rest } = facts; Object.assign(this, rest); this.wide = wide; this.face(along); } }
  protected face(along: Vec3): void {
    this.along = along;
    this.sideX = unit(Math.abs(along[0]) < 0.8 ? cross(along, [1, 0, 0]) : cross(along, [0, 1, 0]));
    this.sideY = cross(along, this.sideX);
  }
  facts(): JointFacts { const { centre, along, middleWay, halfMm, mostMm, end, wide } = this; return { centre, along, middleWay, halfMm, mostMm, end, wide: [...wide] }; }

  /** How far the joint reaches for a softness of 0 to 1. A wide turn takes more by itself, so that the inside is not folded. */
  reach(turn: Vec3, soft: number | null): number {
    const [low, high] = this.range(), own = low + (high - low) * (soft ?? this.usualSoft());
    return Math.min(this.mostMm, Math.max(own, this.needs(turn)));
  }
  /** The shortest and the longest this joint can be: a neck has less room than a braid. */
  private range(): [number, number] { const { least, most } = this.sizes.soft, high = Math.min(this.mostMm, most * this.halfMm); return [Math.min(least * this.halfMm, high), high]; }
  /** The softness it has by itself, 0 to 1. */
  usualSoft(): number { const [low, high] = this.range(); return high - low < 1e-9 ? 1 : Math.min(1, Math.max(0, (this.sizes.soft.usual * this.halfMm - low) / (high - low))); }
  /** What a turn needs so that the inside of the bend keeps its share, mm. */
  private needs(turn: Vec3): number {
    // The side towards which it bends is the one that gets shorter.
    const in_ = cross(turn, this.along), size = long(in_);
    if (size < 1e-9) return 0;
    const a = Math.atan2(dot(in_, this.sideY), dot(in_, this.sideX)), i = Math.round((a * 24) / Math.PI);
    return (STEEPEST * size * this.wide[((i % 48) + 48) % 48]!) / (1 - this.sizes.keepsInside);
  }
  /** Its bend and its turn about its own length. */
  parts(turn: Vec3): { bend: Vec3; about: number } {
    // First about its own length, then bent: so the slider of the one never changes the other.
    const bent = shortestTurn(this.along, turned(turn, this.along)), rest = thenTurned(turn, bent.map((v) => -v) as Vec3);
    return { bend: bent, about: dot(rest, this.along) };
  }
  whole(bend: Vec3, about: number): Vec3 { return thenTurned(this.along.map((v) => v * about) as Vec3, bend); }
  /** The nearest to it that neither folds the inside of the joint nor wrings it. */
  allowed(turn: Vec3): { turn: Vec3; held: boolean } {
    const { bend, about } = this.parts(turn), most = (this.sizes.mostTurnDeg * Math.PI) / 180, round = Math.max(-most, Math.min(most, about));
    let k = Math.min(1, this.mostMm / Math.max(1e-9, this.needs(bend)));
    let now = this.whole(bend.map((v) => v * k) as Vec3, round);
    // A turn about its length as well makes the bend go another way within the joint.
    for (let go = 0; go < 20 && this.needs(now) > this.mostMm * 1.0001; go++) { k *= 0.95; now = this.whole(bend.map((v) => v * k) as Vec3, round); }
    return { turn: now, held: k < 1 || round !== about };
  }
  /** Where a place that goes along whole is then. */
  placed(at: Vec3, turn: Vec3, softMm: number): Vec3 {
    const { middles } = poseTable(this.middleWay, turn, softMm), m: Vec3 = [middles[3 * POSE_STEPS]!, middles[3 * POSE_STEPS + 1]!, middles[3 * POSE_STEPS + 2]!];
    return add(add(this.centre, m), turned(turn, add(sub(at, this.centre), this.middleWay, -softMm)));
  }
  /** The place it seems to turn about. */
  hinge(softMm: number): Vec3 { return add(this.centre, this.middleWay, softMm / 2); }
  /** The turn that brings the end towards a place, from the turn it has now: the shortest way there. An end beside the middle line, such as a nose or the tip of a foot, turns the limb about its length too. */
  towards(to: Vec3, now: Vec3, soft: number | null): { turn: Vec3; held: boolean } {
    let turn = now, held = false;
    for (let go = 0; go < 6; go++) {
      const softMm = this.reach(turn, soft), hinge = this.hinge(softMm), is = this.placed(this.end, turn, softMm);
      const next = this.allowed(thenTurned(turn, shortestTurn(sub(is, hinge), sub(to, hinge))));
      turn = next.turn;
      held = next.held;
    }
    return { turn, held };
  }
}

export class Pose extends PoseJoint {
  /**
   * Three numbers a point: how far it is into the joint, mm (0: stays; more than the joint: goes along whole), how much painting counts there,
   * and what the painting says, 0 to stay and 1 to go along.
   */
  readonly follow: Float32Array;
  private readonly painted: Int8Array;
  private before: Set<string> | null = null;

  private constructor(readonly mesh: TriMesh, private readonly near: Int32Array, ring: Ring, moves: Uint8Array, end: PosePlace, sizes: PoseSizes) {
    super(sizes);
    const { positions: p, indices: x } = mesh, n = p.length / 3;
    this.centre = ring.centre;
    this.face(ring.along);
    this.halfMm = ring.halfMm;
    this.end = end.at;
    this.painted = new Int8Array(n);
    const mine = new Uint8Array(n);
    for (let t = 0; t < moves.length; t++) if (moves[t]) mine[x[3 * t]!] = mine[x[3 * t + 1]!] = mine[x[3 * t + 2]!] = 1;
    const far = (v: number): number => (p[3 * v]! - this.centre[0]) * this.along[0] + (p[3 * v + 1]! - this.centre[1]) * this.along[1] + (p[3 * v + 2]! - this.centre[2]) * this.along[2];
    const reach = Math.min(sizes.soft.most * ring.halfMm, Math.max(0.35 * ring.halfMm, 0.9 * dot(sub(end.at, this.centre), this.along)));
    // The joint itself: what hangs together with the ring and is no further than the joint can reach. A hand that comes back past the ring is not.
    const within = new Uint8Array(moves.length), work: number[] = [];
    for (const t of ring.triangles) if (moves[t]) { within[t] = 1; work.push(t); }
    const least = (t: number): number => Math.min(far(x[3 * t]!), far(x[3 * t + 1]!), far(x[3 * t + 2]!));
    while (work.length) {
      const t = work.pop()!;
      for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && moves[u] && !within[u] && least(u) < reach) { within[u] = 1; work.push(u); } }
    }
    this.follow = new Float32Array(3 * n);
    for (let v = 0; v < n; v++) if (mine[v]) this.follow[3 * v] = Infinity;
    // Section by section: its middle, and how wide it is round it.
    const slices = 24, count = new Float64Array(slices), mids = new Float64Array(3 * slices), widths = new Float64Array(slices), seen = new Uint8Array(n), joint: number[] = [];
    const slice = (v: number): number => Math.floor((slices * this.follow[3 * v]!) / reach);
    for (let t = 0; t < within.length; t++) if (within[t]) for (let k = 0; k < 3; k++) {
      const v = x[3 * t + k]!;
      if (seen[v]) continue;
      seen[v] = 1;
      this.follow[3 * v] = Math.max(0, far(v));
      const i = slice(v);
      if (i >= slices) continue;
      joint.push(v);
      count[i]!++;
      for (let d = 0; d < 3; d++) mids[3 * i + d]! += p[3 * v + d]! - this.centre[d]!;
    }
    const middle = (i: number): Vec3 => [0, 1, 2].map((d) => mids[3 * i + d]! / (count[i]! || 1)) as Vec3, own = (v: number): Vec3 => [p[3 * v]! - this.centre[0], p[3 * v + 1]! - this.centre[1], p[3 * v + 2]! - this.centre[2]];
    const flat = (a: Vec3): Vec3 => add(a, this.along, -dot(a, this.along));
    for (const v of joint) { const i = slice(v); widths[i] = Math.max(widths[i]!, long(flat(sub(own(v), middle(i))))); }
    // Where the limb gets much wider the joint ends.
    let most = reach, first = 0;
    for (let i = 0; i < slices; i++) if (count[i]! > 5) { first ||= Math.max(widths[i]!, ring.halfMm); if (widths[i]! > sizes.widens * first) { most = Math.max(0.35 * ring.halfMm, (i * reach) / slices); break; } }
    this.mostMm = most;
    // The middle line of the limb need not stand square on the ring: it goes along with the sections.
    let sum = 0, drift: Vec3 = [0, 0, 0];
    for (let i = 0; i < slices; i++) { const s = ((i + 0.5) * reach) / slices; if (count[i]! > 5 && s < most) { drift = add(drift, flat(middle(i)), s); sum += s * s; } }
    this.middleWay = sum ? add(this.along, drift, 1 / sum) : this.along;
    this.wide = new Array<number>(48).fill(0);
    for (const v of joint) if (this.follow[3 * v]! <= most) {
      const q = add(own(v), this.middleWay, -this.follow[3 * v]!), a = dot(q, this.sideX), b = dot(q, this.sideY);
      for (let i = 0; i < 48; i++) this.wide[i] = Math.max(this.wide[i]!, a * Math.cos((i * Math.PI) / 24) + b * Math.sin((i * Math.PI) / 24));
    }
    for (let v = 0; v < n; v++) if (this.follow[3 * v] === Infinity) this.follow[3 * v] = 1e6;
  }
  /** `start`: where the movement begins. `end`: what should move. */
  static between(mesh: TriMesh, start: PosePlace, end: PosePlace, sizes: PoseSizes, near: Int32Array = neighboursOf(mesh.indices, mesh.positions.length / 3)): { pose: Pose } | { why: PoseWhy } {
    const straight = long(sub(end.at, start.at)), way = new SkinWay(mesh, end.triangle);
    if (way.far(start.triangle) === Infinity) return { why: 'apart' };
    if (!(straight > 0)) return { why: 'near' };
    // The place that is furthest from the end is on the side that stays: a foot for a hand, a hand for a toe.
    const path = way.path(way.furthest), ring = bestRing(mesh, near, start, end, path, sizes);
    if (!ring) return { why: 'grown' };
    const cut = new Set(ring.triangles), { positions: p, indices: x } = mesh, moves = new Uint8Array(x.length / 3);
    const beyond = (t: number): boolean => { let s = 0; for (let k = 0; k < 3; k++) { const v = 3 * x[3 * t + k]!; s = Math.max(s, dot([p[v]! - ring.centre[0], p[v + 1]! - ring.centre[1], p[v + 2]! - ring.centre[2]], ring.along)); } return s > 0; };
    const work = [end.triangle];
    moves[end.triangle] = 1;
    while (work.length) {
      const t = work.pop()!;
      for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && !moves[u] && !cut.has(u)) { moves[u] = 1; work.push(u); } }
    }
    // The other side was reached round the ring: they hang together somewhere else.
    for (const t of ring.triangles) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && moves[u] && !beyond(u)) return { why: 'grown' }; }
    for (const t of ring.triangles) moves[t] = 1;
    looseAlong(mesh, near, moves, way);
    const pose = new Pose(mesh, near, ring, moves, end, sizes);
    if (long(sub(end.at, pose.centre)) < 0.5 * pose.halfMm) return { why: 'near' };
    return { pose };
  }

  /** Paints what goes along (1), stays (-1) or is as it was found (0). */
  paint(points: Iterable<number>, what: 1 | 0 | -1): void { for (const v of points) this.painted[v] = what; }
  /** What is painted now, to keep it, and to put it back later; `settlePaint` comes after that. */
  marks(): Int8Array { return this.painted.slice(); }
  setMarks(marks: Int8Array): void { this.painted.set(marks); }
  /** Makes the edge of the painting soft over about `softMm`; with 0 it stays as it was painted, which is quick. Gives whether anything is painted. */
  settlePaint(softMm: number): boolean {
    const { indices: x, positions: p } = this.mesh, n = this.painted.length, some = this.painted.some((v) => v !== 0);
    const count = new Float32Array(n), says = new Float32Array(n);
    for (let v = 0; v < n; v++) { count[v] = this.painted[v] ? 1 : 0; says[v] = this.painted[v]! > 0 ? 1 : 0; }
    if (some && softMm > 0) {
      let edge = 0;
      const every = Math.max(3, 3 * Math.floor(x.length / 3 / 2000));
      let had = 0;
      for (let i = 0; i + 2 < x.length; i += every) { const a = 3 * x[i]!, b = 3 * x[i + 1]!; edge += Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); had++; }
      const rounds = Math.max(2, Math.min(60, Math.round((softMm / (edge / had)) ** 2 / 2)));
      const deg = new Float32Array(n), sumC = new Float32Array(n), sumS = new Float32Array(n);
      for (const v of x) deg[v]! += 2;
      for (let r = 0; r < rounds; r++) {
        sumC.fill(0); sumS.fill(0);
        for (let i = 0; i < x.length; i += 3) {
          const a = x[i]!, b = x[i + 1]!, c = x[i + 2]!, tc = count[a]! + count[b]! + count[c]!, ts = says[a]! * count[a]! + says[b]! * count[b]! + says[c]! * count[c]!;
          for (const v of [a, b, c]) { sumC[v]! += tc - count[v]!; sumS[v]! += ts - says[v]! * count[v]!; }
        }
        for (let v = 0; v < n; v++) if (deg[v]) {
          const s = 0.5 * says[v]! * count[v]! + (0.5 * sumS[v]!) / deg[v]!;
          count[v] = 0.5 * count[v]! + (0.5 * sumC[v]!) / deg[v]!;
          says[v] = count[v]! > 1e-6 ? s / count[v]! : 0;
        }
      }
    }
    for (let v = 0; v < n; v++) { this.follow[3 * v + 1] = count[v]!; this.follow[3 * v + 2] = says[v]!; }
    this.before = null;
    return some;
  }
  /** How much of the movement each point makes, 0 to 1. */
  shares(softMm: number): Float32Array {
    const out = new Float32Array(this.follow.length / 3);
    for (let v = 0; v < out.length; v++) out[v] = this.intoJoint(v, softMm) / softMm;
    return out;
  }
  private intoJoint(v: number, softMm: number): number {
    const f = this.follow, s = Math.min(softMm, f[3 * v]!), c = f[3 * v + 1]!;
    return c ? s + (f[3 * v + 2]! * softMm - s) * c : s;
  }

  /** All points of the model with this turn. */
  bent(turn: Vec3, softMm: number): Float32Array {
    const { positions: p } = this.mesh, out = Float32Array.from(p);
    if (long(turn) < 1e-9) return out;
    const { turns: q, middles: m } = poseTable(this.middleWay, turn, softMm), [cx, cy, cz] = this.centre, [nx, ny, nz] = this.middleWay;
    for (let v = 0; v < out.length / 3; v++) {
      const u = this.intoJoint(v, softMm);
      if (u <= 0) continue;
      const g = Math.min(POSE_STEPS, (POSE_STEPS * u) / softMm), i = Math.min(POSE_STEPS - 1, Math.floor(g)), f = g - i, a = 4 * i, b = 3 * i;
      let x = q[a]! + f * (q[a + 4]! - q[a]!), y = q[a + 1]! + f * (q[a + 5]! - q[a + 1]!), z = q[a + 2]! + f * (q[a + 6]! - q[a + 2]!), w = q[a + 3]! + f * (q[a + 7]! - q[a + 3]!);
      const l = Math.sqrt(x * x + y * y + z * z + w * w);
      x /= l; y /= l; z /= l; w /= l;
      const px = p[3 * v]! - cx - u * nx, py = p[3 * v + 1]! - cy - u * ny, pz = p[3 * v + 2]! - cz - u * nz;
      const tx = 2 * (y * pz - z * py), ty = 2 * (z * px - x * pz), tz = 2 * (x * py - y * px);
      out[3 * v] = cx + m[b]! + f * (m[b + 3]! - m[b]!) + px + w * tx + y * tz - z * ty;
      out[3 * v + 1] = cy + m[b + 1]! + f * (m[b + 4]! - m[b + 1]!) + py + w * ty + z * tx - x * tz;
      out[3 * v + 2] = cz + m[b + 2]! + f * (m[b + 5]! - m[b + 2]!) + pz + w * tz + x * ty - y * tx;
    }
    return out;
  }

  /** Whether the skin goes through itself anywhere it did not before. Only what moved is looked at: among what stays or goes stiff nothing changes. */
  through(positions: Float32Array): boolean {
    const { indices: x, positions: rest } = this.mesh;
    this.before ??= new Set(this.pairs(rest, true));
    return this.pairs(positions, false, this.before).length > 0 && x.length > 0;
  }
  private pairs(positions: Float32Array, all: boolean, known?: Set<string>): string[] {
    const { indices: x } = this.mesh, f = this.follow, most = this.mostMm, n = x.length / 3, kind = new Uint8Array(n), out: string[] = [];
    // 0: stays, 2: goes stiff, 1: within the joint or at the edge of the painting.
    const of = (v: number): number => { const c = f[3 * v + 1]!; if (c > 0 && c < 0.999) return 1; if (c) return f[3 * v + 2]! < 0.001 ? 0 : f[3 * v + 2]! > 0.999 ? 2 : 1; const s = f[3 * v]!; return s <= 0 ? 0 : s >= most ? 2 : 1; };
    for (let t = 0; t < n; t++) { const a = of(x[3 * t]!), b = of(x[3 * t + 1]!), c = of(x[3 * t + 2]!); kind[t] = a === b && b === c ? a : 1; }
    // Only where what moves and what stays can meet; of the two the fewer are looked up in the other.
    const box = new Float32Array(6 * n), room = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], still = [...room];
    for (let t = 0; t < n; t++) {
      for (let d = 0; d < 3; d++) {
        const a = positions[3 * x[3 * t]! + d]!, b = positions[3 * x[3 * t + 1]! + d]!, c = positions[3 * x[3 * t + 2]! + d]!;
        box[6 * t + d] = Math.min(a, b, c);
        box[6 * t + 3 + d] = Math.max(a, b, c);
      }
      for (const [r, mine] of [[room, kind[t] !== 0], [still, kind[t] !== 2]] as const) if (mine) for (let d = 0; d < 3; d++) { r[d] = Math.min(r[d]!, box[6 * t + d]!); r[3 + d] = Math.max(r[3 + d]!, box[6 * t + 3 + d]!); }
    }
    const reaches = (t: number, r: readonly number[]): boolean => box[6 * t]! <= r[3]! && box[6 * t + 3]! >= r[0]! && box[6 * t + 1]! <= r[4]! && box[6 * t + 4]! >= r[1]! && box[6 * t + 2]! <= r[5]! && box[6 * t + 5]! >= r[2]!;
    let stays = 0, goes = 0;
    const meet: number[] = [];
    for (let t = 0; t < n; t++) if (kind[t] === 1 || reaches(t, kind[t] === 0 ? room : still)) { meet.push(t); if (kind[t] === 0) stays++; else if (kind[t] === 2) goes++; }
    const ask = stays < goes ? 0 : 2, few = new Uint32Array(3 * meet.length);
    meet.forEach((t, i) => { for (let k = 0; k < 3; k++) few[3 * i + k] = x[3 * t + k]!; });
    const tree = new TriTree(positions, few);
    for (const t of meet) {
      if (kind[t] !== 1 && kind[t] !== ask) continue;
      let found = false;
      tree.query(box[6 * t]!, box[6 * t + 1]!, box[6 * t + 2]!, box[6 * t + 3]!, box[6 * t + 4]!, box[6 * t + 5]!, (i) => {
        const u = meet[i]!;
        if (found || u === t || (kind[u] === kind[t] && (kind[t] !== 1 || u < t)) || (kind[t] !== 1 && kind[u] === 1)) return;
        if (!(crossingDepth(positions, x, t, u) > 1e-4)) return;
        const name = t < u ? `${t} ${u}` : `${u} ${t}`;
        if (known?.has(name)) return;
        out.push(name);
        if (!all) found = true;
      });
      if (found) return out;
    }
    return out;
  }
  /**
   * The furthest it can go towards `turn` without the skin going through itself, to about one part in a hundred of the way. `from`: a turn that is known to be free.
   */
  free(turn: Vec3, soft: number | null, from: Vec3 = [0, 0, 0]): { turn: Vec3; positions: Float32Array; softMm: number; stopped: boolean } {
    const make = (r: Vec3) => { const softMm = this.reach(r, soft); return { turn: r, softMm, positions: this.bent(r, softMm) }; };
    const whole = make(turn);
    if (!this.through(whole.positions)) return { ...whole, stopped: false };
    const start = from.some((v) => v !== 0) && !this.through(make(from).positions) ? from : [0, 0, 0] as Vec3, rest = thenTurned(start.map((v) => -v) as Vec3, turn);
    let good = 0, bad = 1, best = make(start);
    for (let go = 0; go < 7; go++) {
      const k = (good + bad) / 2, now = make(thenTurned(rest.map((v) => v * k) as Vec3, start));
      if (this.through(now.positions)) bad = k; else { good = k; best = now; }
    }
    return { ...best, stopped: true };
  }
}

/** The triangle at a place on the skin, as a click gives it. */
export function triangleAt({ positions: p, indices: x }: TriMesh, at: Vec3): number {
  for (let room = 0.01; room < 1e6; room *= 10) {
    const near: number[] = [];
    for (let t = 0; t < x.length / 3; t++) {
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
      let in_ = true;
      for (let d = 0; in_ && d < 3; d++) in_ = Math.min(p[a + d]!, p[b + d]!, p[c + d]!) - room <= at[d]! && Math.max(p[a + d]!, p[b + d]!, p[c + d]!) + room >= at[d]!;
      if (in_) near.push(t);
    }
    if (near.length) return near[new TriTree(p, Uint32Array.from(near.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!]))).nearestTriangle(...at)]!;
  }
  return 0;
}

/** The shortest ways over the skin from one triangle, along its sides. */
class SkinWay {
  private readonly mm: Float64Array;
  private readonly from: Int32Array;
  furthest = 0;
  constructor(private readonly mesh: TriMesh, triangle: number) {
    const { positions: p, indices: x } = mesh, n = p.length / 3, first = new Uint32Array(n + 1);
    for (const v of x) first[v + 1]! += 2;
    for (let v = 0; v < n; v++) first[v + 1]! += first[v]!;
    const to = new Uint32Array(first[n]!), fill = first.slice();
    for (let i = 0; i < x.length; i += 3) for (let k = 0; k < 3; k++) { const v = x[i + k]!; to[fill[v]!++] = x[i + ((k + 1) % 3)]!; to[fill[v]!++] = x[i + ((k + 2) % 3)]!; }
    const mm = (this.mm = new Float64Array(n).fill(Infinity)), from = (this.from = new Int32Array(n).fill(-1));
    // A heap in two arrays: a model has half a million points.
    let size = 0, keys = new Float64Array(1024), points = new Uint32Array(1024);
    const push = (d: number, v: number): void => {
      if (size === keys.length) { const k = new Float64Array(2 * size), q = new Uint32Array(2 * size); k.set(keys); q.set(points); keys = k; points = q; }
      let i = size++;
      while (i) { const up = (i - 1) >> 1; if (keys[up]! <= d) break; keys[i] = keys[up]!; points[i] = points[up]!; i = up; }
      keys[i] = d; points[i] = v;
    };
    for (let k = 0; k < 3; k++) { const v = x[3 * triangle + k]!; mm[v] = 0; push(0, v); }
    while (size) {
      const d = keys[0]!, v = points[0]!, ld = keys[--size]!, lv = points[size]!;
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= size) break; if (c + 1 < size && keys[c + 1]! < keys[c]!) c++; if (keys[c]! >= ld) break; keys[i] = keys[c]!; points[i] = points[c]!; i = c; }
      keys[i] = ld; points[i] = lv;
      if (d > mm[v]!) continue;
      this.furthest = v;
      for (let j = first[v]!; j < first[v + 1]!; j++) {
        const u = to[j]!, e = d + Math.hypot(p[3 * u]! - p[3 * v]!, p[3 * u + 1]! - p[3 * v + 1]!, p[3 * u + 2]! - p[3 * v + 2]!);
        if (e < mm[u]!) { mm[u] = e; from[u] = v; push(e, u); }
      }
    }
  }
  far(triangle: number): number { return this.mm[this.mesh.indices[3 * triangle]!]!; }
  reached(v: number): boolean { return this.mm[v]! < Infinity; }
  path(v: number): number[] { const out = [v]; while (this.from[v]! >= 0) out.push((v = this.from[v]!)); return out; }
}

/** The ring a flat cut makes where it goes through a triangle. */
function ringAt({ positions: p, indices: x }: TriMesh, near: Int32Array, triangle: number, at: Vec3, along: Vec3, most: number): Ring | null {
  const side = (v: number): number => (p[3 * v]! - at[0]) * along[0] + (p[3 * v + 1]! - at[1]) * along[1] + (p[3 * v + 2]! - at[2]) * along[2];
  const seen = new Set([triangle]), work = [triangle], cuts: [Vec3, Vec3][] = [];
  let around = 0;
  while (work.length) {
    const t = work.pop()!, ends: Vec3[] = [];
    for (let k = 0; k < 3; k++) {
      const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, s = side(a), r = side(b);
      if (s > 0 === r > 0) continue;
      const f = s / (s - r);
      ends.push([0, 1, 2].map((d) => p[3 * a + d]! + f * (p[3 * b + d]! - p[3 * a + d]!)) as Vec3);
      const u = near[3 * t + k]!;
      if (u >= 0 && !seen.has(u)) { seen.add(u); work.push(u); }
    }
    if (ends.length === 2) { cuts.push(ends as [Vec3, Vec3]); around += long(sub(ends[0]!, ends[1]!)); }
    if (around > most) return null;
  }
  if (cuts.length < 3) return null;
  // The middle of the flat face the ring goes round; each piece counts with the side it is seen from, which its triangle tells.
  const o = cuts[0]![0];
  let area = 0;
  const mid: Vec3 = [0, 0, 0];
  let i = 0;
  for (const t of seen) {
    const ends = cutOf(p, x, t, side);
    if (!ends) continue;
    i++;
    const [a, b] = ends, [u, v, w] = [0, 1, 2].map((k) => [p[3 * x[3 * t + k]!]!, p[3 * x[3 * t + k]! + 1]!, p[3 * x[3 * t + k]! + 2]!] as Vec3) as [Vec3, Vec3, Vec3], out = cross(sub(v, u), sub(w, u));
    const two = dot(cross(sub(a, o), sub(b, o)), along) * (dot(cross(sub(b, a), along), out) > 0 ? 1 : -1);
    area += two;
    for (let d = 0; d < 3; d++) mid[d]! += (two * (o[d]! + a[d]! + b[d]!)) / 3;
  }
  if (!i || Math.abs(area) < 1e-9) return null;
  return { triangles: [...seen], centre: mid.map((v) => v / area) as Vec3, along, aroundMm: around, halfMm: Math.sqrt(Math.abs(area) / 2 / Math.PI) };
}
function cutOf(p: Float32Array, x: Uint32Array, t: number, side: (v: number) => number): [Vec3, Vec3] | null {
  const ends: Vec3[] = [];
  for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, s = side(a), r = side(b);
    if (s > 0 !== r > 0) { const f = s / (s - r); ends.push([0, 1, 2].map((d) => p[3 * a + d]! + f * (p[3 * b + d]! - p[3 * a + d]!)) as Vec3); }
  }
  return ends.length === 2 ? (ends as [Vec3, Vec3]) : null;
}

/** Whether both sides of a ring hang together somewhere else, so that a cut there would part nothing. */
function inLoop({ positions: p, indices: x }: TriMesh, near: Int32Array, { triangles, centre, along }: Ring): boolean {
  const seen = new Uint8Array(x.length / 3), work: [number[], number[]] = [[], []];
  for (const t of triangles) seen[t] = 3;
  for (const t of triangles) for (let k = 0; k < 3; k++) {
    const u = near[3 * t + k]!;
    if (u < 0 || seen[u]) continue;
    let far = 0;
    for (let i = 0; i < 3; i++) { const v = 3 * x[3 * u + i]!, s = (p[v]! - centre[0]) * along[0] + (p[v + 1]! - centre[1]) * along[1] + (p[v + 2]! - centre[2]) * along[2]; if (Math.abs(s) > Math.abs(far)) far = s; }
    const side = far > 0 ? 0 : 1;
    seen[u] = side + 1;
    work[side].push(u);
  }
  // Both sides grow in turns: a small bump is done at once.
  while (work[0].length && work[1].length) for (const side of [0, 1] as const) for (let go = 0; go < 500 && work[side].length; go++) {
    const t = work[side].pop()!;
    for (let k = 0; k < 3; k++) {
      const u = near[3 * t + k]!;
      if (u < 0 || seen[u] === side + 1 || seen[u] === 3) continue;
      if (seen[u]) return true;
      seen[u] = side + 1;
      work[side].push(u);
    }
  }
  return false;
}

/** The narrowest ring through or near a place that the way from the end to the rest goes through. */
function bestRing(mesh: TriMesh, near: Int32Array, start: PosePlace, end: PosePlace, path: readonly number[], { widens, soft: { usual: mid }, loop }: PoseSizes): Ring | null {
  const { positions: p, indices: x } = mesh, on = new Set(path), pointAt = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const passes = (r: Ring, at: Vec3): boolean => {
    // Which sides of the triangles of the ring the way goes along: an odd number of them means that it changes sides.
    const sides = new Set<number>(), n = p.length / 3;
    for (const t of r.triangles) for (let k = 0; k < 3; k++) { const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!; if (on.has(a) && on.has(b)) sides.add(Math.min(a, b) * n + Math.max(a, b)); }
    let odd = false;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!, b = path[i]!;
      if (sides.has(Math.min(a, b) * n + Math.max(a, b)) && dot(sub(pointAt(a), at), r.along) > 0 !== dot(sub(pointAt(b), at), r.along) > 0) odd = !odd;
    }
    return odd;
  };
  const touching = new Map<number, number>();
  for (let i = 0; i < x.length; i++) if (on.has(x[i]!)) touching.set(x[i]!, Math.floor(i / 3));
  const to = unit(sub(end.at, start.at)), dirs: Vec3[] = [];
  for (let i = 0; i < 200; i++) { const z = 1 - (i + 0.5) / 100, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5)), d: Vec3 = [r * Math.cos(a), r * Math.sin(a), z]; if (dot(d, to) > -0.2) dirs.push(d); }
  let best: Ring | null = null, score = Infinity;
  const look = (at: PosePlace, d: Vec3, away = 0): boolean => {
    const r = ringAt(mesh, near, at.triangle, at.at, d, 1.5 * (score < Infinity ? score : 1e9));
    if (!r) return false;
    // Narrow counts; a ring that leans away from the end or is not where the click was counts less.
    const s = r.aroundMm * (1 + 0.25 * (1 - Math.max(0, dot(d, to)))) + away;
    if (s >= score || !passes(r, at.at)) return false;
    best = r; score = s;
    return true;
  };
  const closer = (at: PosePlace, away = 0): void => {
    for (let step = 0.2; step > 0.01; step /= 2) for (let go = 0; go < 6; go++) {
      const d: Vec3 = best!.along, u = unit(Math.abs(d[0]) < 0.8 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0])), v = cross(d, u);
      let better = false;
      for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; better = look(at, unit(add(add(d, u, step * Math.cos(a)), v, step * Math.sin(a))), away) || better; }
      if (!better) break;
    }
  };
  for (const d of dirs) look(start, d);
  if (!best) return null;
  closer(start);
  // A much narrower ring round what was clicked that parts nothing: an arm whose hand is joined to the other hand. The ring found then goes across both.
  const found = best as Ring, least = loop.narrower * found.aroundMm;
  // Along the limb and not across it, with an outline that goes in and out: it takes some of the body as well.
  if (dot(found.along, to) < loop.across && found.aroundMm > loop.ragged * 2 * Math.PI * found.halfMm) return null;
  for (const d of dirs) if (dot(d, to) > loop.along) {
    const r = ringAt(mesh, near, start.triangle, start.at, d, least);
    if (r && inLoop(mesh, near, r)) return null;
  }
  // The place that was clicked is the middle of the joint: so it begins a little before it, as far as the limb is as narrow there.
  const here = best as Ring, back = (mid * here.halfMm) / 2;
  let from = here, far = 0;
  for (let i = path.length - 1; i >= 0; i--) {
    const at = pointAt(path[i]!), s = -dot(sub(at, start.at), here.along);
    if (s <= far || s > back) continue;
    const t = touching.get(path[i]!), r = t === undefined ? null : ringAt(mesh, near, t, at, here.along, widens * here.aroundMm);
    if (r && Math.abs(dot(sub(r.centre, here.centre), here.along) + s) < 0.05 * here.halfMm && long(sub(r.centre, add(here.centre, here.along, -s))) < 0.8 * here.halfMm && passes(r, at)) { from = r; far = s; }
  }
  return from;
}

/** Pieces of their own, such as eyes or buttons: they go with the skin they lie on. */
function looseAlong(mesh: TriMesh, near: Int32Array, moves: Uint8Array, way: SkinWay): void {
  const { positions: p, indices: x } = mesh, n = moves.length, seen = new Uint8Array(n);
  let main: { goes: TriTree; stays: TriTree } | null = null;
  for (let t = 0; t < n; t++) {
    if (seen[t] || way.reached(x[3 * t]!)) continue;
    const piece = [t];
    seen[t] = 1;
    for (let i = 0; i < piece.length; i++) for (let k = 0; k < 3; k++) { const u = near[3 * piece[i]! + k]!; if (u >= 0 && !seen[u]) { seen[u] = 1; piece.push(u); } }
    if (!main) {
      const goes: number[] = [], stays: number[] = [];
      for (let u = 0; u < n; u++) if (way.reached(x[3 * u]!)) (moves[u] ? goes : stays).push(x[3 * u]!, x[3 * u + 1]!, x[3 * u + 2]!);
      main = { goes: new TriTree(p, Uint32Array.from(goes)), stays: new TriTree(p, Uint32Array.from(stays)) };
    }
    let votes = 0, asked = 0;
    for (let i = 0; i < piece.length; i += Math.max(1, Math.floor(piece.length / 40))) { const v = 3 * x[3 * piece[i]!]!; asked++; if (main.goes.nearest(p[v]!, p[v + 1]!, p[v + 2]!) < main.stays.nearest(p[v]!, p[v + 1]!, p[v + 2]!)) votes++; }
    if (2 * votes > asked) for (const u of piece) moves[u] = 1;
  }
}

/** What bending did to a model, for tests and reports. */
export interface PoseFacts {
  /** 0.01: a hundredth more than before. */
  volumeShare: number;
  /** The most a side of a triangle got longer and shorter, as a share of its length. */
  longest: number;
  shortest: number;
  /** The share of the skin that was drawn out or pressed together by more than half. */
  stretched: number;
}
export function poseFacts(before: Float32Array, after: Float32Array, x: Uint32Array): PoseFacts {
  const point = (p: Float32Array, v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  let was = 0, is = 0, longest = 1, shortest = 1, stretched = 0, skin = 0;
  for (let i = 0; i < x.length; i += 3) {
    const v = [x[i]!, x[i + 1]!, x[i + 2]!], a = v.map((q) => point(before, q)) as [Vec3, Vec3, Vec3], b = v.map((q) => point(after, q)) as [Vec3, Vec3, Vec3];
    was += dot(a[0], cross(a[1], a[2]));
    is += dot(b[0], cross(b[1], b[2]));
    for (let k = 0; k < 3; k++) { const l = long(sub(a[k]!, a[(k + 1) % 3]!)); if (l < 1e-3) continue; const r = long(sub(b[k]!, b[(k + 1) % 3]!)) / l; longest = Math.max(longest, r); shortest = Math.min(shortest, r); }
    // The two sizes of the flat map from the one triangle to the other.
    const e = sub(a[1], a[0]), f = sub(a[2], a[0]), g = sub(b[1], b[0]), h = sub(b[2], b[0]), ex = long(e), area = long(cross(e, f)) / 2;
    skin += area;
    if (ex < 1e-9 || area < 1e-9) continue;
    const fx = dot(e, f) / ex, fy = (2 * area) / ex, u = g.map((c) => c / ex) as Vec3, w = h.map((c, d) => (c - u[d]! * fx) / fy) as Vec3;
    const A = dot(u, u), B = dot(u, w), C = dot(w, w), m = (A + C) / 2, r = Math.sqrt(((A - C) / 2) ** 2 + B * B);
    if (Math.sqrt(m + r) > 1.5 || Math.sqrt(Math.max(0, m - r)) < 0.5) stretched += area;
  }
  return { volumeShare: is / was - 1, longest, shortest, stretched: stretched / skin };
}
