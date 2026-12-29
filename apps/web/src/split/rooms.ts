/**
 * Room behind the seams (`withRoom` in packages/mesh), made last of all, on the finished parts. A cut leaves its parts snug and only tells which
 * joints it made (`Seat`): which side gives the room goes by how the two lie when they are printed, and that may still change, by hand, on the
 * Print page or with a further cut. So nothing is ever taken off a face that ends up on the plate, and nothing of it is part of a saved step.
 * What a cut has to hand over for it: docs/design/SPLIT_TOOLS.md, "Room behind the seams".
 */
import { splitterDefaults } from '@charm-studio/defaults';
import { firstLayerBack, laid, liesOnJoint, platesIn, roomsIn, volume, withRoom, type Engine, type KeptBox, type LaidWith, type SourcedMesh, type TriMesh, type Vec3 } from '@charm-studio/mesh';

/** Two hidden faces this near touch, mm: beside a plug, a peg or a taper that a cut has already, only what touches gets room. */
export const TOUCHING_MM = 0.05;
type Lay = Pick<LaidWith['lay'], 'turn' | 'move'>;
/** A joint as its cut made it, by the names of the parts; what is cut from them later has it too. */
export interface Seat {
  /** The part that was cut, the piece that comes off, and the one it comes off. */
  of: string;
  goes: string;
  stays: string;
  /** The way the piece comes off, where the cut has one; `out`: also one that was only found for it, to try how the joint closes. */
  way: Vec3 | null;
  out: Vec3 | null;
  /** Missing: this joint gets no room. It was made before there was any, or it is pressed in. */
  room?: { withinMm?: number; keep?: KeptBox[]; /** The first layer of a part that is printed on a face of this joint is set back. */ plate?: true; /** It has a taper and then a flat face: the room is on the taper. */ flat?: true };
}
/** The joints of a cut. `cleanup`: the number its step is kept with; below `ROOM_CLEANUP` they stay as they were. */
export function seatsOf(of: string, parts: readonly { key: string; goes: boolean; out?: Vec3 | null }[], cleanup: number, { way = null, ...room }: { way?: Vec3 | null; withinMm?: number; keep?: KeptBox[]; flat?: true } = {}): Seat[] {
  return parts.filter((p) => p.goes).flatMap(({ key, out }) => parts.filter((p) => !p.goes).map((p): Seat => ({ of, goes: key, stays: p.key, way, out: way ?? out ?? null, ...(roomsIn(cleanup) && { room: { ...room, ...(platesIn(cleanup) && { plate: true as const }) } }) })));
}
const isOf = (key: string, from: string): boolean => key === from || key.startsWith(`${from}.`);
/** A joint of two parts that are there now. `goes` and `stays` are places in the list of parts. */
export interface Pair { seat: Seat; goes: number; stays: number }
export const pairsNow = (keys: readonly string[], seats: readonly Seat[]): Pair[] => seats.flatMap((seat) => keys.flatMap((a, goes) => (isOf(a, seat.goes) ? keys.flatMap((b, stays) => (isOf(b, seat.stays) ? [{ seat, goes, stays }] : [])) : [])));
/** How much more wall a hollow part keeps behind the faces of its cuts, mm: the most that room behind a seam may take off them. 0 for a part without. */
export const behindOf = (key: string, seats: readonly Seat[] = []): number => {
  const { rimMm, flatMm, bowlMm } = splitterDefaults.jointRoom;
  return seats.some((s) => s.room && (isOf(key, s.goes) || isOf(key, s.stays))) ? Math.max(rimMm, flatMm, bowlMm) : 0;
};
/** The way part `i` comes off part `k`: of their own joint, whatever was cut after it. */
export function wayBetween(pairs: readonly Pair[]): (i: number, k: number) => Vec3 | null {
  const known = new Map(pairs.map((p) => [`${p.goes} ${p.stays}`, p.seat.out]));
  return (i, k) => known.get(`${i} ${k}`) ?? null;
}

/** How many joints have room behind their seam, and how many stayed snug, by why: both parts lie on the joint, the wall is too thin (`partly`: in places only), no safe place was found, or it is larger than there is memory for. */
export interface Rooms { made: number; lies: number; thin: number; partly: number; unsafe: number; large: number; /** What was taken for it in all, mm3. */ takenMm3: number; /** How many parts have their first layer set back. */ plate: number }
export const noRooms = (): Rooms => ({ made: 0, lies: 0, thin: 0, partly: 0, unsafe: 0, large: 0, takenMm3: 0, plate: 0 });
export const addRooms = (a: Rooms, b: Rooms): Rooms => ({ made: a.made + b.made, lies: a.lies + b.lies, thin: a.thin + b.thin, partly: a.partly + b.partly, unsafe: a.unsafe + b.unsafe, large: a.large + b.large, takenMm3: a.takenMm3 + b.takenMm3, plate: a.plate + b.plate });
/** One line about the joints that stayed snug; nothing when all have room, or want none. */
export function roomWords({ lies, thin, partly, unsafe, large }: Rooms): string {
  const some = (n: number, why: string): string[] => (n ? [`${n === 1 ? '1 joint stays' : `${n} joints stay`} snug all over: ${why}.`] : []);
  return [...some(lies, 'both parts lie on the joint while they print'), ...some(thin, 'the wall there is too thin for room inside'), ...some(unsafe, 'there was no safe place for room inside'), ...some(large, 'too large to make room inside'), ...(partly ? [`${partly === 1 ? '1 joint is' : `${partly} joints are`} snug where the wall is thin.`] : [])].join(' ');
}

export interface RoomPart {
  key: string;
  /** As it was cut, and as it is finished: with its holes, pegs and the room inside. */
  plain: SourcedMesh;
  mesh: SourcedMesh;
  /** What points to the plate, and a support of our own, where it is beside the part. */
  down: Vec3;
  support?: TriMesh;
  /** With that support: the two as they lie on the plate, and how the part got there. */
  held?: { mesh: SourcedMesh; lay: Lay };
  /** Pegs, pins and tapers that are part of it since it was cut. */
  solids?: TriMesh[];
}
/** One part that gives room, to which others, with what they were cut from; `foot`: its first layer is set back, as it is printed on one of its joints, but for these pegs. */
export interface Gives { from: number; foot?: KeptBox[]; to: { part: number; way: Vec3 | null; before: string; withinMm?: number; keep?: KeptBox[]; flat?: true }[] }
/**
 * Which part gives the room at each joint. The one that stays, but never one that is printed on that very face: then the other one does. Where
 * both are, the joint stays as it was cut, and is counted.
 */
export function whoGives(parts: readonly RoomPart[], pairs: readonly Pair[]): { gives: Gives[]; lies: number } {
  const by = new Map<number, Gives>();
  let lies = 0;
  for (const { seat: { of, way, room }, goes, stays } of pairs) {
    if (!room) continue;
    const a = parts[goes]!, b = parts[stays]!, on = (p: RoomPart, o: RoomPart): boolean => liesOnJoint(p.plain, o.plain, p.down, room.withinMm, p.support);
    // Also across the gap that a cut has of its own. On a support of our own a face has no first layer.
    if (room.plate) for (const [i, p, o] of [[goes, a, b], [stays, b, a]] as const) {
      if (p.support || p.held || !liesOnJoint(p.plain, o.plain, p.down)) continue;
      const g = by.get(i) ?? { from: i, to: [] };
      by.set(i, { ...g, foot: [...(g.foot ?? []), ...(room.keep ?? [])] });
    }
    const turned = on(b, a);
    if (turned && on(a, b)) { lies++; continue; }
    const [from, to] = turned ? [goes, stays] : [stays, goes], g = by.get(from) ?? { from, to: [] };
    const { plate: _, ...ask } = room;
    g.to.push({ part: to, before: of, way: way && (turned ? (way.map((v) => -v) as Vec3) : way), ...ask });
    by.set(from, g);
  }
  return { gives: [...by.values()], lies };
}
/** A part, moved as it lies on the plate. */
const moved = <M extends TriMesh>(m: M, lay: Lay): M => ({ ...m, positions: laid(m.positions, lay) });
const turned = (v: Vec3, { turn }: Lay): Vec3 => turn.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as Vec3;
const lowest = ({ positions: p }: TriMesh, down: Vec3): number => { let low = -Infinity; for (let i = 0; i < p.length; i += 3) low = Math.max(low, p[i]! * down[0] + p[i + 1]! * down[1] + p[i + 2]! * down[2]); return low; };
/** More than this off its lowest place, mm, and a part would not lie as it did. */
const SUNK_MM = 0.005;
/** The part that gives, with its room; what it was where none could be had. `part` and `before` give the others as they were cut. */
export function giveRoom(engine: Engine, own: RoomPart, to: Gives['to'], part: (i: number) => SourcedMesh, before: (key: string) => TriMesh | undefined, foot?: Gives['foot']): { mesh: SourcedMesh; rooms: Rooms } {
  const rooms = noRooms(), lay = own.held?.lay, as = <M extends TriMesh>(m: M): M => (lay ? moved(m, lay) : m), down: Vec3 = lay ? [0, 0, -1] : own.down, plain = as(own.plain), solids = own.solids?.map(as);
  let mesh = own.held?.mesh ?? own.mesh;
  for (const { part: i, way, before: from, withinMm, keep, flat } of to) {
    const was = before(from), r = withRoom(engine, mesh, as(part(i)), flat ? { ...splitterDefaults.jointRoom, ...splitterDefaults.jointRoom.flatBack } : splitterDefaults.jointRoom, {
      plain, ...(was && { before: as(was) }), ...(solids && { solids }), ...(withinMm !== undefined && { withinMm }), way: way && lay ? turned(way, lay) : way,
      ...(keep && { keep: lay ? keep.map((k) => ({ ...k, at: [0, 1, 2].map((c) => turned(k.at, lay)[c]! + lay.move[c]!) as Vec3, axes: k.axes.map((a) => turned(a, lay)) as [Vec3, Vec3, Vec3] })) : keep }),
    });
    if (r.why === 'thin') rooms.thin++;
    else if (r.why === 'unsafe') rooms.unsafe++;
    else if (r.why === 'large') rooms.large++;
    if (r.why) continue;
    // Whatever was worked out before: a part whose lowest place went with the room does not lie on the plate any more.
    if (lowest(r.mesh, down) < lowest(mesh, down) - SUNK_MM) { rooms.lies++; continue; }
    rooms.made++;
    rooms.takenMm3 += r.takenMm3;
    if ('thin' in r && r.thin) rooms.partly++;
    mesh = r.mesh;
  }
  const back = foot && !own.held && firstLayerBack(engine, mesh, down, splitterDefaults.jointRoom.firstLayer, { plain, keep: foot });
  if (back) { rooms.plate++; rooms.takenMm3 += back.takenMm3; mesh = back.mesh; }
  return { mesh, rooms };
}
/** Which side of a straight cut keeps its face: the upper one, as that is the face it most likely stands on while it prints; of an upright cut the smaller one. */
export function upperGoes(list: readonly { mesh: SourcedMesh; side: number }[], normal: Vec3): number {
  const up = normal[2] / (Math.hypot(...normal) || 1), size = (side: number): number => list.reduce((s, p) => s + (p.side === side ? volume(p.mesh) : 0), 0);
  return Math.abs(up) > 0.5 ? Math.sign(up) : size(1) > size(-1) ? -1 : 1;
}
