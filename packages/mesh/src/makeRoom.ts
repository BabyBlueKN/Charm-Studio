/**
 * Room for one part in another, by hand (brief of 2026-12-31): the two stand in each other, as one was moved, bent or made larger since, and the one
 * that goes in stays as it is. What they share comes out of the other (`joinShapes`), and then the room every joint gets (`withRoom`): touching at the
 * seam, a little gap in the band behind it and more where it is hidden. The skin of the other part stays, away from the line where the two meet.
 */
import { joinShapes } from './joinShapes';
import type { Engine } from './engine';
import { withRoom, type JointRoom, type JointRoomSizes, type NoRoomWhy, type SourcedMesh } from './jointRoom';
import { takenOff, type PartsCheckSizes } from './partsCheck';
import { edges, volumes } from './topology';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface MakeRoomSizes {
  room: JointRoomSizes;
  check: PartsCheckSizes;
  /** What is cut loose goes when it is no larger than this, mm3; a larger piece means that the part would fall in two. */
  looseMm3: number;
}
/** `source`: the triangle of the part before it lies on, -1 on the walls of the room. `way`: how the other part comes out, null when it is caught. `gap`: at the seam and behind it, mm; null, with `why`, where it got none and touches all over. `thin`: a good part of it touches all the same, as the wall there is as thin as it may be (`withRoom`). */
export interface RoomIn { mesh: SourcedMesh; takenMm3: number; way: Vec3 | null; gap: JointRoom | null; why: NoRoomWhy | null; thin: boolean }

export function makeRoomIn(engine: Engine, part: TriMesh & { name: string }, goesIn: TriMesh & { name: string }, { room, check, looseMm3 }: MakeRoomSizes): RoomIn {
  const cut = joinShapes(engine, [part, goesIn], 'cut'), shells = (m: TriMesh): number => edges(m.indices).shells;
  let rest: SourcedMesh = { positions: cut.positions, indices: cut.indices, source: Int32Array.from(cut.shape, (s, t) => (s === 0 ? cut.triangle[t]! : -1)) };
  const was = shells(part), e = edges(rest.indices);
  if (e.shells > was) {
    const each = volumes(rest, e.shell, e.shells), small = new Set([...each.keys()].filter((s) => each[s]! >= 0 && each[s]! <= looseMm3));
    if (small.size) rest = only(rest, (t) => !small.has(e.shell[t]!));
    if ([...each.keys()].filter((s) => each[s]! >= 0 && !small.has(s)).length > was) throw new MeshError('bad-pick', `"${goesIn.name}" goes right through "${part.name}" and would cut it in two. Move it or make it smaller first.`);
  }
  const mine: SourcedMesh = { positions: goesIn.positions, indices: goesIn.indices, source: new Int32Array(goesIn.indices.length / 3).fill(-1) };
  const way = takenOff([{ mesh: mine, ways: [] }, { mesh: rest, ways: [] }], 0, check)?.way ?? null;
  const made = withRoom(engine, rest, mine, { ...room, leastAcrossMm: 0 }, { way, before: part });
  return { mesh: made.mesh, takenMm3: made.why === null ? made.takenMm3 : 0, way, gap: made.why === null ? made.room : null, why: made.why, thin: made.why === null && made.thin === true };
}
function only({ positions, indices, source }: SourcedMesh, yes: (t: number) => boolean): SourcedMesh {
  const keep = [...source.keys()].filter(yes), at = new Map<number, number>(), p: number[] = [], x = Uint32Array.from(keep.flatMap((t) => [0, 1, 2].map((k) => { const v = indices[3 * t + k]!; let to = at.get(v); if (to === undefined) { at.set(v, (to = p.length / 3)); p.push(positions[3 * v]!, positions[3 * v + 1]!, positions[3 * v + 2]!); } return to; })));
  return { positions: Float32Array.from(p), indices: x, source: Int32Array.from(keep, (t) => source[t]!) };
}
