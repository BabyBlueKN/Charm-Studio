/** Text on a model: from the texts of a part to its triangles, in one place for the worker and the tests (docs/design/TEXT_ON_MODEL.md). */
import { modelTextDefaults as D } from '@charm-studio/defaults';
import { bakeTexts, meshSize, movedTexts, type Ink, type MeshNode, type Plain, type SceneNode, type Sizes, type Texted, type WantedText } from '@charm-studio/document';
import type { Vec3 } from '@charm-studio/core';
import { makeTexts, textSurface, TEXT_STOPS, type Engine, type TextOn, type TextOnSizes, type TextProblem, type TextSurface } from '@charm-studio/mesh';

export const sizesFor = (quick: boolean): TextOnSizes => ({ ...D, ...D.map, rounds: quick ? D.map.quickRounds : D.map.rounds });
export const asOutline = (t: Omit<WantedText, 'colour'>): TextOn => ({ regions: t.regions, point: t.point, normal: t.normal, turnDeg: t.turnDeg, raised: t.raised, depthMm: t.depthMm, letterMm: t.drawing === undefined ? t.text.capHeightMm : Math.min(t.text.capHeightMm, D.drawing.evenMm), ...(t.mirrored && { mirrored: true }) });

export interface TextedPart { /** Null when a text cannot be made where it is. */ texted: Texted | null; problems: { id: string; problem: TextProblem }[] }

export function textPart(surface: TextSurface, plain: Plain, list: readonly WantedText[], body: Ink, was?: readonly SceneNode[], engine?: Engine): TextedPart {
  const cut = makeTexts(surface, list.map(asOutline), sizesFor(false), engine), problems = cut.problems.map((p) => ({ id: list[p.text]!.id, problem: p.problem }));
  return { texted: problems.some((p) => TEXT_STOPS.includes(p.problem)) ? null : bakeTexts(plain, cut, list, body, was), problems };
}

export interface SizedPart extends TextedPart { /** How much the model had to be made larger or smaller for it, and the model as it is then; not there when it was right. */ more?: { by: Vec3; plain: Plain; surface: TextSurface } }
/** What the worker gives. `by`: how much larger or smaller the model under the letters was made for the size that was asked for. */
export interface MadePart extends TextedPart { by?: Vec3 }
/** So close the size has to be to the one that was asked for, mm, and how often it is tried. */
const NEAR_MM = 0.002, TRIES = 5;
/**
 * The same, in a size: raised letters keep their height when a model is stretched, so on a round or slanted side only the finished part tells how
 * large it is. What is missing is added to the model, and the letters are made on that.
 */
export function inSize(surface: TextSurface, plain: Plain, list: readonly WantedText[], body: Ink, size: Sizes | null, was?: readonly SceneNode[], engine?: Engine): SizedPart {
  const first = textPart(surface, plain, list, body, was, engine);
  if (!size || !first.texted || !list.some((t) => t.raised)) return first;
  let best: SizedPart = first, off = Infinity, by: Vec3 = [1, 1, 1], now: SizedPart = first;
  for (let go = 0; now.texted; go++) {
    const have = meshSize(now.texted as MeshNode), own = sidesOf((now.more?.plain ?? plain).positions), miss = size.map((want, d) => (want === null ? 0 : want - have[d]!)), far = Math.max(...miss.map(Math.abs));
    if (far < off) { best = now; off = far; }
    if (far <= NEAR_MM || go === TRIES) break;
    by = by.map((k, d) => (own[d]! > 0 && miss[d] ? k * (1 + miss[d]! / own[d]!) : k)) as Vec3;
    if (!by.every((k) => k > 0)) break;
    const larger: Plain = { ...plain, positions: plain.positions.map((v, i) => v * by[i % 3]!) }, skin = textSurface(larger);
    now = { ...textPart(skin, larger, movedTexts(list, by), body, was, engine), more: { by, plain: larger, surface: skin } };
  }
  return best;
}
function sidesOf(p: Float32Array): number[] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const d = i % 3; if (p[i]! < lo[d]!) lo[d] = p[i]!; if (p[i]! > hi[d]!) hi[d] = p[i]!; }
  return hi.map((v, d) => v - lo[d]!);
}
