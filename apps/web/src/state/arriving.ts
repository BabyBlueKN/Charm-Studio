/** Work that somebody asked for earlier and that goes into the design only now, such as the exact shape of a pose after Done. Nobody did anything at this moment, so a menu that reads the design when a choice is made stays open. */
let now = false;
export const isArriving = (): boolean => now;
export function arrive(change: () => void): void {
  now = true;
  try { change(); } finally { now = false; }
}
