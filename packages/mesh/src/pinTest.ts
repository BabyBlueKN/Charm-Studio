/**
 * What to print to find out how tight round pins are to be, before any figure is cut for them: a block with holes as wide as the bits, and the
 * pins beside it in their halves. A row of pockets for magnets can stand in the same block, so that it is one print.
 */
import { concat } from './cut';
import { withSolids, type Engine } from './engine';
import { boxOf, roundOf } from './jointFace';
import type { Magnet, MagnetSizes } from './magnets';
import { pegsToPrint, type Peg, type PegSizes } from './pegs';
import { nextDrill } from './roundPin';
import type { TriMesh, Vec3 } from './types';

/** The pins of one row differ in length by this, the first the shortest, so that they can be told apart. */
export const TEST_LONGER_MM = 2;
/** How deep the holes are, and what is under them; how thick the block stays beside a hole that the next bit went through; and behind it, where the dots are. */
const DEEP_MM = 9, FLOOR_MM = 2, EDGE_MM = 1.6, BEHIND_MM = 5.4, BESIDE_MM = 7;
/** A pin that turns stands out by this, to be turned with two fingers; the others by less. */
const GRIP_MM = 11, OUT_MM = 3;

export interface PinTestMore {
  /** Pins that a part turns on, one for each room, as a row of their own. */
  pivot?: { widthMm: number; roomsMm: readonly number[] };
  /** Pockets for this magnet, one for each room, each with a narrow hole through the bottom to push the magnet out again. */
  magnet?: { magnet: Magnet; roomsMm: readonly number[]; sizes: Pick<MagnetSizes, 'belowMm' | 'glueMm'> };
}
interface Row { /** As wide as a hole of it may ever get. */ wideMm: number; roomsMm: readonly number[]; holes: (room: number) => { radius: number; from: number }[]; pin?: (room: number, i: number) => Peg }

/**
 * A row of holes for each of `widthsMm`, all as wide as the bit, one for each of `roomsMm`, marked with one dot more each time, and a pin for
 * each hole, in its two halves beside the block. Then the rows of `more`.
 */
export function roundPinTest(engine: Engine, widthsMm: readonly number[], roomsMm: readonly number[], sizes: PegSizes, more: PinTestMore = {}): TriMesh {
  const R = sizes.loose!.round!, high = DEEP_MM + FLOOR_MM;
  const pins = (widthMm: number, rooms: readonly number[], outMm: number, pivot: boolean): Row => {
    const nextMm = pivot ? widthMm : nextDrill(widthMm, R);
    return {
      wideMm: nextMm, roomsMm: rooms, holes: () => [{ radius: widthMm / 2, from: high - DEEP_MM }],
      pin: (roomMm, i) => ({ at: [0, 0, 0], way: [1, 0, 0], side: [0, 1, 0], widthMm, lengthMm: DEEP_MM + outMm + i * TEST_LONGER_MM, shape: 'round', drill: { nextMm, endMm: R.endMm }, ...(pivot && { pivot: true as const }), roomMm }),
    };
  };
  const { pivot, magnet: M } = more, pocket = M ? M.sizes.belowMm + M.magnet.thickMm + M.sizes.glueMm : 0;
  const rows: Row[] = [
    ...widthsMm.map((w) => pins(w, roomsMm, OUT_MM, false)),
    ...(pivot ? [pins(pivot.widthMm, pivot.roomsMm, GRIP_MM, true)] : []),
    ...(M ? [{ wideMm: M.magnet.diameterMm + 2 * Math.max(...M.roomsMm), roomsMm: M.roomsMm, holes: (room: number) => [{ radius: M.magnet.diameterMm / 2 + room, from: high - pocket }, { radius: Math.min(1, M.magnet.diameterMm / 4), from: -1 }] }] : []),
  ];
  const apart = Math.max(...rows.map((r) => r.wideMm)) + BESIDE_MM, deep = rows.map((r) => EDGE_MM + r.wideMm + BEHIND_MM), backs = rows.map((_, i) => deep.slice(0, i).reduce((s, v) => s + v, 0)), up: Vec3 = [0, 0, 1], side: Vec3 = [1, 0, 0];
  return withSolids((own) => {
    const tools = rows.flatMap((r, k) => r.roomsMm.flatMap((room, i) => {
      const x = (i + 0.5) * apart, y = backs[k]! + EDGE_MM + r.wideMm / 2;
      return [
        ...r.holes(room).map(({ radius, from }) => own(roundOf(engine, [x, y, 0], up, side, radius, from, high + 1))),
        ...Array.from({ length: i + 1 }, (_, d) => own(own(engine.Manifold.cylinder(2, 0.6, 0.6, 24)).translate([x + (d - i / 2) * 2, y + r.wideMm / 2 + 2.6, high - 0.6]))),
      ];
    }));
    const m = own(own(engine.Manifold.cube([apart * Math.max(...rows.map((r) => r.roomsMm.length)), deep.reduce((s, v) => s + v, 0), high])).subtract(own(engine.Manifold.union(tools)))).getMesh();
    const block: TriMesh = { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) };
    const pegs = pegsToPrint(engine, rows.flatMap((r) => (r.pin ? r.roomsMm.map((room, i) => r.pin!(room, i)) : [])), sizes), back = boxOf(pegs)[4]! + 5;
    return concat([block, { positions: pegs.positions.map((v, i) => (i % 3 === 1 ? v - back : v)), indices: pegs.indices }].map((q) => ({ ...q, source: new Int32Array(q.indices.length / 3).fill(-1) })));
  });
}
