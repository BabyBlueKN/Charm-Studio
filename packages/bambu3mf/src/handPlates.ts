/**
 * The plates of one model after somebody moved a part to another plate. The part stays on the plate it was put on, and the others there are laid round it: as they lie while there is
 * room, else packed anew, and else those that have no room beside it go to another plate, as few as can be. Plates that nobody touched stay as they are, and so does a held one. Every
 * plate is checked for the print head again (`platesAround`): what was put by hand is never made to fit in silence.
 */
import { platesApart } from './arrange';
import { hullOf, type ColourArea, type ColourPart, type ColourPlate, type ColourRules, type HighOf } from './byColour';
import type { HeadRoom } from './purge';
import { platesAround, turnedSize, withoutClash, type Around, type Stay } from './stay';

type At = NonNullable<Stay['at']>;

/** As `platesAround`, for places that say who put them there (`Stay.by`). */
export function platesByHand(parts: readonly ColourPart[], puts: readonly (Stay | undefined)[], area: ColourArea, room: HeadRoom, loads: (list: readonly number[]) => boolean, r: ColourRules, groups: readonly number[], highOf: HighOf): Around {
  const hulls = parts.map((p) => hullOf(p.outline).flat()), stays = puts.map((s): Stay | undefined => s), left: number[] = [];
  const least = (i: number): number => { const { w, d } = turnedSize(hulls[i]!, 0); return w * d; };
  const placesOn = (plate: ColourPlate, list: readonly number[]): Map<number, At> => new Map(plate.flat().map((m) => { const part = list[m.part]!, { w, d } = turnedSize(hulls[part]!, m.spin); return [part, { x: m.x + w / 2, y: m.y + d / 2, spin: m.spin }]; }));
  /** Where these stand together on one plate, when they can. `keeps`: which of them stay where they are. */
  const onOne = (list: readonly number[], keeps: (i: number) => boolean): Map<number, At> | null => {
    const of = list.map((i) => parts[i]!), can = (k: readonly number[]): boolean => loads(k.map((j) => list[j]!)), high: HighOf = (k) => highOf(k.map((j) => list[j]!));
    // Nothing is fixed: packed as the app packs them, which gets more on a plate than one after another round the others.
    const made: Around = list.some(keeps) ? platesAround(of, list.map((i) => ({ plate: 0, ...(keeps(i) && { at: puts[i]!.at! }) })), area, room, can, r, undefined, high) : withoutClash(platesApart(of, of.map(() => 0), area, room, can, r, high));
    return made.plates && made.plates.length === 1 && !made.clashes.length ? placesOn(made.plates[0]!, list) : null;
  };
  const together = (list: readonly number[]): Map<number, At> | null => (list.length ? onOne(list, (i) => !!puts[i]!.at) ?? onOne(list, (i) => !!puts[i]!.at && fixed(puts[i]!)) : new Map());
  for (const plate of new Set(puts.flatMap((s) => (s ? [s.plate] : [])))) {
    const on = puts.flatMap((s, i) => (s?.plate === plate ? [i] : [])), own = on.filter((i) => puts[i]!.by !== 'app'), others = on.filter((i) => puts[i]!.by === 'app').sort((a, b) => least(a) - least(b));
    let places = together(on);
    // Not even what was put there by hand has room: then nothing leaves for it, and it is told.
    if (!places && others.length && together(own)) {
      // One that leaves is enough most times, the smallest that is.
      for (const i of others) if ((places = together(on.filter((k) => k !== i)))) break;
      if (!places) {
        let keep = own;
        places = together(own);
        for (const i of [...others].reverse()) { const more = together([...keep, i]); if (more) { keep = [...keep, i]; places = more; } }
      }
    }
    if (places) for (const i of on) { const at = places.get(i); if (at) stays[i] = { ...puts[i]!, at }; else { stays[i] = undefined; left.push(i); } }
  }
  const made = platesAround(parts, stays, area, room, loads, r, groups, highOf);
  return made.plates ? { ...made, clashes: [...made.clashes, ...left.sort((a, b) => a - b).map((i) => ({ parts: [i, i] as [number, number], why: 'left' as const }))] } : made;
}
/** It stays at this very spot, whatever has to go round it. */
const fixed = (s: Stay): boolean => s.by !== 'app' && s.by !== 'plate';
