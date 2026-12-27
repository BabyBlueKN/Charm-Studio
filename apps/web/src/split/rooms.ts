/** Room behind the seams of a new cut, for the worker: which of its parts gives the room, and which joints stayed as they were (`withRoom` in packages/mesh). */
import { splitterDefaults } from '@charm-studio/defaults';
import { roomsIn, volume, withRoom, type Engine, type KeptBox, type SourcedMesh, type Vec3 } from '@charm-studio/mesh';

/** Two hidden faces this near touch, mm: beside a plug, a peg or a taper that a cut has already, only what touches gets room. */
export const TOUCHING_MM = 0.05;
export interface RoomsAsk {
  /** The way the parts that come off go, where they have one. */
  way?: Vec3 | null;
  withinMm?: number;
  keep?: readonly KeptBox[];
}
/** How many joints of a cut have room behind their seam now, and how many stayed as they were because it could not be made safely. */
export interface Rooms { made: number; left: number }
/**
 * The parts of a cut, with room behind the seam on the hidden faces of those that stay. `goes`: comes off. Below `ROOM_CLEANUP`, the number
 * the step is kept with, all of them just as they were.
 */
export function withRooms<P extends { mesh: SourcedMesh }>(engine: Engine, list: readonly P[], goes: (p: P, i: number) => boolean, cleanup: number, ask: RoomsAsk = {}): { list: P[]; rooms?: Rooms } {
  const out = [...list];
  if (!roomsIn(cleanup)) return { list: out };
  const rooms: Rooms = { made: 0, left: 0 };
  out.forEach((p, i) => {
    if (!goes(p, i)) return;
    out.forEach((q, k) => {
      if (goes(list[k]!, k)) return;
      const r = withRoom(engine, q.mesh, p.mesh, splitterDefaults.jointRoom, ask);
      if (r.why === 'unsafe') rooms.left++;
      if (r.why) return;
      rooms.made++;
      out[k] = { ...q, mesh: r.mesh, ...('volumeMm3' in q && { volumeMm3: volume(r.mesh) }) };
    });
  });
  return { list: out, rooms };
}
/** Which side of a straight cut keeps its face: the upper one, as that is the face it most likely stands on while it prints; of an upright cut the smaller one. */
export function upperGoes(list: readonly { mesh: SourcedMesh; side: number }[], normal: Vec3): number {
  const up = normal[2] / (Math.hypot(...normal) || 1), size = (side: number): number => list.reduce((s, p) => s + (p.side === side ? volume(p.mesh) : 0), 0);
  return Math.abs(up) > 0.5 ? Math.sign(up) : size(1) > size(-1) ? -1 : 1;
}
