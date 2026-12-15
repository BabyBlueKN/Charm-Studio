/** Small actions on a stamp that several panels and menus share. */
import type { NodeId, SceneNode, StampNode } from '@charm-studio/document';
import { showStamp } from '../state/artwork';
import { setPrefs, useWorkspace } from '../state/workspace';

/** The stamp a part belongs to: the stamp itself, the one a cutter fits around, or a handle's. */
export function stampFor(n: SceneNode, nodes: Record<string, SceneNode | undefined>): StampNode | null {
  if (n.kind === 'stamp') return n;
  if ((n.kind !== 'cutter' && n.kind !== 'handle') || !n.stampId) return null;
  const st = nodes[n.stampId];
  return st?.kind === 'stamp' ? st : null;
}

/** Open the picture of this stamp beside the 3D view, ready to edit. */
export function editPicture(stampId: NodeId): void {
  if (useWorkspace.getState().view === '3d') setPrefs({ view: 'split' });
  showStamp(stampId);
}
