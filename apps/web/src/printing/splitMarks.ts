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
  const { of, marks } = (raw ?? {}) as Record<string, unknown>, [triangles, form, ...rest] = (Array.isArray(of) ? of : []) as number[], out = new Map<number, string>();
  // Three corners, their places, and twelve sums.
  if (rest.length !== 24 || ![triangles, form, ...rest.slice(0, 3)].every((v) => Number.isSafeInteger(v) && v! >= 0) || !rest.every(Number.isFinite) || !marks || typeof marks !== 'object') return null;
  for (const [m, runs] of Object.entries(marks)) {
    if (typeof runs !== 'string' || !paintStates(m, 2)) return null;
    let at = 0;
    for (const run of runs.split(' ')) {
      const [, gap, many] = /^([0-9a-z]{1,8})(?:\.([0-9a-z]{1,8}))?$/.exec(run) ?? [];
      if (gap === undefined) return null;
      at += parseInt(gap, 36);
      const end = at + (many === undefined ? 1 : parseInt(many, 36));
      if (end > triangles!) return null;
      for (; at < end; at++) out.set(at, m);
    }
  }
  return out.size ? { marks: out, of: { triangles: triangles!, form: form!, corners: rest.slice(0, 3), places: rest.slice(3, 12), sums: rest.slice(12) } } : null;
}
/** As text, the one changed last at the end. When there is no room for all, the oldest go; one that is too large by itself is left out alone. `kept`: those that are in it. */
export function writeAll(all: All): { text: string; kept: ReadonlySet<string> } {
  const most: number = splitPaintDefaults.keepChars, list = Object.entries(all).map(([subject, parts]) => ({ subject, text: JSON.stringify([subject, Object.entries(parts).map(([key, { of, marks }]) => [key, { of: [of.triangles, of.form, ...of.corners, ...[...of.places, ...of.sums].map((v) => Number(v.toPrecision(9)))], marks: written(marks) }])]) })).filter(({ text }) => text.length < most);
  let from = list.length, room = most;
  while (from > 0 && (room -= list[from - 1]!.text.length + 1) >= 0) from--;
  return { text: `[${list.slice(from).map(({ text }) => text).join(',')}]`, kept: new Set(list.slice(from).map(({ subject }) => subject)) };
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

/** Which models this window knows to be kept as they are here: what is not there any more was cleared by another window. */
let kept: ReadonlySet<string> = new Set(Object.keys(readAll(stored())));
const useMarks = create<{ of: All }>(() => ({ of: readAll(stored()) }));
/** The same object as long as nothing changes. */
export const marksOf = (subject: string): SplitMarks => useMarks.getState().of[subject] ?? NONE;
export const useMarksOf = (subject: string): SplitMarks => useMarks((s) => s.of[subject] ?? NONE);
/**
 * Changes the painting of some parts of one model; null: that part has none. False: it is not kept by this browser, only until the page is closed. Another window may have painted since,
 * another model or another part of this one, so what is kept is read again first, and only what is changed here goes over it.
 */
function change(subject: string, parts: Readonly<Record<string, PartMarks | null>>): boolean {
  const { [subject]: here = NONE, ...others } = useMarks.getState().of, saved = readAll(stored()), { [subject]: there, ...theirs } = saved;
  const own = Object.fromEntries(Object.entries({ ...(kept.has(subject) ? NONE : here), ...there, ...parts }).filter((e): e is [string, PartMarks] => !!e[1]?.marks.size)), some = Object.keys(own).length > 0;
  if (!some && here === NONE && !there) return true;
  useMarks.setState({ of: { ...others, ...theirs, ...(some && { [subject]: own }) } });
  try {
    const { text, kept: now } = writeAll({ ...theirs, ...(some && { [subject]: own }) });
    localStorage.setItem(KEY, text);
    kept = now;
    return !some || now.has(subject);
  } catch {
    kept = new Set([...kept].filter((k) => k !== subject));
    return false; // no storage in this browser, or no room in it
  }
}
/** Null, or nothing painted: the part is as it was before. False: this browser does not keep it, as in `change`. */
export const setMarks = (subject: string, part: string, marks: PartMarks | null): boolean => change(subject, { [part]: marks });
/** A model that got a name, or goes on as a copy, takes them along. `move`: the one before has none any more. */
export function carryMarks(from: string, to: string, move: boolean): void {
  if (Object.keys(marksOf(from)).length) change(to, marksOf(from));
  if (move) dropMarks(from);
}
export function dropMarks(subject: string): void {
  const parts = { ...marksOf(subject), ...readAll(stored())[subject] };
  change(subject, Object.fromEntries(Object.keys(parts).map((k) => [k, null])));
}
