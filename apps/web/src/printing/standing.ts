/**
 * Parts that stand on or against each other (W-17): a shape put on another one's face overlaps it
 * seen from above, so the print plate must not push the two apart when one of them is resized.
 */
import { makeRoom, type MakeRoomOptions, type PartFootprint, type PlateGeometry } from '@charm-studio/catalog';

type Box = { min: readonly number[]; max: readonly number[] };

/** Contact within the placing accuracy. */
const TOUCH_MM = 0.01;
const touch = (a: Box, b: Box): boolean => [0, 1, 2].every((i) => a.min[i]! <= b.max[i]! + TOUCH_MM && b.min[i]! <= a.max[i]! + TOUCH_MM);

/** Sort parts into piles: everything that touches, directly or through others. */
export function piles<T extends Box>(parts: readonly T[]): T[][] {
  const out: T[][] = [];
  for (const p of parts) {
    const hit = out.filter((g) => g.some((q) => touch(p, q)));
    for (const g of hit) out.splice(out.indexOf(g), 1);
    out.push([...hit.flat(), p]);
  }
  return out;
}

/** One footprint around a pile, under its first part's id. */
export const around = (g: readonly PartFootprint[]): PartFootprint => ({
  id: g[0]!.id,
  min: [0, 1, 2].map((i) => Math.min(...g.map((p) => p.min[i]!))) as [number, number, number],
  max: [0, 1, 2].map((i) => Math.max(...g.map((p) => p.max[i]!))) as [number, number, number],
  extruders: [...new Set(g.flatMap((p) => p.extruders))],
});

/** Give every part of a pile the move its footprint got. */
export const together = <M extends { id: string }>(moves: readonly M[], groups: readonly (readonly PartFootprint[])[]): M[] =>
  moves.flatMap((m) => (groups.find((g) => g[0]!.id === m.id) ?? []).map((p) => ({ ...m, id: p.id })));

/** `before` has the boxes from before the edit: what touched then belongs together now. */
export function pilesBefore(parts: readonly PartFootprint[], before: (id: string) => Box | undefined): PartFootprint[][] {
  const now = new Map(parts.map((p) => [p.id, p]));
  return piles(parts.map((p) => ({ id: p.id, ...(({ min, max }) => ({ min, max }))(before(p.id) ?? p) }))).map((g) => g.map((q) => now.get(q.id)!));
}

/** `makeRoom` for piles: what stands on a resized part stays; a pile in its way moves as one. */
export function makeRoomForPiles(g: PlateGeometry, groups: readonly PartFootprint[][], anchors: ReadonlySet<string>, locked: ReadonlySet<string>, o: MakeRoomOptions): ReturnType<typeof makeRoom> {
  const grown = groups.flat().filter((p) => anchors.has(p.id));
  const inTheWay = (p: PartFootprint) => grown.some((a) => [0, 1].every((i) => a.min[i]! < p.max[i]! - 1e-6 && p.min[i]! < a.max[i]! - 1e-6));
  const fixed = new Set(locked);
  const parts = groups.flatMap((pile) => {
    if (!pile.some((p) => anchors.has(p.id) || locked.has(p.id)) && pile.some(inTheWay)) return [around(pile)];
    for (const p of pile) fixed.add(p.id);
    return pile;
  });
  const r = makeRoom(g, parts, anchors, fixed, o);
  return { moves: together(r.moves, groups), noRoom: r.noRoom };
}
