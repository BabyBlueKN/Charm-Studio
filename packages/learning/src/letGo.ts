/**
 * Which support lets go (the test with numbered samples): how easily each came off and how smooth it left the part, 1 to 5, as the person found it in a real print. A new
 * way is called better only when it was, on the shapes where the slicer's own support was tried too. Until then nothing is said for it, and it is never chosen by itself.
 */
import type { Decision } from './record';

export const EASY = 'support-easy', SMOOTH = 'support-smooth';
export const letGoLearning = { /** What a way needs on average to be called good. */ good: 4 } as const;
export type LetGoAnswer = { sample: number; shape: string; way: string; easy: number; smooth: number };
type New = Omit<Decision, 'when' | 'app'>;
const isGrade = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;

/** What is kept of the answer to one sample. The same sample answered again takes the place of the first. */
export function letGoEntries({ sample, shape, way, easy, smooth }: LetGoAnswer, on: { printer: string; material: string }): New[] {
  if (!isGrade(easy) || !isGrade(smooth)) return [];
  const one = (about: string, kept: number): New => ({ about, of: `${on.printer}-${on.material}`.slice(0, 24).replace(/-+$/, '') + `-sample-${sample}`, situation: { printer: on.printer, material: on.material, shape, way, sample }, usual: 3, proposed: 3, kept, from: 'print' });
  return [one(EASY, easy), one(SMOOTH, smooth)];
}
/** The answers for this printer and filament. */
export function letGoAnswers(decisions: readonly Decision[], on: { printer: string; material: string }): LetGoAnswer[] {
  const of = new Map<number, Partial<LetGoAnswer>>();
  for (const d of [...decisions].sort((a, b) => a.when - b.when)) {
    const { printer, material, shape, way, sample } = d.situation;
    if ((d.about !== EASY && d.about !== SMOOTH) || d.from !== 'print' || printer !== on.printer || material !== on.material || typeof sample !== 'number' || !isGrade(d.kept)) continue;
    of.set(sample, { ...of.get(sample), sample, shape: String(shape), way: String(way), [d.about === EASY ? 'easy' : 'smooth']: d.kept });
  }
  return [...of.values()].filter((a): a is LetGoAnswer => a.easy !== undefined && a.smooth !== undefined).sort((a, b) => a.sample - b.sample);
}
/** Whether the thin ribs came off better than the slicer's support: easier, not rougher, and good. Null while that was not tried on the same shape. */
export function ribsBetter(answers: readonly LetGoAnswer[], usual = 'tree'): boolean | null {
  const mean = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
  const both = [...new Set(answers.map((a) => a.shape))].map((s) => ({ new: answers.filter((a) => a.shape === s && a.way !== usual), old: answers.filter((a) => a.shape === s && a.way === usual) })).filter((s) => s.new.length && s.old.length);
  if (!both.length) return null;
  const of = (k: 'easy' | 'smooth', w: 'new' | 'old'): number => mean(both.map((s) => mean(s[w].map((a) => a[k]))));
  return of('easy', 'new') >= letGoLearning.good && of('smooth', 'new') >= letGoLearning.good && of('easy', 'new') > of('easy', 'old') && of('smooth', 'new') >= of('smooth', 'old');
}
