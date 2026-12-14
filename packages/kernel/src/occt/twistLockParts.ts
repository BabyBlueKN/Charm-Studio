import type { TwistLockRevision } from '@charm-studio/defaults';
import v60 from './v6Parts.json';
import v61 from './v61Parts.json';
import v7 from './v7Parts.json';

type Parts = { revision?: string; handle: string; tool: string };

/** Compiled handle-mount B-reps (V6 TwistLock, V7 WedgeLock) by revision. Each file is immutable once released, so saved projects rebuild the same parts.
 *  The V6.0 file predates the revision label and is left byte-for-byte unchanged. */
const parts: Record<TwistLockRevision, Parts> = { 'V6.0': v60, 'V6.1': v61, V7: v7 };

export function twistLockParts(revision: TwistLockRevision): Parts {
  const p = parts[revision];
  if (p.revision !== undefined && p.revision !== revision) throw new Error(`TwistLock parts for ${revision} are mislabelled (${p.revision})`);
  return p;
}
