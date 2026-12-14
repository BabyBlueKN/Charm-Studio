import { deserializeShape, type Shape3D } from 'replicad';
import type { TwistLockRevision } from '@charm-studio/defaults';
import v60 from './v6Parts.json';
import v61 from './v61Parts.json';

type Parts = { revision?: string; handle: string; tool: string };

/** Compiled TwistLock B-reps by revision. Each file is immutable once released, so saved projects rebuild the same parts.
 *  The V6.0 file predates the revision label and is left byte-for-byte unchanged. */
const parts: Record<TwistLockRevision, Parts> = { 'V6.0': v60, 'V6.1': v61 };

export function twistLockParts(revision: TwistLockRevision): Parts {
  const p = parts[revision];
  if (p.revision !== undefined && p.revision !== revision) throw new Error(`TwistLock parts for ${revision} are mislabelled (${p.revision})`);
  return p;
}

/** Same-domain cleanup after cutting can invalidate short adjacent facets
 * on a composed stamp. Preserve the actual V6.1 planes. V6.0 rebuilds
 * retain their original cleanup and orientation. Caller owns the blank. */
export function cutTwistLock(blank: Shape3D, revision: TwistLockRevision, center: [number,number], angleDeg: number) {
  const tool = (deserializeShape(twistLockParts(revision).tool) as Shape3D)
    .rotate(angleDeg).translate([center[0],center[1],0]);
  try {
    return blank.cut(tool,{simplify:revision === 'V6.0'});
  } finally { tool.delete(); }
}
