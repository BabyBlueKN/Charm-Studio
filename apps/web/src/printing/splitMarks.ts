/** The support that was painted on the parts of a split figure, by their keys. Kept as long as the app is open, as the places of the purge pieces are. */
import { create } from 'zustand';
import type { PartMarks } from '../export/partMarks';

export type SplitMarks = Readonly<Record<string, PartMarks>>;
const NONE: SplitMarks = {};
const useMarks = create<{ of: Readonly<Record<string, SplitMarks>> }>(() => ({ of: {} }));
/** The same object as long as nothing changes. */
export const marksOf = (subject: string): SplitMarks => useMarks.getState().of[subject] ?? NONE;
export const useMarksOf = (subject: string): SplitMarks => useMarks((s) => s.of[subject] ?? NONE);
/** Null, or nothing painted: the part is as it was before. */
export function setMarks(subject: string, part: string, marks: PartMarks | null): void {
  const { [part]: was, ...others } = marksOf(subject);
  if (!marks?.marks.size && !was) return;
  useMarks.setState((s) => ({ of: { ...s.of, [subject]: marks?.marks.size ? { ...others, [part]: marks } : others } }));
}
