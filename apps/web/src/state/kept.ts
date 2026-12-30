/**
 * What was typed or chosen on a start page and not made yet. A page is taken down when another one opens or it is closed, and somebody who only
 * looked at the other ways to start, or pressed Escape by mistake, finds it as it was. It goes when the cookie is made or with Cancel, and it is
 * not kept over a reload.
 */
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

const kept = new Map<string, unknown>();

export const keptValue = <T>(slot: string): T | undefined => kept.get(slot) as T | undefined;
export const keep = (slot: string, value: unknown): void => { kept.set(slot, value); };
/** Everything of a page ("text") or one thing of it ("text.names"). */
export function forgetKept(page: string): void {
  for (const slot of [...kept.keys()]) if (slot === page || slot.startsWith(`${page}.`)) kept.delete(slot);
}

/** `useState` that finds its last value again under `slot`; without one it is `useState`. */
export function useKept<T>(slot: string | null, initial: () => T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => (slot !== null && kept.has(slot) ? (kept.get(slot) as T) : initial()));
  // Only what somebody changed: what is there from the start is not theirs.
  const [first] = useState(value);
  useEffect(() => { if (slot !== null && (value !== first || kept.has(slot))) kept.set(slot, value); }, [slot, value, first]);
  return [value, setValue];
}
