/**
 * A part that is cut again gets a new name inside the app. What is kept beside the model by those names, as how a part prints (`ownPrint.ts`), goes on with the
 * part that took its place, and back again with Undo. By the parts there were and are, as in `cutsOf`: after another cut they are not of one another.
 */
type Parts = readonly { key: string }[];
interface Heirs { was: Parts; /** The name each had, and the one it has. */ pairs: readonly (readonly [string, string])[]; /** Nobody took it over yet. */ fresh: boolean }
const heirs = new WeakMap<Parts, Heirs>();
export const setHeirs = (is: Parts, was: Parts, pairs: Heirs['pairs']): void => void (pairs.length && heirs.set(is, { was, pairs, fresh: true }));
/** When these were just cut again, and with one step of Undo or Redo from the ones to the others: the name each had and the one it has now. */
export function heirsOf(from: Parts, to: Parts): [string, string][] {
  const now = heirs.get(to);
  if (now?.fresh) { now.fresh = false; return now.pairs.map(([a, b]) => [a, b]); }
  if (from === to) return [];
  const back = heirs.get(from);
  return now?.was === from ? now.pairs.map(([a, b]) => [a, b]) : back?.was === to ? back.pairs.map(([a, b]) => [b, a]) : [];
}
