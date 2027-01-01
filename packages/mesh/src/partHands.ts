/**
 * Parts two hands that have grown together, and makes each whole again.
 *
 * What a hand shows stays exactly as it is. What lay against the other hand was never made, so it is closed: under each place of the back of the hand a
 * palm is wished for, as thick as a hand is for its wrist and round towards the rim, and the skin that fits both best is taken (`roundSkin`). Of the
 * two hands often only one can be saved, the one on top. The other arm is cut at its wrist and gets the mirror image of the good one, joined by
 * skin that is made the same way, so that there is no step. All lengths are shares of the width of the wrist.
 */
import type { Manifold } from 'manifold-3d';
import type { FoundHands, HandOf, HandSkinSizes, Wrist } from './handSkin';
import type { Engine } from './engine';
import type { PoseSizes } from './bendPose';
import { withSolids } from './engine';
import { openArms, type OpenSizes } from './openArms';
import { neighboursOf } from './regions';
import { Grid, roundSkin, SkinPlaces, type Room } from './roundSkin';
import { TriTree } from './tree';
import { likeOf, madeLike, MeshError, type TriMesh, type Vec3 } from './types';
import { at, cross, dot, length, middle, normal, plus, scale, sub } from './vectors';

export interface PartHandsSizes extends HandSkinSizes {
  step: number; stiff: number; miss: number; cell: number;
  trust: number; fade: number;
  thick: number; palmPlace: number; palmWay: number;
  seam: number; seamStiff: number; seamMiss: number;
}
export interface PartedHands {
  /** The part with the good hand; the other arm ends flat above its wrist, where the join begins. */
  rest: TriMesh & { source: Int32Array };
  /** The good hand alone from its wrist on, to be put on the other arm. */
  hand: TriMesh & { source: Int32Array };
  /** Where that hand begins, and the other arm ends. */
  from: Wrist;
  to: Wrist;
}

/** The skin that is known, as places at least about `cell` apart. */
interface Known { at: Vec3; out: Vec3; mm2: number; of: number; /** How far from skin of the other. */ crease: number }

function known({ positions: p, indices: x }: TriMesh, of: ArrayLike<number>, cell: number, triangles: readonly number[]): Known[] {
  const cells = new Map<string, Known>();
  for (const t of triangles) {
    const [a, b, c] = at(x, t).map((v) => at(p, v)) as [Vec3, Vec3, Vec3], n = normal(a, b, c), l = length(n);
    if (!l) continue;
    const out = scale(n, 1 / l), parts = Math.max(1, Math.ceil(Math.sqrt(l) / (2 * cell))), mm2 = l / 2 / parts / parts, u = sub(b, a), v = sub(c, a);
    // Several small triangles are one place, a large one is several.
    for (let i = 0; i < parts; i++) for (let j = 0; j < parts - i; j++) for (const up of i + j < parts - 1 ? [1 / 3, 2 / 3] : [1 / 3]) {
      const w = plus(plus(a, u, (i + up) / parts), v, (j + up) / parts), key = `${of[t]} ${w.map((q) => Math.floor(q / cell)).join(' ')} ${out.map((q) => Math.round(1.2 * q)).join(' ')}`, had = cells.get(key) ?? { at: [0, 0, 0], out: [0, 0, 0], mm2: 0, of: of[t]!, crease: Infinity };
      cells.set(key, { ...had, at: plus(had.at, w, mm2), out: plus(had.out, out, mm2), mm2: had.mm2 + mm2 });
    }
  }
  return [...cells.values()].map((k) => ({ ...k, at: scale(k.at, 1 / k.mm2), out: scale(k.out, 1 / (length(k.out) || 1)) }));
}

/** Places by where they are, to find the nearest. */
class Near {
  private readonly tree: TriTree;
  constructor(places: readonly Vec3[]) { this.tree = new TriTree(Float32Array.from(places.flat()), Uint32Array.from({ length: 3 * places.length }, (_, i) => Math.floor(i / 3))); }
  find(q: Vec3, within = Infinity): { i: number; mm: number } { const [mm, i] = this.tree.near(q[0], q[1], q[2], within); return { i, mm }; }
}
const smooth = (v: number): number => { const c = Math.min(1, Math.max(0, v)); return c * c * (3 - 2 * c); };

/** Under the back of the hand, where its other side is not its own skin, the palm that is wished for: `thick` deep, less towards the rim as a round edge, and less where the other skin of the hand leaves no room. */
function palm(mesh: TriMesh, of: HandOf, who: number, skin: readonly Known[], thick: number, trust: number): { at: Vec3; out: Vec3; mm2: number }[] {
  const tree = new TriTree(mesh.positions, mesh.indices), own = new Near(skin.map((k) => k.at)), out: { at: Vec3; out: Vec3; mm2: number }[] = [];
  for (const k of skin) {
    if (k.crease < trust) continue;
    const into = scale(k.out, -1);
    let far = Infinity, hit = -1;
    tree.ray(plus(k.at, into, 1e-3 * thick), into, (t, d) => { if (d < far) { far = d; hit = t; } });
    if (hit < 0 || of[hit] === who || of[hit] === 0) continue;
    for (const share of [1, 0.85, 0.7, 0.55]) {
      const full = thick * share, e = Math.min(1, k.crease / full), deep = full * Math.sqrt(1 - (1 - e) ** 2), place = plus(k.at, into, deep);
      if (own.find(place).mm > 0.85 * deep) { out.push({ at: place, out: into, mm2: k.mm2 }); break; }
    }
  }
  return out;
}

const roomOf = (places: readonly Vec3[], more: number): Room => ({ min: [0, 1, 2].map((d) => places.reduce((m, v) => Math.min(m, v[d]!), Infinity) - more) as Vec3, max: [0, 1, 2].map((d) => places.reduce((m, v) => Math.max(m, v[d]!), -Infinity) + more) as Vec3 });
const solid = (engine: Engine, { positions, indices }: TriMesh, id: number): Manifold => {
  const g = new engine.Mesh({ numProp: 3, vertProperties: Float32Array.from(positions), triVerts: Uint32Array.from(indices), runIndex: new Uint32Array([0, indices.length]), runOriginalID: new Uint32Array([id]), faceID: Uint32Array.from({ length: indices.length / 3 }, (_, t) => t) });
  g.merge();
  const m = new engine.Manifold(g);
  if (m.status() !== 'NoError' || m.isEmpty()) { m.delete(); throw new MeshError('not-closed', 'This part is not closed. Repair it first.'); }
  return m;
};
/** With what each triangle came from: `of` says it for one of the solid `id`, -1 for what is new. */
function meshOf(m: Manifold, id: number, of: (own: number, t: number) => number = (_, t) => t): TriMesh & { source: Int32Array } {
  const g = m.getMesh(), count = g.triVerts.length / 3, source = new Int32Array(count).fill(-1);
  for (let r = 0; r < g.runOriginalID.length; r++) { const own = g.runOriginalID[r]! - id; if (own === 0 || own === 1) for (let i = g.runIndex[r]! / 3; i < g.runIndex[r + 1]! / 3; i++) source[i] = of(own, g.faceID[i]!); }
  const positions = new Float32Array((g.vertProperties.length / g.numProp) * 3);
  for (let v = 0; v < positions.length / 3; v++) for (let d = 0; d < 3; d++) positions[3 * v + d] = g.vertProperties[v * g.numProp + d]!;
  const same = new Map<number, number>();
  g.mergeFromVert.forEach((v, i) => same.set(v, g.mergeToVert[i]!));
  return { positions, indices: Uint32Array.from(g.triVerts, (v) => same.get(v) ?? v), source };
}
/** Everything on the side of the plane where `up` points, large enough to hold `size`. */
const half = (engine: Engine, own: <S extends Manifold>(s: S) => S, centre: Vec3, up: Vec3, size: number): Manifold => {
  const side = Math.abs(up[0]) < 0.8 ? cross(up, [1, 0, 0]) : cross(up, [0, 1, 0]), a = scale(side, 1 / length(side)), b = cross(up, a);
  return own(own(engine.Manifold.cube([2 * size, 2 * size, size])).transform([a[0], a[1], a[2], 0, b[0], b[1], b[2], 0, up[0], up[1], up[2], 0, centre[0] - size * (a[0] + b[0]), centre[1] - size * (a[1] + b[1]), centre[2] - size * (a[2] + b[2]), 1]));
};

export function partHands(engine: Engine, mesh: TriMesh, { of, wrists }: Omit<FoundHands, 'good'>, good: 1 | 2, sizes: PartHandsSizes, tick: () => void = () => undefined): PartedHands {
  const from = wrists[good - 1]!, to = wrists[2 - good]!, w = from.wide, step = sizes.step * w, mine: number[] = [], rest: number[] = [];
  for (let t = 0; t < of.length; t++) (of[t] ? mine : rest).push(t);
  const skin = known(mesh, of, sizes.cell * w, mine), room = roomOf(skin.map((k) => k.at), 3 * step), in_ = (v: Vec3): boolean => v.every((c, d) => c > room.min[d]! - w && c < room.max[d]! + w);
  const beyond = known(mesh, of, sizes.cell * w, rest.filter((t) => in_(at(mesh.positions, mesh.indices[3 * t]!))));
  const own = skin.filter((k) => k.of === good), others = new Near(skin.filter((k) => k.of !== good).map((k) => k.at));
  for (const k of own) k.crease = others.find(k.at, 4 * w).mm;
  // The skin of the good hand, and the palm that is wished for.
  const places = new SkinPlaces(), sure = own.filter((k) => k.crease > sizes.trust * w);
  for (const k of sure) places.add(k.at, k.out, k.mm2);
  for (const k of palm(mesh, of, good, own, sizes.thick * w, sizes.trust * w)) places.add(k.at, k.out, k.mm2, sizes.palmPlace, sizes.palmWay);
  tick();
  const field = roundSkin(places, room, { stepMm: step, stiffMm: sizes.stiff * w, missMm: sizes.miss * w }, tick);
  tick();
  // Three numbers for each place: whose skin is nearest, and how sure that is.
  const all = [...skin, ...beyond], near = new Near(all.map((k) => k.at)), known_ = new Grid(room, step), zone = new Grid(room, step), arm = new Grid(room, step);
  const inner = new Near(skin.map((k) => k.at)), outer = beyond.length ? new Near(beyond.map((k) => k.at)) : null, mineOf = new Near(own.map((k) => k.at));
  known_.fill((x, y, z) => { const { i, mm } = near.find([x, y, z], 0.7 * w); if (i < 0 || all[i]!.of !== good) return 0; return smooth(1.6 - mm / (0.18 * w)) * smooth((all[i]!.crease - sizes.trust * w) / (sizes.fade * w)); });
  // By how much the first is further than the second; beyond half a wrist it does not matter how much.
  const lead = (one: Near, two: Near, v: Vec3): number => { const mm = two.find(v).mm; return Math.min(0.5 * w, one.find(v, mm + 0.5 * w).mm - mm); };
  zone.fill((x, y, z) => (outer ? lead(outer, inner, [x, y, z]) : w));
  // The other arm down to its wrist, as far as it is nearer to its own skin.
  const second = new Near(skin.filter((k) => k.of === 3 - good && dot(sub(k.at, to.centre), to.up) > 0).map((k) => k.at));
  arm.fill((x, y, z) => { const high = dot(sub([x, y, z], to.centre), to.up) - (sizes.seam / 2) * w; return high < -2 * step ? high : Math.min(lead(mineOf, second, [x, y, z]), high); });
  tick();
  return withSolids((own_) => {
    const level = (f: (x: number, y: number, z: number) => number): Manifold => own_(engine.Manifold.levelSet(([x, y, z]) => f(x, y, z), room, step, 0, 0.004 * w));
    const id = engine.Manifold.reserveIDs(2), whole = own_(solid(engine, mesh, id));
    // Out goes all that is near the hands and neither the good hand nor the other arm; in comes the new skin.
    const goes = level((x, y, z) => Math.min(zone.read(x, y, z), -Math.max(field.read(x, y, z) + 0.08 * w * known_.read(x, y, z), arm.read(x, y, z))));
    const comes = level((x, y, z) => Math.min(zone.read(x, y, z), field.read(x, y, z) - 0.011 * w * known_.read(x, y, z)));
    tick();
    const now = own_(own_(whole.subtract(goes)).add(comes)), size = 3 * Math.max(...[0, 1, 2].map((d) => room.max[d]! - room.min[d]!));
    // Crumbs of the hand that is gone go: what is small and was cut here. A button or the light in an eye was a piece of its own before, and stays.
    const cut = (q: Manifold): boolean => { const g = q.getMesh(); return [...g.runOriginalID].some((o, i) => o !== id && g.runIndex[i + 1]! > g.runIndex[i]!); };
    const pieces = now.decompose().map(own_), most = pieces.reduce((m, q) => Math.max(m, q.volume()), 0), stay = pieces.filter((q) => q.volume() > Math.min(0.02 * most, 0.05 * w ** 3) || !cut(q)), clean = own_(engine.Manifold.union(stay));
    // The hand alone.
    const box = own_(own_(engine.Manifold.cube([0, 1, 2].map((d) => room.max[d]! - room.min[d]!) as Vec3)).translate(room.min)), below = half(engine, own_, plus(from.centre, from.up, 0.1 * w), scale(from.up, -1), size);
    const hands = own_(own_(clean.intersect(box)).intersect(below)).decompose().map(own_), tip = plus(from.centre, from.up, -0.3 * w);
    const holds = (m: Manifold): number => { const g = m.getMesh(), t = new TriTree(Float32Array.from(g.vertProperties), Uint32Array.from(g.triVerts)); return t.nearest(...tip); };
    const hand = hands.map((m) => ({ m, mm: holds(m) })).sort((a, b) => a.mm - b.mm)[0];
    if (!hand) throw new MeshError('cut-failed', 'The hands could not be parted here.');
    return { rest: meshOf(clean, id), hand: meshOf(hand.m, id), from, to };
  });
}

/** Where a place of one hand is on the mirror image of it that sits on the other arm. The mirror is the one that shows one arm as the other. */
export function mirrored(from: Wrist, to: Wrist): (v: Vec3) => Vec3 {
  // Arms side by side say nothing about it: then it stands between the wrists.
  const apart = sub(to.up, from.up), across = sub(to.centre, from.centre), flat = plus(across, from.up, -dot(across, from.up)), n = length(apart) > 0.35 ? apart : flat, l = length(n), out: Vec3 = l > 0 ? scale(n, 1 / l) : [1, 0, 0];
  return (v) => { const a = sub(v, from.centre); return plus(to.centre, plus(a, out, -2 * dot(a, out))); };
}

/** Puts the mirror image of `hand`, which begins at `from`, on the arm of `rest` that ends flat above `to`. `source`: the triangle of `rest`, `madeLike` that of `hand`, -1 for the join. */
export function giveHand(engine: Engine, rest: TriMesh, hand: TriMesh, from: Wrist, to: Wrist, sizes: PartHandsSizes, place: (v: Vec3) => Vec3 = mirrored(from, to), tick: () => void = () => undefined): TriMesh & { source: Int32Array } {
  const w = from.wide, step = sizes.step * w, cell = sizes.cell * w, seam = (sizes.seam / 2) * w, high = (v: Vec3): number => dot(sub(v, to.centre), to.up), copy: TriMesh = { positions: Float32Array.from(Array.from({ length: hand.positions.length / 3 }, (_, i) => place(at(hand.positions, i))).flat()), indices: Uint32Array.from({ length: hand.indices.length }, (_, i) => hand.indices[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]!) };
  const some = (m: TriMesh, low: number, most: number): number[] => Array.from({ length: m.indices.length / 3 }, (_, t) => t).filter((t) => { const c = middle(...(at(m.indices, t).map((v) => at(m.positions, v)) as [Vec3, Vec3, Vec3])), h = high(c); return h > low && h < most && length(plus(sub(c, to.centre), to.up, -h)) < w; });
  // The skin of the arm above the cut and of the hand below the join; not the flat ends.
  const skin = [...known(rest, new Uint8Array(rest.indices.length / 3), cell, some(rest, seam + 0.02 * w, seam + w)), ...known(copy, new Uint8Array(copy.indices.length / 3), cell, some(copy, -seam - w, -seam))].filter((k) => high(k.at) < seam || Math.abs(dot(k.out, to.up)) < 0.95);
  const places = new SkinPlaces();
  for (const k of skin) places.add(k.at, k.out, k.mm2);
  const room = roomOf(skin.map((k) => k.at), 3 * step), field = roundSkin(places, room, { stepMm: step, stiffMm: sizes.seamStiff * w, missMm: sizes.seamMiss * w }, tick), sure = new Grid(room, step), near = new Near(skin.map((k) => k.at));
  sure.fill((x, y, z) => smooth(1.6 - near.find([x, y, z], 0.5 * w).mm / (0.18 * w)));
  return withSolids((own) => {
    const id = engine.Manifold.reserveIDs(2), size = 4 * Math.max(...[0, 1, 2].map((d) => room.max[d]! - room.min[d]!));
    const below = own(solid(engine, copy, id + 1).intersect(half(engine, own, plus(to.centre, to.up, -seam), scale(to.up, -1), size)));
    const join = own(engine.Manifold.levelSet(([x, y, z]) => Math.min(field.read(x, y, z) - 0.003 * w * sure.read(x, y, z), seam + 0.12 * w - Math.abs(high([x, y, z]))), room, step, 0, 0.001 * w));
    return meshOf(own(own(own(solid(engine, rest, id)).add(join)).add(below)), id, (own_, t) => (own_ ? madeLike(t) : t));
  });
}

/** New skin looks like the skin beside it. */
function lent<M extends TriMesh & { source: Int32Array }>(mesh: M): M {
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), source = mesh.source.slice(), work: number[] = [];
  source.forEach((s, t) => { if (s !== -1) work.push(t); });
  for (const t of work) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && source[u] === -1) { source[u] = madeLike(Math.max(source[t]!, likeOf(source[t]!))); work.push(u); } }
  return { ...mesh, source };
}

export interface TwoHands { mesh: TriMesh & { /** The triangle each came from, or `madeLike` the one it looks like. */ source: Int32Array }; /** How far each arm was turned aside, degrees. */ deg: number; /** There was no room, so an arm or a hand reaches into something now. */ touches: boolean; /** An arm that is a piece of its own, such as a glove, was turned: its seam does not fit any more. */ seam: boolean }
/** `others`: the parts beside it, in the same coordinates. All of it: the hand `good` made whole, the arms turned apart as little as it takes, and its mirror image on the other arm. */
export function partTwoHands(engine: Engine, mesh: TriMesh, found: Omit<FoundHands, 'good'>, good: 1 | 2, sizes: PartHandsSizes, open: OpenSizes, pose: PoseSizes, others: readonly TriMesh[] = [], tick: () => void = () => undefined, up: Vec3 = [0, 0, 1]): TwoHands {
  const { rest, hand, from, to } = partHands(engine, mesh, found, good, sizes, tick), mirror = mirrored(from, to), arms = openArms(rest, from, to, hand, mirror, open, pose, others, tick, up), centre = arms.to(to.centre);
  const whole = giveHand(engine, { positions: arms.positions, indices: rest.indices }, hand, from, { ...to, centre, up: sub(arms.to(plus(to.centre, to.up)), centre) }, sizes, (v) => arms.to(mirror(v)), tick);
  // The copy looks like the place of the hand that it shows.
  const source = whole.source.map((t) => { if (t >= 0) return rest.source[t]!; const like = t === -1 ? -1 : hand.source[likeOf(t)]!; return like < 0 ? -1 : madeLike(like); });
  return { deg: arms.deg, touches: arms.touches, seam: arms.seam, mesh: lent({ ...whole, source }) };
}
