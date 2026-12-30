/**
 * What the numbered samples of the limits showed (packages/mesh/src/rulePiece.ts), as the person found it in a real print. A small sample is kinder than a tall part: one that fell shows that a limit is right or
 * too loose, one that stood does not show that it is too strict. So answers make a limit stricter by themselves and never looser. More walls and slower speeds are called better only when they
 * were so beside the same shape without them.
 */
import type { Decision } from './record';

export const RULE_CAME = 'rule-sample';
export const CAME = ['good', 'rough', 'failed'] as const;
export type Came = (typeof CAME)[number];
export interface RuleAnswer { sample: number; shape: string; size: number; way: string; came: Came }
type On = { printer: string; material: string };
/** A tip that touches with a hair more than one that fell is as bad. */
export const ruleLearning = { tipOver: 1.05 } as const;

export const ruleEntry = ({ sample, shape, size, way, came }: RuleAnswer, on: On): Omit<Decision, 'when' | 'app'> => ({ about: RULE_CAME, of: `${`${on.printer}-${on.material}`.slice(0, 26).replace(/-+$/, '')}-rule-${sample}`, situation: { printer: on.printer, material: on.material, shape, size, way, sample }, usual: 'good', proposed: 'good', kept: came, from: 'print' });
/** The answers for this printer and filament, one for each sample. */
export function ruleAnswers(decisions: readonly Decision[], on: On): RuleAnswer[] {
  const of = new Map<number, RuleAnswer>();
  for (const d of [...decisions].sort((a, b) => a.when - b.when)) {
    const { printer, material, shape, size, way, sample } = d.situation;
    if (d.about !== RULE_CAME || d.from !== 'print' || printer !== on.printer || material !== on.material || typeof sample !== 'number' || typeof size !== 'number' || !CAME.includes(d.kept as Came)) continue;
    of.set(sample, { sample, shape: String(shape), size, way: String(way), came: d.kept as Came });
  }
  return [...of.values()].sort((a, b) => a.sample - b.sample);
}
/** Under so many mm² on the plate a part on a tip is said to fail: `usual`, or more where a larger one fell here. */
export const tipLimit = (answers: readonly RuleAnswer[], usual: number): number => Math.max(usual, ...answers.filter((a) => a.shape === 'tip' && a.way === 'plain' && a.came === 'failed').map((a) => a.size * ruleLearning.tipOver));
/** Whether more walls and slower speeds came out better beside the same shape without: better in one, and in none worse. Null while no pair is rated. */
export function careBetter(answers: readonly RuleAnswer[]): boolean | null {
  const rank = (a: RuleAnswer): number => CAME.indexOf(a.came), pairs = answers.filter((a) => a.way === 'care').flatMap((care) => { const plain = answers.find((a) => a.shape === care.shape && a.size === care.size && a.way === 'plain'); return plain ? [rank(plain) - rank(care)] : []; });
  return pairs.length ? pairs.every((d) => d >= 0) && pairs.some((d) => d > 0) : null;
}
