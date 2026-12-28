/**
 * The learner for one number (W-72a). It starts at what the fixed rule gives and moves with every
 * decision; the rule counts as much as a few decisions, so one of them moves it a little and many move
 * it nearly all the way. One odd value counts as no more than an unusual one.
 *
 * What the app proposed and the person simply left alone says less than what the person set: it counts a
 * quarter, and never pushes a set value out. Else the app would confirm itself. As a start value lies
 * between the rule and what was set, leaving it alone draws the estimate nowhere but to that value.
 *
 * It has to earn its place: every decision is first guessed from only those before it, and what was
 * learned is used only while these guesses were nearer to what the person kept than the rule was.
 * The same decisions always give the same result.
 */
import { canBeSet, type Decision, type Value } from './record';

export const learnDefaults = {
  /** The rule counts as this many decisions. */
  ruleWeight: 4,
  /** A proposal that was left alone counts as this much of a decision. */
  leftAlone: 0.25,
  /** Only the newest decisions count, of the set ones and of those left alone: taste changes. */
  newest: 20,
  /** Nothing is proposed from less than this many decisions, each counted for what it says. */
  atLeast: 3,
  /** From this many in the same situation on, only those count. */
  alike: 4,
  /** Numbers of a situation this near to each other are the same situation (as a factor). */
  near: 1.25,
  /** Values further than this many spreads from the middle one are brought in to there. */
  odd: 2,
} as const;

export interface Setting {
  about: string;
  /** Limits of the setting itself, and the steps it moves in. */
  min: number;
  max: number;
  step: number;
}

export interface Learned {
  /** The start value to use: in steps, inside the limits. The rule's own value when nothing better is known. */
  value: number;
  /** Whether that is a learned value and another one than the rule's. */
  learned: boolean;
  /** How many decisions it comes from. */
  from: number;
  /** They say enough to go by. */
  enough: boolean;
  /** What the person sets it to, or leaves it at when nothing was ever set; null without any decision. */
  usually: number | null;
  /** Mean distance to what was kept, for decisions that were not seen yet; null with fewer than two. */
  test: { learned: number; rule: number; tried: number } | null;
}

const middle = (v: readonly number[]): number => {
  const s = [...v].sort((a, b) => a - b), h = s.length >> 1;
  return s.length % 2 ? s[h]! : (s[h - 1]! + s[h]!) / 2;
};

/** Added up in order of size: the same values give the same sum in whatever order they came. */
const total = (values: readonly number[]): number => [...values].sort((a, b) => a - b).reduce((sum, v) => sum + v, 0);

/** The mean, with odd values brought in towards the middle one. */
export function steadyMean(values: readonly number[], step: number): number {
  const m = middle(values), spread = Math.max(1.4826 * middle(values.map((v) => Math.abs(v - m))), step) * learnDefaults.odd;
  return total(values.map((v) => Math.min(m + spread, Math.max(m - spread, v)))) / values.length;
}

/** The rule's value, moved towards what was set, and a little towards what was left alone. */
export function estimate(set: readonly number[], rule: number, step: number, leftAlone: readonly number[] = []): number {
  const { ruleWeight, leftAlone: w } = learnDefaults;
  return (ruleWeight * rule + set.length * (set.length ? steadyMean(set, step) : 0) + w * total(leftAlone)) / (ruleWeight + set.length + w * leftAlone.length);
}

export function sameSituation(a: Readonly<Record<string, Value>>, b: Readonly<Record<string, Value>>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => {
    const x = a[k], y = b[k];
    if (typeof x !== 'number' || typeof y !== 'number') return x === y;
    return x === y || (x * y > 0 && Math.max(x / y, y / x) <= learnDefaults.near + 1e-9);
  });
}

type NumberDecision = Decision & { usual: number; proposed: number; kept: number };
const isNumber = (d: Decision): d is NumberDecision => typeof d.kept === 'number' && typeof d.usual === 'number';

/** Left as the app proposed it. Half a step is what the setting cannot show. */
const isLeftAlone = (d: NumberDecision, step: number) => Math.abs(d.kept - d.proposed) < 0.55 * step;
const weight = (d: NumberDecision, step: number) => (isLeftAlone(d, step) ? learnDefaults.leftAlone : 1);
const weightOf = (all: readonly NumberDecision[], step: number) => all.reduce((sum, d) => sum + weight(d, step), 0);

/** Those that count for this situation: the ones like it when there are enough, else all. The newest only. */
function counting(before: readonly NumberDecision[], situation: Decision['situation'], step: number): readonly NumberDecision[] {
  const alike = before.filter((d) => sameSituation(d.situation, situation)), of = weightOf(alike, step) >= learnDefaults.alike ? alike : before;
  const newest = new Set([true, false].flatMap((left) => of.filter((d) => isLeftAlone(d, step) === left).slice(-learnDefaults.newest)));
  return of.filter((d) => newest.has(d));
}
function guess(from: readonly NumberDecision[], rule: number, step: number): number {
  const kept = (left: boolean) => from.filter((d) => isLeftAlone(d, step) === left).map((d) => d.kept);
  return estimate(kept(false), rule, step, kept(true));
}

/** What to start with in this situation, where the fixed rule gives `rule`. `decisions`: oldest first, of any kind. */
export function learn(decisions: readonly Decision[], setting: Setting, situation: Decision['situation'], rule: number): Learned {
  const { about, min, max, step } = setting, all = decisions.filter((d) => d.about === about && canBeSet(about, d.kept)).filter(isNumber);
  const mine = counting(all, situation, step), enough = weightOf(mine, step) >= learnDefaults.atLeast;
  const set = mine.filter((d) => !isLeftAlone(d, step));
  const nothing: Learned = { value: rule, learned: false, from: mine.length, enough, usually: mine.length ? steadyMean((set.length ? set : mine).map((d) => d.kept), step) : null, test: null };
  if (mine.length < 2) return nothing;
  // Each of them guessed from all that came before it, just as it would have been then.
  let learned = 0, byRule = 0, tried = 0, sum = 0;
  for (const d of mine) {
    const before = all.slice(0, all.indexOf(d));
    if (!before.length) continue;
    const w = weight(d, step);
    tried++;
    sum += w;
    learned += w * Math.abs(guess(counting(before, d.situation, step), d.usual, step) - d.kept);
    byRule += w * Math.abs(d.usual - d.kept);
  }
  const test = { learned: learned / sum, rule: byRule / sum, tried };
  if (!enough || !(test.learned < test.rule - 1e-9)) return { ...nothing, test };
  const inSteps = Math.round(guess(mine, rule, step) / step) * step, value = Number(Math.min(max, Math.max(min, inSteps)).toFixed(6));
  // Half a step is what the setting cannot show.
  return Math.abs(value - rule) < step / 2 || !(min <= max) ? { ...nothing, test } : { ...nothing, value, learned: true, test };
}
