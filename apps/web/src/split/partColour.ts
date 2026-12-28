/**
 * The colour of a whole part, chosen by hand. The one place for it: "One color" in the list of parts uses it, and whatever else gives a part a
 * colour is to use it too. A colour chosen by hand always comes before the automatic cleaning. For the page and the worker: no state here.
 */
import type { TriMesh } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };
const isOf = (key: string, from: string): boolean => key === from || key.startsWith(`${from}.`);
/** `one`: names of the parts of one colour. The pieces of a part that is cut again are of it too. */
export const inOneColour = ({ one }: { one: readonly string[] }, key: string): boolean => one.some((o) => isOf(key, o));
/** One part in one colour, or back in its own. `keys`: all parts there are now; pieces of one that was chosen before keep it. */
export function withOneColour<T extends { one: string[] }>(chosen: T, key: string, on: boolean, keys: readonly string[]): T {
  const others = chosen.one.filter((o) => !isOf(key, o)), kept = chosen.one.filter((o) => isOf(key, o)).flatMap((o) => keys.filter((k) => k !== key && isOf(k, o)));
  return { ...chosen, one: [...new Set([...others, ...kept, ...(on ? [key] : [])])] };
}
/** What a part shows: all of its skin like `byHand` when a colour was chosen (a `source`, as `madeLike` of a triangle gives it), else what the cleaning made of it. Cut faces stay cut faces. */
export function shownPart<M extends Mesh>(mesh: M, byHand: number | null, cleaned: () => M): M {
  return byHand === null ? cleaned() : byHand === -1 ? mesh : { ...mesh, source: mesh.source.map((s) => (s === -1 ? s : byHand)) };
}
