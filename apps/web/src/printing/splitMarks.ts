/**
 * The support that was painted on the parts of a split figure, by their keys. This browser keeps it for each split model beside the other choices of the Print page (`ownPrint.ts`), but
 * apart from them: a painted figure can have a hundred thousand marks, and storage that is full of those must not take the other choices with it.
 */
import { create } from 'zustand';
import { splitPaintDefaults } from '@charm-studio/defaults';
import { paintStates } from '@charm-studio/io';
import type { PartMarks } from '../export/partMarks';

export type SplitMarks = Readonly<Record<string, PartMarks>>;
type All = Readonly<Record<string, SplitMarks>>;
const KEY = 'charm-studio:print-paints:v1', NONE: SplitMarks = {};

/** The triangles of each painting, in runs: how far from the end of the last run, and how many, both to the base of 36. */
function written(marks: PartMarks['marks']): Record<string, string> {
  const by = new Map<string, number[]>(), out: Record<string, string> = {};
  for (const [t, m] of marks) { const l = by.get(m); if (l) l.push(t); else by.set(m, [t]); }
  for (const [m, list] of by) {
    const runs: string[] = [];
    let end = 0;
    list.sort((a, b) => a - b);
    for (let i = 0; i < list.length;) { let n = 1; while (list[i + n] === list[i]! + n) n++; runs.push(`${(list[i]! - end).toString(36)}${n > 1 ? `.${n.toString(36)}` : ''}`); end = list[i]! + n; i += n; }
    out[m] = runs.join(' ');
  }
  return out;
}
function readMarks(raw: unknown): PartMarks | null {
  const { of, marks } = (raw ?? {}) as Record<string, unknown>, id = (Array.isArray(of) ? of : []) as unknown[], out = new Map<number, string>();
  if (id.length !== 3 || !id.every((v) => Number.isSafeInteger(v) && (v as number) >= 0) || !marks || typeof marks !== 'object') return null;
  const [triangles, form, lies] = id as [number, number, number];
  for (const [m, runs] of Object.entries(marks)) {
    if (typeof runs !== 'string' || !paintStates(m, 2)) return null;
    let at = 0;
    for (const run of runs.split(' ')) {
      const [, gap, many] = /^([0-9a-z]{1,8})(?:\.([0-9a-z]{1,8}))?$/.exec(run) ?? [];
      if (gap === undefined) return null;
      at += parseInt(gap, 36);
      const end = at + (many === undefined ? 1 : parseInt(many, 36));
      if (end > triangles) return null;
      for (; at < end; at++) out.set(at, m);
    }
  }
  return out.size ? { marks: out, of: { triangles, form, lies } } : null;
}
/** As text, the one changed last at the end. The oldest go when there is no room for all. */
export function writeAll(all: All): string {
  const list = Object.entries(all).map(([subject, parts]) => JSON.stringify([subject, Object.entries(parts).map(([key, { of, marks }]) => [key, { of: [of.triangles, of.form, of.lies], marks: written(marks) }])]));
  let from = list.length, room: number = splitPaintDefaults.keepChars;
  while (from > 0 && (room -= list[from - 1]!.length + 1) >= 0) from--;
  return `[${list.slice(from).join(',')}]`;
}
/** What is not as it was written is left out; nothing there is nothing painted. */
export function readAll(text: string | null): All {
  let raw: unknown;
  try { raw = JSON.parse(text ?? '[]'); } catch { return {}; }
  return Object.fromEntries((Array.isArray(raw) ? raw : []).flatMap((e: unknown): [string, SplitMarks][] => {
    if (!Array.isArray(e) || typeof e[0] !== 'string' || !Array.isArray(e[1])) return [];
    const parts = (e[1] as unknown[]).flatMap((p): [string, PartMarks][] => { const m = Array.isArray(p) && typeof p[0] === 'string' ? readMarks(p[1]) : null; return m ? [[(p as [string])[0], m]] : []; });
    return parts.length ? [[e[0], Object.fromEntries(parts)]] : [];
  }));
}
const stored = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };

const useMarks = create<{ of: All }>(() => ({ of: readAll(stored()) }));
/** The same object as long as nothing changes. */
export const marksOf = (subject: string): SplitMarks => useMarks.getState().of[subject] ?? NONE;
export const useMarksOf = (subject: string): SplitMarks => useMarks((s) => s.of[subject] ?? NONE);
function setAll(subject: string, parts: SplitMarks): void {
  const { [subject]: was, ...others } = useMarks.getState().of, some = Object.keys(parts).length > 0;
  if (!some && !was) return;
  const of = some ? { ...others, [subject]: parts } : others;
  useMarks.setState({ of });
  // Without storage, or with no room in it, they are kept until the page is closed.
  try { localStorage.setItem(KEY, writeAll(of)); } catch { /* see above */ }
}
/** Null, or nothing painted: the part is as it was before. */
export function setMarks(subject: string, part: string, marks: PartMarks | null): void {
  const { [part]: _, ...others } = marksOf(subject);
  setAll(subject, marks?.marks.size ? { ...others, [part]: marks } : others);
}
/** A model that got a name, or goes on as a copy, takes them along. `move`: the one before has none any more. */
export function carryMarks(from: string, to: string, move: boolean): void {
  if (Object.keys(marksOf(from)).length) setAll(to, marksOf(from));
  if (move) setAll(from, NONE);
}
export const dropMarks = (subject: string): void => setAll(subject, NONE);
