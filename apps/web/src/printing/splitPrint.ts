/**
 * What was chosen on the Print page for the parts of a split that was kept beside others: their settings, which are printed already, where their purge pieces stand and the plates they were put on. All splits
 * of a model call their parts by the same keys, so each kept one has its own, as it has its own names. For all parts together there is one choice, whichever split is in view.
 * Kept in this browser, like the choices themselves.
 */
import { readChanges, type OwnValues } from '@charm-studio/printopt';
import { onPlates, platesOfHand, platesWithout, putPlates, type PlatesByHand } from './handPlaces';
import { ownOf, setOwn, splitSubject, useOwnPrint } from './ownPrint';
import { leaveOut, leftOutOf, onLeftOut } from './printedAlready';
import { onPieces, piecesOf, putPiece, type PiecePlaces } from './purgePlaces';

export interface PrintChoices { own: Readonly<Record<string, OwnValues>>; done: readonly string[]; pieces: PiecePlaces; plates: PlatesByHand | null }
const KEY = 'charm-studio:split-print:v1', MOST = 100;

/** Of whatever was stored, the splits that can be read, the one that was changed last at the end. */
export function readSplitPrint(raw: unknown): [string, PrintChoices][] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((e: unknown): [string, PrintChoices][] => {
    const [id, v] = Array.isArray(e) ? (e as unknown[]) : [], { own, done } = (v ?? {}) as Record<string, unknown>;
    return typeof id === 'string' && Array.isArray(done) ? [[id, { own: readChanges({ parts: own }).parts, done: done.filter((k): k is string => typeof k === 'string'), pieces: {}, plates: null }]] : [];
  }).slice(-MOST);
}
const stored = (): unknown => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
const kept = new Map(readSplitPrint(stored()));
function write(): void {
  while (kept.size > MOST) kept.delete(kept.keys().next().value!);
  // Where the purge pieces and the parts stand lasts as long as the app is open, as it does without another split.
  try { localStorage.setItem(KEY, JSON.stringify([...kept].map(([id, { own, done }]) => [id, { own, done }]))); } catch { /* kept until the page is closed */ }
}

export const choicesNow = (subject: string): PrintChoices => ({ own: ownOf(subject).parts, done: leftOutOf(subject).done, pieces: piecesOf(subject), plates: platesOfHand(subject) });
/** Those of a kept split; null: kept before they were, so nothing is known. */
export const choicesOf = (split: string): PrintChoices | null => kept.get(split) ?? null;
export function keepChoices(split: string, now: PrintChoices): void { kept.delete(split); kept.set(split, now); write(); }
export function dropChoices(split: string): void { if (kept.delete(split)) write(); }
/** These take the place of what is chosen for the parts in view. */
export function bringChoices(subject: string, { own, done, pieces, plates }: PrintChoices): void {
  setOwn(subject, { ...ownOf(subject), parts: own });
  leaveOut(subject, { done }, splitSubject(null));
  for (const k of new Set([...Object.keys(piecesOf(subject)), ...Object.keys(pieces)])) putPiece(subject, k, pieces[k] ?? null);
  if (plates !== platesOfHand(subject)) putPlates(subject, plates);
}
/** One piece of a split as it is in another one: what `theirs` says goes for the parts that `swapped` names. */
export function mixedChoices(mine: PrintChoices, theirs: PrintChoices, swapped: (key: string) => boolean): PrintChoices {
  const mix = <T>(a: Readonly<Record<string, T>>, b: Readonly<Record<string, T>>): Record<string, T> => Object.fromEntries([...Object.entries(a).filter(([k]) => !swapped(k)), ...Object.entries(b).filter(([k]) => swapped(k))]);
  return { own: mix(mine.own, theirs.own), done: [...mine.done.filter((k) => !swapped(k)), ...theirs.done.filter(swapped)], pieces: mix(mine.pieces, theirs.pieces), plates: platesWithout(mine.plates, swapped) };
}
/** Whenever one of them changes. */
export function onChoices(told: () => void): void { useOwnPrint.subscribe(told); onLeftOut(told); onPieces(told); onPlates(told); }
