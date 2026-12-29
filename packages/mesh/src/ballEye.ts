/**
 * The eye of a figure as a ball that is pressed in from the front, and the rounded edge of an eye socket (owner, 2026-12-26: "I like the
 * idea of having kinda round curve around the eye sockets, to give the eyes more depth"; "The eyes basically just pop into the sockets
 * and can rotate"). Found from the finished parts alone, as pegs and magnets are, so it can be chosen and taken back at any time.
 *
 * The ball: the hole that the eye was cut out with is filled up again, and a round socket is made in its place. From the front to the back
 * it has the rounded edge, a well a little wider than the ball, a lip a little narrower than the ball, and the room the ball sits in. The
 * lip is a thin ring that stands free: behind it is room to give, and the edge of the well hides that room. So nothing but the ball
 * and the round edge is seen. The picture of the eye is laid on the ball along the way it faces: seen from the front it is as it was. A fixed ball
 * goes straight back and has one flat side, so that it goes in one way only and cannot turn. One that can be turned is round as far as it is
 * ever seen, with a flat back to print on.
 *
 * The flat eye with a rounded edge: only the edge of the hole is rounded. The eye keeps its shape, and gets as much more wall below
 * its edge as the round takes away beside it, so that no gap is seen from the front. Lashes keep standing on it.
 *
 * NOT TESTED in print: how firmly a ball holds has to be found with `eyeTestPiece`.
 */
import type { Manifold } from 'manifold-3d';
import { numberSolids } from './ballJoint';
import { checkMesh } from './check';
import { concat, prepare, type Local, type Own } from './cut';
import { withSolids, type Engine } from './engine';
import { outlineOf } from './inlay';
import { connect, volume } from './topology';
import { TriTree } from './tree';
import { likeOf, madeLike, MeshError, painted, type TriMesh, type Vec3 } from './types';

export interface EyeSizes {
  /** How round the edge of the socket is. */
  rimMm: number;
  /** Balls, across. */
  ballsMm: readonly [number, number];
  /** An eye is round enough when it fills this share of the circle round it. */
  roundShare: number;
  /** How much narrower than the ball the lip is, on each side, for each tightness: a share of the ball's radius. */
  gripShares: readonly number[];
  /** Room round the ball behind the lip, room round it in the well, round the straight back of a fixed one, and under that. */
  roomMm: number;
  wellMm: number;
  postMm: number;
  endMm: number;
  /** The lip: how thick, the room behind it, how far its narrowest place goes straight, and the slant that leads the ball in. */
  lipMm: number;
  freeMm: number;
  landMm: number;
  /** At most, and times the radius of the ball. */
  leadMm: number;
  leadShare: number;
  /** How far the lip goes back, times the radius of the ball. */
  lipDeep: number;
  /** Material that stays beside the socket, and behind it. */
  wallMm: number;
  behindMm: number;
  /** What covers the room behind the lip from the front, also where the edge of the socket is rounded. */
  coverMm: number;
  /** At most this share of what a ball can stand out of its lip stands out of the face; more only where the eye did so before. */
  outShare: number;
  /** The front of a small ball may lie this far behind the skin round it. */
  sunkMm: number;
  /** A fixed ball goes back at least so far behind its middle: times its radius, and mm. Its flat side lies this far out, times the radius of its back. */
  backShare: number;
  backMm: number;
  flatShare: number;
  /** A ball that can be turned stays round until so many degrees from its front: below that it is cut flat, and nothing hangs over. */
  roundDeg: number;
  /** What is narrower than twice this is a lash, and the edge is not rounded round it. */
  lashMm: number;
  /** The rounded edge of a flat eye: the eye touches its hole so much further down. */
  touchMm: number;
  /** So much further in it could go before it touches there. */
  easyMm: number;
  /** The outermost of the picture is taken from this far inside the edge of the eye, where no speck of the face is left on it. */
  insetMm: number;
  /** The mesh of a ball is about this fine. */
  fineMm: number;
}
/** 'flat': as it was cut, with a rounded edge. 'fixed' and 'turn': a ball. `tight`: which of `gripShares`; missing: the middle one. */
export interface EyeAsk { eye: 'flat' | 'fixed' | 'turn'; tight?: number }
/**
 * Why the eye stays as it was cut: the parts do not meet as an eye and its socket do; it is not round; too small or too large for a ball; the head is too
 * thin behind or beside it; the face bends away too much; two sockets would meet; something is in front of it; it is all lashes; or a part of it was locked as it was cut.
 */
export type NoEye = 'locked' | 'apart' | 'not-round' | 'size' | 'thin-behind' | 'thin-beside' | 'bent' | 'two-meet' | 'in-the-way' | 'narrow';
/** A round piece of space, `fromMm` to `toMm` along its way from `at`. */
export interface Round { at: Vec3; way: Vec3; radiusMm: number; fromMm: number; toMm: number }
/** What a locked part keeps of a ball: where the two meet as they were cut, by which it is known again, and the space round it that a cut has to leave alone. */
export interface KeptBall { at: Vec3; round: Round[]; /** Of a ball joint: made again just like this. */ ball?: { ballMm: number; turnDeg: number; way: Vec3 } }
export interface EyeJoint {
  parts: [number, number];
  /** Which of them is the eye. */
  eye: number;
  asked: EyeAsk['eye'];
  made: boolean;
  why: NoEye | null;
  /** In plain words: why it stays flat, or what to know about it. */
  text: string;
  /** The middle of the ball, or of the eye, and the way out. */
  at: Vec3;
  way: Vec3;
  ballMm?: number;
  /** For a lock, when it is made. */
  keep?: KeptBall;
  /** How much narrower than the ball its lip is, on each side, and how much that stretches the lip (a share). */
  gripMm?: number;
  stretch?: number;
  /** How far the ball stands out of the edge round it, and how far it can be turned to every side before its flat back shows. */
  outMm?: number;
  turnDeg?: number;
}

type Flat2 = [number, number];
interface Frame { at: Vec3; u: Vec3; v: Vec3; w: Vec3 }
const SIDES = 128, HIGH = 3, KEY_STEEP = 1.25, dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mm = (v: number): string => `${+v.toFixed(1)} mm`;
/** A frame that looks out of the face, with `v` up as far as that goes, so that the flat side of a fixed ball is below. */
const frameOf = (at: Vec3, w: Vec3): Frame => { const up: Vec3 = Math.abs(w[2]) < 0.95 ? [0, 0, 1] : [0, 1, 0], u = unit(cross(up, w)); return { at, u, v: cross(w, u), w }; };
const placed = ({ at, u, v, w }: Frame): never => [...u, 0, ...v, 0, ...w, 0, ...at, 1] as never;
const into = ({ at, u, v, w }: Frame, p: Vec3): Vec3 => { const d: Vec3 = [p[0] - at[0], p[1] - at[1], p[2] - at[2]]; return [dot(d, u), dot(d, v), dot(d, w)]; };
const outOf = ({ at, u, v, w }: Frame, [x, y, z]: Vec3): Vec3 => [0, 1, 2].map((k) => at[k]! + x * u[k]! + y * v[k]! + z * w[k]!) as Vec3;
const point = (m: TriMesh, i: number): Vec3 => [m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!];
const isSkin = (s: number): boolean => s !== -1;
const like = (s: number): number => (s === -1 ? -1 : madeLike(Math.max(s, likeOf(s))));
const mean = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

/** The measures of a ball and its socket, from the middle of the ball: `lip` the height of the narrowest place, `top` that of the lip's upper edge. */
export interface EyeShape { r: number; grip: number; lip: number; top: number; well: number; ring: number; deep: number; back: number; low: number; roof: number }
export function eyeShape(ballMm: number, { eye, tight }: EyeAsk, s: EyeSizes): EyeShape {
  const r = ballMm / 2, grip = s.gripShares[tight ?? Math.floor(s.gripShares.length / 2)]! * r, room = r + s.roomMm, a = r - grip, lip = Math.sqrt(room * room - a * a), top = lip + s.landMm + Math.min(s.leadMm, s.leadShare * r);
  // A fixed ball is straight from where it is as narrow as the tightest lip again, with a little to spare: one ball goes into the socket of every tightness.
  const back = r * (1 - Math.max(...s.gripShares)) - s.wellMm, low = Math.sqrt(r * r - back * back), deep = eye === 'fixed' ? Math.max(s.backShare * r, s.backMm, low + KEY_STEEP * (1 - s.flatShare) * back + 0.4) : r;
  return { r, grip, lip, top, well: r + s.wellMm, ring: room + s.lipMm, deep, back, low, roof: top + s.freeMm };
}
/** The narrow part behind a fixed ball: everything below it on one side is taken away, up to a slant steep enough to print without support. */
function keyed(engine: Engine, own: Own, { back, low, deep }: EyeShape, s: EyeSizes, more: number): Manifold {
  const at = -s.flatShare * back - more, far = -2 * back - 2, down = -deep - 5, up = -low - KEY_STEEP * (back + at) - (more ? s.endMm : 0);
  return own(own(engine.Manifold.extrude([[[far, down], [at, down], [at, up], [far, up + KEY_STEEP * (at - far)]]], 4 * back + 8)).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, -2 * back - 4, 0, 0, 1] as never));
}
const arc = (r: number, from: number, to: number, steps: number): Flat2[] => Array.from({ length: steps + 1 }, (_, i): Flat2 => { const t = from + ((to - from) * i) / steps; return [r * Math.cos(t), r * Math.sin(t)]; });
/** The ball, its front along z, its middle at 0. */
function ballSolid(engine: Engine, own: Own, shape: EyeShape, eye: EyeAsk['eye'], s: EyeSizes): Manifold {
  const { r, back, low, deep } = shape, M = engine.Manifold, sides = 4 * Math.round(Math.min(320, Math.max(64, (2 * Math.PI * r) / s.fineMm)) / 4), whole = own(M.sphere(r, sides)), cutAt = eye === 'fixed' ? -low : -r * Math.cos(((180 - s.roundDeg) * Math.PI) / 180);
  const front = own(whole.trimByPlane([0, 0, 1], cutAt));
  if (eye !== 'fixed') return front;
  const post = own(own(M.cylinder(deep - low + 0.1, back, back, SIDES)).translate([0, 0, -deep]));
  return own(own(front.add(own(post.subtract(keyed(engine, own, shape, s, 0))))).simplify(1e-4));
}
/** What the socket takes out of the head, up to `up`; with `wall` the head that has to be there all round it, up to the roof over the room behind the lip. */
function socketSolid(engine: Engine, own: Own, shape: EyeShape, eye: EyeAsk['eye'], s: EyeSizes, up: number): Manifold {
  const { r, grip, lip, top, well, ring, deep, back, low, roof } = shape, room = r + s.roomMm, a = r - grip, M = engine.Manifold, start = eye === 'fixed' ? -Math.asin(low / r) : -Math.PI / 2;
  const line: Flat2[] = [...(eye === 'fixed' ? [[0, -deep - s.endMm], [back + s.postMm, -deep - s.endMm], [back + s.postMm, (-low * room) / r - 0.05]] as Flat2[] : []), ...arc(room, start, Math.asin(lip / room), 48), [a, lip + s.landMm], [well, top], [well, up], [0, up]];
  const inner = own(M.revolve([line.filter(([x, y], i) => !i || Math.hypot(x - line[i - 1]![0], y - line[i - 1]![1]) > 1e-6)], SIDES)), behind = own(M.revolve([[[ring, -s.lipDeep * r], [ring + s.freeMm, -s.lipDeep * r], [ring + s.freeMm, roof], [well - 0.01, roof], [well - 0.01, top], [ring, top]]], SIDES));
  return own((eye === 'fixed' ? own(inner.subtract(own(keyed(engine, own, shape, s, s.postMm).trimByPlane([0, 0, -1], low)))) : inner).add(behind));
}
const wallsSolid = (engine: Engine, own: Own, { r, ring, deep, roof }: EyeShape, eye: EyeAsk['eye'], s: EyeSizes): { beside: Manifold; behind: Manifold } => {
  const out = ring + s.freeMm + s.wallMm, foot = -(deep + (eye === 'fixed' ? s.endMm : s.roomMm)), M = engine.Manifold;
  return { beside: own(M.revolve([[[0, -s.lipDeep * r - s.wallMm], [out, -s.lipDeep * r - s.wallMm], [out, roof], [0, roof]]], SIDES)), behind: own(M.revolve([[[0, foot - s.behindMm], [0.75 * r + s.wallMm, foot - s.behindMm], [r + s.wallMm, foot / 2], [r + s.wallMm, 0], [0, 0]]], SIDES)) };
};

/** A closed band along a line that is seen from the front: at each of its points a section, as (how far outward, how high). */
function bandSolid(engine: Engine, own: Own, line: readonly Flat2[], section: (i: number) => Flat2[]): Manifold {
  const n = line.length, sections = line.map((_, i) => section(i)), m = sections[0]!.length, positions = new Float64Array(3 * n * m), indices: number[] = [];
  line.forEach((p, i) => {
    const a = line[(i + n - 1) % n]!, b = line[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, out: Flat2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    sections[i]!.forEach(([d, z], k) => positions.set([p[0] + d * out[0], p[1] + d * out[1], z], 3 * (i * m + k)));
    for (let k = 0; k < m; k++) { const q = i * m + k, r = i * m + ((k + 1) % m), s = ((i + 1) % n) * m + k, t = ((i + 1) % n) * m + ((k + 1) % m); indices.push(q, r, s, r, t, s); }
  });
  const make = (list: number[]): Manifold => own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: positions, triVerts: Uint32Array.from(list) }))), one = make(indices);
  return one.volume() > 0 ? one : make(indices.flatMap((_, i) => (i % 3 ? [] : [indices[i]!, indices[i + 2]!, indices[i + 1]!])));
}
/** The section of the round: from the side of the eye down, along the quarter round up to the skin, a little past it, and closed high above. `skin`: how high that is so far out. */
function roundSection(skin: (d: number) => number, rim: number, top: number, inside: number): Flat2[] {
  const steps = 10, out: Flat2[] = [[-inside, top], [-inside, skin(0) - rim]];
  for (let k = 0; k <= steps; k++) { const t = (k * Math.PI) / 2 / steps, d = rim * (1 - Math.cos(t)); out.push([d, skin(d) - rim * (1 - Math.sin(t))]); }
  out.push([rim + 0.3, skin(rim) + 0.15], [rim + 0.3, top]);
  return out;
}

/** What is known of one eye and the head it sits in. */
interface Seat { frame: Frame; /** How high the eye stands, and the lowest place of its edge. */ high: number; edge: number; /** The circle round it, and how much of that it fills. */ radius: number; fills: number; size: Flat2; line: Vec3[] }
function seatOf(eye: Local): Seat | null {
  const chosen = Uint8Array.from(eye.source, (s) => Number(isSkin(s))), line = outlineOf(eye, chosen), sum: Vec3 = [0, 0, 0];
  if (!line) return null;
  let all = 0;
  for (let t = 0; t < chosen.length; t++) if (chosen[t]) {
    const [a, b, c] = [0, 1, 2].map((k) => point(eye, eye.indices[3 * t + k]!)) as [Vec3, Vec3, Vec3], n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    for (let k = 0; k < 3; k++) sum[k]! += n[k]!;
    all += Math.hypot(...n);
  }
  if (!(Math.hypot(...sum) > 0.3 * all)) return null;
  const w = unit(sum), first = frameOf([0, 0, 0], w), flat = line.map((p) => into(first, p));
  // The smallest circle round it, found by walking toward the point that is furthest away in ever shorter steps.
  let [x, y] = [mean(flat.map((p) => p[0])), mean(flat.map((p) => p[1]))], radius = 0;
  for (let step = 0.5; step > 1e-6; step *= 0.97) { const far = flat.reduce((m, p) => (Math.hypot(p[0] - x, p[1] - y) > Math.hypot(m[0] - x, m[1] - y) ? p : m)); x += step * (far[0] - x); y += step * (far[1] - y); }
  for (const p of flat) radius = Math.max(radius, Math.hypot(p[0] - x, p[1] - y));
  let area = 0;
  flat.forEach((p, i) => { const q = flat[(i + 1) % flat.length]!; area += (p[0] * q[1] - q[0] * p[1]) / 2; });
  const spread = (k: 0 | 1): number => Math.max(...flat.map((p) => p[k])) - Math.min(...flat.map((p) => p[k])), frame = { ...first, at: outOf(first, [x, y, 0]) }, local = line.map((p) => into(frame, p));
  let high = -Infinity;
  for (let t = 0; t < chosen.length; t++) if (chosen[t]) for (let k = 0; k < 3; k++) high = Math.max(high, into(frame, point(eye, eye.indices[3 * t + k]!))[2]);
  return { frame, high, edge: Math.min(...local.map((p) => p[2])), radius, fills: Math.abs(area) / (Math.PI * radius * radius), size: [spread(0), spread(1)], line: local };
}

/** Everything the two kinds of change need of the two parts. */
interface Work { engine: Engine; own: Own; s: EyeSizes; seat: Seat; eye: { mesh: Local; id: number; solid: Manifold }; head: { mesh: Local; id: number; bodies: ReturnType<typeof prepare>['bodies'] }; /** The first skin met from in front there: how high, and which triangle of the model it is. */ skinAt: (x: number, y: number) => { z: number; source: number; eye: boolean } | null }
function workOf(engine: Engine, own: Own, head: Local, eye: Local, seat: Seat, s: EyeSizes): Work | null {
  const e = prepare(engine, eye, own), h = prepare(engine, head, own);
  if (e.bodies.length !== 1) return null;
  const n = head.source.length, all = concat([head, eye]), tree = new TriTree(all.positions, all.indices), { frame, high } = seat, way: Vec3 = [-frame.w[0], -frame.w[1], -frame.w[2]];
  const outward = (t: number): boolean => { const [a, b, c] = [0, 1, 2].map((k) => point(all, all.indices[3 * t + k]!)) as [Vec3, Vec3, Vec3]; return dot(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), frame.w) > 0; };
  const skinAt = (x: number, y: number): ReturnType<Work['skinAt']> => {
    // A ray right along the edge of a triangle can miss both beside it: then a hair further on.
    for (const off of [0, 0.004, -0.007]) {
      let best = Infinity, at = -1;
      tree.ray(outOf(frame, [x + off, y + 0.6 * off, high + HIGH]), way, (t, d) => { if (d < best && isSkin(all.source[t]!) && outward(t)) [best, at] = [d, t]; }, 60);
      if (at >= 0) return { z: high + HIGH - best, source: all.source[at]!, eye: at >= n };
    }
    return null;
  };
  return { engine, own, s, seat, eye: { mesh: eye, id: e.originalId, solid: e.bodies[0]!.solid() }, head: { mesh: head, id: h.originalId, bodies: h.bodies }, skinAt };
}
const common = (a: Manifold, b: Manifold): number => { const m = a.intersect(b), v = m.volume(); m.delete(); return v; };

/** All that is neither head nor eye round the eye, up to a little in front of it. */
function roomOf({ engine, own, seat, eye }: Work, body: Manifold): { room: Manifold; top: number } {
  const { min, max } = own(eye.solid.transform(inverse(seat.frame))).boundingBox(), wide = 2 * Math.max(...[0, 1].map((k) => Math.max(Math.abs(min[k]!), Math.abs(max[k]!)))) + 2, top = max[2]! + HIGH, foot = min[2]! - 0.5;
  const block = own(own(own(engine.Manifold.cube([wide, wide, top - foot])).translate([-wide / 2, -wide / 2, foot])).transform(placed(seat.frame)));
  return { room: own(own(block.subtract(body)).subtract(eye.solid)), top };
}
/**
 * The closed part of that: what the two were cut apart with. Along the edge of the eye, where the two touch, rounding can leave a slit
 * that joins it to the open room in front, so a thin thread along the edge is taken out first.
 */
function gapsOf(work: Work, body: Manifold): Manifold[] {
  const { engine, own, seat: { line, frame } } = work, { room, top } = roomOf(work, body), knot = own(engine.Manifold.sphere(SLIT_MM, 4)), knots = line.map((p) => own(knot.translate(outOf(frame, p))));
  const thread = own(engine.Manifold.union(knots.map((q, i) => own(engine.Manifold.hull([q, knots[(i + 1) % knots.length]!])))));
  return own(room.subtract(thread)).decompose().map((q) => own(q)).filter((q) => q.volume() > 1e-6 && own(q.transform(inverse(frame))).boundingBox().max[2]! < top - 0.01);
}
const inverse = ({ at, u, v, w }: Frame): never => [u[0], v[0], w[0], 0, u[1], v[1], w[1], 0, u[2], v[2], w[2], 0, -dot(at, u), -dot(at, v), -dot(at, w), 1] as never;

/** The triangles of a solid. `of`: the part it was cut out of. `made`: what a face that was made here is like, from its middle in the frame; -1: the face of a cut. */
function readBack(solid: Manifold, of: { mesh: Local; id: number } | null, frame: Frame, made: (at: Vec3, out: Vec3) => number): Local {
  const m = solid.getMesh64(), source = new Int32Array(m.triVerts.length / 3).fill(-1), v = m.vertProperties, corner = (i: number): Vec3 => [v[3 * i]!, v[3 * i + 1]!, v[3 * i + 2]!];
  for (let r = 0; r < m.runOriginalID.length; r++) {
    const kept = m.runOriginalID[r] === of?.id;
    for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) {
      if (kept) source[t] = of!.mesh.source[m.faceID[t]!]!;
      if (source[t] !== -1) continue;
      const [a, b, c] = [0, 1, 2].map((k) => into(frame, corner(m.triVerts[3 * t + k]!))) as [Vec3, Vec3, Vec3];
      source[t] = made([0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3) as Vec3, unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])));
    }
  }
  const joined = connect({ positions: Float32Array.from(v), indices: Uint32Array.from(m.triVerts), source });
  return { ...joined, source: Int32Array.from(joined.source) };
}
const sound = (engine: Engine, mesh: Local): Local => { if (!checkMesh(engine, mesh, (q) => q === -1).ready) throw new MeshError('cut-failed', 'The eye did not pass its checks. The parts are unchanged.'); return mesh; };
/** Of a body that was cut: the whole of it. Null when more than crumbs came loose. */
function wholeOf(own: Own, solid: Manifold): Manifold | null {
  const [most, ...rest] = solid.decompose().map((q) => own(q)).sort((a, b) => b.volume() - a.volume());
  return !most || rest.some((q) => q.volume() > CRUMB_MM3) ? null : most;
}
/** Less than this is two faces that only touch. */
const INTO_MM3 = 1e-3;
const CRUMB_MM3 = 0.5, SHOWN_MM = 0.05, SLIT_MM = 0.06;
type No = { why: NoEye; text: string };
const isNo = (x: object): x is No => 'why' in x && !!x.why;

/** The body of the head that the eye sits in, and the others as they are. */
const bodyFor = ({ head, eye }: Work): number => head.bodies.map((b, k) => ({ k, d: b.solid().minGap(eye.solid, 2), v: b.volume })).sort((a, b) => a.d - b.d || b.v - a.v)[0]!.k;

/** The bodies of the head that nothing is done to. */
const othersOf = ({ head }: Work, k: number): Local[] => head.bodies.filter((_, i) => i !== k).map(({ part }) => ({ ...part, source: Int32Array.from(part.source, (t) => head.mesh.source[t]!) }));

function roundEdge(work: Work): { eye: Local; head: Local; joint: Partial<EyeJoint> } | No {
  const { engine, own, s, seat: { frame, line, high, radius, edge }, eye, head, skinAt } = work, { CrossSection } = engine, used: { delete(): void }[] = [], keep = <C extends { delete(): void }>(c: C): C => { used.push(c); return c; };
  try {
    // Without its lashes, and with no notch too narrow for the round.
    const open = keep(keep(keep(new CrossSection([line.map((p): Flat2 => [p[0], p[1]])])).offset(-s.lashMm, 'Round', 2, 64)).offset(s.lashMm, 'Round', 2, 64)), eased = keep(keep(open.offset(s.rimMm, 'Round', 2, 64)).offset(-s.rimMm, 'Round', 2, 64));
    const ring = eased.toPolygons().map((q) => q as Flat2[]).sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a)))[0];
    if (!ring || ring.length < 3) return { why: 'narrow', text: 'This eye is too narrow for a rounded edge.' };
    const even = evenly(areaOf(ring) < 0 ? [...ring].reverse() : ring, 0.12), heights = even.map((p, i) => {
      const a = even[(i + even.length - 1) % even.length]!, b = even[(i + 1) % even.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, at = (d: number) => skinAt(p[0] + (d * (b[1] - a[1])) / l, p[1] - (d * (b[0] - a[0])) / l), near = at(0.03), far = at(s.rimMm);
      return [near?.z ?? far?.z ?? high, far?.z ?? near?.z ?? high] as Flat2;
    });
    const calm = smooth(heights, 3), skin = (i: number) => (d: number): number => { const [a, b] = calm[i]!, f = Math.max(0, Math.min(1, d / s.rimMm)); return a + f * (b - a); }, top = high + 1;
    const cut = own(bandSolid(engine, own, even, (i) => roundSection(skin(i), s.rimMm, top, 0.05)).transform(placed(frame)));
    const wall = own(bandSolid(engine, own, even, (i) => { const at = skin(i), z = at(0); return [[-0.6, z - s.rimMm - s.touchMm], [0.35, z - s.rimMm - s.touchMm], [0.35, at(0.35) - 0.01], [0, z - 0.01], [-0.6, z - 0.01]]; }).transform(placed(frame)));
    const k = bodyFor(work), body = head.bodies[k]!.solid(), away: Vec3 = [frame.w[0] * s.easyMm, frame.w[1] * s.easyMm, frame.w[2] * s.easyMm];
    // Not quite as far as its hole goes, so that it lies in it without being pressed.
    const fill = own(own(roomOf(work, body).room.intersect(wall)).subtract(own(body.translate(away))));
    const rounded = wholeOf(own, own(own(body.subtract(own(cut.subtract(eye.solid)))).simplify(1e-4))), fuller = wholeOf(own, own(own(eye.solid.add(fill)).simplify(1e-4)));
    if (!rounded || !fuller) return { why: 'narrow', text: 'The edge of this eye cannot be rounded here: something thin would come loose.' };
    // What is seen in the round looks like the skin beside it: on the head like the head, on the eye like the eye, all the way down its side.
    const nearest = (of: 'eye' | 'head') => { const list = even.flatMap((p, i) => { const a = even[(i + even.length - 1) % even.length]!, b = even[(i + 1) % even.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (const d of of === 'head' ? [s.rimMm + 0.15, s.rimMm + 0.5, 0.1] : [-0.15, -0.4, -0.8]) { const q = skinAt(p[0] + (d * (b[1] - a[1])) / l, p[1] - (d * (b[0] - a[0])) / l); if (q && q.eye === (of === 'eye')) return [{ p, z: calm[i]![0], source: like(q.source) }]; } return []; });
      return ([x, y, z]: Vec3, out: Vec3): number => { let best = Infinity, is = -1; for (const q of list) { const d = (q.p[0] - x) ** 2 + (q.p[1] - y) ** 2; if (d < best) [best, is] = [d, d < 1 && (of === 'eye' ? z > q.z - s.rimMm - s.touchMm - 0.02 && out[2] > -0.5 : z > q.z - s.rimMm - SHOWN_MM) ? q.source : -1]; } return is; }; };
    const others = othersOf(work, k);
    return { eye: sound(engine, readBack(fuller, eye, frame, nearest('eye'))), head: sound(engine, concat([readBack(rounded, head, frame, nearest('head')), ...others])),
      joint: { keep: { at: outOf(frame, [0, 0, edge]), round: [{ at: outOf(frame, [0, 0, edge]), way: frame.w, radiusMm: radius + s.rimMm + 0.5, fromMm: -s.rimMm - 0.5, toMm: 0 }] } } };
  } finally {
    for (const c of used) c.delete();
  }
}
const areaOf = (q: readonly Flat2[]): number => q.reduce((sum, p, i) => { const o = q[(i + 1) % q.length]!; return sum + (p[0] * o[1] - o[0] * p[1]) / 2; }, 0);
function evenly(q: readonly Flat2[], step: number): Flat2[] {
  const long = q.map((p, i) => { const o = q[(i + 1) % q.length]!; return Math.hypot(o[0] - p[0], o[1] - p[1]); }), all = long.reduce((a, b) => a + b, 0), n = Math.max(24, Math.round(all / step)), out: Flat2[] = [];
  for (let i = 0, k = 0, done = 0; i < n; i++) { const want = (i * all) / n; while (k < q.length - 1 && done + long[k]! < want) done += long[k++]!; const f = long[k]! ? (want - done) / long[k]! : 0, a = q[k]!, b = q[(k + 1) % q.length]!; out.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]); }
  return out;
}
const smooth = (list: Flat2[], rounds: number): Flat2[] => { for (let r = 0; r < rounds; r++) list = list.map((q, i) => { const a = list[(i + list.length - 1) % list.length]!, b = list[(i + 1) % list.length]!; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]; }); return list; };

/** The ball for an eye: the narrowest place of the tightest lip shows all of the picture. The same for every tightness, which is only a matter of the socket. */
const ballFor = (radius: number, s: EyeSizes): number => (2 * radius) / (1 - Math.max(...s.gripShares));
/** Why there is no ball for an eye like this, whatever is round it. */
function noBall({ radius, fills, size }: Seat, s: EyeSizes): No | null {
  const [least, most] = s.ballsMm, ballMm = ballFor(radius, s);
  if (fills < s.roundShare) return { why: 'not-round', text: `This eye is not round (${size.map((v) => v.toFixed(1)).join(' by ')} mm, or it has lashes), and a ball needs a round one. It stays flat.` };
  return ballMm < least - 0.05 || ballMm > most + 0.05 ? { why: 'size', text: `This eye needs a ball of ${mm(ballMm)}. Balls are made from ${least} to ${most} mm. It stays flat.` } : null;
}
/** How far a socket and the wall beside it reach round the upper end of it, before anything is made: two sockets that reach each other would meet. */
interface Reach { at: Vec3; out: number }
function reachOf({ frame, edge, radius }: Seat, ask: EyeAsk, s: EyeSizes): Reach {
  const shape = eyeShape(ballFor(radius, s), ask, s);
  return { at: outOf(frame, [0, 0, edge - s.coverMm - shape.roof]), out: shape.ring + s.freeMm + s.wallMm };
}
/** Where a ball of the size of this eye goes, or why there is none. */
function planBall({ s, seat, skinAt }: Work, ask: EyeAsk, others: readonly Reach[]): { shape: EyeShape; ballMm: number; z: number; rim: number } | No {
  const { high } = seat, no = noBall(seat, s), ballMm = ballFor(seat.radius, s);
  if (no) return no;
  const shape = eyeShape(ballMm, ask, s), over = shape.ring + s.freeMm, edge: number[] = [];
  const mine = reachOf(seat, ask, s);
  if (others.some((q) => Math.hypot(q.at[0] - mine.at[0], q.at[1] - mine.at[1], q.at[2] - mine.at[2]) < mine.out + q.out)) return { why: 'two-meet', text: `The sockets of two eyes would meet inside the head with a ball of ${mm(ballMm)}. It stays flat.` };
  // As high as the skin over the room behind the lip, and over the wall beside it, allows.
  let top = Infinity;
  for (let i = 0; i < 48; i++) for (const d of [shape.well + 0.05, shape.well + s.rimMm, (shape.well + over) / 2, over, over + s.wallMm]) {
    const a = (i * Math.PI) / 24, q = skinAt(d * Math.cos(a), d * Math.sin(a));
    if (!q) return { why: 'thin-beside', text: `There is too little head beside this eye for the socket of a ball of ${mm(ballMm)}. It stays flat.` };
    if (d === shape.well + s.rimMm) edge.push(q.z);
    // At the opening the round of the edge takes away from the cover.
    top = Math.min(top, q.z - shape.roof - (d > over ? 0 : s.coverMm) - (d < shape.well + s.rimMm ? s.rimMm : 0));
  }
  const rim = mean(edge), z = Math.min(top, rim + Math.max(high - rim, s.outShare * (shape.r - shape.lip)) - shape.r);
  if (z + shape.r < rim - s.sunkMm) return { why: 'bent', text: `The face bends away too much round this eye: a ball of ${mm(ballMm)} would sink in. It stays flat.` };
  return { shape, ballMm, z, rim };
}
function asBall(work: Work, ask: EyeAsk, others: readonly Reach[]): { eye: Local; head: Local; joint: Partial<EyeJoint> } | No {
  const { engine, own, s, seat, eye, head, skinAt } = work, plan = planBall(work, ask, others);
  if (isNo(plan)) return plan;
  const { shape, ballMm, z, rim } = plan, frame: Frame = { ...seat.frame, at: outOf(seat.frame, [0, 0, z]) }, at = placed(frame), name = `a ball of ${mm(ballMm)}`;
  const k = bodyFor(work), body = head.bodies[k]!.solid(), walls = wallsSolid(engine, own, shape, ask.eye, s), beside = own(walls.beside.transform(at)), behind = own(walls.behind.transform(at));
  // The head as it was before the eye was cut out of it.
  const whole = own(engine.Manifold.union([body, eye.solid, ...gapsOf(work, body)]));
  if (common(behind, whole) < 0.999 * behind.volume()) return { why: 'thin-behind', text: `The head is too thin behind this eye for ${name}. It stays flat.` };
  if (common(beside, whole) < 0.999 * beside.volume()) return { why: 'thin-beside', text: `There is too little head beside this eye for the socket of ${name}. It stays flat.` };
  const up = seat.high - z + HIGH, ring = Array.from({ length: SIDES }, (_, i): Flat2 => [shape.well * Math.cos((2 * Math.PI * i) / SIDES), shape.well * Math.sin((2 * Math.PI * i) / SIDES)]);
  const calm = smooth(ring.map(([x, y]): Flat2 => { const f = (d: number): number => (skinAt(x * (1 + d / shape.well), y * (1 + d / shape.well))?.z ?? rim) - z; return [f(0.05), f(s.rimMm)]; }), 2);
  const edge = bandSolid(engine, own, ring, (i) => roundSection((d) => { const [a, b] = calm[i]!, f = Math.max(0, Math.min(1, d / s.rimMm)); return a + f * (b - a); }, s.rimMm, up - 0.5, 0.05));
  const tool = own(own(socketSolid(engine, own, shape, ask.eye, s, up).add(edge)).transform(at)), left = wholeOf(own, own(own(whole.subtract(tool)).simplify(1e-4)));
  if (!left) return { why: 'thin-beside', text: `There is too little head beside this eye for the socket of ${name}. It stays flat.` };
  const column = own(own(own(engine.Manifold.cylinder(2 * shape.r, shape.r, shape.r, 64)).translate([0, 0, rim - z + 0.5 * shape.r])).transform(at));
  if (common(column, left) > 0.5) return { why: 'in-the-way', text: 'Something of the head is in front of this eye, so a ball cannot be pressed in. It stays flat.' };

  // The picture of the eye, seen from the front. Beyond its edge the ball goes on like the edge. A triangle that the seam went through is in
  // both, and its color is that of one of them only: what lies beside it is taken, so that no color of the face runs down the ball.
  const inEye = new Set(work.eye.mesh.source), both = new Set(head.mesh.source.filter((q) => isSkin(q) && inEye.has(q)));
  const looks = (x: number, y: number): number => { let last = -1; for (let f = Math.min(1, (seat.radius - s.insetMm) / (Math.hypot(x, y) || 1)); f > 0; f -= f > 0.8 ? 0.02 : 0.1) { const q = skinAt(x * f, y * f); if (!q?.eye) continue; if (!both.has(q.source)) return like(q.source); if (last === -1) last = like(q.source); } return last; };
  const around = Array.from({ length: SIDES }, (_, i) => { const a = (2 * Math.PI * (i + 0.5)) / SIDES; for (const d of [0.2, 0.5, 1, 1.5]) { const q = skinAt((shape.well + s.rimMm + d) * Math.cos(a), (shape.well + s.rimMm + d) * Math.sin(a)); if (q && !q.eye && !both.has(q.source)) return like(q.source); } return -1; });
  const ball = own(ballSolid(engine, own, shape, ask.eye, s).transform(at)), seenTo = ask.eye === 'turn' ? Math.cos((s.roundDeg * Math.PI) / 180) : shape.lip / shape.r - 0.25;
  const made = sound(engine, readBack(ball, null, frame, ([x, y, h], out) => (Math.hypot(x, y, h) > 0.98 * shape.r && h / shape.r > seenTo && out[0] * x + out[1] * y + out[2] * h > 0.9 * shape.r ? looks(x, y) : -1)));
  const cut = readBack(left, head, frame, ([x, y, h]) => (h > shape.lip - 0.01 && Math.hypot(x, y) < shape.ring + s.freeMm + s.rimMm ? around[Math.floor(((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * SIDES) % SIDES]! : -1));
  // All of the socket with its walls, and the eye as it was cut.
  const low = Math.min(...seat.line.map((p) => p[2])) - z, keep: Round[] = [{ at: frame.at, way: frame.w, radiusMm: shape.ring + s.freeMm + s.wallMm + 0.1, fromMm: -(shape.deep + (ask.eye === 'fixed' ? s.endMm : s.roomMm) + s.behindMm), toMm: shape.roof }, { at: frame.at, way: frame.w, radiusMm: seat.radius, fromMm: low - 1, toMm: low }];
  const turnDeg = ask.eye === 'turn' ? Math.floor(s.roundDeg - (Math.acos(shape.lip / (shape.r + s.roomMm)) * 180) / Math.PI) : 0, outMm = z + shape.r - rim;
  return {
    eye: made, head: sound(engine, concat([cut, ...othersOf(work, k)])),
    joint: { at: frame.at, keep: { at: outOf(seat.frame, [0, 0, seat.edge]), round: keep }, ballMm, gripMm: shape.grip, stretch: shape.grip / (shape.r - shape.grip), outMm, turnDeg, text: ask.eye === 'turn' ? `A ball of ${mm(ballMm)}. It can be turned by up to ${turnDeg}° to every side.` : `A ball of ${mm(ballMm)}. Its flat side goes down, so it goes in one way only.` },
  };
}

/** True where the ball is in another part and the eye, as it was cut, was not. */
function runsInto(engine: Engine, own: Own, ball: Local, eye: Local, other: Local): boolean {
  const box = (m: TriMesh): number[] => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; m.positions.forEach((v, i) => { const k = i % 3; b[k] = Math.min(b[k]!, v); b[k + 3] = Math.max(b[k + 3]!, v); }); return b; };
  const a = box(ball), b = box(other);
  if ([0, 1, 2].some((k) => a[k]! > b[k + 3]! || b[k]! > a[k + 3]!)) return false;
  const solids = (m: Local): Manifold[] => prepare(engine, painted(m) as Local, own).bodies.map((q) => q.solid()), others = solids(other), inOthers = (m: Local): number => solids(m).reduce((sum, p) => sum + others.reduce((v, q) => v + common(p, q), 0), 0);
  return inOthers(ball) > inOthers(eye) + INTO_MM3;
}

/** Whether these two touch, or nearly. */
function meet(engine: Engine, own: Own, a: Local, b: Local): boolean {
  const [p, q] = [a, b].map((m) => prepare(engine, painted(m) as Local, own).bodies.map((k) => k.solid())) as [Manifold[], Manifold[]];
  return p.some((x) => q.some((y) => x.minGap(y, 1) <= NEAR_MM));
}
/** The same for others to ask. */
export const partsMeet = (engine: Engine, a: Local, b: Local): boolean => withSolids((own) => meet(engine, own, a, b));
/** How far apart an eye and its head may be, and how near two places are that are the same one. */
const NEAR_MM = 0.5, SAME_MM = 0.02;
const near = (a: Vec3, b: Vec3): boolean => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < SAME_MM;

/**
 * Makes the eyes that are asked for, joint by joint in the order of the parts. `asks`: by the numbers of two parts, the lower first. An
 * eye that cannot be made as asked stays as it was cut, and says why. `kept`: parts that are locked, and the eyes made in them when they
 * were: these come first and stay as they are, and a locked part gets no others.
 */
export function eyeParts(engine: Engine, given: readonly Local[], sizes: EyeSizes, asks: (a: number, b: number) => EyeAsk | undefined, kept: readonly { part: number; balls?: readonly KeptBall[] }[] = []): { parts: Local[]; eyes: EyeJoint[] } {
  return withSolids((own) => {
    interface One { a: number; b: number; eye: number; ask: EyeAsk; held: boolean; barred: boolean; joint: EyeJoint }
    const parts = [...given], small = given.map((p) => Math.abs(volume(p))), reaches = new Map<One, Reach>(), list: One[] = [], apart = new Set<One>();
    for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
      const ask = asks(a, b);
      if (!ask) continue;
      const eye = small[a]! < small[b]! ? a : b, seat = seatOf(painted(parts[eye]!) as Local), at: Vec3 = seat ? outOf(seat.frame, [0, 0, seat.edge]) : [0, 0, 0], locks = kept.filter((k) => k.part === a || k.part === b), held = locks.some((k) => k.balls?.some((q) => near(q.at, at)));
      const one: One = { a, b, eye, ask, held, barred: locks.length > 0 && !held, joint: { parts: [a, b], eye, asked: ask.eye, made: false, why: 'apart', text: 'These two parts do not meet as an eye and its socket do. They stay as they were cut.', at, way: seat?.frame.w ?? [0, 0, 1] } };
      list.push(one);
      // One that can be no ball takes no room from the others.
      if (seat && ask.eye !== 'flat' && !one.barred && !noBall(seat, sizes)) reaches.set(one, reachOf(seat, ask, sizes));
    }
    const make = (one: One): void => {
      const { a, b, eye, ask, joint } = one, headAt = eye === a ? b : a, eyeMesh = painted(parts[eye]!) as Local, headMesh = painted(parts[headAt]!) as Local, seat = seatOf(eyeMesh), work = seat && workOf(engine, own, headMesh, eyeMesh, seat, sizes);
      if (!work || work.head.bodies[bodyFor(work)]!.solid().minGap(work.eye.solid, 1) > NEAR_MM) {
        // Chosen for an eye and its head, and the head was cut in two: the half that the eye is not in has nothing to do with it.
        if (work || !meet(engine, own, parts[a]!, parts[b]!)) apart.add(one);
        return;
      }
      // The head was cut through its socket, and the other half has it.
      if (list.some((q) => q !== one && q.eye === eye && q.joint.made && q.ask.eye !== 'flat')) return void apart.add(one);
      if (one.barred) return void Object.assign(joint, { why: 'locked', text: 'One of these parts is locked, so they stay as they are.' });
      const done = ask.eye === 'flat' ? roundEdge(work) : asBall(work, ask, one.held ? [] : [...reaches].flatMap(([k, q]) => (k.eye === eye ? [] : [q])));
      if (isNo(done)) return void Object.assign(joint, done);
      // A ball stands out further than the eye did, so it can reach a part that only lay beside or in front of that, such as a strand of hair.
      if (ask.eye !== 'flat' && parts.some((p, i) => i !== eye && i !== headAt && runsInto(engine, own, done.eye, eyeMesh, p))) return void Object.assign(joint, { why: 'in-the-way', text: `Another part is in the way of a ball of ${mm(done.joint.ballMm!)} here. It stays flat.` });
      parts[eye] = done.eye;
      parts[headAt] = done.head;
      Object.assign(joint, { made: true, why: null, text: `The edge round it is rounded by ${mm(sizes.rimMm)}.` }, done.joint);
    };
    let freed = false;
    for (const one of [...list.filter((q) => q.held), ...list.filter((q) => !q.held)]) {
      make(one);
      // Two sockets that would meet both stay flat; one that is no ball for another reason is in nobody's way.
      if (!one.joint.made && one.joint.why !== 'two-meet' && reaches.delete(one)) freed = true;
    }
    if (freed) for (const one of list) if (one.joint.why === 'two-meet') make(one);
    const eyes = list.filter((q) => !apart.has(q)).map((q) => q.joint);
    return { parts, eyes };
  });
}

/** Room round a ball on the test plate, and what stands of the plate round a socket, mm. */
const APART_MM = 3, NUMBER_MM = 7;
/**
 * A plate with one socket for each tightness, numbered from loose to tight, a ball for each, and one ball more: to be printed once for
 * a size of eye and a filament, to find out which holds. All stand as they print: the openings and the fronts of the balls up.
 */
export function eyeTestPiece(engine: Engine, ballMm: number, eye: 'fixed' | 'turn', s: EyeSizes): { mesh: TriMesh; sockets: { gripMm: number; at: Vec3 }[]; balls: Vec3[] } {
  return withSolids((own) => {
    const M = engine.Manifold, shapes = s.gripShares.map((_, tight) => eyeShape(ballMm, { eye, tight }, s)), one = shapes.at(-1)!, wide = 2 * (one.ring + s.freeMm + s.wallMm) + 1, foot = one.deep + (eye === 'fixed' ? s.endMm : s.roomMm) + s.behindMm, high = foot + one.roof + s.coverMm + s.rimMm;
    const holes: Manifold[] = [], sockets = shapes.map((shape, i) => {
      const at: Vec3 = [(i + 0.5) * wide, NUMBER_MM + wide / 2, foot], up = high - foot, ring = Array.from({ length: SIDES }, (_, q): Flat2 => [shape.well * Math.cos((2 * Math.PI * q) / SIDES), shape.well * Math.sin((2 * Math.PI * q) / SIDES)]);
      holes.push(own(own(socketSolid(engine, own, shape, eye, s, up + 1).add(bandSolid(engine, own, ring, () => roundSection(() => up, s.rimMm, up + 1, 0.05)))).translate(at)));
      return { gripMm: shape.grip, at };
    });
    const plate = own(own(M.cube([wide * shapes.length, NUMBER_MM + wide, high])).subtract(own(M.union(holes)))), marked = own(M.union([plate, ...shapes.flatMap((_, i) => numberSolids(engine, own, String(i + 1), (i + 0.5) * wide, 1.5, high - 0.2, 0.8))]));
    const sits = eye === 'fixed' ? one.deep : one.r * Math.cos(((180 - s.roundDeg) * Math.PI) / 180), step = 2 * one.r + APART_MM, balls = Array.from({ length: shapes.length + 1 }, (_, i): Vec3 => [(i + 0.5) * step, -one.r - APART_MM, sits]);
    const solids = [marked, ...balls.map((at) => own(ballSolid(engine, own, one, eye, s).translate(at)))].map((q): Local => { const m = q.getMesh64(); return connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), source: new Int32Array(m.triVerts.length / 3).fill(-1) }); });
    return { mesh: concat(solids), sockets, balls };
  });
}
