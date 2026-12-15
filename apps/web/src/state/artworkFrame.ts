/**
 * The one mapping between a stamp's artwork face (2D, artwork millimetres as the cookie reads,
 * Y up) and world space (3D). The 2D view, face-aware drops and tests all use these two functions,
 * so both views share one coordinate system.
 *
 * A stamp is modelled in print orientation: its working face (the artwork base) is the plane
 * z = backing thickness in the stamp's own frame, and the artwork is mirrored in x when the
 * stamp's `mirror` setting is on (so the imprint reads correctly).
 */
import { mat4, type Vec3 } from '@charm-studio/core';
import { rootOf, worldMatrix, type NodeId, type Project, type StampNode } from '@charm-studio/document';

export type XY = [number, number];

/** The stamp a picked node belongs to (the node itself, or its top-level object). */
export function stampOf(project: Project, id: NodeId): StampNode | null {
  const n = project.nodes[id];
  if (n?.kind === 'stamp') return n;
  const root = project.nodes[rootOf(project, id)];
  return root?.kind === 'stamp' ? root : null;
}

/**
 * Where a world point lies on the stamp's artwork face. Its distance from the face is dropped:
 * artwork sits on the working face, so a point picked on top of raised artwork maps to the base
 * beneath it. null when `id` is not (part of) a stamp.
 */
export function artworkPointFromWorld(project: Project, id: NodeId, point: Vec3): { stamp: StampNode; at: XY } | null {
  const stamp = stampOf(project, id);
  if (!stamp) return null;
  const local = mat4.transformPoint(mat4.invertRigid(worldMatrix(project, stamp.id)), point);
  return { stamp, at: [stamp.settings.mirror ? -local[0] : local[0], local[1]] };
}

/** The world point of an artwork position, `aboveFaceMm` above the stamp's working face. */
export function worldPointFromArtwork(project: Project, stamp: StampNode, at: XY, aboveFaceMm = 0): Vec3 {
  return mat4.transformPoint(worldMatrix(project, stamp.id), [stamp.settings.mirror ? -at[0] : at[0], at[1], stamp.settings.backingMm + aboveFaceMm]);
}
