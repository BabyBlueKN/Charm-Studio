/** Room behind the seam of a joint: what each kind of cut gets, measured on the parts, and that nothing else of them changes. */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { BAND_CUT_SIZES, checkMesh, connect, CURVE_CUT_SIZES, cutAlongLoop, cutAtPlane, cutBand, cutLargeSeat, cutPull, gapAt, insideFirst, jointFace, loadEngine, measureJoint, pegBoxes, plateGapAt, roomFor, sealed, TriTree, volume, withRoom, type Engine, type JointMeasure, type RoomAsk, type SourcedMesh, type TriMesh, type Vec3 } from '../src';
import { skinGone, withoutSpecks } from '../src/jointRoom';

const D = splitterDefaults, S = D.jointRoom;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };
const pick = (m: TriMesh, yes: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes([0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as Vec3)));
interface Joint { part: SourcedMesh; rest: SourcedMesh; way: Vec3; ask?: RoomAsk }

const flat = (across = 30): Joint => {
  const m = meshOf(engine.Manifold.cylinder(40, across / 2, across / 2, 96).refineToLength(2)), c = cutAtPlane(engine, m, { normal: [0, 0, 1], point: [0, 0, 20] }), side = (s: number): SourcedMesh => c.parts.find((p) => p.side === s)!.mesh as SourcedMesh;
  return { part: side(1), rest: side(-1), way: [0, 0, 1] };
};
/** Hair round a head of radius 20 on a neck: a bowl whose walls run along the way it goes on. */
const WIDE = { leastAcrossMm: S.leastAcrossMm, gapMm: S.rimMm, pegBevelMm: S.bevelMm };
const pulled = (bevel = true): Joint => {
  const { Manifold: M } = engine, m = meshOf(M.union([M.sphere(20, 96), M.cylinder(26, 9, 9, 48).translate([0, 0, -40])]).refineToLength(1.2)), hair = pick(m, ([x, y, z]) => Math.hypot(x, y, z) > 19.5 && z > -14 && !(y < -6 && Math.abs(x) < 12 && z < 10));
  const c = cutPull(engine, m, hair, { ...D.pull, pegGapMm: D.pegs.gapMm, ...(bevel ? { wide: WIDE } : { gapMm: S.rimMm }) });
  return { part: c.parts.find((p) => p.chosen)!.mesh, rest: c.parts.find((p) => !p.chosen)!.mesh, way: c.way, ask: { keep: pegBoxes(c, D.pegs.gapMm, D.pull.endGapMm) } };
};
/** A post that enters a round trunk: the edge is a saddle. */
const bent = (): Joint => {
  const { Manifold: M } = engine, m = meshOf(M.union([M.cylinder(80, 14, 14, 96, true), M.cylinder(45, 12, 12, 64).rotate([0, 90, 0])]).refineToLength(1.5)), edge = Array.from({ length: 60 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 60, y = 12 * Math.cos(a), z = 12 * Math.sin(a); return [Math.sqrt(196 - y * y), y, z]; });
  const [piece, rest] = cutAlongLoop(engine, m, edge, { ...CURVE_CUT_SIZES, ...D.curveCut }, [1, 0, 0]).parts;
  return { part: piece.mesh, rest: rest.mesh, way: [1, 0, 0] };
};
/** A dome on a disc: the disc beyond the dome comes off downward, as a ring. */
const band = (): Joint => {
  const { Manifold: M } = engine, m = meshOf(M.union([M.cylinder(6, 20, 20, 96), M.sphere(15, 96).translate([0, 0, 6]).trimByPlane([0, 0, 1], 0)]).refineToLength(1.5)), line = Array.from({ length: 90 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 90; return [15 * Math.cos(a), 15 * Math.sin(a), 6]; });
  const [ring, middle] = cutBand(engine, m, line, [0, 0, 1], BAND_CUT_SIZES).parts;
  return { part: ring.mesh, rest: middle.mesh, way: [0, 0, -1] };
};
/** A belly: a round field of skin on a ball, with its own taper. */
const tapered = (): Joint => {
  const g = meshOf(engine.Manifold.sphere(25, 96).refineToLength(1.2)), m = { ...g, source: Int32Array.from({ length: g.indices.length / 3 }, (_, t) => t) }, c = cutLargeSeat(engine, m, pick(m, ([, , z]) => z > 18), { ...D.curveCut, ...D.largeSeat, gapMm: D.pegs.gapMm });
  return { part: c.parts.find((p) => p.chosen)!.mesh as SourcedMesh, rest: c.parts.find((p) => !p.chosen)!.mesh as SourcedMesh, way: c.way };
};
const make = ({ part, rest, way, ask }: Joint) => withRoom(engine, rest, part, S, { way, ...ask }), measure = ({ part, rest, way, ask }: Joint): JointMeasure => measureJoint(part, rest, S, { way, ...ask })!;
/** How far the part goes on until something touches, deep inside and at least so far off its pegs. */
function touchAway({ part, rest, way, ask }: Joint, made: SourcedMesh, offMm: number): number {
  const list = [...rest.source.keys()].filter((t) => rest.source[t] !== -1), skin = new TriTree(rest.positions, Uint32Array.from(list.flatMap((t) => [0, 1, 2].map((k) => rest.indices[3 * t + k]!)))), tree = new TriTree(made.positions, made.indices), on = way.map((v) => -v) as Vec3;
  let least = Infinity, looked = 0;
  part.source.forEach((s, t) => {
    if (s !== -1) return;
    const c = [0, 1, 2].map((d) => [0, 1, 2].reduce((n, k) => n + part.positions[3 * part.indices[3 * t + k]! + d]! / 3, 0)) as Vec3;
    if (skin.nearest(...c, 9) < S.bandMm + S.rampMm || ask!.keep!.some((b) => b.axes.every((a, k) => Math.abs(a.reduce((n, v, d) => n + v * (c[d]! - b.at[d]!), 0)) < b.half[k]! + offMm))) return;
    looked++;
    tree.ray(c.map((v, k) => v - 0.02 * on[k]!) as Vec3, on, (_t, far, side) => { if (side < 0) least = Math.min(least, far - 0.02); }, 3);
  });
  expect(looked).toBeGreaterThan(1000);
  return least;
}
/** Places of the skin that went, further from the seam than its rim may be open. */
function gone(rest: SourcedMesh, made: SourcedMesh): Vec3[] {
  const line: number[] = [], n = rest.positions.length / 3, hidden = new Set<number>(), p = rest.positions, x = rest.indices, own = new Map([...rest.source.keys()].filter((t) => rest.source[t] !== -1).map((t) => [rest.source[t]!, t]));
  rest.source.forEach((s, t) => { if (s === -1) for (let k = 0; k < 3; k++) hidden.add(x[3 * t + k]! * n + x[3 * t + ((k + 1) % 3)]!); });
  rest.source.forEach((s, t) => { if (s !== -1) for (let k = 0; k < 3; k++) { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!, c = 3 * x[3 * t + ((k + 2) % 3)]!; if (hidden.has((b / 3) * n + a / 3)) line.push(p[a]!, p[a + 1]!, p[a + 2]!, p[b]!, p[b + 1]!, p[b + 2]!, ...[0, 1, 2].map((d) => p[a + d]! + 0.001 * (p[c + d]! - p[a + d]!))); } });
  return skinGone(rest, { ...made, source: made.source.map((s) => (s === -1 ? -1 : own.get(s)!)) }, new TriTree(Float32Array.from(line), Uint32Array.from({ length: line.length / 3 }, (_, i) => i)), 2 * S.rimMm + 0.03);
}
/** Every triangle of the skin that lies away from the seam is there still, corner for corner. */
function skinKept(before: SourcedMesh, after: SourcedMesh, awayMm: number): void {
  const key = ({ positions: p, indices: x }: TriMesh, t: number): string => [0, 1, 2].map((k) => [0, 1, 2].map((c) => p[3 * x[3 * t + k]! + c]!).join()).sort().join(';'), there = new Set([...after.source.keys()].filter((t) => after.source[t]! >= 0).map((t) => `${after.source[t]} ${key(after, t)}`)), seam: Vec3[] = [];
  const made = new Set<number>();
  before.source.forEach((s, t) => { if (s === -1) for (let k = 0; k < 3; k++) made.add(before.indices[3 * t + k]!); });
  before.source.forEach((s, t) => { if (s !== -1) for (let k = 0; k < 3; k++) { const v = before.indices[3 * t + k]!; if (made.has(v)) seam.push([0, 1, 2].map((c) => before.positions[3 * v + c]!) as Vec3); } });
  let looked = 0;
  before.source.forEach((s, t) => {
    if (s < 0) return;
    const corners = [0, 1, 2].map((k) => { const v = 3 * before.indices[3 * t + k]!; return [0, 1, 2].map((c) => before.positions[v + c]!); });
    if (corners.some((q) => seam.some((o) => Math.hypot(q[0]! - o[0], q[1]! - o[1], q[2]! - o[2]) < awayMm))) return;
    looked++;
    if (!there.has(`${s} ${key(before, t)}`)) throw new Error(`Skin ${s} away from the seam changed.`);
  });
  expect(looked).toBeGreaterThan(200);
}

describe('what a joint gets', () => {
  it('has the sizes the owner chose after a test print: 0.15 mm at the rim, 0.25 mm hidden in a large bowl', () => {
    expect([S.rimMm, S.bowlMm]).toEqual([0.15, 0.25]);
  });
  it('goes by how large and how bent it is', () => {
    expect(roomFor({ areaMm2: 20, acrossMm: 5, bent: 0.4 }, S)).toBeNull();
    expect(roomFor({ areaMm2: 700, acrossMm: 30, bent: 0 }, S)).toEqual({ rimMm: 0, roomMm: S.flatMm });
    expect(roomFor({ areaMm2: 1500, acrossMm: 44, bent: 0.38 }, S)).toEqual({ rimMm: S.rimMm, roomMm: S.bowlMm });
    const small = roomFor({ areaMm2: 80, acrossMm: 10, bent: 0.38 }, S)!;
    expect(small.roomMm).toBeGreaterThan(S.flatMm);
    expect(small.roomMm).toBeLessThan(S.bowlMm);
  });
  it('the gap: nothing at the seam, the rim in the band, all of it behind the ramp, and no more than the wall allows', () => {
    const room = { rimMm: S.rimMm, roomMm: S.bowlMm };
    expect(gapAt(0, 0, room, S)).toBeLessThan(0);
    expect(gapAt(0, 1, room, S)).toBe(S.rimMm); // along the way in it goes through to the skin
    expect(gapAt(0.8, 0, room, S)).toBeCloseTo(S.rimMm, 6);
    expect(gapAt(S.bandMm + S.rampMm, 0, room, S)).toBeCloseTo(S.bowlMm, 6);
    expect(gapAt(Infinity, 0, room, S)).toBeCloseTo(S.bowlMm, 6);
    for (let d = 0; d < 4; d += 0.05) { expect(gapAt(d + 0.05, 0, room, S)).toBeGreaterThanOrEqual(gapAt(d, 0, room, S) - 1e-9); expect(gapAt(d, 0, room, S)).toBeLessThanOrEqual(Math.max(S.rimMm, d - S.wallMm) + 1e-9); }
    expect(gapAt(S.bandMm - 0.01, 0, { rimMm: 0, roomMm: S.flatMm }, S)).toBeLessThan(0);
  });
});

describe('room behind the seam', () => {
  it.each([['flat', flat, 0, S.flatMm], ['pulled straight off', pulled, S.rimMm, S.bowlMm], ['bent', bent, D.curveCut.gapMm, S.bowlMm], ['band', band, BAND_CUT_SIZES.gapMm, S.bowlMm], ['tapered', tapered, D.pegs.gapMm, null]] as const)('%s: the seam closes first, the room is there, and nothing else changes', (_, build, rim, inside) => {
    const joint = build(), was = measure(joint), r = make(joint);
    // A taper has its room from its own cut, and its edge is too sharp to take more off: it stays as it is, and all below holds for it.
    expect(r.why).toBe(inside === null ? 'narrow' : null);
    const now = measure({ ...joint, rest: r.mesh });
    expect([checkMesh(engine, r.mesh).ready, sealed(r.mesh)]).toEqual([true, true]);
    expect(now.rimMm!).toBeGreaterThan(rim - 0.03);
    expect(now.rimMm!).toBeLessThan(rim + 0.05);
    // A taper has as much room at its floor from the start.
    if (inside === null) expect(now.insideMm!).toBeGreaterThan(was.insideMm! - 0.001);
    else if (!r.why) expect(now.insideMm!).toBeCloseTo(r.room.roomMm, 1);
    // Pushed on, the seam touches, and behind it there is still room by then, more than before.
    expect(now.touchRimMm!).toBeLessThan(0.02);
    // Right beside a peg, which is left alone with what it stands on, a few places keep the room of the cut; everywhere else there is more.
    expect(now.touchInsideMm!).toBeGreaterThan(now.touchRimMm! + (joint.ask?.keep ? S.rimMm - 0.01 : 0.15));
    if (joint.ask?.keep) expect(touchAway(joint, r.mesh, 1)).toBeGreaterThan(S.rimMm + 0.01);
    // Not the middle one alone: nineteen of twenty places inside have most of it.
    if (inside !== null) expect(now.insideLeastMm!).toBeGreaterThan(0.6 * inside);
    expect(now.touchInsideMm!).toBeGreaterThan(was.touchInsideMm! - 0.001);
    // Only the hidden face gave way: as much as is told, and no more than a skin of it.
    expect(volume(joint.rest) - volume(r.mesh)).toBeCloseTo(r.why ? 0 : r.takenMm3, 1);
    if (!r.why) expect(r.takenMm3).toBeLessThan(r.room.roomMm * r.face.areaMm2 * 1.2);
    skinKept(joint.rest, r.mesh, 1.5);
    // And up to the seam: every place of the skin further from it than the rim is open is still there.
    expect(gone(joint.rest, r.mesh)).toEqual([]);
  });
  it('skin that is seen beside a joint is never carved, though the other part lies against it', () => {
    // A plug that fits a socket all round; on one side the wall above the middle is skin that is seen.
    const { Manifold: M } = engine, plug = M.cube([20, 20, 20], true).translate([0, 0, 12]), shown = ([x, y, z]: Vec3): boolean => x > 9.99 && Math.abs(y) < 4 && z > 6;
    const cut = (m: Manifold, hidden: (c: Vec3) => boolean): SourcedMesh => { const q = meshOf(m.refineToLength(1)), made = pick(q, (c) => hidden(c) && !shown(c)); return { ...q, source: Int32Array.from(made, (h, t) => (h ? -1 : t)) }; };
    const rest = cut(M.cube([26, 26, 12], true).translate([0, 0, 6]).subtract(plug), ([x, y, z]) => Math.abs(x) < 10.001 && Math.abs(y) < 10.001 && z > 1.999 && z < 11.999), r = make({ part: cut(plug, ([, , z]) => z < 11.999), rest, way: [0, 0, 1] });
    expect(r.why).toBeNull();
    expect(gone(rest, r.mesh)).toEqual([]);
    // It is a check of its own: with such a piece missing it names the place.
    const less = [...rest.source.keys()].filter((t) => !(rest.source[t] !== -1 && shown([0, 1, 2].map((k) => [0, 1, 2].reduce((n, c) => n + rest.positions[3 * rest.indices[3 * t + c]! + k]! / 3, 0)) as Vec3))), holed = { positions: rest.positions, indices: Uint32Array.from(less.flatMap((t) => [0, 1, 2].map((k) => rest.indices[3 * t + k]!))), source: Int32Array.from(less) };
    expect(skinGone(rest, holed, null, 0.3).length).toBeGreaterThan(100);
  });
  it('a hidden face of another cut close by does not count for the joint', () => {
    // The upper one was cut once more, upright, right through the joint: that face ends at the lower one, and looks past it.
    const { part, rest } = flat(), half = (m: Manifold): SourcedMesh => { const q = meshOf(m.refineToLength(0.4)), made = pick(q, ([x, y, z]) => (Math.abs(z - 20) < 1e-4 || Math.abs(x) < 1e-4) && Math.hypot(x, y) < 14.95); return { ...q, source: Int32Array.from(made, (h, t) => (h ? -1 : t)) }; };
    const upper = half(engine.Manifold.cylinder(20, 15, 15, 96).translate([0, 0, 20]).trimByPlane([1, 0, 0], 0)), whole = jointFace(part, rest)!, face = jointFace(upper, rest)!;
    expect(face.areaMm2).toBeCloseTo(whole.areaMm2 / 2, -1);
    expect(face.bent).toBeLessThan(0.001);
  });
  it('the peg of a part that comes straight off keeps its size and its room', () => {
    const joint = pulled(), r = make(joint), [box] = joint.ask!.keep!, inside = (m: TriMesh): number => {
      const w = 2 * box!.half[0], cell = engine.Manifold.cube([w, w, 2 * (box!.half[2] - 4)], true).translate([0, 0, 2]), g = new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices })), [u, v, z] = box!.axes, at = box!.at;
      return g.intersect(cell.transform([...u, 0, ...v, 0, ...z, 0, ...at, 1] as Parameters<Manifold['transform']>[0])).volume();
    };
    expect(r.why).toBeNull();
    expect(inside(joint.rest)).toBeGreaterThan(100);
    expect(inside(r.mesh)).toBeCloseTo(inside(joint.rest), 3);
  });
  it('the tip of such a peg leans in, and nothing else changes with that', () => {
    const plain = pulled(false), tipped = pulled(), off = volume(plain.rest) - volume(tipped.rest), wide = 2 * plain.ask!.keep![0]!.half[0];
    expect(volume(tipped.part)).toBeCloseTo(volume(plain.part), 6);
    // Half of a wedge all round: about its width times 4, its height times half of that.
    expect(off).toBeGreaterThan(1.2 * wide * S.bevelMm ** 2);
    expect(off).toBeLessThan(2.1 * wide * S.bevelMm ** 2);
    expect([checkMesh(engine, tipped.rest).ready, sealed(tipped.rest)]).toEqual([true, true]);
  });
  it('a small part that comes straight off keeps the peg and the room it had before', () => {
    const { Manifold: M } = engine, m = meshOf(M.union(M.cylinder(12, 9, 9, 64), M.cylinder(8, 2.6, 2.6, 48).translate([0, 0, 11])).refineToLength(0.8)), on = pick(m, ([, , z]) => z > 12.01), sizes = { ...D.pull, pegGapMm: D.pegs.gapMm };
    const [was, now] = [cutPull(engine, m, on, sizes), cutPull(engine, m, on, { ...sizes, wide: WIDE })];
    expect(was.pegs.length).toBeGreaterThan(0);
    expect(now.pegs).toEqual(was.pegs);
    now.parts.forEach((p, i) => { expect(p.mesh.positions).toEqual(was.parts[i]!.mesh.positions); expect(p.mesh.indices).toEqual(was.parts[i]!.mesh.indices); });
  });
  it('a joint under 6 mm across stays just as it was, and says why', () => {
    const joint = flat(5), r = make(joint);
    expect(r.why).toBe('small');
    expect(r.mesh).toBe(joint.rest);
    expect(jointFace(joint.part, joint.rest)!.acrossMm).toBeCloseTo(5, 1);
  });
  it('the same joint comes out the same twice', () => {
    const joint = flat(), [a, b] = [make(joint).mesh, make(joint).mesh];
    expect(a.positions).toEqual(b.positions);
    expect(a.indices).toEqual(b.indices);
  });
});

describe('the check before printing', () => {
  type Parts = { mesh: SourcedMesh; ways: Vec3[] }[];
  /** `ways[k]`: how the part comes off part `k` of those after it. */
  const look = (list: Parts) => { const run = insideFirst(list, (i, k) => (k > i ? (list[i]!.ways[k - i - 1] ?? null) : null), S); let r = run.next(); while (!r.done) r = run.next(); return r.value; };
  /** A post on a post, cut through by hand: the lower one may have a boss in the middle that stands up. */
  const posts = (bossMm: number): Parts => {
    const { Manifold: M } = engine, low = 20 + bossMm, cut = (m: Manifold): SourcedMesh => { const q = meshOf(m.refineToLength(1.5)), hidden = pick(q, ([x, y, z]) => z > 19.9 && z < low + 0.01 && Math.hypot(x, y) < 14.9); return { ...q, source: Int32Array.from(hidden, (h, t) => (h ? -1 : t)) }; };
    const foot = M.cylinder(20, 15, 15, 96), rest = bossMm ? foot.add(M.cylinder(low, 8, 8, 64)) : foot;
    return [{ mesh: cut(M.cylinder(15, 15, 15, 96).translate([0, 0, low])), ways: [[0, 0, 1]] }, { mesh: cut(rest), ways: [] }];
  };
  it('names a joint that touches inside first', () => {
    const [f, ...more] = look(posts(0.2));
    expect(more).toEqual([]);
    expect(f).toMatchObject({ kind: 'inside-first', part: 0, other: 1 });
    expect(f!.mm).toBeCloseTo(0.2, 2);
    expect(Math.hypot(f!.centre[0], f!.centre[1])).toBeLessThan(8.1);
    expect(f!.face.indices.length).toBeGreaterThan(0);
  });
  it('names it also where the seam stands open further than faces of a joint are apart', () => {
    for (const mm of [0.7, 1.5]) { const [f] = look(posts(mm)); expect(f).toMatchObject({ kind: 'inside-first', part: 0, other: 1 }); expect(f!.mm).toBeCloseTo(mm, 2); }
  });
  it('and none that closes at its seam or touches all over', () => {
    expect(look(posts(0))).toEqual([]);
    const { part, rest, way } = flat(), { mesh } = withRoom(engine, rest, part, S, { way });
    expect(look([{ mesh: part, ways: [way] }, { mesh, ways: [] }])).toEqual([]);
  });
  it('tries each joint along its own way on, whatever was cut after it', () => {
    // Beside the two posts a third part, that a later cut took off the upper one sideways.
    const [top, foot] = posts(0.2) as [Parts[number], Parts[number]], chip = { mesh: { ...meshOf(engine.Manifold.cube([4, 4, 4]).translate([15, 0, 25])), source: new Int32Array(12) }, ways: [] };
    expect(look([{ ...top, ways: [[1, 0, 0], [0, 0, 1]] }, chip, foot])).toMatchObject([{ kind: 'inside-first', part: 0, other: 2 }]);
    // A pair whose way is not known is not guessed at.
    expect(look([{ ...top, ways: [] }, foot])).toEqual([]);
  });
});

describe('what lies behind the face of a cut', () => {
  /** The flat joint, with a slit in the part that stays from side to side, `under` mm below its face and as high as `high`. */
  const slit = (under: number, high: number): Joint => {
    const j = flat(), { positions, indices } = j.rest, cut = new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices })).subtract(engine.Manifold.cube([40, 8, high], true).translate([0, 0, 20 - under - high / 2])), m = meshOf(cut), { positions: p, indices: x } = m;
    const source = Int32Array.from({ length: x.length / 3 }, (_, t) => { const c = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3); return c[2]! > 20 - under - high - 0.001 && Math.hypot(c[0]!, c[1]!) < 14.9 ? -1 : t; });
    return { ...j, rest: { ...m, source } };
  };
  /** The height of the hidden face of a part at places along a line across the slit. */
  const heights = (m: TriMesh): number[] => Array.from({ length: 81 }, (_, i) => {
    const x = 0.37, y = -10 + i / 4;
    let top = -Infinity;
    for (let t = 0; 3 * t < m.indices.length; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => m.positions[3 * m.indices[3 * t + k]! + d]!)) as [Vec3, Vec3, Vec3], area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-9) continue;
      const g = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, h = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
      if (g >= 0 && h >= 0 && g + h <= 1) top = Math.max(top, a[2] + g * (b[2] - a[2]) + h * (c[2] - a[2]));
    }
    return top;
  });
  /** What that joint was cut from: solid. */
  const whole = (): TriMesh => meshOf(engine.Manifold.cylinder(40, 15, 15, 96));
  it('a flake that the cut made is no wall: the room goes on evenly over it', () => {
    const joint = slit(0.02, 0.05), r = make({ ...joint, ask: { before: whole() } });
    expect(r.why).toBeNull();
    const all = heights(r.mesh);
    expect([Math.max(...all) < 20 - S.flatMm + 0.02, Math.min(...all) > 20 - S.flatMm - 0.02]).toEqual([true, true]);
  });
  it('a sheet that is a wall stays as thick as it was, and the room beside it begins gently', () => {
    const r = make(slit(0.7, 0.05));
    expect(r.why).toBeNull();
    const all = heights(r.mesh);
    expect(Math.min(...all.slice(28, 53))).toBeGreaterThan(19.98);
    expect(Math.min(...all)).toBeLessThan(20 - S.flatMm + 0.02);
    // Every quarter of a millimetre, and nowhere a step.
    for (let i = 1; i < all.length; i++) expect(Math.abs(all[i]! - all[i - 1]!)).toBeLessThan(0.1);
  });
  it('a thin sheet that was there before is one: it is never carved, nor is any where that is not known', () => {
    // The sheet, over a slit that the model had: 0.25 mm, and as thin as a flake.
    for (const under of [0.25, 0.02]) {
      const joint = slit(under, 0.05), { positions, indices } = joint.rest, before = meshOf(engine.Manifold.union(new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices })), engine.Manifold.cylinder(20, 15, 15, 96).translate([0, 0, 20])));
      for (const ask of [{ before }, {}]) {
        const r = make({ ...joint, ask });
        expect(r.why).toBeNull();
        expect(Math.min(...heights(r.mesh).slice(28, 53))).toBeGreaterThan(19.99);
      }
    }
    // Over a slit that is not solid before, 0.25 mm is a wall even when the cut made it.
    expect(Math.min(...heights(make({ ...slit(0.25, 0.05), ask: { before: whole() } }).mesh).slice(28, 53))).toBeGreaterThan(19.99);
  });
});

describe('the least wall', () => {
  /** A square plug in a square socket, 20 mm wide, whose walls are so thick: the plug fits without any room. `half`: only one of the two triangles of each side of the plug is of the cut, so that the joint ends in the middle of a wall. */
  const socket = (wallMm: number, half = false): Joint => {
    const { Manifold: M } = engine, cut = (m: Manifold, hidden: (c: Vec3) => boolean): SourcedMesh => { const q = meshOf(m), made = pick(q, hidden); return { ...q, source: Int32Array.from(made, (h, t) => (h ? -1 : t)) }; };
    const inside = ([x, y, z]: Vec3): boolean => Math.abs(x) < 10.001 && Math.abs(y) < 10.001 && z > 1.999 && z < 11.999;
    const block = M.cube([20 + 2 * wallMm, 20 + 2 * wallMm, 12], true).translate([0, 0, 6]), plug = M.cube([20, 20, 20], true).translate([0, 0, 12]);
    return { part: cut(plug, ([, , z]) => z < (half ? 11.999 : 21)), rest: cut(block.subtract(plug), inside), way: [0, 0, 1] };
  };
  /** The thinnest place of the wall on one side, away from the corners. */
  const thinnest = (m: TriMesh): number => {
    const tree = new TriTree(m.positions, m.indices);
    let least = Infinity;
    for (let z = 3; z < 11.9; z += 0.3) for (let y = -8; y <= 8; y += 0.5) { const at: number[] = []; tree.ray([20, y, z], [-1, 0, 0], (_, s) => { at.push(s); }, 15); at.sort((a, b) => a - b); least = Math.min(least, at.find((s) => s > at[0]! + 0.01)! - at[0]!); }
    return least;
  };
  it.each([[0.85, false], [1, false], [0.85, true]])('a wall of %s mm never gets thinner than it may be, at the seam as well (joint ends in the middle of it: %s)', (wallMm, half) => {
    const joint = socket(wallMm, half), r = make(joint);
    expect(thinnest(joint.rest)).toBeCloseTo(wallMm, 3);
    expect(thinnest(r.mesh)).toBeGreaterThan(S.wallMm - 0.005);
    // The floor has 2 mm under it, and gets its room; the sides have it only where they can spare what the band wants.
    expect(r.why).toBeNull();
    expect('thin' in r).toBe(wallMm < 1);
  });
  it.each([-3.1, 0.4, 2.7, 5.05])('a groove too narrow to be met by the places looked at first is found on what was made, and keeps its wall (at %s mm)', (y) => {
    const joint = socket(3), { Manifold: M } = engine, plug = M.cube([20, 20, 20], true).translate([0, 0, 12]);
    // From the outside, 0.12 mm wide, down to 0.85 mm of the 3 mm wall.
    const rest = meshOf(M.cube([26, 26, 12], true).translate([0, 0, 6]).subtract(plug).subtract(M.cube([2.15, 0.12, 6], true).translate([10.85 + 1.075, y, 7]))), hidden = pick(rest, ([a, b, z]) => Math.abs(a) < 10.001 && Math.abs(b) < 10.001 && z > 1.999 && z < 11.999);
    const r = make({ ...joint, rest: { ...rest, source: Int32Array.from(hidden, (h, t) => (h ? -1 : t)) } }), tree = new TriTree(r.mesh.positions, r.mesh.indices);
    let least = Infinity;
    for (let z = 5; z < 9; z += 0.2) for (const d of [-0.04, 0, 0.04]) { const at: number[] = []; tree.ray([10.85 + 0.05, y + d, z], [-1, 0, 0], (_, far) => { at.push(far); }, 3); at.sort((v, w) => v - w); least = Math.min(least, at.at(-1)! - at[0]!); }
    expect(least).toBeGreaterThan(S.wallMm - 0.005);
    expect(least).toBeLessThan(0.86);
    expect(r.why).toBeNull();
  });
  it('nor behind triangles far smaller than a printed line', () => {
    // The same groove, its floor in triangles of under 0.001 mm2.
    const joint = socket(3), { Manifold: M } = engine, plug = M.cube([20, 20, 20], true).translate([0, 0, 12]), floor = M.cube([1, 0.06, 0.6], true).refineToLength(0.04).translate([11.35, 0.4, 7]);
    const rest = meshOf(M.cube([26, 26, 12], true).translate([0, 0, 6]).subtract(plug).subtract(M.union(floor, M.cube([2, 0.06, 0.6], true).translate([12.2, 0.4, 7])))), hidden = pick(rest, ([a, b, z]) => Math.abs(a) < 10.001 && Math.abs(b) < 10.001 && z > 1.999 && z < 11.999);
    const r = make({ ...joint, rest: { ...rest, source: Int32Array.from(hidden, (h, t) => (h ? -1 : t)) } }), tree = new TriTree(r.mesh.positions, r.mesh.indices);
    expect(r.why).toBeNull();
    let least = Infinity;
    for (let z = 6.75; z < 7.26; z += 0.05) for (const d of [-0.02, 0.001, 0.02]) { const at: number[] = []; tree.ray([10.9, 0.4 + d, z], [-1, 0, 0], (_, far) => { at.push(far); }, 3); at.sort((v, w) => v - w); least = Math.min(least, at.at(-1)! - at[0]!); }
    expect(least).toBeGreaterThan(S.wallMm - 0.005);
    expect(least).toBeLessThan(0.86);
  });
  it('a wall with enough to spare has all its room, and nothing is said', () => {
    const r = make(socket(3));
    expect(r.why).toBeNull();
    expect('thin' in r).toBe(false);
    expect(thinnest(r.mesh)).toBeLessThan(3 - S.rimMm + 0.02);
  });
});

describe('large joints', () => {
  /** About the x axis. */
  const tilted = ([x, y, z]: Vec3, deg: number): Vec3 => { const a = (deg * Math.PI) / 180; return [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]; };
  /** Two blocks on each other, or leaning. Each face is two triangles, as on a plain box. */
  const blocks = (acrossMm: number, deg = 0): Joint => {
    const one = (z: number): SourcedMesh => { const m = meshOf(engine.Manifold.cube([acrossMm, acrossMm, 20], true).translate([0, 0, z]).rotate([deg, 0, 0])), hidden = pick(m, (c) => Math.abs(tilted(c, -deg)[2]) < 0.001); return { ...m, source: Int32Array.from(hidden, (h, t) => (h ? -1 : t)) }; };
    return { part: one(10), rest: one(-10), way: tilted([0, 0, 1], deg) };
  };
  /** The height of a face at many places away from its edge. */
  const depths = (m: TriMesh, acrossMm: number, many: number, deg = 0): number[] => {
    const p = m.positions, tree = new TriTree(p.map((_, i) => tilted([p[i - (i % 3)]!, p[i - (i % 3) + 1]!, p[i - (i % 3) + 2]!], -deg)[i % 3]!), m.indices), half = acrossMm / 2 - 6;
    return Array.from({ length: many ** 2 }, (_, i) => { let s = Infinity; tree.ray([-half + (2 * half * ((i % many) + 0.37)) / many, -half + (2 * half * (Math.floor(i / many) + 0.41)) / many, 5], [0, 0, -1], (_t, far) => { s = Math.min(s, far); }, 40); return s - 5; });
  };
  it('a face of 150 mm has the same room everywhere, however few triangles it is made of', () => {
    const joint = blocks(150), r = make(joint), all = depths(r.mesh, 150, 120);
    expect(r.why).toBeNull();
    expect(Math.min(...all)).toBeGreaterThan(S.flatMm - 0.02);
    expect(Math.max(...all)).toBeLessThan(S.flatMm + 0.02);
  }, 180000);
  it('one that needs more than one grid is worked on in tiles, and closes without a step between them', () => {
    const joint = blocks(170, 45), real = engine.Manifold.levelSet, sizes: number[] = [];
    // Only how large each is gets kept: a spy would keep the grids themselves.
    engine.Manifold.levelSet = (field, bounds, step, ...more) => { sizes.push([0, 1, 2].reduce((n, k) => n * ((bounds.max[k]! - bounds.min[k]!) / step + 2), 1)); return real(field, bounds, step, ...more); };
    let r: ReturnType<typeof make>;
    try { r = make(joint); } finally { engine.Manifold.levelSet = real; }
    expect(r.why).toBeNull();
    expect(sizes.length).toBeGreaterThan(20);
    expect(Math.max(...sizes)).toBeLessThan(1e6);
    expect([checkMesh(engine, r.mesh).ready, sealed(r.mesh)]).toEqual([true, true]);
    const all = depths(r.mesh, 170, 150, 45);
    expect([Math.min(...all) > S.flatMm - 0.04, Math.max(...all) < S.flatMm + 0.02]).toEqual([true, true]);
  }, 300000);
  it('one larger than any that is printed in one piece is left snug and says so, instead of taking all memory', () => {
    const joint = blocks(400), r = make(joint);
    expect(r.why).toBe('large');
    expect(r.mesh).toBe(joint.rest);
  });
  it('the inside of a large bowl has room right across the edges of the tiles', () => {
    const { Manifold: M } = engine, ball = M.sphere(80, 320), side = (m: Manifold): SourcedMesh => { const g = meshOf(m); return { ...g, source: Int32Array.from(pick(g, (c) => Math.abs(Math.hypot(...c) - 80) < 0.6), (v, t) => (v ? -1 : t)) }; };
    const part = side(ball), rest = side(M.cube([192, 192, 128], true).translate([0, 0, -48]).subtract(ball)), r = make({ part, rest, way: [0, 0, 1] }), m = measure({ part, rest: r.mesh, way: [0, 0, 1] });
    expect(r.why).toBeNull();
    expect(m.insideMm).toBeGreaterThan(S.bowlMm - 0.03);
    // Where the tools of two tiles cross, a fold of a few thousandths was taken for a thin wall, and the place around it was left snug.
    expect(m.touchInsideMm).toBeGreaterThan(0.6 * S.bowlMm);
  }, 600000);
});

describe('no room is lost without a word', () => {
  it('a face that stays snug beside many small slits is said to be so, also where most of its walls are thick', () => {
    const block = (z: number, slits: boolean): SourcedMesh => {
      const { Manifold: M } = engine, all = M.cube([40, 40, 20], true).translate([0, 0, z]), cut = slits ? all.subtract(M.union(Array.from({ length: 12 }, (_, i) => M.cube([0.4, 36, 0.2], true).translate([-16.5 + 3 * i, 0, -0.5])))) : all, g = meshOf(cut);
      return { ...g, source: Int32Array.from(pick(g, (c) => Math.abs(c[2]) < 1 && Math.max(Math.abs(c[0]), Math.abs(c[1])) < 19.99), (v, t) => (v ? -1 : t)) };
    };
    const part = block(10, false), way: Vec3 = [0, 0, 1], good = make({ part, rest: block(-10, false), way }), bad = make({ part, rest: block(-10, true), way });
    expect([good.why, bad.why]).toEqual([null, null]);
    expect([good, bad].map((r) => 'thin' in r && !!r.thin)).toEqual([false, true]);
  }, 180000);
  it('tells where a thin edge with skin on it came loose, so that only that place is left out', () => {
    const { Manifold: M } = engine, local = (m: Manifold, made: (c: Vec3) => boolean): SourcedMesh => { const g = meshOf(m); return { ...g, source: Int32Array.from(pick(g, made), (v, t) => (v ? -1 : t)) }; };
    const before = local(M.cube([10, 10, 10]), () => false), skin = Int32Array.from({ length: before.indices.length / 3 }, (_, t) => t), flake = M.cube([2, 2, 0.05]).translate([0, 0, 10.2]), low = (c: Vec3): boolean => Math.abs(c[2] - 10.2) < 1e-6;
    const got = withoutSpecks(local(M.union([M.cube([10, 10, 10]), flake]), low), before, skin);
    expect(Array.isArray(got)).toBe(true);
    expect((got as Vec3[]).every((q) => low(q) && q[0] < 2 && q[1] < 2)).toBe(true);
    // Without any skin on it, it is a speck and goes.
    expect(withoutSpecks(local(M.union([M.cube([10, 10, 10]), flake]), (c) => c[2] > 10.1), before, skin)).toMatchObject({ source: { length: 12 } });
  });
});

/** A head whose back is cut flat, `backMm` behind its middle, in hair of 5 mm: that flat face goes on the plate. */
const flatBack = (backMm: number, gapMm: number): Joint & { down: Vec3 } => {
  const { Manifold: M } = engine, ball = (r: number): Manifold => M.sphere(r, 128).trimByPlane([0, 0, 1], -backMm - (r - 20)), tag = (m: Manifold, hidden: (c: Vec3) => boolean): SourcedMesh => { const g = meshOf(m.refineToLength(1)), yes = pick(g, hidden); return { ...g, source: Int32Array.from(yes, (v, t) => (v ? -1 : t)) }; };
  return { part: tag(ball(20), ([, , z]) => z < 0), rest: tag(M.sphere(25, 128).trimByPlane([0, 0, -1], 0).subtract(ball(20 + gapMm)), ([x, y, z]) => z < -1e-4 && Math.hypot(x, y, z) < 22 && z > -backMm - 1), way: [0, 0, 1], down: [0, 0, -1] };
};
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** The part as it is printed on its back: the first `highMm` come out `wideMm` wider all round. */
const printed = (part: TriMesh, backMm: number, wideMm = 0.3, highMm = 0.3): Manifold => { const m = solidOf(part); return m.add(m.slice(-backMm + highMm / 2).offset(wideMm, 'Round').extrude(highMm).translate([0, 0, -backMm])); };
/** How far a part still stands out when it first runs into the other on its way in, mm: 0 when it goes home. */
const standsOut = (part: Manifold, rest: TriMesh): number => { const to = solidOf(rest); for (let mm = 6; mm > 0; mm = Math.round(20 * mm - 1) / 20) if (part.translate([0, 0, mm - 0.05]).intersect(to).volume() > 0.01) return mm; return 0; };

describe('round the edge of a face that is printed on the plate', () => {
  it('the gap: widest at that edge, less further off, nothing beyond, and the band along the seam stays as it is', () => {
    expect([0, 1.2, 3, 6].map((mm) => plateGapAt(mm, 20, S))).toEqual([0.5, 0.5, 0.35, 0.2]);
    expect(plateGapAt(2.1, 20, S)).toBeCloseTo(0.425, 6);
    expect(plateGapAt(6.1, 20, S)).toBeLessThan(0);
    for (const under of [0, 0.5, S.bandMm]) expect(plateGapAt(0, under, S)).toBeLessThanOrEqual(0);
    for (let mm = 0; mm < 7; mm += 0.1) expect(plateGapAt(mm + 0.1, 20, S)).toBeLessThanOrEqual(plateGapAt(mm, 20, S));
  });
  it.each([['a cut with a gap of its own', S.rimMm], ['a cut without a gap', 0]])('a first layer that comes out 0.3 mm wider jams without it, and goes home with it: %s', (_, gapMm) => {
    const back = 8, { part, rest, way, down } = flatBack(back, gapMm), room = withRoom(engine, rest, part, S, { way });
    expect(room.why).toBeNull();
    const wide = printed(part, back), more = withRoom(engine, room.mesh, part, S, { way, plain: rest, plate: down });
    expect(more.why).toBeNull();
    expect('thin' in more).toBe(false);
    expect(standsOut(solidOf(part), room.mesh)).toBe(0);
    expect(standsOut(wide, room.mesh)).toBeGreaterThan(0);
    expect(standsOut(wide, more.mesh)).toBe(0);
    expect([checkMesh(engine, more.mesh).ready, sealed(more.mesh)]).toEqual([true, true]);
    // The seam that is seen closes as before, and no skin went.
    const was = measureJoint(part, room.mesh, S, { way })!, now = measureJoint(part, more.mesh, S, { way })!;
    expect(now.rimMm!).toBeCloseTo(was.rimMm!, 3);
    // Pushed on along its way nothing touches sooner than before, at the seam or inside.
    expect(now.touchRimMm!).toBeGreaterThan(was.touchRimMm! - 0.001);
    expect(now.touchInsideMm!).toBeGreaterThan(was.touchInsideMm! - 0.001);
    expect(gone(rest, more.mesh)).toEqual([]);
  });
  it('is left alone where the part does not stand on the joint, or where the edge of that face is the seam itself', () => {
    const { part, rest, way } = flatBack(8, S.rimMm), top = withRoom(engine, rest, part, S, { way, plate: [0, 0, 1] });
    expect([top.why, top.mesh]).toEqual(['narrow', rest]);
    const lid = flat(), r = withRoom(engine, lid.rest, lid.part, S, { way: lid.way, plate: [0, 0, -1] });
    expect([r.why, r.mesh]).toEqual(['narrow', lid.rest]);
  });
  it('a wall that is thin there keeps what it has, and that is said', () => {
    const { part, rest, way, down } = flatBack(8, S.rimMm), thin = solidOf(rest).intersect(engine.Manifold.sphere(20.95, 128)).getMesh(), g = connect({ positions: Float32Array.from(thin.vertProperties), indices: Uint32Array.from(thin.triVerts) }), hidden = pick(g, ([x, y, z]) => z < -1e-4 && Math.hypot(x, y, z) < 20.5), shell: SourcedMesh = { ...g, source: Int32Array.from(hidden, (v, t) => (v ? -1 : t)) };
    const r = withRoom(engine, shell, part, S, { way, plate: down });
    expect(checkMesh(engine, r.mesh).ready).toBe(true);
    expect(r.why === 'thin' || ('thin' in r && r.thin)).toBe(true);
  });
});
