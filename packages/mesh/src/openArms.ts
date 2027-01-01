/** Turns the two arms of parted hands away from each other, as little as it takes for the hands to be free of each other. */
import { Pose, turned, type PoseSizes } from './bendPose';
import { rings, type Wrist } from './handSkin';
import { neighboursOf } from './regions';
import { alongSkin } from './rootJoint';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';
import { at, cross, dot, length, middle, normal, plus, scale, sub } from './vectors';

export interface OpenSizes {
  /** Air between the two hands, in widths of the wrist. */
  air: number;
  /** They are turned in steps of so many degrees, and at most so far each. */
  stepDeg: number;
  mostDeg: number;
  /** The arm ends where it gets so much wider than its wrist. */
  widens: number;
  /** The arms may also go forward or back, by one of these angles. */
  tiltsDeg: readonly number[];
  /** So near to where it turns, in widths of the wrist, an arm may reach into what it hangs on. */
  root: number;
  /** What counts against a turn, as if it were turned so many degrees more: `hides` for each width of the wrist by which one hand lies before the other as seen from the front, `touch` when an arm or a hand reaches into something else at all, and `inside` for each hundredth of them that lies in it. Each degree of `tilt` makes the turn itself count for this share more. */
  costs: { tilt: number; hides: number; touch: number; inside: number };
}
/** An arm that can be turned: where each point of the part is then, and where a place on the hand is. */
interface Turning {
  points: (turn: Vec3) => Float32Array;
  place: (v: Vec3, turn: Vec3) => Vec3;
  pivot: Vec3;
  held: (turn: Vec3) => boolean;
  /** Whether the part would go through itself. */
  through: (points: Float32Array) => boolean;
  /** The same arm, turned about a place further down. */
  lower: (() => Turning) | null;
  /** Its triangles, with the hand. */
  own: ReadonlySet<number>;
  /** Points on it that go along whole. */
  spots: Vec3[];
  /** It is a piece of its own, and turns whole where it lay against something. */
  loose: boolean;
}
export interface Opened { positions: Float32Array; from: (v: Vec3) => Vec3; to: (v: Vec3) => Vec3; deg: number; tilt: number; /** How far one hand lies before the other as seen from the front, in widths of the wrist. */ hides: number; /** There was no room: an arm or a hand reaches into something now. */ touches: boolean; /** One that is a piece of its own was turned, so its far end does not fit where it lay any more. */ seam: boolean }
/** So many points of an arm or a hand are looked at. */
const SPOTS = 1200;
const thinned = (all: Vec3[]): Vec3[] => { const step = Math.max(1, Math.ceil(all.length / SPOTS)); return all.filter((_, i) => i % step === 0); };

/** `others`: the parts beside it, in the same coordinates. */
export function openArms(rest: TriMesh, from: Wrist, to: Wrist, hand: TriMesh, mirror: (v: Vec3) => Vec3, sizes: OpenSizes, pose: PoseSizes, others: readonly TriMesh[] = [], tick: () => void = () => undefined, /** The way up in the room, for pieces that stand on the plate. */ above: Vec3 = [0, 0, 1]): Opened {
  const { positions: was, indices: x } = rest, near = neighboursOf(x, was.length / 3), across = sub(to.centre, from.centre), side = scale(across, 1 / length(across)), lift = cross(side, plus(from.up, to.up)), front = scale(lift, 1 / (length(lift) || 1));
  const copy = thinned(Array.from({ length: hand.positions.length / 3 }, (_, i) => mirror(at(hand.positions, i))).filter((v) => dot(sub(v, to.centre), to.up) < -0.4 * to.wide));
  const axis = (arm: Turning, w: Wrist, away: Vec3): Vec3 => { const a = cross(sub(w.centre, arm.pivot), away), l = length(a); return l > 1e-9 ? scale(a, 1 / l) : [0, 0, 1]; };
  /** The turn that costs least of all that leave air between the hands. */
  const attempt = (good: Turning, other: Turning): Opened | null => {
    const body = wall([{ positions: was, indices: x.filter((_, i) => { const t = Math.floor(i / 3); return !good.own.has(t) && !other.own.has(t); }) }]), beside = wall(others), kept = new TriTree(was, x.filter((_, i) => good.own.has(Math.floor(i / 3)))), rim = 0.03 * to.wide;
    // An arm bends softly where it hangs on the body, and `through` looks at its real skin there; so it is looked up in the other parts only, and the new hand in all.
    const into = (v: Vec3): boolean => beside(v, 3 * to.wide, rim), inAny = (v: Vec3): boolean => into(v) || body(v, 3 * to.wide, rim), spots = [good, other].map((arm) => arm.spots.filter((v) => !into(v))) as [Vec3[], Vec3[]], all = spots[0].length + spots[1].length + copy.length;
    const own = new Set<number>();
    for (const t of good.own) for (const v of at(x, t)) if (dot(sub(at(was, v), from.centre), from.up) < 0) own.add(v);
    const mine = thinned([...own].map((v) => at(was, v)));
    const turns = Array.from({ length: Math.floor(sizes.mostDeg / sizes.stepDeg) }, (_, i) => (i + 1) * sizes.stepDeg).flatMap((deg) => sizes.tiltsDeg.flatMap((tilt) => {
      const [c, s] = [Math.cos, Math.sin].map((f) => f((tilt * Math.PI) / 180)) as [number, number], [a, b] = ([[good, from, -1], [other, to, 1]] as const).map(([arm, w, way]) => scale(axis(arm, w, plus(scale(side, way * c), front, s)), (deg * Math.PI) / 180)) as [Vec3, Vec3];
      if (good.held(a) || other.held(b)) return [];
      const [ga, back] = rigid((v) => good.place(v, a)), [ob] = rigid((v) => other.place(v, b));
      if (copy.some((v) => { const q = back(ob(v)); return kept.nearest(q[0], q[1], q[2], sizes.air * to.wide) !== Infinity; })) return [];
      const hides = Math.max(0, Math.max(...mine.map((v) => dot(ga(v), side))) - Math.min(...copy.map((v) => dot(ob(v), side)))) / to.wide;
      return [{ deg, tilt, a, b, ga, ob, hides, cost: deg * (1 + Math.abs(tilt) * sizes.costs.tilt) + hides * sizes.costs.hides, inside: null as number | null }];
    }));
    // What lies in something else takes longest to find, so that is looked at only for the turn that is cheapest so far.
    for (let tries = 0; turns.length && tries < 4;) {
      const best = turns.reduce((u, v) => (v.cost < u.cost ? v : u)), { deg, tilt, a, b, ga, ob, hides } = best;
      if (best.inside === null) {
        let in_ = 0;
        // Near the place where it turns an arm always moves against what it hangs on.
        for (const [list, go, is, root] of [[spots[0], ga, into, good.pivot], [spots[1], ob, into, other.pivot], [copy, ob, inAny, other.pivot]] as const) for (const v of list) if (length(sub(v, root)) > sizes.root * to.wide && is(go(v))) in_++;
        best.inside = in_ / all > 0.004 ? in_ / all : 0;
        if (best.inside) best.cost += sizes.costs.touch + 100 * best.inside * sizes.costs.inside;
        continue;
      }
      tick();
      const first = good.points(a), second = other.points(b);
      // Each arm moves its own points; the other one leaves them where they are.
      if (!good.through(first) && !other.through(second)) return { positions: Float32Array.from(was, (v, i) => first[i]! + second[i]! - v), from: ga, to: ob, deg, tilt, hides, touches: best.inside > 0, seam: good.loose || other.loose };
      turns.splice(turns.indexOf(best), 1);
      tries++;
    }
    return null;
  };
  const arms = [armOf(rest, near, from, to, sizes, pose, above), armOf(rest, near, to, from, sizes, pose, above)] as const;
  tick();
  let found: Opened | null = null;
  for (let [good, other] = arms as readonly [Turning, Turning]; ;) {
    const now = attempt(good, other);
    if (now && !now.touches) return now;
    found ??= now;
    if (!good.lower && !other.lower) break;
    [good, other] = [good.lower?.() ?? good, other.lower?.() ?? other];
  }
  if (found) return found;
  throw new MeshError('held', 'There is no room to turn the arms apart here, so nothing was changed.');
}
/** Tells whether a place lies inside of any of these by more than `rim`. They need not be closed: it goes by the side of the nearest skin, no further than `within`. */
function wall(all: readonly TriMesh[]): (v: Vec3, within: number, rim: number) => boolean {
  const trees = all.filter((m) => m.indices.length).map((m) => ({ m, tree: new TriTree(m.positions, m.indices) }));
  return (v, within, rim) => trees.some(({ m, tree }) => {
    const [mm, t] = tree.near(v[0], v[1], v[2], within);
    if (t < 0 || mm < rim) return false;
    const [a, b, c] = at(m.indices, t).map((q) => at(m.positions, q)) as [Vec3, Vec3, Vec3], n = normal(a, b, c);
    return dot(sub(v, a), n) < -0.5 * mm * length(n);
  });
}
/** A turn with a move, worked out once, and the way back. */
function rigid(place: (v: Vec3) => Vec3): [(v: Vec3) => Vec3, (v: Vec3) => Vec3] {
  const o = place([0, 0, 0]), [i, j, k] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((e) => sub(place(e), o)) as [Vec3, Vec3, Vec3];
  return [(v) => plus(plus(plus(o, i, v[0]), j, v[1]), k, v[2]), (v) => { const d = sub(v, o); return [dot(d, i), dot(d, j), dot(d, k)]; }];
}

function armOf(rest: TriMesh, near: Int32Array, w: Wrist, other: Wrist, sizes: OpenSizes, pose: PoseSizes, sky: Vec3): Turning {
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
    return { pivot, place, held: () => false, through: () => false, lower: null, loose: true, own: piece, spots: thinned([...mine.keys()].filter((v) => mine[v]).map((v) => at(p, v))), points: (turn) => { const out = Float32Array.from(p); mine.forEach((yes, v) => { if (yes) out.set(place(at(p, v), turn), 3 * v); }); return out; } };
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
    let below: Turning | null = null;
    const found = Pose.between(rest, place(starts[i]!), place(on(w.centre)), pose, near, sky), half = Math.floor(i / 2), lower = half > 2 ? (): Turning => (below ??= from_(half)) : null;
    if ('why' in found) { if (lower) return lower(); throw new MeshError('held', 'The arm has grown to something else, so it cannot be turned aside. Free it first with Small gaps.'); }
    // Down from there it is the arm; the hand hangs on it.
    const joint = found.pose, end = (2.5 + 0.3 * (i - 1)) * w.wide, own = new Set([above]), down = (t: number): boolean => { const v = at(x, t); return v.every((q) => far(q) < end) || dot(sub(at(p, v[0]), w.centre), w.up) < 0; };
    for (const t of own) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && down(u)) own.add(u); }
    const points = new Set<number>();
    for (const t of own) for (const v of at(x, t)) if (far(v) < 0.6 * end) points.add(v);
    const soft = (turn: Vec3): number => joint.reach(turn, null);
    return { pivot: joint.centre, lower, loose: false, own, spots: thinned([...points].map((v) => at(p, v))), place: (v, turn) => joint.placed(v, turn, soft(turn)), held: (turn) => joint.allowed(turn).held, through: (points) => joint.through(points), points: (turn) => joint.bent(turn, soft(turn)) };
  };
  return from_(starts.length - 1);
}
const sideOf = (up: Vec3): Vec3 => { const s = Math.abs(up[0]) < 0.8 ? cross(up, [1, 0, 0]) : cross(up, [0, 1, 0]); return scale(s, 1 / length(s)); };
