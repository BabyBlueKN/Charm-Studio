/**
 * Shared view state of the experimental relief editor: the 2D editor and the 3D viewport read and
 * write one selection, and the viewport shows the latest kernel preview mesh when asked. Display
 * state only; the draft itself lives in the document and changes only through applyRelief.
 */
import { create } from 'zustand';
import type { ReliefArtwork, ReliefPreview } from '@charm-studio/document';
import type { ReliefMeshView } from '@charm-studio/render';
import { emptySelection, type ArtworkSelection } from './artworkTree';

/** Treatment fills shared by the 2D view, its legend and the 3D preview. */
export const MODE_FILL: Record<string, string> = { raised: '#4f8cff', hollow: '#f2994a', recessed: '#9b51e0' };
/** Selection colour: distinct from every treatment fill and from the excluded grey. */
export const SELECTED = '#d6336c';
export const BACKING_FILL = '#c9ced8';

interface ReliefViewState {
  selection: ArtworkSelection;
  /** Latest preview with a mesh, for the 3D viewport (kept while a newer one is computed). */
  preview: ReliefPreview | null;
  show3d: boolean;
}

export const useReliefView = create<ReliefViewState>(() => ({ selection: emptySelection, preview: null, show3d: false }));

const keys = new WeakMap<object, string>();
let next = 0;

/**
 * The viewport description of a preview: one colour per contact (selected features in the
 * selection colour), placed beside the scene's solids so it never hides them.
 */
export function reliefMeshView(draft: ReliefArtwork, preview: ReliefPreview, selected: readonly string[], beside: { max: readonly number[] } | null): ReliefMeshView | null {
  const mesh = preview.mesh;
  if (!mesh?.faceGeometry) return null;
  let key = keys.get(mesh);
  if (!key) keys.set(mesh, (key = `relief-${++next}`));
  const modeOf = new Map(draft.treatments.map((t) => [t.id, t.mode]));
  const treatmentOf = new Map(draft.entities.map((e) => [e.id, e.treatmentId]));
  const on = new Set(selected);
  const colours = preview.contacts.map((c) => (on.has(c.entityId) ? SELECTED : MODE_FILL[modeOf.get(treatmentOf.get(c.entityId) ?? '') ?? ''] ?? BACKING_FILL));
  let minX = Infinity;
  for (let i = 0; i < mesh.positions.length; i += 3) minX = Math.min(minX, mesh.positions[i]!);
  const x = beside && Number.isFinite(minX) ? beside.max[0]! + 10 - minX : 0;
  return { key, positions: mesh.positions, indices: mesh.indices, faceGeometry: mesh.faceGeometry, colours, backingColour: BACKING_FILL, position: [x, 0, 0] };
}
