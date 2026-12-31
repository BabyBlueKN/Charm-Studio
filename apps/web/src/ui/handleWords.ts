/** How the handle goes on, in plain words, by the kind of handle. One place, so every page says the same. */
import type { Project } from '@charm-studio/document';
import { flatHandle, isGluedMount, isTwistLock, twistLockSpec } from '@charm-studio/defaults';

/** Where a plate of handles is made. */
export const HANDLES_WHERE = 'Make handles many at once on the Handles page.';
/** For a hole that those handles do not fit. */
export const HANDLE_OWN = 'Switch on the handle here to get the one that fits this stamp.';

/** Before a file is saved that has stamps and no handle: how many stamps there are, or null when there is nothing to say. */
export function noHandleLine(p: Pick<Project, 'nodes'>): string | null {
  const shown = Object.values(p.nodes).filter((n) => n.visible), stamps = shown.filter((n) => n.kind === 'stamp').length;
  if (!stamps || shown.some((n) => n.kind === 'handle')) return null;
  return `No handle is in this file. ${stamps === 1 ? 'The stamp needs one' : 'The stamps need one'} to press the cookie.`;
}

/** Under the switch for the hole. */
export const holeNote = (hole: boolean, glued: boolean): string =>
  hole ? `In the back of the stamp.${glued ? ' The handle is glued in.' : ''}` : 'Off: the back of the stamp is flat and can be thinner. The flat handle is glued on.';

/** One line under "You get": what the set leaves for later, or how its handle goes on. */
export function handleLine(o: { hole: boolean; handle: boolean; lock: boolean }): string | null {
  if (!o.handle && o.hole && !o.lock) return 'The stamp has a hole for a push-on handle. Add the handle under “More options”.';
  if (!o.handle) return `${o.hole ? 'The stamp has a hole for a handle.' : 'The back of the stamp is flat.'} Add the handle under “More options”, or make many at once afterwards: press “Handles”.`;
  if (!o.hole) return 'Glue the flat handle onto the back of the stamp.';
  return o.lock ? 'Glue the handle in. Without glue it comes loose with use.' : null;
}

/** The few words of `handleNote` that matter at once; the rest is behind "?". */
export function handleShort(standard: string): string {
  if (standard === flatHandle.revision) return 'Glue it onto the flat back of the stamp.';
  if (isGluedMount(standard)) return 'Glue it in. Do not try it dry first.';
  if (!isTwistLock(standard)) return 'Not print-tested yet.';
  return twistLockSpec(standard).name === 'WedgeLock' ? 'Comes loose without glue.' : 'Not print-tested yet.';
}

export function handleNote(standard: string): string {
  if (standard === flatHandle.revision) return 'Glue this handle onto the flat back of the stamp, in the middle of the picture. Let it dry before you use it.';
  if (isGluedMount(standard)) return 'Glue this handle in. Put a little glue in the hole at the back of the stamp, push the handle in with its grip slanted and turn it until it stops. Do not try it without glue first: the first turn can make it fit looser. Let it dry before you use it.';
  if (!isTwistLock(standard)) return 'Push-on handle: not yet tested in print. It sits on a small pin.';
  return twistLockSpec(standard).name === 'WedgeLock'
    ? 'Push the handle in and turn it until it stops. Without glue it comes loose with use.'
    : 'Twist-lock handle: not yet tested in print. Push it in and turn it to lock.';
}
