/** What the app is busy with, step by step: the words it says anyway ("Cutting…"), each with how long it took. Kept apart from what is drawn. */
import { useEffect, useState } from 'react';
import { create } from 'zustand';

export interface WorkStep { says: string; from: number; /** Missing while it goes on. */ to?: number }
/** Words that end in "…" say that something is being worked on; all others say what to do. */
export const atWork = (says: string | null | undefined): says is string => !!says && says.endsWith('…');
/** The words once it is done, without what it counted. */
export const doneWords = (says: string): string => says.replace(/(, step)?\s*\(?\d+ of \d+\)?/, '').replace(/…$/, '');
/** One step may count: "Checking 3 of 13…" and "Checking 4 of 13…" are one. "Cutting off Hair (3 of 13)…" and "Cutting off Shoe (4 of 13)…" are two. */
const sameStep = (a: string, b: string): boolean => doneWords(a) === doneWords(b);

/** The list with what is said now. Null: it is done, and the next work starts a list of its own. */
export function nextSteps(steps: readonly WorkStep[], says: string | null, now: number): readonly WorkStep[] {
  if (!says) return steps.length ? [] : steps;
  const last = steps.at(-1);
  if (last && sameStep(last.says, says)) return last.says === says ? steps : [...steps.slice(0, -1), { ...last, says }];
  return [...steps.slice(0, -1), ...(last ? [{ ...last, to: now }] : []), { says, from: now }];
}
/** Done steps worth a line: nobody can read one that was over at once. The last `most`. */
export const doneSteps = (steps: readonly WorkStep[], most = 5): readonly WorkStep[] => steps.filter((s) => s.to !== undefined && s.to - s.from >= 1000).slice(-most);
/** "8 s", "2 min 5 s". */
export function passedWords(ms: number): string { const s = Math.max(0, Math.floor(ms / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; }

export function useSteps(says: string | null): { steps: readonly WorkStep[]; now: number } {
  const [steps, setSteps] = useState<readonly WorkStep[]>([]), [now, setNow] = useState(() => Date.now());
  useEffect(() => { const at = Date.now(); setNow(at); setSteps((s) => nextSteps(s, says, at)); }, [says]);
  useEffect(() => { if (!says) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [says]);
  return { steps, now };
}

/** What the Print page is working on, for the status bar: it says the same as the page, never "Ready" beside it. */
export const usePrintWork = create<{ says: string | null }>(() => ({ says: null }));
