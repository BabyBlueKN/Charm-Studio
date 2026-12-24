/**
 * The learner for one number (W-72a). It starts at what the fixed rule gives and moves with every
 * decision; the rule counts as much as a few decisions, so one of them moves it a little and many move
 * it nearly all the way. One odd value counts as no more than an unusual one.
 *
 * It has to earn its place: every decision is first guessed from only those before it, and what was
 * learned is used only while these guesses were nearer to what the person kept than the rule was.
 * The same decisions always give the same result.
 */
import type { Decision, Value } from './record';

export const learnDefaults = {
  /** The rule counts as this many decisions. */
  ruleWeight: 4,
  /** Only the newest decisions count: taste changes. */
  newest: 20,
  /** Nothing is proposed from fewer. */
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
  /** What the person usually chooses; null without any decision. */
  usually: number | null;
  /** Mean distance to what was kept, for decisions that were not seen yet; null with fewer than two. */
  test: { learned: number; rule: number; tried: number } | null;
}

const middle = (v: readonly number[]): number => {
  const s = [...v].sort((a, b) => a - b), h = s.length >> 1;
  return s.length % 2 ? s[h]! : (s[h - 1]! + s[h]!) / 2;
};

/** The mean, with odd values brought in towards the middle one. */
export function steadyMean(values: readonly number[], step: number): number {
  const m = middle(values), spread = Math.max(1.4826 * middle(values.map((v) => Math.abs(v - m))), step) * learnDefaults.odd;
  // Added up in order of size: the same values give the same sum in whatever order they came.
  return [...values].sort((a, b) => a - b).reduce((sum, v) => sum + Math.min(m + spread, Math.max(m - spread, v)), 0) / values.length;
}

/** The rule's value, moved towards what was kept. */
export function estimate(kept: readonly number[], rule: number, step: number): number {
  if (!kept.length) return rule;
  const { ruleWeight } = learnDefaults;
  return (ruleWeight * rule + kept.length * steadyMean(kept, step)) / (ruleWeight + kept.length);
}

export function sameSituation(a: Readonly<Record<string, Value>>, b: Readonly<Record<string, Value>>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => {
    const x = a[k], y = b[k];
    if (typeof x !== 'number' || typeof y !== 'number') return x === y;
    return x === y || (x * y > 0 && Math.max(x / y, y / x) <= learnDefaults.near + 1e-9);
  });
}

type NumberDecision = Decision & { usual: number; kept: number };
const isNumber = (d: Decision): d is NumberDecision => typeof d.kept === 'number' && typeof d.usual === 'number';

/** Those that count for this situation: the ones like it when there are enough, else all. The newest only. */
function counting(before: readonly NumberDecision[], situation: Decision['situation']): readonly NumberDecision[] {
  const alike = before.filter((d) => sameSituation(d.situation, situation));
  return (alike.length >= learnDefaults.alike ? alike : before).slice(-learnDefaults.newest);
}

/** What to start with in this situation, where the fixed rule gives `rule`. `decisions`: oldest first, of any kind. */
export function learn(decisions: readonly Decision[], setting: Setting, situation: Decision['situation'], rule: number): Learned {
  const { about, min, max, step } = setting, all = decisions.filter((d) => d.about === about).filter(isNumber);
  const mine = counting(all, situation), kept = mine.map((d) => d.kept);
  const nothing: Learned = { value: rule, learned: false, from: kept.length, usually: kept.length ? steadyMean(kept, step) : null, test: null };
  if (kept.length < 2) return nothing;
  // Each of them guessed from all that came before it, just as it would have been then.
  let learned = 0, byRule = 0, tried = 0;
  for (const d of mine) {
    const before = all.slice(0, all.indexOf(d));
    if (!before.length) continue;
    tried++;
    learned += Math.abs(estimate(counting(before, d.situation).map((x) => x.kept), d.usual, step) - d.kept);
    byRule += Math.abs(d.usual - d.kept);
  }
  const test = { learned: learned / tried, rule: byRule / tried, tried };
  if (kept.length < learnDefaults.atLeast || !(test.learned < test.rule - 1e-9)) return { ...nothing, test };
  const inSteps = Math.round(estimate(kept, rule, step) / step) * step, value = Number(Math.min(max, Math.max(min, inSteps)).toFixed(6));
  // Half a step is what the setting cannot show.
  return Math.abs(value - rule) < step / 2 || !(min <= max) ? { ...nothing, test } : { ...nothing, value, learned: true, test };
}
