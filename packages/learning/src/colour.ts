/**
 * Colours (W-72f): which filament was taken for which colour of a model. The most similar earlier choice is offered, when it is so near that one would
 * call it the same colour. A filament is a code: product and colour. Tried by guessing each model from the others only, and for each colour by itself: that
 * it went well for red says nothing about blue.
 */
import type { Decision } from './record';
import { weightOfSource } from './evidence';
import { byCase, caseOf, hasCase } from './ratio';

export const COLOUR = 'model-colour';
export const colourLearning = { /** Colours this near are the same one (distance in Oklab, 1 is black to white). */ near: 0.06, /** Models with such a colour that have to be known. */ atLeast: 3 } as const;

/** Red, green and blue from 0 to 255, as Oklab: equal steps look about equally large. */
export function oklab(r: number, g: number, b: number): [number, number, number] {
  const [R, G, B] = [r, g, b].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459945 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const labOf = (d: Decision): [number, number, number] | null => { const { r, g, b } = d.situation; return typeof r === 'number' && typeof g === 'number' && typeof b === 'number' ? oklab(r, g, b) : null; };
const far = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

export interface ColourChoice { /** The code of a filament; null when no choice was near enough, or the rule is as good. */ filament: string | null; models: number; test: { learned: number; rule: number; tried: number } | null }
/** The nearest; of equally near ones what counts more, then the newest. */
function nearest(facts: readonly Decision[], lab: readonly number[]): string | null {
  const list = facts.flatMap((d) => { const at = labOf(d), off = at && far(at, lab); return off !== null && off <= colourLearning.near ? [{ d, off }] : []; });
  list.sort((x, y) => x.off - y.off || weightOfSource(y.d) - weightOfSource(x.d) || y.d.when - x.d.when || (x.d.of < y.d.of ? -1 : 1));
  return list.length ? String(list[0]!.d.kept) : null;
}
export function learnColour(decisions: readonly Decision[], [r, g, b]: readonly [number, number, number]): ColourChoice {
  const facts = decisions.filter((d) => d.about === COLOUR && typeof d.kept === 'string' && hasCase(d) && labOf(d)), at = oklab(r, g, b), alike = facts.filter((d) => far(labOf(d)!, at) <= colourLearning.near), models = byCase(alike).length;
  let learned = 0, rule = 0;
  for (const d of alike) {
    // Where no other model has such a colour the rule goes on as before.
    const guess = nearest(facts.filter((o) => caseOf(o) !== caseOf(d)), labOf(d)!) ?? d.usual;
    if (guess === d.kept) learned++;
    if (d.usual === d.kept) rule++;
  }
  const test = models > 1 ? { learned, rule, tried: alike.length } : null;
  return { filament: models >= colourLearning.atLeast && learned > rule ? nearest(facts, at) : null, models, test };
}
