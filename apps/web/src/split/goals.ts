/** Best looking, Simple or Strong (W-65, slice 6): what each costs for all parts of a split, and the words for it. Everything here is about; nothing has been printed. */
import type { GoalLaid, Goals, Tilted } from './holding';
import { braceBetter, gramsOf } from './holdWords';
import { cm2, HARDLY_MM2 } from './layWords';

/** What the parts can be laid for, all at once: `packages/mesh/src/goalWay.ts`. */
export const GOALS = ['looks', 'simple', 'strong'] as const;
export type Goal = (typeof GOALS)[number];
export const GOAL_NAMES: Readonly<Record<Goal, string>> = { looks: 'Best looking', simple: 'Simple', strong: 'Strong' };
/** What a way costs, about: support, in g; skin that shows and is marked by it, and how much of that is seen only from below; skin with wide layer lines, mm2; and how high it is. */
export interface GoalCost { grams: number; marksMm2: number; underMm2: number; stepsMm2: number; heightMm: number }

interface Known { tilt?: Tilted; brace?: Tilted; goals?: Goals | null }
/** The better of the two ways a dome has of its own; null for a part without. */
export const bestDome = (known: Known): Tilted | null => (braceBetter(known) ? known.brace! : known.tilt?.worth ? known.tilt : null);
/**
 * Which of its two ways of our own a dome gets for a purpose; null for none, undefined as long as that is not known. To look best the better of them, when that was
 * found to gain the most (`goalParts`). For the other two its brace, and only when nothing else holds it.
 */
export function domeFor(goal: Goal, known: Known): 'brace' | 'tilt' | null | undefined {
  const { goals, tilt, brace } = known;
  if (!goals) return undefined;
  if (goal !== 'looks' && !(goals.loose && !goals.laid[goal])) return null;
  if (!tilt || (tilt.dome && !brace)) return undefined;
  if (goal !== 'looks') return brace?.worth ? 'brace' : null;
  return !goals.dome ? null : braceBetter(known) ? 'brace' : tilt.worth ? 'tilt' : null;
}
export const domeCost = (t: Tilted): GoalCost => ({ grams: t.grams ?? 0, marksMm2: t.shows.marksMm2, underMm2: 0, stepsMm2: t.shows.levelMm2, heightMm: t.lay?.size[2] ?? 0 });
export const laidCost = (goals: Goals, laid: GoalLaid | null): GoalCost => laid?.cost ?? goals.usual;

/** All parts together: the grams and the skin add up, and the highest part is the height. */
export const together = (list: readonly GoalCost[]): GoalCost => list.reduce((a, b) => ({ grams: a.grams + b.grams, marksMm2: a.marksMm2 + b.marksMm2, underMm2: a.underMm2 + b.underMm2, stepsMm2: a.stepsMm2 + b.stepsMm2, heightMm: Math.max(a.heightMm, b.heightMm) }), { grams: 0, marksMm2: 0, underMm2: 0, stepsMm2: 0, heightMm: 0 });

/** One short line: what a choice costs, the measures always in the same order. Marks count where people look; what hardly counts is left out. */
export function costWords(c: GoalCost, len: (mm: number) => string): string {
  const seen = c.marksMm2 - c.underMm2, grams = gramsOf(c.grams);
  return [`${grams[0]!.toUpperCase()}${grams.slice(1)} support`, ...(seen >= HARDLY_MM2 ? [`${cm2(seen)} marks`] : []), ...(c.stepsMm2 >= HARDLY_MM2 ? [`${cm2(c.stepsMm2)} wide lines`] : []), `${len(c.heightMm)} high`].join(', ');
}
/** The same for the one line under the choices, which has room for 44 letters: marks and wide lines together. Behind the "?" they are told apart. */
export const costLine = (c: GoalCost, len: (mm: number) => string): string => {
  const rough = c.marksMm2 - c.underMm2 + c.stepsMm2;
  return [`${c.grams < 1 ? '<1' : Math.round(c.grams)} g support`, ...(rough >= HARDLY_MM2 ? [`${cm2(rough)} rough skin`] : []), `${len(c.heightMm)} high`].join(', ');
};
export const listed = (names: readonly string[]): string => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');
/** What a choice does with these parts. `other`: the names of the parts that lie otherwise than with Simple. `thin`: whether any part has a narrow place. */
export function goalWords(goal: Goal, other: readonly string[], thin: boolean): string {
  if (goal === 'simple') return 'Flat and firm on the plate, with little support.';
  if (goal === 'looks') return other.length ? `Fewer wide layer lines and marks where people look: ${listed(other)} ${other.length === 1 ? 'lies' : 'lie'} differently.` : 'The same as Simple for these parts.';
  return other.length ? `Layers run along ${listed(other)}, so ${other.length === 1 ? 'its' : 'their'} thin places should break less easily.` : thin ? 'The same as Simple: the layers already run along the thin places.' : 'The same as Simple: no part has a thin place that sticks out.';
}
