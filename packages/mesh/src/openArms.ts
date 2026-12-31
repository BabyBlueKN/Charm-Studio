/** Turns the two arms of parted hands away from each other, as little as it takes for the hands to be free of each other. */
import { Pose, turned, type PoseSizes } from './bendPose';
import { rings, type Wrist } from './handSkin';
import { neighboursOf } from './regions';
import { alongSkin } from './rootJoint';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';
import { at, cross, dot, length, middle, plus, scale, sub } from './vectors';

export interface OpenSizes {
  /** Air between the two hands, in widths of the wrist. */
  air: number;
  /** They are turned in steps of so many degrees, and at most so far each. */
  stepDeg: number;
  mostDeg: number;
  /** The arm ends where it gets so much wider than its wrist. */
  widens: number;
}
/** An arm that can be turned: where each point of the part is then, and where a place on the hand is. */
interface Turning { points: (turn: Vec3) => Float32Array; place: (v: Vec3, turn: Vec3) => Vec3; pivot: Vec3; held: (turn: Vec3) => boolean; /** Whether the part would go through itself. */ through: (points: Float32Array) => boolean; /** The same arm, turned about a place further down. */ lower: (() => Turning) | null }

export function openArms(rest: TriMesh, from: Wrist, to: Wrist, hand: TriMesh, mirror: (v: Vec3) => Vec3, sizes: OpenSizes, pose: PoseSizes, tick: () => void = () => undefined): { positions: Float32Array; from: (v: Vec3) => Vec3; to: (v: Vec3) => Vec3; deg: number } {
  const near = neighboursOf(rest.indices, rest.positions.length / 3), was = rest.positions, copy = Float32Array.from(Array.from({ length: hand.positions.length / 3 }, (_, i) => mirror(at(hand.positions, i))).flat()), across = sub(to.centre, from.centre);
  let good = armOf(rest, near, from, to, sizes, pose), other = armOf(rest, near, to, from, sizes, pose);
  tick();
  /** The turn that takes the hand away from the other one, straight to the side. */
  const axis = (arm: Turning, w: Wrist, away: Vec3): Vec3 => { const reach = sub(w.centre, arm.pivot), a = cross(reach, away), l = length(a); return l > 1e-9 ? scale(a, 1 / l) : [0, 0, 1]; };
  let one = axis(good, from, scale(across, -1)), two = axis(other, to, across);
  const lowerGood = (): boolean => { if (!good.lower) return false; good = good.lower(); one = axis(good, from, scale(across, -1)); return true; }, lowerOther = (): boolean => { if (!other.lower) return false; other = other.lower(); two = axis(other, to, across); return true; };
  for (let deg = sizes.stepDeg; deg <= sizes.mostDeg; deg += sizes.stepDeg) {
    const a = scale(one, (deg * Math.PI) / 180), b = scale(two, (deg * Math.PI) / 180);
    if (good.held(a) && lowerGood() || other.held(b) && lowerOther()) { deg = 0; continue; }
    if (good.held(a) || other.held(b)) break;
    // Each arm moves its own points; the other one leaves them where they are.
    const first = good.points(a), second = other.points(b), positions = Float32Array.from(was, (v, i) => first[i]! + second[i]! - v);
    tick();
    const tree = new TriTree(positions, rest.indices), stub = other.place(to.centre, b), up = sub(other.place(plus(to.centre, to.up), b), stub);
    let free = true;
    for (let i = 0; i < copy.length && free; i += 3) { const v = other.place([copy[i]!, copy[i + 1]!, copy[i + 2]!], b); free = dot(sub(v, stub), up) > -0.4 * to.wide || tree.nearest(v[0], v[1], v[2], sizes.air * to.wide) === Infinity; }
    if (!free) continue;
    if (good.through(first) && lowerGood() || other.through(second) && lowerOther()) { deg = 0; continue; }
    return { positions, from: (v) => good.place(v, a), to: (v) => other.place(v, b), deg };
  }
  throw new MeshError('held', 'The arms cannot be turned far enough apart here. Turn them apart with Pose first, as far as the hands let them.');
}

function armOf(rest: TriMesh, near: Int32Array, w: Wrist, other: Wrist, sizes: OpenSizes, pose: PoseSizes): Turning {
  const { positions: p, indices: x } = rest, tree = new TriTree(p, x), on = (v: Vec3): number => tree.nearestTriangle(...v), above = on(plus(plus(w.centre, w.up, 0.8 * w.wide), sideOf(w.up), 0.5 * w.wide)), piece = new Set([above]);
  for (const t of piece) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0) piece.add(u); }
  if (!piece.has(on(plus(plus(other.centre, other.up, 0.8 * other.wide), sideOf(other.up), 0.5 * other.wide)))) {
    // It is a piece of its own, such as a glove: it turns whole, about its far end.
    const mine = new Uint8Array(p.length / 3);
    for (const t of piece) for (const v of at(x, t)) mine[v] = 1;
    let far = 0, sum: Vec3 = [0, 0, 0], count = 0;
    const high = (v: number): number => dot(sub(at(p, v), w.centre), w.up);
    mine.forEach((yes, v) => { if (yes) far = Math.max(far, high(v)); });
    mine.forEach((yes, v) => { if (yes && high(v) > far - 0.5 * w.wide) { sum = plus(sum, at(p, v)); count++; } });
    const pivot = scale(sum, 1 / count), place = (v: Vec3, turn: Vec3): Vec3 => plus(pivot, turned(turn, sub(v, pivot)));
    return { pivot, place, held: () => false, through: () => false, lower: null, points: (turn) => { const out = Float32Array.from(p); mine.forEach((yes, v) => { if (yes) out.set(place(at(p, v), turn), 3 * v); }); return out; } };
  }
  // Up the arm, ring by ring, to where it gets wide: there it turns.
  const first = new Map(at(x, above).map((v) => [v, 0])), mm = alongSkin(rest, near, [above], first, 60 * w.wide), far = (v: number): number => mm.get(v) ?? Infinity, step = 0.3 * w.wide;
  const reached = [...piece].filter((t) => at(x, t).every((v) => far(v) < Infinity));
  let last = plus(w.centre, w.up, 0.8 * w.wide);
  const starts = [above];
  for (let level = 2.5 * w.wide; level < 60 * w.wide; level += step) {
    const ring = rings(rest, near, far, level, reached.filter((t) => { const d = at(x, t).map(far); return Math.min(...d) <= level && Math.max(...d) >= level; })).filter((r) => dot(sub(r.centre, last), w.up) > -step && length(sub(r.centre, last)) < 2.5 * w.wide).sort((a, b) => length(sub(a.centre, last)) - length(sub(b.centre, last)))[0];
    if (!ring || ring.wide > sizes.widens * w.wide) break;
    last = ring.centre;
    starts.push(ring.triangles[0]!);
  }
  const place = (t: number): { triangle: number; at: Vec3 } => ({ triangle: t, at: middle(...(at(x, t).map((v) => at(p, v)) as [Vec3, Vec3, Vec3])) });
  const from_ = (i: number): Turning => {
    const found = Pose.between(rest, place(starts[i]!), place(on(w.centre)), pose, near), half = Math.floor(i / 2), lower = half > 2 ? (): Turning => from_(half) : null;
    if ('why' in found) { if (lower) return lower(); throw new MeshError('held', 'The arm has grown to something else, so it cannot be turned aside. Free it first with Small gaps.'); }
    const joint = found.pose, soft = (turn: Vec3): number => joint.reach(turn, null);
    return { pivot: joint.centre, lower, place: (v, turn) => joint.placed(v, turn, soft(turn)), held: (turn) => joint.allowed(turn).held, through: (points) => joint.through(points), points: (turn) => joint.bent(turn, soft(turn)) };
  };
  return from_(starts.length - 1);
}
const sideOf = (up: Vec3): Vec3 => { const s = Math.abs(up[0]) < 0.8 ? cross(up, [1, 0, 0]) : cross(up, [0, 1, 0]); return scale(s, 1 / length(s)); };
