/** Colors for how thick the layers of a part or how full its inside will be. The graphics card puts them on the part (`PartPlaces`), so they follow a slider on a model of any size. */
import type { PartPlaces, PlaceColour as Rgb } from '@charm-studio/render';

/** From fine to thick. */
const RAMP: readonly Rgb[] = [[38, 98, 217], [60, 160, 214], [122, 196, 160], [226, 200, 84], [224, 122, 40]];
/** A color of the ramp, 0 to 1. */
export function rampAt(share: number): Rgb {
  const s = Math.max(0, Math.min(1, share)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(s)), a = RAMP[i]!, b = RAMP[i + 1]!;
  return [0, 1, 2].map((k) => Math.round(a[k]! + (s - i) * (b[k]! - a[k]!))) as unknown as Rgb;
}
/** How full, %: from pale to deep. */
export const fullAt = (percent: number): Rgb => { const s = Math.sqrt(Math.max(0, Math.min(100, percent)) / 100), from = [236, 230, 244], to = [84, 24, 140]; return from.map((v, k) => Math.round(v + s * (to[k]! - v))) as unknown as Rgb; };
export const css = ([r, g, b]: Rgb): string => `rgb(${r} ${g} ${b})`;
export const rampCss = `linear-gradient(90deg, ${RAMP.map(css).join(', ')})`;

/** The one thickness of all these layers, or null where they differ. Each list: heights and thicknesses by turns; the first layer, up to `first`, is that of the plate and does not count. */
export function sameEverywhere(lists: readonly (readonly number[])[], first: number): number | null {
  const all = lists.flatMap((l) => l.filter((_, i) => i % 2 === 1 && (l[i - 1]! > first + 1e-6 || i === l.length - 1)));
  return all.length && Math.max(...all) - Math.min(...all) < 0.005 ? all[0]! : null;
}
/** How thick the layers are at each height, in so many steps of color between `min` and `max`. `lowMm`: where the part stands in the shape's own place. `thickAt`: the thickness at a height. */
export function layerColors(thickAt: (z: number) => number, heightMm: number, lowMm: number, { min, max }: { min: number; max: number }, steps = 14, places = 512): PartPlaces & { colours: Uint8Array } {
  const colours = new Uint8Array(3 * places);
  for (let i = 0; i < places; i++) colours.set(rampAt(Math.round(((thickAt(((i + 0.5) / places) * heightMm) - min) / Math.max(1e-6, max - min)) * steps) / steps), 3 * i);
  return { low: lowMm, high: lowMm + heightMm, colours };
}
