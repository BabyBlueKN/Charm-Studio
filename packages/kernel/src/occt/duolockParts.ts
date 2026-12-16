import compiled from './duolockParts.json';

/** The loose parts of one DuoLock, each lying as it prints on z = 0. Counts per cookie set: duoLockSpec.perSet. */
export type LockPart = 'lever' | 'receiver' | 'pinHalf' | 'clip';
export const LOCK_PARTS: readonly LockPart[] = ['lever', 'receiver', 'pinHalf', 'clip'];

/** Compiled R23.5 DuoLock B-reps (packages/kernel/research/duolock/compile.py). Immutable once released, so saved projects
 *  rebuild the same parts. `tool` is the receiver's groove in the stamp's frame: origin on the edge at the rear face, +X into
 *  the stamp, +Z into the backing. */
export const duolockParts: { revision: string; tool: string } & Record<LockPart, string> = compiled;
