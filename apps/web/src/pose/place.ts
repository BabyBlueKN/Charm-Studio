/** Where a figure and the parts beside it are, for Pose and for Part two hands. */
import { mat4 } from '@charm-studio/core';
import { isEffectivelyVisible, worldMatrix, type NodeId, type Project } from '@charm-studio/document';
import type { PartBeside } from './hands.worker';

/** The parts that are seen beside one, each with the way from its own coordinates into those of that one, also out of a group. */
export function partsBeside(p: Project, id: NodeId): PartBeside[] {
  const back = mat4.invertRigid(worldMatrix(p, id));
  return Object.values(p.nodes).flatMap((n): PartBeside[] => (n.kind === 'mesh' && n.id !== id && n.role !== 'hole' && isEffectivelyVisible(p, n.id) ? [{ shape: { positions: n.positions, indices: n.indices }, at: mat4.multiply(back, worldMatrix(p, n.id)) }] : []));
}

/** The way up, in the coordinates of a part with this place. */
export const upIn = (matrix: readonly number[]): [number, number, number] => [matrix[2]!, matrix[6]!, matrix[10]!];

/** A figure that stood on the plate stands on it again after it was changed, and none reaches below it. `before`, `after`: how low it goes along `upIn`, from its own middle. */
export function standAgain(p: Project, id: NodeId, before: number, after: number): void {
  const n = p.nodes[id]!, at = worldMatrix(p, id)[14]!, high = after + at;
  if (high >= 0 && Math.abs(before + at) >= 0.1) return;
  // Straight down in the room, also out of a group that is turned.
  const out = n.parentId ? mat4.invertRigid(worldMatrix(p, n.parentId)) : null, down = out ? [out[8]!, out[9]!, out[10]!] : [0, 0, 1];
  n.transform.position = n.transform.position.map((v, d) => v - high * down[d]!) as [number, number, number];
}
