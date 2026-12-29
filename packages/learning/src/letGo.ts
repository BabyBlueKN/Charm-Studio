/**
 * Which support lets go (the test with numbered samples): how easily each came off, how smooth it left the part and how weak the support was, 1 to 5, and whether the sample stayed put, as the person found it in a real print. A new
 * way is called better only when it was, on the shapes where the slicer's own support was tried too. Until then nothing is said for it, and it is never chosen by itself.
 */
import type { Decision } from './record';

export const EASY = 'support-easy', SMOOTH = 'support-smooth', WEAK = 'support-weak', STAYED = 'support-stayed';
export const letGoLearning = { /** What a way needs on average to be called good. */ good: 4 } as const;
export type LetGoAnswer = { sample: number; shape: string; way: string; easy: number; smooth: number; /** How easily it crumples: 1 is as hard as the part, 5 folds between two fingers. */ weak: number; /** The sample came loose or moved while it was printed. */ moved: boolean };
type New = Omit<Decision, 'when' | 'app'>;
const isGrade = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;

/** What is kept of the answer to one sample. The same sample answered again takes the place of the first. */
export function letGoEntries({ sample, shape, way, easy, smooth, weak, moved }: LetGoAnswer, on: { printer: string; material: string }): New[] {
  if (![easy, smooth, weak].every(isGrade)) return [];
  const one = (about: string, kept: number): New => ({ about, of: `${on.printer}-${on.material}`.slice(0, 24).replace(/-+$/, '') + `-sample-${sample}`, situation: { printer: on.printer, material: on.material, shape, way, sample }, usual: 3, proposed: 3, kept, from: 'print' });
  return [one(EASY, easy), one(SMOOTH, smooth), one(WEAK, weak), one(STAYED, moved ? 1 : 5)];
}
/** The answers for this printer and filament. */
export function letGoAnswers(decisions: readonly Decision[], on: { printer: string; material: string }): LetGoAnswer[] {
  const of = new Map<number, Partial<LetGoAnswer>>(), KINDS: Record<string, 'easy' | 'smooth' | 'weak' | 'moved'> = { [EASY]: 'easy', [SMOOTH]: 'smooth', [WEAK]: 'weak', [STAYED]: 'moved' };
  for (const d of [...decisions].sort((a, b) => a.when - b.when)) {
    const { printer, material, shape, way, sample } = d.situation;
    const kind = KINDS[d.about];
    if (!kind || d.from !== 'print' || printer !== on.printer || material !== on.material || typeof sample !== 'number' || !isGrade(d.kept)) continue;
    of.set(sample, { ...of.get(sample), sample, shape: String(shape), way: String(way), [kind]: kind === 'moved' ? d.kept < 3 : d.kept });
  }
  return [...of.values()].filter((a): a is LetGoAnswer => a.easy !== undefined && a.smooth !== undefined && a.weak !== undefined && a.moved !== undefined).sort((a, b) => a.sample - b.sample);
}
/** The ways that are our thin ribs; what else is tried says nothing about them. */
export const RIB_WAYS: readonly string[] = ['gap', 'points'];
/** The way that came off best on each shape, once at least two were rated there: easy and smooth together, and nothing moved. */
export function bestWays(answers: readonly LetGoAnswer[]): LetGoAnswer[] {
  return [...new Set(answers.map((a) => a.shape))].flatMap((s) => { const l = answers.filter((a) => a.shape === s), good = l.filter((a) => !a.moved).sort((a, b) => b.easy + b.smooth - (a.easy + a.smooth)); return l.length > 1 && good[0] ? good.filter((a) => a.easy + a.smooth === good[0]!.easy + good[0]!.smooth) : []; });
}
/** Whether the thin ribs came off better than the slicer's support: easier, not rougher, good, and nothing it held moved. Null while that was not tried on the same shape. */
export function ribsBetter(all: readonly LetGoAnswer[], usual = 'tree'): boolean | null {
  const answers = all.filter((a) => a.way === usual || RIB_WAYS.includes(a.way));
  const mean = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
  const both = [...new Set(answers.map((a) => a.shape))].map((s) => ({ new: answers.filter((a) => a.shape === s && a.way !== usual), old: answers.filter((a) => a.shape === s && a.way === usual) })).filter((s) => s.new.length && s.old.length);
  // A sample that came loose says no, also one that was tried only this way.
  if (answers.some((a) => a.way !== usual && a.moved)) return false;
  if (!both.length) return null;
  const of = (k: 'easy' | 'smooth', w: 'new' | 'old'): number => mean(both.map((s) => mean(s[w].map((a) => a[k]))));
  return of('easy', 'new') >= letGoLearning.good && of('smooth', 'new') >= letGoLearning.good && of('easy', 'new') > of('easy', 'old') && of('smooth', 'new') >= of('smooth', 'old');
}
