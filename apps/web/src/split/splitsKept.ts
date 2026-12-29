/**
 * Splits of one figure kept beside the one in view, to compare them and to take the better one. What is kept with the design is the list of steps
 * (`SplitRecipe`); while the design stays open the parts themselves wait too, so that taking one is at once. Pure: the state is in `model.ts`.
 */
import type { PartShape } from '@charm-studio/render';
import type { JointChoice, CutStep, Recipe } from './recipe';

/** The steps of a split, without the other splits. */
export type SplitRecipe = Omit<Recipe, 'splits'>;
/** One as it is kept with a design. */
export interface SavedSplit { id: string; name: string; recipe: SplitRecipe }
/** What there is to see of a split: each part and each loose peg as it looks. `of`: the part of a peg goes with these two. */
export interface SplitLook { parts: { key: string; name: string; tint: string; shape: PartShape; way: readonly [number, number, number] }[]; pegs: { id: string; shape: PartShape; way: readonly [number, number, number]; tint: string }[] }

export const under = (k: string, of: string): boolean => k === of || k.startsWith(`${of}.`);
const { stringify } = JSON;
const bare = (c: CutStep): string => { const { made: _, looks: _l, withLast: _w, seams: _s, ...rest } = c as CutStep & { seams?: unknown }; return stringify(rest); };
/** What makes a split the one it is: its steps and what was chosen for its joints. Names and how it lies on the plate do not. */
const wholeOf = (r: SplitRecipe): string => stringify([r.cuts.map(bare), r.cuts.length ? r.pegs ?? null : null, r.hollow ?? {}, r.clean ?? null, r.locks ? Object.keys(r.locks).sort() : []]);
export const sameSplit = (a: SplitRecipe, b: SplitRecipe): boolean => a.cuts.length === b.cuts.length && wholeOf(a) === wholeOf(b);

/** "Split 1", or the first number that is free. */
export function freeSplitName(names: readonly string[]): string {
  for (let n = 1; ; n++) if (!names.includes(`Split ${n}`)) return `Split ${n}`;
}
/** Steps that change more than the part they are for: what they made cannot be taken alone. */
const across = (c: CutStep): boolean => 'rejoin' in c || 'enhance' in c || ('repair' in c && !!c.repair.fit);

/** A piece that is the same in both splits and was cut otherwise from there on. `gives`: the parts the other has of it. `takes`: those there are now, which go. */
export interface Swap { node: string; gives: string[]; takes: string[] }
export interface SplitTree { keys: readonly string[]; cuts: readonly CutStep[] }
/**
 * What can be taken alone from the split `theirs`: the seams round such a piece are the same in both, as it was one and the same piece before it
 * was cut further. `same`: whether a piece of this name has the very same shape in both. Nothing where the two differ from the first cut on: then
 * only the whole split can be taken.
 */
export function swapsBetween(mine: SplitTree, theirs: SplitTree, same: (key: string) => boolean): Swap[] {
  if ([...mine.cuts, ...theirs.cuts].some(across)) return [];
  const out: Swap[] = [], leaves = (t: SplitTree, node: string): string[] => t.keys.filter((k) => under(k, node)), steps = (t: SplitTree, node: string): string => stringify(t.cuts.filter((c) => c.part === node).map(bare));
  const next = (t: SplitTree, node: string): string[] => [...new Set(leaves(t, node).filter((k) => k !== node).map((k) => `${node}.${k.slice(node.length + 1).split('.')[0]!}`))];
  const look = (node: string): void => {
    const a = leaves(mine, node), b = leaves(theirs, node);
    if (stringify(steps(mine, node)) === stringify(steps(theirs, node)) && a.length && b.length) {
      if (a.includes(node) && b.includes(node)) return;
      const kids = next(mine, node);
      if (stringify(kids) === stringify(next(theirs, node)) && kids.every(same)) return kids.forEach(look);
    }
    if (a.length && b.length) out.push({ node, gives: b, takes: a });
  };
  const root = [...mine.cuts, ...theirs.cuts].reduce((r, c) => (r === null || c.part.length < r.length ? c.part : r), null as string | null);
  if (root === null || !same(root)) return [];
  look(root);
  // All of it is the whole split.
  return out.filter((s) => s.takes.length < mine.keys.length || s.gives.length < theirs.keys.length);
}
/** What belongs to parts by their names: of `mine` for all but the piece, of `theirs` for the piece. */
export const mixed = <T>(mine: Readonly<Record<string, T>> | undefined, theirs: Readonly<Record<string, T>> | undefined, node: string): Record<string, T> => ({
  ...Object.fromEntries(Object.entries(mine ?? {}).filter(([k]) => !under(k, node))), ...Object.fromEntries(Object.entries(theirs ?? {}).filter(([k]) => under(k, node))),
});
/** The same for what was chosen for joints: of `theirs` where the piece has a part in it, when both parts are there. */
export const mixedJoints = (mine: Readonly<Record<string, JointChoice>> = {}, theirs: Readonly<Record<string, JointChoice>> = {}, node: string, keys: readonly string[]): Record<string, JointChoice> => {
  const inIt = (k: string): boolean => k.split('|').some((q) => under(q, node));
  return { ...Object.fromEntries(Object.entries(mine).filter(([k]) => !inIt(k))), ...Object.fromEntries(Object.entries(theirs).filter(([k]) => inIt(k) && k.split('|').every((q) => keys.includes(q)))) };
};
/** The steps: those of the piece from the other split, all others as they were. The first of them stands alone: what it went with is not there. */
export function mixedCuts(mine: readonly CutStep[], theirs: readonly CutStep[], node: string): CutStep[] {
  const [first, ...more] = theirs.filter((c) => under(c.part, node)), { withLast: _, ...alone } = first ?? ({} as CutStep);
  return [...mine.filter((c) => !under(c.part, node)), ...(first ? [alone as CutStep] : []), ...more];
}

/** What is told of a split, each as soon as it is known. */
export interface SplitFacts { noSupport?: number; thin?: number; plainMm?: number }
export type Fact = 'support' | 'plain' | 'thin';
/** The time to print a split as the Print tab worked it out, for these very parts. */
export const printTimes = new WeakMap<object, { seconds: number; about: boolean }>();
