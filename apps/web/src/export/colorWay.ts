/**
 * The way up in which a painted part changes its filament least often (W-70d): its colors then lie above each other. Only ways that stand on something flat, are not
 * too tall for that, need no more support and mark hardly more of the skin than the part does as it lies. A choice by numbers: NOT TESTED in print.
 */
import { changesOf, type PartMesh, type Turn } from '@charm-studio/bambu3mf';
import { lessChangingDefaults as D, splitterDefaults } from '@charm-studio/defaults';
import { layDown, waysAround, type TriMesh, type Vec3 } from '@charm-studio/mesh';

/** `down`: the side that points to the plate, in the part as it lies now; `turn`: from that to how it would lie. Changes of the part alone. */
export interface FewerWay { down: Vec3; turn: Turn; now: number; then: number }
const SIZES = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay };
/** Two volumes that differ by less are the same one, mm³. */
const SAME_MM3 = 0.5;

export function fewestChanges(part: Pick<PartMesh, 'positions' | 'indices' | 'paint'> & { filament: number; hidden?: Uint8Array; with?: readonly unknown[]; beside?: unknown }, layerMm: number): FewerWay | null {
  // With support of our own under it, it lies for that.
  if (!part.paint || part.with?.length || part.beside) return null;
  const now = changesOf(part, layerMm);
  if (now < D.leastChanges) return null;
  const mesh: TriMesh = { positions: Float32Array.from(part.positions), indices: Uint32Array.from(part.indices) }, { all, more } = waysAround(mesh, SIZES, part.hidden ?? null), [lies] = more([[0, 0, -1]]);
  let best: FewerWay | null = null;
  for (const w of all) {
    if (w.contactMm2 < D.contactMm2 || w.heightMm > D.tallTimes * Math.sqrt(w.contactMm2) || w.shutInMm3 > lies!.shutInMm3 || w.skinTouchedMm2 > lies!.skinTouchedMm2 + D.marksMm2 || w.supportMm3 > lies!.supportMm3 + SAME_MM3) continue;
    const [x, y, z] = w.down, then = changesOf(part, layerMm, [[1, 0, 0], [0, 1, 0], [-x, -y, -z]]);
    if (now - then >= D.leastChanges && (!best || then < best.then)) best = { down: w.down, turn: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], now, then };
  }
  return best && { ...best, turn: layDown(mesh.positions, best.down).turn };
}
