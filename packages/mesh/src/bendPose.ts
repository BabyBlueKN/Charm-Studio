/**
 * Bends a leg, lifts an arm or turns a head (docs/design/POSE_TOOL.md): one place where the movement starts, one place that moves.
 *
 * What moves: a flat ring round the model near the first place, the narrowest that parts the end from the rest. All beyond it goes along, told by
 * how the triangles hang together and never by what is near, so a hand beside a skirt does not take the skirt with it. When no ring parts them,
 * the end has grown together with the rest at another place, and that is said.
 *
 * How it bends: like a tube. From the ring on, over `softMm`, each flat section stays as it is and is only turned, a little more than the one before,
 * along a middle line that keeps its length. So no elbow is pinched and the volume stays. Beyond that all goes along stiff, to the last detail.
 * A whole arm turns at the shoulder instead, about a place in the body, with a skin that fits best (`softSkin.ts`) and stops before a notch; a leg from
 * under a skirt turns about its root with its own skin only (`rootJoint.ts`).
 * Only points move: triangles, colours and painting stay, and everything before the ring stays to the last bit.
 */
import { neighboursOf } from './regions';
import { crossingDepth } from './crossings';
import { alongSkin, foldPlaces } from './rootJoint';
import { skinMoves, skinTurns, softSkin, type SoftSkin } from './softSkin';
import { TriTree } from './tree';
import { type TriMesh, type Vec3 } from './types';

export interface PoseSizes {
  /** How far the joint reaches, in halves of the width of the limb: usual, and the least and most a person can choose. */
  soft: { usual: number; least: number; most: number };
  /** The limb may get so much wider within the joint; there it ends, so that a chin or a chest keeps its shape. */
  widens: number;
  /** A piece of its own, such as an eye, belongs to the figure when it is closer to it than this, in halves of the width of the limb. */
  loose: number;
  /** The inside of a bend keeps at least this share of its length. */
  keepsInside: number;
  /** When a limb is part of a loop: a ring round it so much narrower than the one that parts it, and with at least this cosine to the way to the end, parts nothing. */
  loop: { narrower: number; along: number; /** A ring that leans more than this cosine and is so much longer than a circle of its size is none. */ across: number; ragged: number };
  /**
   * A shoulder, in halves of the width of the limb: how much skin of the body follows (`body`) and how much of the limb itself is soft (`limb`); the slider makes both `least` to `most` times that. Skin of
   * the body beside the limb, such as the chest below an arm, counts as further away, by `flank` for each mm past the root. It turns about a place so far `inside` the body. The limb must be at least so `long` (a neck is
   * none), and a click so near to the root means the root. `steady`: a limb is about as wide for so long before its root. A limb comes out of something, such as a skirt, when the skin round its root faces along
   * the limb by more than `flat`; it takes at most `alone` of its own skin. Beside a leg there is another one, at most `twin` times as wide: it bends below the root. `tryDeg`: so far it is tried in each direction, to
   * see whether it touches at once.
   */
  root: { body: number; limb: number; least: number; most: number; flank: number; inside: number; long: number; click: number; steady: number; flat: number; alone: number; twin: number; tryDeg: number; /** What it holds with, such as a hand, is at most so long. */ hand: number; /** A lifted arm stops when skin is squeezed to less than `squeezed` of its length over an area of `notch` (halves of the width, squared): there a notch begins. */ squeezed: number; notch: number };
  /** A limb that has grown to something: all within `round` halves of its width of its middle line is its own, and `beyond` that along the skin, where a crease counts `crease` a radian past `even`. */
  held: { /** Its ring lies no further off the way to the end than this (a cosine): the shortest one at a shoulder lies so aslant that it has no room. */ along: number; round: number; beyond: number; crease: number; even: number; /** Of four small turns so many must be free. */ room: number };
  /** The most it can be turned about its own length, degrees. */
  mostTurnDeg: number;
}
export interface PosePlace { triangle: number; at: Vec3 }
/** `grown`: no ring parts the end from the rest. `apart`: the two are on separate pieces. `near`: too close to each other. */
export type PoseWhy = 'grown' | 'apart' | 'near';
/** What holds a limb that cannot move alone: the place where it has grown to something else, how wide it is there, and whether that is another limb. */
export interface PoseHeld { at: Vec3; halfMm: number; limb: boolean; /** Triangles of the other thing, just beyond that place. */ other: number[] }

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
/** For so many turns about its own length, evenly from the most one way to the most the other, it is known where a shoulder stops. */
const ABOUT = 5;
export interface PoseTable {
  softMm: number;
  /** So far into the joint nothing moves yet, mm. */
  leadMm: number;
  /** For each place, the turn there, as x y z w. */
  turns: Float32Array;
  /** For each place, where the middle line is, from the ring. */
  middles: Float32Array;
}
/** `way`: that of the middle line, for each mm of the joint. `leadMm`: so much at the beginning stays. */
export function poseTable(way: Vec3, turn: Vec3, softMm: number, leadMm = 0): PoseTable {
  const turns = new Float32Array(4 * (POSE_STEPS + 1)), middles = new Float32Array(3 * (POSE_STEPS + 1)), fine = 8, share = (t: number): number => shareAt((t * softMm - leadMm) / (softMm - leadMm));
  let at: Vec3 = [0, 0, 0];
  for (let i = 0; i <= POSE_STEPS; i++) {
    const w = share(i / POSE_STEPS), r = turn.map((v) => v * w) as Vec3, a = long(r), s = a < 1e-12 ? 0.5 : Math.sin(a / 2) / a;
    turns.set([r[0] * s, r[1] * s, r[2] * s, Math.cos(a / 2)], 4 * i);
    middles.set(at, 3 * i);
    if (i < POSE_STEPS) for (let j = 0; j < fine; j++) {
      const part = share((i + (j + 0.5) / fine) / POSE_STEPS);
      at = add(at, turned(turn.map((v) => v * part) as Vec3, way), softMm / POSE_STEPS / fine);
    }
  }
  return { softMm, leadMm, turns, middles };
}

/** A ring round the model: the triangles a flat cut goes through, all in one row. */
interface Ring { triangles: number[]; centre: Vec3; along: Vec3; aroundMm: number; /** Half its width, as if it were round. */ halfMm: number; /** How far it is from its middle at most. */ wideMm: number }

/** What is known of a joint without the model: enough to follow a pointer. */
export interface JointFacts { centre: Vec3; along: Vec3; middleWay: Vec3; halfMm: number; mostMm: number; end: Vec3; wide: number[]; ball: boolean; gives: boolean; bodyMm: number; folds: number[]; stops: number[] }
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
  /** It turns about `centre` like a ball in its socket, as a shoulder or a hip does, and `middleWay` is nothing. Otherwise it bends like a tube. */
  ball = false;
  /** Hair or a braid that lies against the body: it bends as softly as it can by itself, so that no kinks come into it. */
  gives = false;
  /** At most so much of the joint is skin of the body, mm: a shoulder, of which the skin is a best fit (`softSkin`). Nothing for every other joint. */
  bodyMm = 0;
  /** Where the skin of a limb that turns whole folds first (`foldPlaces`). */
  protected folds: number[] = [];
  /** A shoulder: how far it can be bent in each of 12 directions before a notch begins, radians, with the softness it has now; one row for each of `ABOUT` turns about its own length. */
  protected stops: number[] = [];
  /** How wide the joint is in each of 48 directions round its middle line. */
  protected wide: number[] = new Array<number>(48).fill(0);
  protected sideX: Vec3 = [1, 0, 0];
  protected sideY: Vec3 = [0, 1, 0];
  constructor(protected readonly sizes: PoseSizes, facts?: JointFacts) { if (facts) { const { along, ...rest } = facts; Object.assign(this, rest); this.face(along); } }
  protected face(along: Vec3): void {
    this.along = along;
    this.sideX = unit(Math.abs(along[0]) < 0.8 ? cross(along, [1, 0, 0]) : cross(along, [0, 1, 0]));
    this.sideY = cross(along, this.sideX);
  }
  facts(): JointFacts { const { centre, along, middleWay, halfMm, mostMm, end, wide, ball, gives, bodyMm, folds, stops } = this; return { centre, along, middleWay, halfMm, mostMm, end, wide: [...wide], ball, gives, bodyMm, folds: [...folds], stops: [...stops] }; }

  /** What the graphics card and `bent` go by. */
  table(turn: Vec3, softMm: number): PoseTable { const to = this.outerMm(softMm); return poseTable(this.middleWay, turn, to, to - softMm); }
  /** From how far into the joint on all goes along whole, mm. A bend like a tube grows away from the body, a shoulder both ways. */
  protected outerMm(softMm: number): number { const { body, limb } = this.sizes.root; return this.bodyMm ? this.bodyMm + (softMm * limb) / (body + limb) : softMm; }
  /** How far the joint reaches for a softness of 0 to 1. A wide turn takes more by itself, so that the inside is not folded. */
  reach(turn: Vec3, soft: number | null): number {
    const [low, high] = this.range(), own = low + (high - low) * (soft ?? this.usualSoft());
    return this.bodyMm ? own : Math.min(this.mostMm, Math.max(own, this.needs(turn)));
  }
  /** The shortest and the longest this joint can be: a neck has less room than a braid. */
  private range(): [number, number] {
    const { soft, root } = this.sizes, h = this.halfMm;
    if (this.bodyMm) { const all = root.body + root.limb, high = Math.min(root.most * all * h, (this.bodyMm * all) / root.body, ((this.mostMm - this.bodyMm) * all) / root.limb); return [Math.min(root.least * all * h, high), high]; }
    const high = Math.min(this.mostMm, (this.ball ? Infinity : soft.most) * h);
    return [Math.min(soft.least * h, high), high];
  }
  /** The softness it has by itself, 0 to 1. */
  usualSoft(): number { const [low, high] = this.range(), { soft, root } = this.sizes; return this.gives || high - low < 1e-9 ? 1 : Math.min(1, Math.max(0, ((this.bodyMm ? root.body + root.limb : soft.usual) * this.halfMm - low) / (high - low))); }
  /** What a turn needs so that the inside of the bend keeps its share, mm. */
  private needs(turn: Vec3): number {
    if (this.ball) {
      let least = 0;
      for (let i = 0; i < this.folds.length; i += 3) least = Math.min(least, turn[0] * this.folds[i]! + turn[1] * this.folds[i + 1]! + turn[2] * this.folds[i + 2]!);
      return (-STEEPEST * least) / (1 - this.sizes.keepsInside);
    }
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
  /** The stops for another softness, as `Pose.settle` gives them. */
  takeStops(stops: readonly number[]): void { this.stops = [...stops]; }
  private stopOf(bend: Vec3, about: number): number {
    const n = this.stops.length / ABOUT;
    if (!n) return Infinity;
    const most = (this.sizes.mostTurnDeg * Math.PI) / 180, r = Math.min(ABOUT - 1.0001, Math.max(0, ((about / most + 1) / 2) * (ABOUT - 1))), row = Math.floor(r);
    const g = (((Math.atan2(dot(bend, this.sideY), dot(bend, this.sideX)) / (2 * Math.PI)) * n) % n + n) % n, i = Math.floor(g) % n;
    const at = (j: number): number => this.stops[j * n + i]! * (1 - g + Math.floor(g)) + this.stops[j * n + ((i + 1) % n)]! * (g - Math.floor(g));
    return at(row) * (1 - r + row) + at(row + 1) * (r - row);
  }
  /** The nearest to it that neither folds the inside of the joint nor wrings it. */
  allowed(turn: Vec3): { turn: Vec3; held: boolean } {
    const { bend, about } = this.parts(turn);
    if (this.bodyMm) {
      const mostAbout = (this.sizes.mostTurnDeg * Math.PI) / 180, round = Math.max(-mostAbout, Math.min(mostAbout, about)), k = Math.min(1, this.stopOf(bend, round) / Math.max(1e-9, long(bend)));
      return { turn: this.whole(bend.map((v) => v * k) as Vec3, round), held: k < 1 || round !== about };
    }
    const most = (this.sizes.mostTurnDeg * Math.PI) / 180, round = Math.max(-most, Math.min(most, about));
    let k = Math.min(1, this.mostMm / Math.max(1e-9, this.needs(bend)));
    let now = this.whole(bend.map((v) => v * k) as Vec3, round);
    // A turn about its length as well makes the bend go another way within the joint.
    for (let go = 0; go < 20 && this.needs(now) > this.mostMm * 1.0001; go++) { k *= 0.95; now = this.whole(bend.map((v) => v * k) as Vec3, round); }
    return { turn: now, held: k < 1 || round !== about };
  }
  /** `about` radians about its own length, from the pose `from`: its bend stays as it is, and the turn ends where that bend would fold the skin. */
  turnedTo(from: Vec3, about: number): { turn: Vec3; held: boolean } {
    const { bend, about: was } = this.parts(from), size = long(bend), at = (a: number): { turn: Vec3; held: boolean } => this.allowed(this.whole(bend, a)), fits = (a: number): boolean => long(this.parts(at(a).turn).bend) >= 0.9999 * size - 1e-9;
    const most = (this.sizes.mostTurnDeg * Math.PI) / 180, to = Math.max(-most, Math.min(most, about)), steps = Math.ceil(Math.abs(to - was) / 0.02);
    if (!fits(was)) return at(about);
    let good = was, bad: number | null = null;
    for (let i = 1; i <= steps && bad === null; i++) { const a = was + ((to - was) * i) / steps; if (fits(a)) good = a; else bad = a; }
    for (let go = 0; bad !== null && go < 12; go++) { const a: number = (good + bad) / 2; if (fits(a)) good = a; else bad = a; }
    return { turn: this.whole(bend, good), held: bad !== null || Math.abs(to - about) > 1e-9 };
  }
  /** Where a place that goes along whole is then. */
  placed(at: Vec3, turn: Vec3, softMm: number): Vec3 {
    if (this.ball) return add(this.centre, turned(turn, sub(at, this.centre)));
    const { middles } = this.table(turn, softMm), m: Vec3 = [middles[3 * POSE_STEPS]!, middles[3 * POSE_STEPS + 1]!, middles[3 * POSE_STEPS + 2]!];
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

/** A ball with skin of the body, one of the limb alone where a tube is too short, always a tube, or a ball for a limb that has grown to something beside it. */
type PoseKind = 'body' | 'limb' | 'tube' | 'held';
export class Pose extends PoseJoint {
  /**
   * Three numbers a point: how far it is into the joint, mm (0: stays; more than the joint: goes along whole), how much painting counts there,
   * and what the painting says, 0 to stay and 1 to go along.
   */
  readonly follow: Float32Array;
  private readonly painted: Int8Array;
  /** The skin of a shoulder for a softness, until something else is painted. */
  private skin: (SoftSkin & { softMm: number; share: Float32Array; stops?: number[] }) | null = null;
  /** The point of the model at the end. */
  private readonly nearest: number;

  private constructor(readonly mesh: TriMesh, private readonly near: Int32Array, ring: Ring, moves: Uint8Array, end: PosePlace, sizes: PoseSizes, kind: PoseKind) {
    super(sizes);
    const { positions: p, indices: x } = mesh, n = p.length / 3;
    this.centre = ring.centre;
    this.face(ring.along);
    this.halfMm = ring.halfMm;
    this.end = end.at;
    this.nearest = x[3 * end.triangle]!;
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
    const seen = new Uint8Array(n), joint: number[] = [];
    for (let t = 0; t < within.length; t++) if (within[t]) for (let k = 0; k < 3; k++) {
      const v = x[3 * t + k]!;
      if (seen[v]) continue;
      seen[v] = 1;
      this.follow[3 * v] = Math.max(0, far(v));
      if (this.follow[3 * v]! < reach) joint.push(v);
    }
    // Section by section: its middle, and how wide it is round it. Where the limb gets much wider the joint ends.
    const slices = 24, middles: (Vec3 | null)[] = [], own = (v: number): Vec3 => [p[3 * v]! - this.centre[0], p[3 * v + 1]! - this.centre[1], p[3 * v + 2]! - this.centre[2]], flat = (a: Vec3): Vec3 => add(a, this.along, -dot(a, this.along));
    const at = Array.from({ length: slices }, () => [] as number[]);
    for (let t = 0; t < within.length; t++) if (within[t]) { const s = [far(x[3 * t]!), far(x[3 * t + 1]!), far(x[3 * t + 2]!)], high = Math.max(...s); for (let i = Math.max(0, Math.ceil((Math.min(...s) * slices) / reach - 0.5)); i < slices && ((i + 0.5) * reach) / slices < high; i++) at[i]!.push(t); }
    let most = reach, first = 0;
    for (let i = 0; i < slices; i++) {
      const s = ((i + 0.5) * reach) / slices, plane = add(this.centre, this.along, s), were = middles[i - 1] ?? [0, 0, 0] as Vec3;
      let t = -1, nearest = Infinity;
      for (const u of at[i]!) { const d = long(flat(sub(own(x[3 * u]!), were))); if (d < nearest) { nearest = d; t = u; } }
      const r = t < 0 ? null : ringAt(mesh, near, t, plane, this.along, 2 * sizes.widens * 2 * Math.PI * Math.max(first, ring.halfMm));
      if (r) first ||= Math.max(r.wideMm, ring.wideMm);
      if (t >= 0 && (!r || r.wideMm > sizes.widens * first)) { most = Math.max(0.35 * ring.halfMm, (i * reach) / slices); break; }
      middles.push(r && sub(r.centre, this.centre));
    }
    // Hair round a neck gives way as well, although it is wide.
    if (kind === 'tube') { most = reach; this.gives = true; }
    this.mostMm = most;
    // The middle line of the limb need not stand square on the ring: it goes along with the sections.
    let sum = 0, drift: Vec3 = [0, 0, 0];
    middles.forEach((m, i) => { const s = ((i + 0.5) * reach) / slices; if (m && s < most) { drift = add(drift, flat(m), s); sum += s * s; } });
    this.middleWay = sum ? add(this.along, drift, 1 / sum) : this.along;
    this.wide = new Array<number>(48).fill(0);
    const round = this.wide.map((_, i) => [Math.cos((i * Math.PI) / 24), Math.sin((i * Math.PI) / 24)] as const);
    for (const v of joint) if (this.follow[3 * v]! <= most) {
      const q = add(own(v), this.middleWay, -this.follow[3 * v]!), a = dot(q, this.sideX), b = dot(q, this.sideY);
      for (let i = 0; i < 48; i++) this.wide[i] = Math.max(this.wide[i]!, a * round[i]![0] + b * round[i]![1]);
    }
    if (kind === 'body' || kind === 'held') this.asBall(ring, moves, true, kind === 'held');
    else if (kind === 'limb' && most < sizes.root.long * ring.halfMm) {
      // Longer along the skin than straight on: it curls, or it is short.
      const { centre, middleWay, follow } = this, was = follow.slice();
      if (this.asBall(ring, moves, false) < 1.2 * most) { Object.assign(this, { centre, middleWay, ball: false, bodyMm: 0, mostMm: most, folds: [] }); follow.set(was); }
    }
    for (let v = 0; v < n; v++) if (this.follow[3 * v] === Infinity) this.follow[3 * v] = 1e6;
    this.settle(null);
  }
  /**
   * It turns about one place, and the skin round it follows less and less: that of the body and the root of the limb (`onBody`), or that of the
   * limb alone, along the skin and so also round a bend, as far as the limb does not get wide. Gives how long that is, mm.
   */
  private asBall(ring: Ring, moves: Uint8Array, onBody: boolean, held = false): number {
    const { positions: p, indices: x } = this.mesh, { body, limb, most, inside, alone, flank } = this.sizes.root, bodyMm = onBody ? Math.min(body * most * ring.halfMm, 0.5 * long(sub(this.end, ring.centre))) : 0, first = new Map<number, number>(), f = this.follow, mine = new Uint8Array(p.length / 3);
    const far = (v: number): number => dot(sub([p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], ring.centre), ring.along);
    for (let t = 0; t < moves.length; t++) if (moves[t]) mine[x[3 * t]!] = mine[x[3 * t + 1]!] = mine[x[3 * t + 2]!] = 1;
    for (const t of ring.triangles) for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!; first.set(v, Math.abs(far(v))); }
    const mm = alongSkin(this.mesh, this.near, ring.triangles, first, Math.max(bodyMm, alone * ring.halfMm)), goes = (v: number): boolean => (first.has(v) ? far(v) > 0 : mine[v] === 1);
    if (onBody && !held && this.hasTwin(ring, mm, goes, far)) return 0;
    let own = limb * most * ring.halfMm;
    if (!onBody) {
      // The outline of the limb at each distance: where it gets much longer the limb has got wide.
      const steps = 24, long_ = new Array<number>(steps).fill(0), step = (alone * ring.halfMm) / steps;
      for (let t = 0; t < moves.length; t++) if (moves[t]) {
        const v = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], d = v.map((q) => (goes(q) ? mm.get(q) ?? Infinity : 0)), high = Math.max(...d);
        if (high === Infinity) continue;
        for (let i = Math.max(0, Math.ceil(Math.min(...d) / step - 0.5)); i < steps && (i + 0.5) * step < high; i++) {
          const e: Vec3[] = [], at = (i + 0.5) * step;
          for (let k = 0; k < 3; k++) { const j = (k + 1) % 3; if (d[k]! > at === d[j]! > at) continue; const w = (at - d[k]!) / (d[j]! - d[k]!); e.push([0, 1, 2].map((c) => p[3 * v[k]! + c]! * (1 - w) + p[3 * v[j]! + c]! * w) as Vec3); }
          if (e.length === 2) long_[i]! += long(sub(e[0]!, e[1]!));
        }
      }
      const at = long_.findIndex((l) => l < 0.5 * ring.aroundMm || l > this.sizes.widens * ring.aroundMm);
      own = (at < 0 ? steps : at) * step;
    }
    // What was clicked goes along whole, such as a foot.
    own = Math.min(own, 0.7 * (mm.get(this.nearest) ?? Infinity));
    if (own <= 0) return 0;
    for (let v = 0; v < mine.length; v++) { const d = mm.get(v) ?? Infinity; f[3 * v] = goes(v) ? bodyMm + d : Math.max(0, bodyMm - d - (onBody ? flank * Math.max(0, far(v)) : 0)); }
    this.centre = onBody ? add(ring.centre, ring.along, -Math.min(inside * ring.halfMm, 0.5 * behindMm(this.mesh, ring))) : ring.centre;
    if (held) this.stretches(ring, moves, bodyMm + own);
    this.middleWay = [0, 0, 0];
    this.ball = true;
    this.bodyMm = bodyMm;
    this.mostMm = bodyMm + own;
    if (onBody) return own;
    const joint: number[] = [];
    for (let t = 0; t < x.length / 3; t++) { const u = [f[3 * x[3 * t]!]!, f[3 * x[3 * t + 1]!]!, f[3 * x[3 * t + 2]!]!]; if (Math.max(...u) > 0 && Math.max(...u) < this.mostMm) joint.push(t); }
    this.folds = foldPlaces(this.mesh, joint, (v) => f[3 * v]!, this.centre);
    return own;
  }
  /** What the limb has grown to follows it less and less, along the skin from the places where the two hang together. `whole`: so far into the joint all goes along. */
  private stretches(ring: Ring, moves: Uint8Array, whole: number): void {
    const { indices: x } = this.mesh, f = this.follow, root = new Set(ring.triangles), first = new Map<number, number>(), rim: number[] = [];
    for (let t = 0; t < moves.length; t++) if (moves[t] && !root.has(t)) for (let k = 0; k < 3; k++) {
      const u = this.near[3 * t + k]!;
      if (u < 0 || moves[u] || root.has(u)) continue;
      rim.push(u);
      for (const v of [x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!]) first.set(v, Math.max(0, whole - f[3 * v]!));
    }
    if (!rim.length) return;
    const mm = alongSkin(this.mesh, this.near, rim, first, whole), mine = new Uint8Array(f.length / 3);
    for (let t = 0; t < moves.length; t++) if (moves[t]) mine[x[3 * t]!] = mine[x[3 * t + 1]!] = mine[x[3 * t + 2]!] = 1;
    for (const [v, d] of mm) if (!mine[v]) f[3 * v] = Math.max(f[3 * v]!, whole - d);
  }
  /** Whether the nearest skin of the body beside the limb is that of another limb like it, such as the other leg. */
  private hasTwin(ring: Ring, mm: ReadonlyMap<number, number>, goes: (v: number) => boolean, far: (v: number) => number): boolean {
    const { positions: p, indices: x } = this.mesh, { body, steady, twin } = this.sizes.root, h = ring.halfMm;
    // A little past the root, and a little further: right at the top two legs are one.
    return [1, 1.3, 1.6].some((k) => {
      let least = body * h, at = -1;
      for (const [v, d] of mm) if (d < least && !goes(v) && far(v) > k * steady * h) { least = d; at = v; }
      if (at < 0) return false;
      const beside = ringAt(this.mesh, this.near, Math.floor(x.indexOf(at) / 3), [p[3 * at]!, p[3 * at + 1]!, p[3 * at + 2]!], ring.along, 4 * Math.PI * twin * h);
      return !!beside && beside.halfMm < twin * h;
    });
  }
  /** The skin of a shoulder with this softness and what is painted now. */
  skinOf(softMm: number): SoftSkin & { share: Float32Array } {
    if (this.skin?.softMm !== softMm) { const share = this.shares(softMm).map(shareAt); this.skin = { softMm, share, ...softSkin(this.mesh, share, this.centre) }; }
    return this.skin!;
  }
  /** A stiffer shoulder gets a notch sooner: from here on it stops for this softness, 0 to 1, and for what is painted now. Gives the stops for the screen. */
  settle(soft: number | null): number[] {
    if (this.bodyMm) { const skin = this.skinOf(this.reach([0, 0, 0], soft)) as NonNullable<typeof this.skin>; this.stops = skin.stops ??= this.notches(skin); }
    return this.stops;
  }
  /** How far it can be bent in each of 12 directions before a notch begins, radians, turned about its own length as well. */
  private notches(skin: SoftSkin & { share: Float32Array }): number[] {
    const { positions: p, indices: x } = this.mesh, { squeezed, notch } = this.sizes.root, { share, points } = skin, spot = new Map<number, number>(), ways = 12, step = Math.PI / 12, joint: number[] = [];
    points.forEach((v, i) => spot.set(v, i));
    for (let t = 0; t < x.length; t += 3) if (spot.has(x[t]!) || spot.has(x[t + 1]!) || spot.has(x[t + 2]!)) joint.push(t);
    const every = Math.max(1, Math.floor(joint.length / 2500)), some = joint.filter((_, i) => i % every === 0).map((t) => {
      const [a, b, c] = [x[t]!, x[t + 1]!, x[t + 2]!] as [number, number, number], at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], e = sub(at(b), at(a)), f = sub(at(c), at(a)), ee = dot(e, e), ef = dot(e, f), ff = dot(f, f);
      return { v: [a, b, c], e, f, ee, ef, ff, det: ee * ff - ef * ef };
    }).filter(({ ee, ff, det }) => det > 1e-6 * ee * ff), most = notch * this.halfMm ** 2;
    /** The skin that is squeezed to less than its share by this turn, mm². */
    const tight = (turn: Vec3): number => {
      const turns = skinTurns(turn), move = (v: number): Vec3 => { const i = spot.get(v); return i !== undefined ? skinMoves(skin, turns, i) : share[v]! > 0 ? sub(turned(turn, sub([p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], this.centre)), sub([p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], this.centre)) : [0, 0, 0]; };
      let mm2 = 0;
      for (const { v, e, f, ee, ef, ff, det } of some) {
        const a = move(v[0]!), e2 = add(e, sub(move(v[1]!), a)), f2 = add(f, sub(move(v[2]!), a)), gg = dot(e2, e2), gh = dot(e2, f2), hh = dot(f2, f2), half = (ff * gg - 2 * ef * gh + ee * hh) / det / 2;
        // The shortest a line on it can get.
        if (half - Math.sqrt(Math.max(0, half * half - (gg * hh - gh * gh) / det)) < squeezed * squeezed) mm2 += (Math.sqrt(det) / 2) * every;
      }
      return mm2;
    };
    const mostAbout = (this.sizes.mostTurnDeg * Math.PI) / 180;
    return Array.from({ length: ABOUT * ways }, (_, j) => {
      const i = j % ways, about = ((2 * Math.floor(j / ways)) / (ABOUT - 1) - 1) * mostAbout, axis = add(this.sideX.map((c) => c * Math.cos((2 * Math.PI * i) / ways)) as Vec3, this.sideY, Math.sin((2 * Math.PI * i) / ways));
      for (let k = 1, was = Math.min(most, tight(this.whole([0, 0, 0], about))); k * step < Math.PI; k++) { const now = tight(this.whole(axis.map((c) => c * k * step) as Vec3, about)); if (now > most) return (k - 1 + (most - was) / (now - was)) * step; was = now; }
      return Math.PI;
    });
  }
  /** `start`: where the movement begins. `end`: what should move. */
  static between(mesh: TriMesh, start: PosePlace, end: PosePlace, sizes: PoseSizes, near: Int32Array = neighboursOf(mesh.indices, mesh.positions.length / 3)): { pose: Pose } | { why: PoseWhy } {
    const straight = long(sub(end.at, start.at)), way = new SkinWay(mesh, end.triangle);
    if (way.far(start.triangle) === Infinity) return { why: 'apart' };
    if (!(straight > 0)) return { why: 'near' };
    // The place that is furthest from the end is on the side that stays: a foot for a hand, a hand for a toe.
    const path = way.path(way.furthest), found = bestRing(mesh, near, start, end, path, sizes);
    if (!found) return { why: 'grown' };
    const { positions: p, indices: x } = mesh;
    /** What goes along beyond a ring; nothing when it was reached round the ring as well: both sides hang together somewhere else. */
    const beyond = (ring: Ring): Uint8Array | null => {
      const cut = new Set(ring.triangles), moves = new Uint8Array(x.length / 3), work: number[] = [];
      const go = (t: number): void => { if (!moves[t] && !cut.has(t)) { moves[t] = 1; work.push(t); } };
      go(end.triangle);
      // The end itself lies on the ring.
      if (!work.length) for (const t of ring.triangles) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && !cut.has(u) && beyondSide(p, x, t, k, ring.centre, ring.along)) go(u); }
      while (work.length) { const t = work.pop()!; for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0) go(u); } }
      for (const t of ring.triangles) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && moves[u] && !beyondSide(p, x, t, k, ring.centre, ring.along)) return null; }
      for (const t of ring.triangles) moves[t] = 1;
      looseAlong(mesh, near, moves, way, sizes.loose * ring.halfMm);
      return moves;
    };
    const make = (ring: Ring, kind: PoseKind): Pose | null => { const moves = beyond(ring); return moves && new Pose(mesh, near, ring, moves, end, sizes, kind); };
    let pose: Pose | null = null;
    if (found.root) {
      const moves = beyond(found.root), alone = moves && new Pose(mesh, near, found.root, moves, end, sizes, 'limb');
      // A neck is too short for a ball in a socket.
      if (alone && alone.mostMm >= sizes.root.long * found.root.halfMm && !comesOut(mesh, near, found.root, moves, sizes.root.flat)) pose = new Pose(mesh, near, found.root, moves, end, sizes, 'body');
      if (!pose?.bodyMm) pose = found.onBody ? alone : null;
    }
    pose ??= make(found.ring, 'limb');
    if (pose?.ball) {
      // Hair or a braid that lies on the back touches it at once when it turns whole; a bend like a tube lets it give way.
      let tube: Pose | null = null, more = 0;
      for (let i = 0; i < 4 && Math.abs(more) <= 4 - i; i++) {
        const free = pose.hasRoom(i);
        if (!tube && free) continue;
        tube ??= make(found.onBody ? found.root! : found.ring, 'tube');
        if (!tube) break;
        more += Number(tube.hasRoom(i)) - Number(free);
      }
      if (tube && more > 0) pose = tube;
    }
    if (!pose) return { why: 'grown' };
    if (long(sub(end.at, pose.centre)) < 0.5 * pose.halfMm) return { why: 'near' };
    return { pose };
  }

  /**
   * For a limb that `between` calls grown: it turns at the narrowest ring near the start all the same. Its own skin goes along, told by the middle
   * line from there to the end and by the creases beside it; what it has grown to is stretched. Nothing when there is no ring at the start or no room to move.
   */
  static held(mesh: TriMesh, start: PosePlace, end: PosePlace, sizes: PoseSizes, near: Int32Array = neighboursOf(mesh.indices, mesh.positions.length / 3)): Pose | null {
    const to = unit(sub(end.at, start.at)), ring = ways(200).filter((d) => dot(d, to) > sizes.held.along).map((d) => ringAt(mesh, near, start.triangle, start.at, d, 1e9)).filter((q) => q !== null).sort((a, b) => a.aroundMm - b.aroundMm)[0];
    if (!ring || long(sub(end.at, ring.centre)) < 2 * ring.halfMm) return null;
    const moves = ownSkin(mesh, near, ring, start, end, sizes), pose = moves && new Pose(mesh, near, ring, moves, end, sizes, 'held');
    // One that touches at once whichever way it goes only pulls lumps into what holds it.
    return pose?.bodyMm && [0, 1, 2, 3].filter((i) => pose.hasRoom(i)).length >= sizes.held.room ? pose : null;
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
    this.skin = null;
    return some;
  }
  /** How much of the movement each point makes, 0 to 1. */
  shares(softMm: number): Float32Array {
    const out = new Float32Array(this.follow.length / 3);
    const all = this.outerMm(softMm), lead = all - softMm;
    for (let v = 0; v < out.length; v++) out[v] = Math.min(1, Math.max(0, this.intoJoint(v, all) - lead) / softMm);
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
    if (this.bodyMm) {
      const skin = this.skinOf(softMm), turns = skinTurns(turn), c = this.centre;
      skin.points.forEach((v, i) => { const by = skinMoves(skin, turns, i); for (let d = 0; d < 3; d++) out[3 * v + d]! += by[d]!; });
      for (let v = 0; v < out.length / 3; v++) if (skin.share[v]! >= 1) out.set(add(c, turned(turn, [p[3 * v]! - c[0], p[3 * v + 1]! - c[1], p[3 * v + 2]! - c[2]])), 3 * v);
      return out;
    }
    const { turns: q, middles: m, softMm: all } = this.table(turn, softMm), [cx, cy, cz] = this.centre, [nx, ny, nz] = this.middleWay;
    for (let v = 0; v < out.length / 3; v++) {
      const u = this.intoJoint(v, all);
      if (u <= 0) continue;
      const g = Math.min(POSE_STEPS, (POSE_STEPS * u) / all);
      const i = Math.min(POSE_STEPS - 1, Math.floor(g)), f = g - i, a = 4 * i, b = 3 * i;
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

  /** Whether the skin goes through itself anywhere it did not before, or one piece lies in another now. Only what moved is looked at: among what stays or goes stiff nothing changes. */
  through(positions: Float32Array): boolean {
    const { indices: x, positions: rest } = this.mesh, f = this.follow, most = this.mostMm, n = x.length / 3, kind = new Uint8Array(n);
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
    // Of those, the ones in the same cells of a coarse grid as something of the other kind.
    const low = [0, 1, 2].map((d) => Math.max(room[d]!, still[d]!)), cells = 96, cell = Math.max(1e-6, ...[3, 4, 5].map((d) => Math.min(room[d]!, still[d]!) - low[d - 3]!)) / cells, grid = new Uint8Array(cells ** 3);
    const place = (v: number, d: number): number => Math.max(0, Math.min(cells - 1, Math.floor((v - low[d]!) / cell)));
    const over = (t: number, does: (c: number) => boolean): boolean => {
      const [ax, ay, az, bx, by, bz] = [place(box[6 * t]!, 0), place(box[6 * t + 1]!, 1), place(box[6 * t + 2]!, 2), place(box[6 * t + 3]!, 0), place(box[6 * t + 4]!, 1), place(box[6 * t + 5]!, 2)];
      for (let i = ax; i <= bx; i++) for (let j = ay; j <= by; j++) for (let k = az; k <= bz; k++) if (does((i * cells + j) * cells + k)) return true;
      return false;
    };
    const near = (t: number): boolean => reaches(t, kind[t] === 0 ? room : kind[t] === 2 ? still : room) || (kind[t] === 1 && reaches(t, still));
    for (let t = 0; t < n; t++) if (near(t)) { const bit = 1 << kind[t]!; over(t, (c) => { grid[c]! |= bit; return false; }); }
    let stays = 0, goes = 0;
    const meet: number[] = [];
    for (let t = 0; t < n; t++) if (kind[t] === 1 || (near(t) && over(t, (c) => (grid[c]! & ~(1 << kind[t]!)) !== 0))) { meet.push(t); if (kind[t] === 0) stays++; else if (kind[t] === 2) goes++; }
    const ask = stays < goes ? 0 : 2, few = new Uint32Array(3 * meet.length);
    meet.forEach((t, i) => { for (let k = 0; k < 3; k++) few[3 * i + k] = x[3 * t + k]!; });
    const tree = new TriTree(positions, few);
    for (const t of meet) {
      if (kind[t] !== 1 && kind[t] !== ask) continue;
      let found = false;
      tree.query(box[6 * t]!, box[6 * t + 1]!, box[6 * t + 2]!, box[6 * t + 3]!, box[6 * t + 4]!, box[6 * t + 5]!, (i) => {
        const u = meet[i]!;
        if (found || u === t || (kind[u] === kind[t] && (kind[t] !== 1 || u < t)) || (kind[t] !== 1 && kind[u] === 1)) return;
        found = crossingDepth(positions, x, t, u) > 1e-4 && !(crossingDepth(rest, x, t, u) > 1e-4);
      });
      if (found) return true;
    }
    return this.swallows(positions);
  }
  /** Of each piece, when there are several, a few points of its skin, the largest pieces first; how deep they lie in the others as the figure was; and the piece of each point. */
  private apart: { of: Int32Array; places: number[][]; deep: Int32Array } | null = null;
  /** Whether a whole piece lies in another one now and did not before: then the two skins do not cross any more. */
  private swallows(now: Float32Array): boolean {
    const { positions: was, indices: x } = this.mesh;
    if (!this.apart) {
      const pieces = piecesOf(this.near).sort((a, b) => b.length - a.length), of = new Int32Array(was.length / 3).fill(-1);
      pieces.forEach((list, i) => { for (const t of list) for (let k = 0; k < 3; k++) of[x[3 * t + k]!] = i; });
      const places = pieces.length < 2 ? [] : pieces.slice(0, 32).map((list) => Array.from({ length: 4 }, (_, i) => x[3 * list[Math.floor((i * list.length) / 4)]!]!));
      this.apart = { of, places, deep: places.length ? depths(was, x, of, places.flat()) : new Int32Array(0) };
    }
    const { of, places, deep } = this.apart;
    if (!places.length) return false;
    const is = depths(now, x, of, places.flat());
    return places.some((list, i) => list.every((_, k) => is[4 * i + k]! > deep[4 * i + k]!));
  }
  /** Whether it can go a little way (`tryDeg`) in the i-th direction without folding and without touching anything: about its own length and to two sides, each both ways. */
  private hasRoom(i: number): boolean {
    const a = ((i % 2 ? -1 : 1) * this.sizes.root.tryDeg * Math.PI) / 180, { turn, held } = this.allowed((i < 2 ? this.along : this.sideX).map((c) => c * a) as Vec3);
    return !held && !this.through(this.bent(turn, this.reach(turn, null)));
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

/** Directions evenly round a ball. */
const ways = (n: number): Vec3[] => Array.from({ length: n }, (_, i): Vec3 => { const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5)); return [r * Math.cos(a), r * Math.sin(a), z]; });
/** The shortest ways over the skin from one triangle, along its sides. */
class SkinWay {
  private readonly mm: Float64Array;
  private readonly from: Int32Array;
  furthest = 0;
  /** `shut`: points it may not go over. */
  constructor(private readonly mesh: TriMesh, triangle: number, shut?: ReadonlySet<number>) {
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
        if (e < mm[u]! && !shut?.has(u)) { mm[u] = e; from[u] = v; push(e, u); }
      }
    }
  }
  farOf(v: number): number { return this.mm[v]!; }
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
  const centre = mid.map((v) => v / area) as Vec3;
  return { triangles: [...seen], centre, along, aroundMm: around, halfMm: Math.sqrt(Math.abs(area) / 2 / Math.PI), wideMm: Math.max(...cuts.map(([a]) => long(sub(a, centre)))) };
}
function cutOf(p: Float32Array, x: Uint32Array, t: number, side: (v: number) => number): [Vec3, Vec3] | null {
  const ends: Vec3[] = [];
  for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, s = side(a), r = side(b);
    if (s > 0 !== r > 0) { const f = s / (s - r); ends.push([0, 1, 2].map((d) => p[3 * a + d]! + f * (p[3 * b + d]! - p[3 * a + d]!)) as Vec3); }
  }
  return ends.length === 2 ? (ends as [Vec3, Vec3]) : null;
}

/** How thick the body is behind a ring, from its middle on. */
function behindMm({ positions: p, indices: x }: TriMesh, { centre, along }: Ring): number {
  let least = Infinity;
  const way = along.map((v) => -v) as Vec3;
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [p[3 * x[t + k]!]!, p[3 * x[t + k]! + 1]!, p[3 * x[t + k]! + 2]!]) as [Vec3, Vec3, Vec3], e = sub(b, a), f = sub(c, a), h = cross(way, f), d = dot(e, h);
    if (Math.abs(d) < 1e-12) continue;
    const s = sub(centre, a), u = dot(s, h) / d, q = cross(s, e), v = dot(way, q) / d, mm = dot(f, q) / d;
    if (u >= 0 && v >= 0 && u + v <= 1 && mm > 1e-3) least = Math.min(least, mm);
  }
  return least;
}
/** Whether a limb comes out from under something that must stay where it is, as a leg does from under a skirt: the body round its root is then mostly a flat face square to the limb. */
function comesOut({ positions: p, indices: x }: TriMesh, near: Int32Array, { triangles, centre, along, halfMm }: Ring, moves: Uint8Array, flat: number): boolean {
  const at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], round = 2 * halfMm, first = new Map<number, number>();
  for (const t of triangles) for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!; first.set(v, Math.abs(dot(sub(at(v), centre), along))); }
  const mm = alongSkin({ positions: p, indices: x }, near, triangles, first, round), seen = new Set(triangles), work = [...triangles];
  let all = 0, square = 0;
  while (work.length) {
    const t = work.pop()!;
    for (let k = 0; k < 3; k++) {
      const u = near[3 * t + k]!;
      if (u < 0 || seen.has(u) || moves[u]) continue;
      seen.add(u);
      const v = [x[3 * u]!, x[3 * u + 1]!, x[3 * u + 2]!] as const;
      if (v.some((q) => (mm.get(q) ?? Infinity) > round)) continue;
      work.push(u);
      const a = at(v[0]), n = cross(sub(at(v[1]), a), sub(at(v[2]), a));
      all += long(n);
      square += dot(n, along);
    }
  }
  return square > flat * all;
}

/** A triangle that a flat cut goes through, a little behind a ring; -1 when there is none. */
function behind({ positions: p, indices: x }: TriMesh, near: Int32Array, { triangles, along }: Ring, at: Vec3): number {
  const side = (v: number): number => (p[3 * v]! - at[0]) * along[0] + (p[3 * v + 1]! - at[1]) * along[1] + (p[3 * v + 2]! - at[2]) * along[2], seen = new Set(triangles), work = [...triangles];
  for (let i = 0; i < work.length; i++) {
    const t = work[i]!, s = [side(x[3 * t]!), side(x[3 * t + 1]!), side(x[3 * t + 2]!)], low = Math.min(...s), high = Math.max(...s);
    if (low <= 0 && high > 0) return t;
    if (high <= 0) continue;
    for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && !seen.has(u) && Math.min(side(x[3 * u]!), side(x[3 * u + 1]!), side(x[3 * u + 2]!)) < low + 1e-9) { seen.add(u); work.push(u); } }
  }
  return -1;
}

/** On which side of a ring the neighbor at side `k` of its triangle `t` is: the ring does not go through the side they share, so both its ends are there. */
const beyondSide = (p: Float32Array, x: Uint32Array, t: number, k: number, centre: Vec3, along: Vec3): boolean => { const v = 3 * x[3 * t + k]!; return (p[v]! - centre[0]) * along[0] + (p[v + 1]! - centre[1]) * along[1] + (p[v + 2]! - centre[2]) * along[2] > 0; };

/** Whether both sides of a ring hang together somewhere else, so that a cut there would part nothing. */
function inLoop({ positions: p, indices: x }: TriMesh, near: Int32Array, { triangles, centre, along }: Ring): boolean {
  const seen = new Uint8Array(x.length / 3), work: [number[], number[]] = [[], []];
  for (const t of triangles) seen[t] = 3;
  for (const t of triangles) for (let k = 0; k < 3; k++) {
    const u = near[3 * t + k]!;
    if (u < 0 || seen[u]) continue;
    const side = beyondSide(p, x, t, k, centre, along) ? 0 : 1;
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

/**
 * The narrowest ring through or near a place that the way from the end to the rest goes through, and whether that is the root of the limb. A click
 * on the body, above a shoulder or a hip, means the root of what was clicked second.
 */
function bestRing(mesh: TriMesh, near: Int32Array, start: PosePlace, end: PosePlace, path: readonly number[], { widens, soft: { usual: mid }, loop, root }: PoseSizes): { ring: Ring; root: Ring | null; onBody: boolean } | null {
  const { positions: p, indices: x } = mesh, on = new Set(path), pointAt = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const passes = (r: Ring, at: Vec3): boolean => {
    // Which sides of the triangles of the ring the way goes along: in the end it must have gone from the side that stays to the one of the end.
    const sides = new Set<number>(), n = p.length / 3;
    for (const t of r.triangles) for (let k = 0; k < 3; k++) { const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!; if (on.has(a) && on.has(b)) sides.add(Math.min(a, b) * n + Math.max(a, b)); }
    let over = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!, b = path[i]!;
      if (sides.has(Math.min(a, b) * n + Math.max(a, b))) over += (dot(sub(pointAt(b), at), r.along) > 0 ? 1 : 0) - (dot(sub(pointAt(a), at), r.along) > 0 ? 1 : 0);
    }
    return over > 0;
  };
  /** A triangle beside each side of the mesh that the way goes along, by its first point. */
  const beside = new Map<number, number>(), nextOf = new Map(path.slice(1).map((v, i) => [path[i]!, v]));
  for (let i = 0; i < x.length; i++) { const v = x[i]!, t = Math.floor(i / 3), n = nextOf.get(v); if (n !== undefined && (x[3 * t] === n || x[3 * t + 1] === n || x[3 * t + 2] === n)) beside.set(v, t); }
  const to = unit(sub(end.at, start.at)), all = ways(200), dirs = all.filter((d) => dot(d, to) > -0.2);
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
  /** The limb from its end on, up to where it gets much wider: the last place before that. `limb`: it was about as wide for a while; a cap cut off a head gets wider all the time. */
  const atRoot = (): { at: PosePlace; limb: boolean } | null => {
    const most = 1.6 * long(sub(end.at, start.at)), steps = 18, places: number[] = [];
    const way_: number[] = [];
    let gone = 0;
    for (let i = path.length - 2; i >= 0 && gone < most; i--) { gone += long(sub(pointAt(path[i]!), pointAt(path[i + 1]!))); way_[i] = gone; if (gone > (most * (0.25 + (0.75 * places.length) / steps))) places.push(i); }
    let last: { at: PosePlace; ring: Ring } | null = null, thin = Infinity, missed = 0;
    const rings: { mm: number; aroundMm: number }[] = [];
    for (const i of places) {
      const t = beside.get(path[i]!), at = pointAt(path[i]!).map((c, d) => (c + pointAt(path[i + 1]!)[d]!) / 2) as Vec3, way = unit(sub(pointAt(path[Math.min(path.length - 1, i + 6)]!), pointAt(path[Math.max(0, i - 6)]!)));
      if (t === undefined) continue;
      let least: Ring | null = null;
      for (const d of all) if (dot(d, way) > 0.6) { const r = ringAt(mesh, near, t, at, d, least ? (least as Ring).aroundMm : last ? Math.min(1.2 * last.ring.aroundMm, 1.8 * thin) : 1e9); if (r && passes(r, at)) least = r; }
      // One place alone can lie badly, such as in a crease.
      if (!least && (!last || ++missed < 3)) continue;
      if (!least) { const r = rings.at(-1)!, from = rings.find((q) => q.aroundMm > r.aroundMm / 1.25)!; return { at: last!.at, limb: r.mm - from.mm > root.steady * last!.ring.halfMm }; }
      missed = 0;
      last = { at: { triangle: t, at }, ring: least };
      thin = Math.min(thin, (least as Ring).aroundMm);
      rings.push({ mm: way_[i]!, aroundMm: (least as Ring).aroundMm });
    }
    return null;
  };
  for (const d of dirs) look(start, d);
  let at = start, onBody = false;
  const other = atRoot();
  if (other?.limb) {
    const was = best, had = score;
    best = null; score = Infinity;
    for (const d of all) look(other.at, d);
    if (best && (!was || (best as Ring).aroundMm < 0.85 * (was as Ring).aroundMm)) { at = other.at; onBody = true; } else { best = was; score = had; }
  }
  if (!best) return null;
  closer(at);
  // A much narrower ring round what was clicked that parts nothing: an arm whose hand is joined to the other hand. The ring found then goes across both.
  const found = best as Ring, least = loop.narrower * found.aroundMm;
  // Along the limb and not across it, with an outline that goes in and out: it takes some of the body as well.
  if (dot(found.along, to) < loop.across && found.aroundMm > loop.ragged * 2 * Math.PI * found.halfMm) return null;
  if (!onBody) for (const q of other ? [start, other.at] : [start]) for (const d of dirs) if (dot(d, to) > loop.along) {
    const r = ringAt(mesh, near, q.triangle, q.at, d, least);
    if (r && inLoop(mesh, near, r)) return null;
  }
  // Back along the limb in small steps, as far as it stays as narrow as here. Where it gets wide it leaves the body.
  const step = 0.125 * found.halfMm;
  let from = found, narrow = found, ends = false;
  for (let i = 1; i <= 24; i++) {
    const s = i * step, q = add(found.centre, found.along, -s), t = behind(mesh, near, narrow, q), r = t < 0 ? null : ringAt(mesh, near, t, q, found.along, widens * found.aroundMm);
    if (!r || long(sub(r.centre, q)) > 0.8 * found.halfMm || !passes(r, q)) { ends = true; break; }
    narrow = r;
    // The place that was clicked is the middle of the joint: a bend like a tube begins a little before it.
    if (s <= (mid * found.halfMm) / 2) from = r;
  }
  const isRoot = onBody || (ends && dot(sub(start.at, narrow.centre), found.along) < root.click * found.halfMm);
  return { ring: from, root: isRoot ? narrow : null, onBody };
}

/**
 * Where a limb that no ring parts from the rest has grown to something else. With a ring round it at the start shut, the way over the skin from its end
 * to the rest goes through that place: there the narrowest ring round the way, which was as wide as the limb until then, gets much wider.
 */
export function whatHolds(mesh: TriMesh, start: PosePlace, end: PosePlace, sizes: PoseSizes, near: Int32Array = neighboursOf(mesh.indices, mesh.positions.length / 3)): PoseHeld | null {
  const { positions: p, indices: x } = mesh, pointAt = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], to = unit(sub(end.at, start.at)), all = ways(200);
  const rings = all.filter((d) => dot(d, to) > 0.3).map((d) => ringAt(mesh, near, start.triangle, start.at, d, 1e9)).filter((q) => q !== null).sort((a, b) => a.aroundMm - b.aroundMm), ring = rings.find((q) => inLoop(mesh, near, q));
  if (!ring) return null;
  const closed = new Set<number>(), side = (v: number): number => dot(sub(pointAt(v), ring.centre), ring.along);
  for (const t of ring.triangles) for (let k = 0; k < 3; k++) closed.add(x[3 * t + k]!);
  const way = new SkinWay(mesh, end.triangle, closed);
  // The nearest point just behind the ring, on the side that stays.
  let back = -1;
  for (const t of ring.triangles) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0) for (let i = 0; i < 3; i++) { const v = x[3 * u + i]!; if (!closed.has(v) && side(v) < 0 && way.reached(v) && (back < 0 || way.farOf(v) < way.farOf(back))) back = v; } }
  if (back < 0) return null;
  // From the end to there.
  const path = way.path(back).reverse(), beside = new Map<number, number>(), on = new Set(path);
  for (let i = 0; i < x.length; i++) if (on.has(x[i]!) && !beside.has(x[i]!)) beside.set(x[i]!, Math.floor(i / 3));
  const step = ring.halfMm / 3, wide = sizes.widens * 1.25 * ring.aroundMm;
  /** The narrowest ring round the way there, at most so long. */
  const round = (i: number): Ring | null => {
    const v = path[i]!, a = path[Math.max(0, i - 6)]!, b = path[Math.min(path.length - 1, i + 6)]!, d = unit(sub(pointAt(b), pointAt(a)));
    let least: Ring | null = null;
    for (const q of all) if (dot(q, d) > 0.5) least = ringAt(mesh, near, beside.get(v)!, pointAt(v), q, least ? (least as Ring).aroundMm : wide) ?? least;
    return least;
  };
  let last = 0, gone = -Infinity, missed = 0;
  for (let i = 0; i < path.length && missed < 3; i++) {
    const mm = way.farOf(path[i]!);
    if (mm - gone < step) continue;
    gone = mm;
    if (round(i)) { last = i; missed = 0; } else missed++;
  }
  // Longer than a hand and still as narrow: another limb, such as the other arm, and the two are one where it was clicked. A ring as wide as the way between the clicks is not that of a limb: it goes round a whole head of hair with a curl on it.
  const limb = long(sub(end.at, ring.centre)) > 2 * ring.halfMm && (missed < 3 || way.farOf(path[last]!) > sizes.root.hand * ring.halfMm);
  const from = way.farOf(path[last]!) + 0.5 * ring.halfMm, other = path.slice(last).filter((v) => { const mm = way.farOf(v); return mm > from && mm < from + ring.halfMm; }).map((v) => beside.get(v)!);
  return { at: limb ? end.at : pointAt(path[last]!), halfMm: ring.halfMm, limb, other };
}

/**
 * The triangles of a limb that has grown to something. Its middle line goes through the rings round the way over the skin from the start to the end;
 * where no narrow ring is left it runs as deep below the skin as before. The limb is what lies round that line, and from there on along the skin
 * until a crease: the way over an edge that goes inwards counts for more.
 */
function ownSkin(mesh: TriMesh, near: Int32Array, ring: Ring, start: PosePlace, end: PosePlace, { widens, held }: PoseSizes): Uint8Array | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, pointAt = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], h = ring.halfMm, all = ways(120);
  const way = new SkinWay(mesh, end.triangle);
  if (!way.reached(x[3 * start.triangle]!)) return null;
  const path = way.path(x[3 * start.triangle]!), on = new Set(path), beside = new Map<number, number>();
  for (let i = 0; i < x.length; i++) if (on.has(x[i]!) && !beside.has(x[i]!)) beside.set(x[i]!, Math.floor(i / 3));
  const flat = (t: number): Vec3 => unit(cross(sub(pointAt(x[3 * t + 1]!), pointAt(x[3 * t]!)), sub(pointAt(x[3 * t + 2]!), pointAt(x[3 * t]!)))), mid = (t: number): Vec3 => [0, 1, 2].map((d) => (p[3 * x[3 * t]! + d]! + p[3 * x[3 * t + 1]! + d]! + p[3 * x[3 * t + 2]! + d]!) / 3) as Vec3;
  const line: Vec3[] = [ring.centre];
  let gone = way.farOf(path[0]!);
  for (let i = 0; i < path.length; i++) {
    const v = path[i]!;
    if (gone - way.farOf(v) < h / 2 && i < path.length - 1) continue;
    gone = way.farOf(v);
    const at = pointAt(v), t = beside.get(v)!, d = unit(sub(pointAt(path[Math.min(path.length - 1, i + 6)]!), pointAt(path[Math.max(0, i - 6)]!)));
    let least: Ring | null = null;
    for (const q of all) if (dot(q, d) > 0.6) least = ringAt(mesh, near, t, at, q, least ? (least as Ring).aroundMm : widens * ring.aroundMm) ?? least;
    line.push(least ? (least as Ring).centre : add(at, flat(t), -h));
  }
  /** How far a place is from the line. */
  const off = (q: Vec3): number => { let best = Infinity; for (let i = 1; i < line.length; i++) { const a = line[i - 1]!, e = sub(line[i]!, a), k = Math.max(0, Math.min(1, dot(sub(q, a), e) / (dot(e, e) || 1))); best = Math.min(best, long(sub(q, add(a, e, k)))); } return best; };
  const root = new Set(ring.triangles), cost = new Float64Array(n).fill(Infinity), moves = new Uint8Array(n), work: number[][] = [], step = h / 20, most = Math.ceil((held.beyond * h) / step);
  const push = (t: number, c: number): void => { if (c >= cost[t]!) return; cost[t] = c; (work[Math.floor(c / step)] ??= []).push(t); };
  for (const v of path) { const t = beside.get(v)!; if (!root.has(t) && dot(sub(mid(t), ring.centre), ring.along) > 0) push(t, 0); }
  for (let i = 0; i <= most; i++) for (const t of work[i] ?? []) {
    if (moves[t]) continue;
    moves[t] = 1;
    const a = mid(t), n1 = flat(t);
    for (let k = 0; k < 3; k++) {
      const u = near[3 * t + k]!;
      if (u < 0 || moves[u] || root.has(u)) continue;
      const b = mid(u), e = sub(b, a), l = long(e), turn = Math.acos(Math.max(-1, Math.min(1, dot(n1, flat(u))))), inwards = dot(e, n1) > 0 ? turn : 0;
      // Round the line it is the limb, whatever the way; beyond it each mm counts, and a crease for much more.
      push(u, cost[t]! + (off(b) < held.round * h ? 0 : l) + held.crease * h * Math.max(0, inwards - held.even));
    }
  }
  for (const t of ring.triangles) moves[t] = 1;
  return moves;
}

/** The pieces of a mesh that hang together, each as its triangles. */
function piecesOf(near: Int32Array): number[][] {
  const seen = new Uint8Array(near.length / 3), out: number[][] = [];
  for (let t = 0; t < seen.length; t++) {
    if (seen[t]) continue;
    const piece = [t];
    seen[t] = 1;
    for (let i = 0; i < piece.length; i++) for (let k = 0; k < 3; k++) { const u = near[3 * piece[i]! + k]!; if (u >= 0 && !seen[u]) { seen[u] = 1; piece.push(u); } }
    out.push(piece);
  }
  return out;
}
/**
 * Pieces of their own, such as eyes or buttons: they go with the skin they lie on. Only what lies on the figure, or on such a piece, closer than `reach`
 * is part of it; anything else, such as a second figure in the same file, stays where it is.
 */
function looseAlong(mesh: TriMesh, near: Int32Array, moves: Uint8Array, way: SkinWay, reach: number): void {
  const { positions: p, indices: x } = mesh, loose = piecesOf(near).filter(([t]) => !way.reached(x[3 * t!]!));
  if (!loose.length) return;
  const treeOf = (list: readonly number[]): TriTree => new TriTree(p, Uint32Array.from(list.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!]))), goes: number[] = [], stays: number[] = [];
  for (let t = 0; t < moves.length; t++) if (way.reached(x[3 * t]!)) (moves[t] ? goes : stays).push(t);
  const part = (list: readonly number[]) => {
    const points = [...new Set(list.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!]))], box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const v of points) for (let d = 0; d < 3; d++) { box[d] = Math.min(box[d]!, p[3 * v + d]!); box[d + 3] = Math.max(box[d + 3]!, p[3 * v + d]!); }
    let tree: TriTree | null = null;
    return { list, points, box, tree: () => (tree ??= treeOf(list)) };
  };
  type Part = ReturnType<typeof part>;
  /** Whether a corner of one is near the skin of the other; both ways round, as a small one may lie in the middle of a large triangle. */
  const near1 = (a: Part, b: Part): boolean => a.points.some((v) => [0, 1, 2].every((d) => p[3 * v + d]! > b.box[d]! - reach && p[3 * v + d]! < b.box[d + 3]! + reach) && b.tree().nearest(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!, reach) !== Infinity);
  const main = [goes, stays].filter((l) => l.length).map(part), [go, stay] = [goes, stays].map((l) => (l.length ? treeOf(l) : null)), on = [...main];
  let left = loose.map(part);
  for (let i = 0; i < on.length && left.length; i++) {
    const lies = left.filter((q) => near1(q, on[i]!) || near1(on[i]!, q));
    on.push(...lies);
    left = left.filter((q) => !lies.includes(q));
  }
  for (const { list } of on.slice(main.length)) {
    let votes = 0, asked = 0;
    for (let i = 0; i < list.length; i += Math.max(1, Math.floor(list.length / 40))) { const v = 3 * x[3 * list[i]!]!, far = (t: TriTree | null | undefined): number => t?.nearest(p[v]!, p[v + 1]!, p[v + 2]!) ?? Infinity; asked++; if (far(go) < far(stay)) votes++; }
    if (2 * votes > asked) for (const t of list) moves[t] = 1;
  }
}
/** How often each place lies inside of the skin that is not of its own piece. */
function depths(p: Float32Array, x: Uint32Array, of: Int32Array, places: readonly number[]): Int32Array {
  const out = new Int32Array(places.length), own = places.map((v) => of[v]!), qx = Float64Array.from(places, (v) => p[3 * v]! + 1.37e-5), qy = Float64Array.from(places, (v) => p[3 * v + 1]! + 2.11e-5);
  for (let t = 0; t < x.length; t += 3) {
    const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!, ax = p[a]!, ay = p[a + 1]!, bx = p[b]!, by = p[b + 1]!, cx = p[c]!, cy = p[c + 1]!, x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    for (let i = 0; i < places.length; i++) {
      const px = qx[i]!, py = qy[i]!;
      if (px < x0 || px > x1 || py < y0 || py > y1 || own[i] === of[x[t]!]) continue;
      // Straight up from there: out through a skin that looks up, into one that looks down.
      const u = (bx - px) * (cy - py) - (by - py) * (cx - px), v = (cx - px) * (ay - py) - (cy - py) * (ax - px), w = (ax - px) * (by - py) - (ay - py) * (bx - px), all = u + v + w;
      if (!all || !((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0))) continue;
      if ((u * p[a + 2]! + v * p[b + 2]! + w * p[c + 2]!) / all > p[3 * places[i]! + 2]!) out[i]! += Math.sign(all);
    }
  }
  return out;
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
