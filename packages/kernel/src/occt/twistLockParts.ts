import { deserializeShape, makeBox, type Shape3D } from 'replicad';
import { handleSizes, hasHandleSizes, isTwistLock, type FixedHandleRevision, type TwistLockRevision } from '@charm-studio/defaults';
import type { SceneNode } from '@charm-studio/document';
import v60 from './v6Parts.json';
import v61 from './v61Parts.json';
import v7 from './v7Parts.json';
import v71 from './v71Parts.json';
import flat from './v71FlatHandle.json';

type Parts = { revision?: string; sizeMm?: number; handle: string; tool: string };

/** Compiled handle-mount B-reps (V6 TwistLock, V7 and V7.1 WedgeLock) by revision. Each file is immutable once released, so saved projects rebuild the same parts.
 *  V7.1 changes only the recess and takes the V7 handle.
 *  The V6.0 file predates the revision label and is left byte-for-byte unchanged. */
const parts: Record<TwistLockRevision, Parts> = { 'V6.0': v60, 'V6.1': v61, V7: v7, 'V7.1': { ...v71, handle: v7.handle } };
/** V7.1 in other sizes than Ø15, from packages/kernel/research/v7/sizes.py: one file each, loaded when a design uses it. */
const sized = new Map<number, Parts>();

const otherSize = (revision: unknown, sizeMm: number | undefined): sizeMm is number => hasHandleSizes(revision) && sizeMm !== undefined && sizeMm !== handleSizes.standard;

/** Load the parts of the size this node uses. The evaluator calls it before it builds a stamp or a handle. */
export async function loadHandleSize(n: SceneNode): Promise<void> {
  const size = n.kind === 'stamp' ? n.settings.recess.widthMm : n.kind === 'handle' ? n.settings.baseWidthMm : undefined;
  if ((n.kind !== 'stamp' && n.kind !== 'handle') || !otherSize(n.settings.standard, size) || sized.has(size)) return;
  if (n.kind === 'stamp' && !n.settings.recess.enabled) return;
  const p = ((await import(`./sizes/v71-${size}.json`)) as { default: Parts }).default;
  if (p.revision !== 'V7.1' || p.sizeMm !== size) throw new Error(`Handle parts for ${size} mm are mislabelled`);
  sized.set(size, p);
}

export function twistLockParts(revision: TwistLockRevision, sizeMm?: number): Parts {
  if (otherSize(revision, sizeMm)) {
    const s = sized.get(sizeMm);
    if (!s) throw new Error(`Handle parts for ${sizeMm} mm are not loaded`);
    return s;
  }
  const p = parts[revision];
  if (p.revision !== undefined && p.revision !== revision) throw new Error(`TwistLock parts for ${revision} are mislabelled (${p.revision})`);
  return p;
}

/** The compiled handle of a fixed-size revision. The flat one in another size is the twist-in one without the part below the stamp's back, as released at Ø15. */
export function fixedHandle(revision: FixedHandleRevision, sizeMm: number, seatPlaneMm: number): Shape3D {
  if (isTwistLock(revision)) return deserializeShape(twistLockParts(revision, sizeMm).handle) as Shape3D;
  if (!otherSize(revision, sizeMm)) return deserializeShape(flat.handle) as Shape3D;
  const whole = (deserializeShape(twistLockParts('V7.1', sizeMm).handle) as Shape3D).translate([0, 0, -seatPlaneMm]);
  const below = makeBox([-sizeMm, -sizeMm, -sizeMm], [sizeMm, sizeMm, 0]);
  try {
    return whole.cut(below) as Shape3D;
  } finally {
    whole.delete();
    below.delete();
  }
}
