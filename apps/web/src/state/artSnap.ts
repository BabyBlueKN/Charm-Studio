/**
 * What artwork snaps to on a stamp: the same targets as moving a piece in the 2D view (grid, other
 * pieces, the cookie's middle and edges, the margin), as a scene for `snapping.ts`.
 */
import { workspaceDefaults } from '@charm-studio/defaults';
import type { DesignEntity, StampNode } from '@charm-studio/document';
import { designBounds, piecesBounds } from './design';
import { featurePoints, snapMove, sortPoints, type Box, type MoveSnap, type SnapOptions, type SnapScene, type XY } from './snapping';

/** Corners and straight-segment midpoints of a piece, including its holes. */
export const entityFeatures = (e: DesignEntity): XY[] =>
  e.kind === 'stroke'
    ? featurePoints(e.path.points.map((q) => q.at), e.path.closed, workspaceDefaults.snapCornerDeg)
    : [e.outer, ...e.holes].flatMap((c) => featurePoints(c.segments.map((s) => s.start), true, workspaceDefaults.snapCornerDeg));

export function boxOf(loops: readonly (readonly (readonly [number, number])[])[]): Box | null {
  let b: Box | null = null;
  for (const l of loops) for (const [x, y] of l) b = b ? { min: [Math.min(b.min[0], x), Math.min(b.min[1], y)], max: [Math.max(b.max[0], x), Math.max(b.max[1], y)] } : { min: [x, y], max: [x, y] };
  return b;
}

/** The scene of a stamp; kept while its artwork is the same. */
const scenes = new WeakMap<StampNode['artwork'], SnapScene>();
export function artScene(stamp: StampNode): SnapScene {
  const known = scenes.get(stamp.artwork);
  if (known) return known;
  const d = stamp.artwork.design, a = stamp.artwork;
  const built = d?.entities.filter((e) => !e.excluded) ?? [];
  const scene: SnapScene = d
    ? {
        boxes: built.map((e) => piecesBounds(d, [e.id])).filter((b): b is Box => !!b),
        frame: d.outline?.length ? designBounds(d) : null,
        points: sortPoints(built.flatMap(entityFeatures)),
        outline: d.outline?.map((c) => c.segments.map((s) => s.start)) ?? [],
      }
    : {
        boxes: a.detail.map((g) => boxOf([g.outer])).filter((b): b is Box => !!b),
        frame: boxOf(a.silhouette.map((g) => g.outer)),
        points: sortPoints(a.detail.flatMap((g) => [g.outer, ...g.holes].flatMap((r) => featurePoints(r, true, workspaceDefaults.snapCornerDeg)))),
        outline: a.silhouette.flatMap((g) => [g.outer, ...g.holes]),
      };
  scenes.set(a, scene);
  return scene;
}

/** Snap a new piece whose outlines (centred on 0, 0) the pointer holds at `at`. */
export function snapArtwork(stamp: StampNode, outlines: readonly (readonly XY[])[], at: XY, o: SnapOptions): MoveSnap & { at: XY } {
  const s = snapMove(boxOf(outlines) ?? { min: [0, 0], max: [0, 0] }, [], at[0], at[1], artScene(stamp), o);
  return { ...s, at: [s.dx, s.dy] };
}
