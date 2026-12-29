/**
 * The side of a part that is chosen in the 3D Editor: a click on a part that is chosen already. Its
 * point, direction and size come from the exact geometry, so it is let go as soon as the design
 * changes, another part is chosen or a tool takes over.
 */
import { create } from 'zustand';
import type { Vec3 } from '@charm-studio/core';
import { rootOf, type NodeId, type Project } from '@charm-studio/document';
import type { PickHit } from '@charm-studio/render';
import { boundsOf, docStore, kernel, localBoundsOf, resultsAreCurrent, useApp, viewportRef } from './app';
import { sideWords, type SideWords } from './faceWords';
import type { ExactSide } from './actions';
import { useUiMode } from './uiMode';

export interface ChosenFace extends ExactSide {
  id: NodeId;
  words: SideWords;
  /** The outline and tint drawn on the part (from the display mesh; never measured). */
  loops: Vec3[][];
  fill: Float32Array | null;
  project: Project;
}

export const useFace = create<{ face: ChosenFace | null }>(() => ({ face: null }));
let asked = 0;

export function clearFace(): boolean {
  asked++;
  if (!useFace.getState().face) return false;
  useFace.setState({ face: null });
  return true;
}

/** True when a click on this part means one of its sides: it is the one chosen part, in the 3D Editor, and has exact sides. */
export function clickMeansFace(id: NodeId): boolean {
  const { selection, project } = useApp.getState();
  const n = project.nodes[id];
  return useUiMode.getState().tab === 'editor' && selection.length === 1 && selection[0] === id && !!n && n.kind !== 'mesh' && !n.locked;
}

/** Choose the side that was clicked. Nothing happens where there is no exact side, or on the face of a cut that is looked into: the part stays chosen. */
export async function chooseFace(hit: PickHit): Promise<void> {
  if (hit.inner) return;
  const mine = ++asked;
  const project = docStore.project, id = rootOf(project, hit.id);
  const loops = viewportRef.current?.faceOf(hit)?.loops ?? [], fill = viewportRef.current?.faceTriangles(hit) ?? null;
  const exact = await kernel.resolveFace({ nodes: project.nodes, rootIds: project.rootIds, id, point: hit.point, normal: hit.normal, describe: true }).catch(() => null);
  if (mine !== asked || docStore.project !== project || !exact?.face) return;
  // Without results for this very design the part's own top and bottom are not known.
  const known = resultsAreCurrent();
  const at: ExactSide = { point: exact.point, normal: exact.normal, face: exact.face };
  useFace.setState({ face: { ...at, id, project, loops, fill, words: sideWords(at, project.nodes[id]!.transform, known ? localBoundsOf(id) : undefined, known ? boundsOf(id) : undefined) } });
}

useApp.subscribe((s, o) => { if (s.selection !== o.selection || s.project !== o.project || s.tool !== o.tool) clearFace(); });
useUiMode.subscribe(() => { clearFace(); });
