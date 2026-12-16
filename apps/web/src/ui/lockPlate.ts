/** The loose lock parts for a number of stamps, and where they go on the plate. */
import { arrange, type PlateGeometry } from '@charm-studio/catalog';
import { handlePlateDefaults, lockParts, lockPlateDefaults, printingDefaults, type LockPartId } from '@charm-studio/defaults';

export interface PlacedLock { part: LockPartId; /** Centre on the workplane, mm. */ x: number; y: number; plate: number }
export interface LockPlate { placed: PlacedLock[]; plates: number; sets: number }

const MAX = lockPlateDefaults.maxSets;

/** The parts for `sets` stamps, or for as many as fit on one plate. Null when they do not fit. */
export function planLocks(g: PlateGeometry, sets: number | 'fill'): LockPlate | null {
  const place = (n: number, maxPlates: number): LockPlate | null => {
    const parts = lockParts.flatMap((p) => Array.from({ length: n * p.count }, (_, k) => ({
      id: `${p.id}-${k}`, min: [-p.widthMm / 2, -p.depthMm / 2, 0] as [number, number, number], max: [p.widthMm / 2, p.depthMm / 2, 8] as [number, number, number], extruders: [0],
    })));
    const a = arrange(g, parts, [], { spacingMm: handlePlateDefaults.gapMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, maxPlates, plateCount: 1 });
    if (a.tooLarge.length || a.noRoom.length) return null;
    return { sets: n, plates: a.plateCount, placed: a.moves.map((m) => ({ part: m.id.split('-')[0] as LockPartId, x: m.dx, y: m.dy, plate: m.plate })) };
  };
  if (sets !== 'fill') return sets >= 1 && sets <= MAX ? place(sets, printingDefaults.maxPlates) : null;
  let best: LockPlate | null = null;
  for (let lo = 1, hi = MAX; lo <= hi;) {
    const mid = Math.floor((lo + hi) / 2), p = place(mid, 1);
    if (p) {
      best = p;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}

/** "locks for 1 stamp": the name of the design and the summary. */
export const lockWords = (sets: number): string => `locks for ${sets} stamp${sets === 1 ? '' : 's'}`;
/** "4 levers", ...: what is on the plate. */
export const lockCounts = (sets: number): string[] => lockParts.map((p) => `${sets * p.count} ${p.many}`);
