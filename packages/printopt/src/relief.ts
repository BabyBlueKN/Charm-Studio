import { charm, printOptDefaults, stampDefaults } from '@charm-studio/defaults';
import { validateRelief, type ReliefArtwork } from '@charm-studio/document';
import type { FeatureRegion } from './features';

/** Physical Z boundaries for an accepted, backing-down preview. No printer or profile inference. */
export function reliefRegions(artwork: ReliefArtwork, backing: number = stampDefaults.debossing.backingThicknessMm): FeatureRegion[] {
  if (validateRelief(artwork).length) throw new Error('Invalid relief artwork.');
  const treatments = new Map(artwork.treatments.map(t => [t.id,t]));
  if (!Number.isFinite(backing) || backing < charm.minimumBackingMm) throw new Error('Invalid backing thickness.');
  const transition = backing - printOptDefaults.backingTransitionMm;
  const boundaries = new Set<number>([0,transition,backing]);
  let firstFloor: number = backing;
  const active = artwork.entities.filter(e => !e.excluded);
  if (!active.length) throw new Error('No included artwork.');
  for (const entity of active) {
    if ([entity.outer,...entity.holes].some(c => c.segments.some(s => s.treatmentId && s.treatmentId !== entity.treatmentId)))
      throw new Error('Resolve segment treatments before planning.');
    const t = treatments.get(entity.treatmentId)!;
    const z = backing + (t.mode === 'recessed' ? -t.heightMm : t.heightMm);
    if (z < charm.minimumBackingMm) throw new Error('Insufficient backing under the cavity.');
    boundaries.add(z);
    firstFloor = Math.min(firstFloor,z);
  }
  const sorted = [...boundaries].sort((a,b) => a-b);
  return sorted.slice(1).map((maxZ,i): FeatureRegion => {
    const minZ = sorted[i]!;
    if (minZ >= backing) return { minZ,maxZ,kind: 'raised-detail',cls: 'precision' };
    if (minZ >= firstFloor) return { minZ,maxZ,kind: 'engraved-detail',cls: 'precision' };
    if (minZ >= transition) return { minZ,maxZ,kind: 'backing-transition',cls: 'precision' };
    return { minZ,maxZ,kind: 'stamp-backing',cls: 'structural' };
  });
}