/** Text on a model: from the texts of a part to its triangles, in one place for the worker and the tests (docs/design/TEXT_ON_MODEL.md). */
import { modelTextDefaults as D } from '@charm-studio/defaults';
import { bakeTexts, type Ink, type Plain, type SceneNode, type Texted, type WantedText } from '@charm-studio/document';
import { makeTexts, TEXT_STOPS, type Engine, type TextOn, type TextOnSizes, type TextProblem, type TextSurface } from '@charm-studio/mesh';

export const sizesFor = (quick: boolean): TextOnSizes => ({ ...D, ...D.map, rounds: quick ? D.map.quickRounds : D.map.rounds });
export const asOutline = (t: Omit<WantedText, 'colour'>): TextOn => ({ regions: t.regions, point: t.point, normal: t.normal, turnDeg: t.turnDeg, raised: t.raised, depthMm: t.depthMm, letterMm: t.drawing === undefined ? t.text.capHeightMm : Math.min(t.text.capHeightMm, D.drawing.evenMm), ...(t.mirrored && { mirrored: true }) });

export interface TextedPart { /** Null when a text cannot be made where it is. */ texted: Texted | null; problems: { id: string; problem: TextProblem }[] }

export function textPart(surface: TextSurface, plain: Plain, list: readonly WantedText[], body: Ink, was?: readonly SceneNode[], engine?: Engine): TextedPart {
  const cut = makeTexts(surface, list.map(asOutline), sizesFor(false), engine), problems = cut.problems.map((p) => ({ id: list[p.text]!.id, problem: p.problem }));
  return { texted: problems.some((p) => TEXT_STOPS.includes(p.problem)) ? null : bakeTexts(plain, cut, list, body, was), problems };
}
