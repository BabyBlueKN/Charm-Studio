/** Room behind the seam in the app: from which cleanup number on a joint gets it, which part gives it as the two really lie, and what is said when one stays as it was. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, CLEANUP, connect, cutAtPlane, layDown, loadEngine, measureJoint, PLATE_CLEANUP, ROOM_CLEANUP, volume, type Engine, type SourcedMesh, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { faultWords, groupedFaults, verdictWords } from './beforePrint';
import { CLEANUP as KEPT } from './recipe';
import { addRooms, giveRoom, noRooms, pairsNow, roomWords, seatsOf, upperGoes, wayBetween, whoGives, type RoomPart, type Rooms, type Seat } from './rooms';

let engine: Engine, body: TriMesh, parts: { mesh: SourcedMesh; side: number; volumeMm3: number }[];
const DOWN: Vec3 = [0, 0, -1], UP: Vec3 = [0, 0, 1];
beforeAll(async () => {
  engine = await loadEngine();
  const g = engine.Manifold.cylinder(40, 15, 12, 64).refineToLength(3).getMesh();
  body = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  parts = cutAtPlane(engine, body, { normal: UP, point: [0, 0, 20] }).parts.map((p) => ({ mesh: p.mesh as SourcedMesh, side: p.side, volumeMm3: p.volumeMm3 }));
});
/** The upper and the lower half, as they lie, and the joint between them: the upper one comes off. */
const two = (upper: Vec3, lower: Vec3): RoomPart[] => [1, -1].map((side, i): RoomPart => { const { mesh } = parts.find((p) => p.side === side)!; return { key: `0.${i + 1}`, plain: mesh, mesh, down: i ? lower : upper }; });
const seats = (cleanup = ROOM_CLEANUP): Seat[] => seatsOf('0', [{ key: '0.1', goes: true }, { key: '0.2', goes: false }], cleanup, { way: UP });
/** All of it, as the app does it: the parts with their room. */
function rooms(list: RoomPart[], joints = seats()): { meshes: SourcedMesh[]; rooms: Rooms } {
  const { gives, lies } = whoGives(list, pairsNow(list.map((p) => p.key), joints)), meshes = list.map((p) => p.held?.mesh ?? p.mesh);
  let sum = { ...noRooms(), lies };
  for (const { from, to, foot } of gives) { const r = giveRoom(engine, list[from]!, to, (i) => list[i]!.plain, (key) => (key === '0' ? body : undefined), foot); meshes[from] = r.mesh; sum = addRooms(sum, r.rooms); }
  return { meshes, rooms: sum };
}
const closes = (upper: SourcedMesh, lower: SourcedMesh): boolean[] => { const now = measureJoint(upper, lower, splitterDefaults.jointRoom, { way: UP })!; return [now.touchRimMm! < 0.01, now.touchInsideMm! > 0.15]; };
/** How much of a part lies on the plate, mm2: its faces down there that look at it. */
function onPlate({ positions: p, indices: x }: TriMesh, down: Vec3): number {
  const far = (v: number): number => p[3 * v]! * down[0] + p[3 * v + 1]! * down[1] + p[3 * v + 2]! * down[2];
  let low = -Infinity, mm2 = 0;
  for (const v of x) low = Math.max(low, far(v));
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => x[t + k]!) as Vec3;
    if (Math.min(far(a), far(b), far(c)) < low - 0.01) continue;
    const u = [0, 1, 2].map((k) => p[3 * b + k]! - p[3 * a + k]!), w = [0, 1, 2].map((k) => p[3 * c + k]! - p[3 * a + k]!);
    mm2 += Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
  }
  return mm2;
}

describe('room behind the seam', () => {
  it('comes with the number that new splits are kept with', () => {
    expect(KEPT).toBe(CLEANUP);
    expect(ROOM_CLEANUP).toBeLessThanOrEqual(CLEANUP);
  });
  it('leaves every split kept with an older number, or with none, just as it was', () => {
    for (const cleanup of [0, 1, 7, ROOM_CLEANUP - 1]) {
      const list = two(DOWN, DOWN), r = rooms(list, seats(cleanup));
      expect(r.rooms).toEqual(noRooms());
      r.meshes.forEach((m, i) => expect(m).toBe(list[i]!.mesh));
    }
  });
  it('takes it off the part that stays, never off the one that goes on', () => {
    const list = two(DOWN, DOWN), { meshes: [up, low], rooms: n } = rooms(list);
    expect(n).toEqual({ ...noRooms(), made: 1, takenMm3: expect.any(Number) });
    expect(up).toBe(list[0]!.mesh);
    expect(volume(low!)).toBeLessThan(volume(list[1]!.mesh) - 50);
    expect(volume(list[1]!.mesh) - volume(low!)).toBeCloseTo(n.takenMm3, 1);
    expect(checkMesh(engine, low!).ready).toBe(true);
    expect(closes(up!, low!)).toEqual([true, true]);
  });
  it('a part turned over to print on its joint keeps that face flat: the other one gives the room then', () => {
    // The lower one lies on its foot, then upside down on the cut; the upper one stands on its top meanwhile.
    const asCut = rooms(two(DOWN, DOWN)), turned = two(UP, UP), { meshes: [up, low], rooms: n } = rooms(turned), foot = onPlate(turned[1]!.mesh, UP);
    // Laid that way with the room it had, it would stand on a thin rim.
    expect(onPlate(asCut.meshes[1]!, UP)).toBeLessThan(0.5 * foot);
    expect(n).toEqual({ ...noRooms(), made: 1, takenMm3: expect.any(Number) });
    expect(low).toBe(turned[1]!.mesh);
    expect(onPlate(low!, UP)).toBeCloseTo(foot, 3);
    expect(volume(up!)).toBeLessThan(volume(turned[0]!.mesh) - 50);
    expect(closes(up!, low!)).toEqual([true, true]);
  });
  it('two that both lie on the joint stay flat, are counted, and it is said', () => {
    const list = two(DOWN, UP), { meshes, rooms: n } = rooms(list);
    expect(n).toEqual({ ...noRooms(), lies: 1 });
    meshes.forEach((m, i) => expect(m).toBe(list[i]!.mesh));
    expect(roomWords(n)).toBe('1 joint stays snug all over: both parts lie on the joint while they print.');
  });
  it('a face that its own support holds counts as one it lies on', () => {
    // A foot right under the face of the upper one, that lies on its side.
    const list = two([1, 0, 0], DOWN), g = engine.Manifold.cylinder(1, 10, 10, 32).translate([0, 0, 18.8]).getMesh(), support = { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }, back = seats().map((s): Seat => ({ ...s, goes: '0.2', stays: '0.1', way: DOWN }));
    const from = (p: RoomPart[]): number[] => whoGives(p, pairsNow(['0.1', '0.2'], back)).gives.map((q) => q.from);
    expect(from(list)).toEqual([0]);
    expect(from([{ ...list[0]!, support }, list[1]!])).toEqual([1]);
  });
  it('goes on with what is cut from the parts later, and each joint keeps its own way', () => {
    // The lower half cut again, sideways: the joint above it is still that of the first cut, with both pieces.
    const list = two(DOWN, DOWN), again = cutAtPlane(engine, list[1]!.mesh, { normal: [1, 0, 0], point: [0, 0, 0] }).parts, made = again.map((p, i): RoomPart => { const mesh = p.mesh as SourcedMesh; return { key: `0.2.${i + 1}`, plain: mesh, mesh, down: DOWN }; });
    const all = [list[0]!, ...made], joints = [...seats(), ...seatsOf('0.2', [{ key: '0.2.1', goes: true }, { key: '0.2.2', goes: false }], ROOM_CLEANUP, { way: [1, 0, 0] })], pairs = pairsNow(all.map((p) => p.key), joints), way = wayBetween(pairs);
    expect([way(0, 1), way(0, 2), way(1, 2), way(2, 1), way(1, 0)]).toEqual([UP, UP, [1, 0, 0], null, null]);
    const n = rooms(all, joints).rooms;
    expect(n.made).toBeGreaterThanOrEqual(2);
    // One piece laid on the old joint, the upper part on its top: that gives the room there, the other piece still gives its own.
    const laid = whoGives(all.map((p, i) => (i < 2 ? { ...p, down: UP } : p)), pairs).gives;
    expect(laid.find((g) => g.from === 0)?.to.map((t) => t.part)).toEqual([1]);
    expect(laid.find((g) => g.from === 2)?.to.some((t) => t.part === 0)).toBe(true);
  });
  it('is the same on a part that is saved as it lies, with what holds it', () => {
    const list = two(DOWN, DOWN), low = list[1]!, lay = layDown(low.mesh.positions, UP), { positions } = low.mesh, r = (v: number, k: number): number => lay.turn[k]![0] * positions[3 * v]! + lay.turn[k]![1] * positions[3 * v + 1]! + lay.turn[k]![2] * positions[3 * v + 2]! + lay.move[k]!;
    const mesh = { ...low.mesh, positions: Float32Array.from(positions, (_, i) => r(Math.floor(i / 3), i % 3)) }, plain = rooms(list).meshes[1]!, held = rooms([list[0]!, { ...low, held: { mesh, lay } }]).meshes[1]!;
    expect(volume(mesh) - volume(held)).toBeCloseTo(volume(low.mesh) - volume(plain), 0);
  });
  it('the lower part of a straight cut gives it, so that the upper one can stand on its face; of an upright cut the larger one', () => {
    expect(upperGoes(parts, [0, 0, 1])).toBe(1);
    expect(upperGoes(parts, [0, 0, -1])).toBe(-1);
    // Side -1 is the wide end, so the other one goes.
    expect(upperGoes(parts, [1, 0, 0])).toBe(1);
  });
});

describe('round a face that is printed on the plate', () => {
  /** A head with a flat back in hair, both as cut. */
  const head = (): SourcedMesh[] => {
    const { Manifold: M } = engine, ball = (r: number) => M.sphere(r, 96).trimByPlane([0, 0, 1], 12 - r), tag = (m: ReturnType<typeof M.sphere>, hidden: (c: Vec3) => boolean): SourcedMesh => {
      const g = m.refineToLength(1.5).getMesh(), q = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
      return { ...q, source: Int32Array.from({ length: q.indices.length / 3 }, (_, t) => (hidden([0, 1, 2].map((k) => [0, 1, 2].reduce((n, c) => n + q.positions[3 * q.indices[3 * t + c]! + k]! / 3, 0)) as Vec3) ? -1 : t)) };
    };
    return [tag(ball(20), ([, , z]) => z < 0), tag(M.sphere(25, 96).trimByPlane([0, 0, -1], 0).subtract(ball(20.15)), ([x, y, z]) => z < -1e-4 && z > -9 && Math.hypot(x, y, z) < 22)];
  };
  const run = (downs: [Vec3, Vec3], cleanup: number, withinMm?: number) => rooms(head().map((mesh, i): RoomPart => ({ key: `0.${i + 1}`, plain: mesh, mesh, down: downs[i]! })), seatsOf('0', [{ key: '0.1', goes: true }, { key: '0.2', goes: false }], cleanup, { way: UP, ...(withinMm && { withinMm }) }));
  it('its first layer is set back, from its own cleanup number on, and only when the part lies that way', () => {
    const before = run([DOWN, DOWN], PLATE_CLEANUP - 1).rooms, now = run([DOWN, DOWN], PLATE_CLEANUP).rooms, turned = run([UP, DOWN], PLATE_CLEANUP).rooms;
    expect([before.made, before.plate]).toEqual([1, 0]);
    expect([now.made, now.plate]).toEqual([1, 1]);
    expect(now.takenMm3).toBeGreaterThan(before.takenMm3 + 5);
    // Not on a support of our own, where that face is no first layer.
    const [head1, hair] = head().map((mesh, i): RoomPart => ({ key: `0.${i + 1}`, plain: mesh, mesh, down: DOWN })), on = { ...head1!, support: connect({ positions: Float32Array.from([0, 0, -20, 1, 0, -20, 0, 1, -20]), indices: Uint32Array.from([0, 1, 2]) }) };
    expect(whoGives([on, hair!], pairsNow(['0.1', '0.2'], seatsOf('0', [{ key: '0.1', goes: true }, { key: '0.2', goes: false }], PLATE_CLEANUP, { way: UP }))).gives.some((g) => g.foot)).toBe(false);
    expect(turned).toEqual(before);
  });
  it('a cut that has a gap of its own gets it as well', () => {
    expect(run([DOWN, DOWN], PLATE_CLEANUP, 0.05).rooms).toMatchObject({ made: 0, plate: 1 });
  });
});

describe('what is said about it', () => {
  it('names every reason a joint has no room, with how many, and nothing when all have', () => {
    expect(roomWords({ ...noRooms(), made: 4 })).toBe('');
    expect(roomWords(addRooms({ made: 1, lies: 0, thin: 1, partly: 1, unsafe: 0, large: 1, takenMm3: 2, plate: 1 }, { made: 0, lies: 0, thin: 1, partly: 1, unsafe: 1, large: 0, takenMm3: 3, plate: 0 }))).toBe('2 joints stay snug all over: the wall there is too thin for room inside. 1 joint stays snug all over: there was no safe place for room inside. 1 joint stays snug all over: too large to make room inside. 2 joints are snug where the wall is thin.');
  });
  it('names a joint that touches inside first in plain words, after what does not go together at all', () => {
    const w = faultWords({ kind: 'inside-first', part: '0.1', other: '0.2', mm: 0.21 }, (k) => (k === '0.1' ? 'Hair' : 'Head'), (mm, d = 1) => `${mm.toFixed(d)} mm`, 0.4);
    expect(w).toMatchObject({ tag: 'Seam stays open', tone: 'warn', title: 'Hair on Head', what: 'They touch inside first: the seam you see would stay open by about 0.21 mm.' });
    const f = (kind: 'inside-first' | 'stuck' | 'thin') => ({ kind, part: '0.1', mm: 1 });
    expect(groupedFaults([f('thin'), f('inside-first'), f('stuck')])).toEqual([[2], [1], [0]]);
    expect(verdictWords([{ kind: 'inside-first' } as never], 3).tone).not.toBe('ok');
  });
});
