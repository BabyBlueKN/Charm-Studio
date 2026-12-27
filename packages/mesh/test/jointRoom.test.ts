/** Room behind the seam of a joint: what each kind of cut gets, measured on the parts, and that nothing else of them changes. */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { BAND_CUT_SIZES, checkMesh, connect, CURVE_CUT_SIZES, cutAlongLoop, cutAtPlane, cutBand, cutLargeSeat, cutPull, gapAt, insideFirst, jointFace, loadEngine, measureJoint, pegBoxes, roomFor, sealed, volume, withRoom, type Engine, type JointMeasure, type RoomAsk, type SourcedMesh, type TriMesh, type Vec3 } from '../src';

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
const pulled = (bevel = true): Joint => {
  const { Manifold: M } = engine, m = meshOf(M.union([M.sphere(20, 96), M.cylinder(26, 9, 9, 48).translate([0, 0, -40])]).refineToLength(1.2)), hair = pick(m, ([x, y, z]) => Math.hypot(x, y, z) > 19.5 && z > -14 && !(y < -6 && Math.abs(x) < 12 && z < 10));
  const c = cutPull(engine, m, hair, { ...D.pull, pegGapMm: D.pegs.gapMm, ...(bevel && { pegBevelMm: S.bevelMm }) });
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
    expect(r.why).toBeNull();
    if (r.why) return;
    const now = measure({ ...joint, rest: r.mesh });
    expect([checkMesh(engine, r.mesh).ready, sealed(r.mesh)]).toEqual([true, true]);
    expect(now.rimMm!).toBeGreaterThan(rim - 0.03);
    expect(now.rimMm!).toBeLessThan(rim + 0.05);
    // A taper has as much room at its floor from the start.
    if (inside === null) expect(now.insideMm!).toBeGreaterThan(was.insideMm! - 0.001);
    else expect(now.insideMm!).toBeCloseTo(r.room.roomMm, 1);
    // Pushed on, the seam touches, and behind it there is still room by then, more than before.
    expect(now.touchRimMm!).toBeLessThan(0.02);
    expect(now.touchInsideMm!).toBeGreaterThan(now.touchRimMm! + 0.15);
    expect(now.touchInsideMm!).toBeGreaterThan(was.touchInsideMm! - 0.001);
    // Only the hidden face gave way: as much as is told, and no more than a skin of it.
    expect(volume(joint.rest) - volume(r.mesh)).toBeCloseTo(r.takenMm3, 1);
    expect(r.takenMm3).toBeLessThan(r.room.roomMm * r.face.areaMm2 * 1.2);
    skinKept(joint.rest, r.mesh, 1.5);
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
  const look = (list: Parameters<typeof insideFirst>[0]) => { const run = insideFirst(list, S); let r = run.next(); while (!r.done) r = run.next(); return r.value; };
  /** A post on a post, cut through by hand: the lower one may have a boss in the middle that stands up. */
  const posts = (bossMm: number): Parameters<typeof insideFirst>[0] => {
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
  it('and none that closes at its seam or touches all over', () => {
    expect(look(posts(0))).toEqual([]);
    const { part, rest, way } = flat(), { mesh } = withRoom(engine, rest, part, S, { way });
    expect(look([{ mesh: part, ways: [way] }, { mesh, ways: [] }])).toEqual([]);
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
  it('a flake thinner than a printer can lay down is no wall: the room goes on evenly over it', () => {
    const r = make(slit(0.02, 0.05));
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
});
