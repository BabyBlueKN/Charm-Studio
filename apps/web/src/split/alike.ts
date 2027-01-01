/** Small parts of a plan that are called alike but for where they lie, such as the flowers in a braid: they get one line, "Yellow, 3 pieces". */
import type { PlanItem } from './model';
import { sizeOf, type Box } from './partSize';

export interface Alike { name: string; at: number[] }
/** From this many on: a pair of eyes or claws is read at a glance. */
const LEAST = 3;
/** The longest side of one against that of the middle one: a dress is no flower. */
const TIMES = 2;
/** The names that `nameParts` gives by color and place. One given by a person says more, and keeps its line. */
const BY_PLACE = /^(White|Black|Gray|Red|Pink|Brown|Beige|Orange|Yellow|Green|Turquoise|Blue|Purple), (left|right|top|bottom|back|front)( \d+)?$/;
/** Whether a part is called after its color and place alone, so that nobody looks for it by its name. */
export const byPlace = (name: string): boolean => BY_PLACE.test(name);

type Item = Pick<PlanItem, 'id' | 'name' | 'kind' | 'given' | 'locked' | 'group' | 'drawn' | 'own' | 'band'>;
/** `apart`: those that need a line of their own, as they may come out rough. A size that is not known yet stands in no one's way, so that the list does not move once they come. */
export function alikeOf(items: readonly Item[], boxes: Readonly<Record<string, Box | null | undefined>>, apart: (k: number) => boolean = () => false): Alike[] {
  const by = new Map<string, number[]>();
  items.forEach((i, k) => {
    const word = BY_PLACE.exec(i.name)?.[1];
    if (!word || boxes[i.id] === null || i.kind === 'plane' || i.band || i.locked || i.group || i.drawn || i.own || (i.given !== undefined && i.given !== i.name) || apart(k)) return;
    by.set(word, [...(by.get(word) ?? []), k]);
  });
  return [...by].flatMap(([word, all]) => {
    const long = (k: number): number | null => { const b = boxes[items[k]!.id]; return b ? Math.max(...sizeOf(b)) : null; }, known = all.flatMap((k) => long(k) ?? []).sort((a, b) => a - b), mid = known[known.length >> 1] ?? 0;
    const at = all.filter((k) => { const mm = long(k); return mm === null || (mm <= TIMES * mid && mm * TIMES >= mid); });
    return at.length < LEAST ? [] : [{ name: `${word}, ${at.length} pieces`, at }];
  });
}
