/**
 * Where to cut a figure (W-72e): which two parts belong in one piece and which come apart, such as both arms, or a head and its hair. A fact is one pair of
 * neighbours on one figure: what the plan of the app did (`usual`) and what was chosen (`kept`), 'one-piece' or 'apart'.
 *
 * It is a vote over figures, each counted once. Tried on kept-back cases: each figure is guessed from the others only. A habit is used when it guesses
 * more figures right than the plan of the app did, and never by a tie.
 */
import type { Decision, Value } from './record';
import { weightOfSource } from './evidence';
import { byCase, hasCase } from './ratio';

export const PARTS = 'parts-together';
export type Together = 'one-piece' | 'apart';
export const partsLearning = { /** Figures that have to agree, and which share of all has to. */ atLeast: 3, share: 0.75 } as const;

/** The name of a pair, whichever is said first. */
export const pairOf = (a: string, b: string): { a: string; b: string } => (a <= b ? { a, b } : { a: b, b: a });
export interface Habit {
  a: string;
  b: string;
  /** What was chosen most; null without a clear choice. */
  choice: Together | null;
  /** It guesses figures it has not seen better than the plan does, so it is used. */
  learned: boolean;
  /** Figures with such a pair, and how many of them had `choice`. */
  figures: number;
  agree: number;
  /** Figures that were not seen: guessed right by the habit, and by the plan of the app. */
  test: { learned: number; rule: number } | null;
}
const isChoice = (v: Value): v is Together => v === 'one-piece' || v === 'apart';

/** The newest choice of each figure. */
const lastOf = (c: readonly Decision[]): Decision => [...c].sort((a, b) => a.when - b.when || (a.of < b.of ? -1 : 1)).at(-1)!;
function vote(all: readonly Decision[]): Together | null {
  const w = (t: Together): number => all.filter((d) => d.kept === t).reduce((n, d) => n + weightOfSource(d), 0), one = w('one-piece'), apart = w('apart');
  return one === apart ? null : one > apart ? 'one-piece' : 'apart';
}

export function habitOf(decisions: readonly Decision[], first: string, second: string): Habit {
  const { a, b } = pairOf(first, second), mine = byCase(decisions.filter((d) => d.about === PARTS && hasCase(d) && d.situation.a === a && d.situation.b === b && isChoice(d.kept) && isChoice(d.usual))).map(lastOf);
  const choice = vote(mine), agree = mine.filter((d) => d.kept === choice).length, none: Habit = { a, b, choice, learned: false, figures: mine.length, agree, test: null };
  if (mine.length < 2) return none;
  const test = { learned: mine.filter((d) => vote(mine.filter((o) => o !== d)) === d.kept).length, rule: mine.filter((d) => d.usual === d.kept).length };
  return { ...none, test, learned: choice !== null && agree >= partsLearning.atLeast && agree >= partsLearning.share * mine.length && test.learned > test.rule };
}
/** All pairs there are facts about, the ones that are used first, then by how many figures they come from. */
export function habits(decisions: readonly Decision[]): Habit[] {
  const pairs = new Map(decisions.filter((d) => d.about === PARTS && typeof d.situation.a === 'string' && typeof d.situation.b === 'string').map((d) => [`${d.situation.a}|${d.situation.b}`, d.situation]));
  return [...pairs.values()].map((s) => habitOf(decisions, String(s.a), String(s.b))).sort((x, y) => Number(y.learned) - Number(x.learned) || y.figures - x.figures || (`${x.a}|${x.b}` < `${y.a}|${y.b}` ? -1 : 1));
}
