/** The new lines over the stamp in 3D while a slider moves (state/lineMarks.ts). The solid follows after letting go. */
import { useEffect } from 'react';
import { setGhost } from '@charm-studio/render';
import { docStore, viewportRef } from '../state/app';
import { worldPointFromArtwork } from '../state/artworkFrame';
import { useLines } from '../state/lineMarks';

export function LineGhost() {
  const ghost = useLines((s) => s.ghost);
  useEffect(() => {
    const vp = viewportRef.current, stamp = ghost ? docStore.project.nodes[ghost.stampId] : undefined, d = stamp?.kind === 'stamp' ? stamp.artwork.design : undefined;
    if (!vp || !ghost || stamp?.kind !== 'stamp' || !d || !stamp.visible) return;
    const high = Math.max(0, ...d.entities.filter((e) => ghost.ids.includes(e.id)).map((e) => d.treatments.find((t) => t.id === e.treatmentId)?.heightMm ?? 0));
    setGhost(vp, ghost.regions.map((g) => {
      const flat = [g.outer, ...g.holes];
      return { flat, world: flat.map((r) => r.map((q) => worldPointFromArtwork(docStore.project, stamp, [q[0], q[1]], stamp.settings.mode === 'emboss' ? -high : high))) };
    }));
    return () => setGhost(vp, null);
  }, [ghost]);
  return null;
}
