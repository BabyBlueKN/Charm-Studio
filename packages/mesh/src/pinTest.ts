/**
 * What to print to find out how tight round pins are to be, before any figure is cut for them: a block with holes as wide as the bits, and the
 * pins beside it in their halves. A row of pockets for magnets can stand in the same block, so that it is one print.
 */
import { concat } from './cut';
import { withSolids, type Engine } from './engine';
import { roundOf } from './jointFace';
import type { Magnet, MagnetSizes } from './magnets';
import { strokes } from './fitPiece';
import { pinHalf, type Peg, type PegSizes } from './pegs';
import { nextDrill } from './roundPin';
import type { TriMesh, Vec3 } from './types';

/** How deep the holes are, and what is under them; how thick the block stays beside a hole that the next bit went through; and behind it, where its number is. */
const DEEP_MM = 9, FLOOR_MM = 2, EDGE_MM = 1.6, BEHIND_MM = 7.2, BESIDE_MM = 7;
/** A pin stands out by this, and then comes its tag: a flat piece to hold and turn it by, with the number of its hole. `roomMm`: round the number; `overMm`: how far it goes over the pin. */
const OUT_MM = 3, TAG = { thickMm: 1.6, roomMm: 1.2, overMm: 1 };
/** The numbers, large enough to be read off a print with a nozzle of 0.4 mm. */
const DIGIT = { wideMm: 2.8, tallMm: 5, lineMm: 0.8, deepMm: 0.6, apartMm: 0.6 };
/** Between pieces on the plate. */
const SPACE_MM = 4;

export interface PinTestMore {
  /** Pins that a part turns on, one for each room, as a row of their own. */
  pivot?: { widthMm: number; roomsMm: readonly number[] };
  /** Pockets for this magnet, one for each room, each with a narrow hole through the bottom to push the magnet out again. */
  magnet?: { magnet: Magnet; roomsMm: readonly number[]; sizes: Pick<MagnetSizes, 'belowMm' | 'glueMm'> };
}
interface Row { /** As wide as a hole of it may ever get. */ wideMm: number; roomsMm: readonly number[]; holes: (room: number) => { radius: number; from: number }[]; pin?: (room: number) => Peg }

/**
 * A row of holes for each of `widthsMm`, all as wide as the bit, one for each of `roomsMm`, and a pin for each hole, in its two
 * halves beside the block. Then the rows of `more`. All holes are numbered through, and each half carries the number of its hole on a tag.
 */
export function roundPinTest(engine: Engine, widthsMm: readonly number[], roomsMm: readonly number[], sizes: PegSizes, more: PinTestMore = {}): TriMesh {
  const R = sizes.loose!.round!, high = DEEP_MM + FLOOR_MM;
  const pins = (widthMm: number, rooms: readonly number[], pivot: boolean): Row => {
    const nextMm = pivot ? widthMm : nextDrill(widthMm, R);
    return {
      wideMm: nextMm, roomsMm: rooms, holes: () => [{ radius: widthMm / 2, from: high - DEEP_MM }],
      pin: (roomMm) => ({ at: [0, 0, 0], way: [1, 0, 0], side: [0, 1, 0], widthMm, lengthMm: DEEP_MM + OUT_MM, shape: 'round', drill: { nextMm, endMm: R.endMm }, ...(pivot && { pivot: true as const }), roomMm }),
    };
  };
  const { pivot, magnet: M } = more, pocket = M ? M.sizes.belowMm + M.magnet.thickMm + M.sizes.glueMm : 0;
  const rows: Row[] = [
    ...widthsMm.map((w) => pins(w, roomsMm, false)),
    ...(pivot ? [pins(pivot.widthMm, pivot.roomsMm, true)] : []),
    ...(M ? [{ wideMm: M.magnet.diameterMm + 2 * Math.max(...M.roomsMm), roomsMm: M.roomsMm, holes: (room: number) => [{ radius: M.magnet.diameterMm / 2 + room, from: high - pocket }, { radius: Math.min(1, M.magnet.diameterMm / 4), from: -1 }] }] : []),
  ];
  const apart = Math.max(...rows.map((r) => r.wideMm)) + BESIDE_MM, deep = rows.map((r) => EDGE_MM + r.wideMm + BEHIND_MM), backs = rows.map((_, i) => deep.slice(0, i).reduce((s, v) => s + v, 0)), up: Vec3 = [0, 0, 1], side: Vec3 = [1, 0, 0];
  const numberOf = (k: number, i: number): string => String(rows.slice(0, k).reduce((s, r) => s + r.roomsMm.length, 0) + i + 1);
  return withSolids((own) => {
    const box = (w: number, d: number, h: number, at: Vec3) => own(own(engine.Manifold.cube([w, d, h])).translate(at));
    const tools = rows.flatMap((r, k) => r.roomsMm.flatMap((room, i) => {
      const x = (i + 0.5) * apart, y = backs[k]! + EDGE_MM + r.wideMm / 2;
      return [
        ...r.holes(room).map(({ radius, from }) => own(roundOf(engine, [x, y, 0], up, side, radius, from, high + 1))),
        ...strokes(numberOf(k, i), DIGIT).map(([left, low, w, t]) => box(w, t, DIGIT.deepMm + 1, [x + left, y + r.wideMm / 2 + BEHIND_MM / 2 + low, high - DIGIT.deepMm])),
      ];
    }));
    const long = apart * Math.max(...rows.map((r) => r.roomsMm.length)), block = own(box(long, deep.reduce((s, v) => s + v, 0), high, [0, 0, 0]).subtract(own(engine.Manifold.union(tools))));
    // Both halves of a pin beside each other, as many pins in a row as the block is wide, in front of it. The number stands upright when the pin does.
    let x = 0, y = 0, rowMm = 0;
    const halves = rows.flatMap((r, k) => (r.pin ? r.roomsMm.map((room, i) => ({ peg: r.pin!(room), mark: strokes(numberOf(k, i), DIGIT) })) : [])).flatMap(({ peg, mark }) => {
      const across = peg.widthMm - 2 * (peg.roomMm ?? 0), numberMm = 2 * Math.max(...mark.map(([left, , w]) => Math.max(-left, left + w))), tagLong = DIGIT.tallMm + 2 * TAG.roomMm, tagWide = Math.max(Math.max(numberMm, DIGIT.wideMm) + 2 * TAG.roomMm, across), pieceMm = peg.lengthMm + tagLong;
      if (x && x + 2 * pieceMm + SPACE_MM > long + 1e-6) { x = 0; y -= rowMm + SPACE_MM; rowMm = 0; }
      rowMm = Math.max(rowMm, tagWide);
      return [0, 1].map(() => {
        const mid = y - SPACE_MM - tagWide / 2, from = x + peg.lengthMm, at: Vec3 = [x + peg.lengthMm / 2, mid, -R.glueMm / 2];
        x += pieceMm + SPACE_MM;
        const tag = box(tagLong + TAG.overMm, tagWide, TAG.thickMm, [from - TAG.overMm, mid - tagWide / 2, 0]), lines = mark.map(([left, low, w, t]) => box(t, w, DIGIT.deepMm + 1, [from + tagLong / 2 + low, mid - left - w, TAG.thickMm - DIGIT.deepMm]));
        // Where the pin is thicker than its tag, it ends before the number.
        return own(own(own(pinHalf(engine, { ...peg, at, way: [1, 0, 0], side: [0, 1, 0] }, R, 1)).add(tag)).subtract(own(engine.Manifold.union(lines))));
      });
    });
    return concat([block, ...halves].map((q) => { const m = q.getMesh(); return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), source: new Int32Array(m.triVerts.length / 3).fill(-1) }; }));
  });
}
