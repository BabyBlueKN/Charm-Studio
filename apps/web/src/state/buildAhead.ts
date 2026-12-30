/**
 * The solids of a set take a third of the time from a picture to its cutter, and nobody presses the button in the
 * same moment it lights up. So they are begun as soon as the size is known: pressed a little later, the set is there
 * at once. The design does not change before the button is pressed, and the set is made in the ordinary way then.
 */
import { useEffect } from 'react';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { kernel, tessellationFor, useApp } from './app';

export type SetOptions = Parameters<typeof commands.addCookieSet>[1];

export function buildAhead(set: SetOptions): void {
  try {
    const store = new DocumentStore(createProject());
    commands.addCookieSet(store, set);
    // Only a head start: what goes wrong here is reported when the set is added.
    void kernel.prepare(store.project, tessellationFor(useApp.getState().renderMode)).catch(() => undefined);
  } catch {
    // Settings that make no set.
  }
}

/** A change of the settings makes the set an old one, so it is begun when nothing has changed for this long (ms). */
const STILL = 100;
/** Builds the set that a page shows, a moment after it is there. `follows`: what the set is made from. */
export function useBuildAhead(set: SetOptions | null, follows: readonly unknown[]): void {
  useEffect(() => {
    if (!set) return;
    const timer = setTimeout(() => buildAhead(set), STILL);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the set is a new object each time; what it is made from is named by the page
  }, [!set, ...follows]);
}
