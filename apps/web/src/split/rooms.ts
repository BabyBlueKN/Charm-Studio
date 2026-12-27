/** Room behind the seams of a new cut, for the worker: which of its parts gives the room, and which joints stayed as they were (`withRoom` in packages/mesh). */
import { splitterDefaults } from '@charm-studio/defaults';
import { bestWayUp, liesFlat, roomsIn, volume, withRoom, type Engine, type KeptBox, type SourcedMesh, type Vec3 } from '@charm-studio/mesh';

/** Two hidden faces this near touch, mm: beside a plug, a peg or a taper that a cut has already, only what touches gets room. */
export const TOUCHING_MM = 0.05;
/** How a part of a split is laid (`LAY` in worker.ts). */
const LAY = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay, stays: splitterDefaults.wayUp };
/**
 * Whether a part lies on its joint with another when it prints. Room there would leave a thin rim on the plate and hold up all the rest 0.2 mm
 * higher, on support that fuses to it. The long look for how it is laid only where it could lie on that joint at all.
 */
export function liesOn(mesh: SourcedMesh, other: SourcedMesh, withinMm = 0.5): boolean {
  const could = liesFlat(mesh, other, withinMm);
  if (!could.length) return false;
  const { down } = bestWayUp(mesh, LAY, 1, Uint8Array.from(mesh.source, (s) => Number(s === -1))).best;
  return could.some((n) => n[0] * down[0] + n[1] * down[1] + n[2] * down[2] > 0.999);
}
export interface RoomsAsk {
  /** The way the parts that come off go, where they have one. */
  way?: Vec3 | null;
  withinMm?: number;
  keep?: readonly KeptBox[];
}
/** How many joints of a cut have room behind their seam now, and how many stayed as they were because it could not be made safely. */
export interface Rooms { made: number; left: number }
/**
 * The parts of a cut, with room behind the seam on the hidden faces of those that stay. `goes`: comes off. One that lies on that face when it
 * prints keeps it flat, and the other gives the room; where both lie on it, the joint stays as it is and is counted. Below `ROOM_CLEANUP`, the
 * number the step is kept with, all of them just as they were.
 */
export function withRooms<P extends { mesh: SourcedMesh }>(engine: Engine, list: readonly P[], goes: (p: P, i: number) => boolean, cleanup: number, ask: RoomsAsk = {}): { list: P[]; rooms?: Rooms } {
  const out = [...list];
  if (!roomsIn(cleanup)) return { list: out };
  const rooms: Rooms = { made: 0, left: 0 };
  list.forEach((p, i) => {
    if (!goes(p, i)) return;
    list.forEach((_, k) => {
      if (goes(list[k]!, k)) return;
      // The one that gives the room, and the other.
      const turned = liesOn(out[k]!.mesh, out[i]!.mesh, ask.withinMm), [from, to] = turned ? [i, k] : [k, i], gives = out[from]!;
      if (turned && liesOn(gives.mesh, out[to]!.mesh, ask.withinMm)) { rooms.left++; return; }
      const r = withRoom(engine, gives.mesh, out[to]!.mesh, splitterDefaults.jointRoom, turned && ask.way ? { ...ask, way: ask.way.map((v) => -v) as Vec3 } : ask);
      if (r.why === 'unsafe') rooms.left++;
      if (r.why) return;
      rooms.made++;
      out[from] = { ...gives, mesh: r.mesh, ...('volumeMm3' in gives && { volumeMm3: volume(r.mesh) }) };
    });
  });
  return { list: out, rooms };
}
/** Which side of a straight cut keeps its face: the upper one, as that is the face it most likely stands on while it prints; of an upright cut the smaller one. */
export function upperGoes(list: readonly { mesh: SourcedMesh; side: number }[], normal: Vec3): number {
  const up = normal[2] / (Math.hypot(...normal) || 1), size = (side: number): number => list.reduce((s, p) => s + (p.side === side ? volume(p.mesh) : 0), 0);
  return Math.abs(up) > 0.5 ? Math.sign(up) : size(1) > size(-1) ? -1 : 1;
}
