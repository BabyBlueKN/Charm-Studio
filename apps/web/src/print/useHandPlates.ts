/** Parts of a split model moved to other plates by hand on the Print page (W-83 f): what the pictures need for it, and what is said about it. */
import { useMemo } from 'react';
import type { FigureLook } from '../export/shownPart';
import { PEGS, holdThese, partBy, partTo, putPlates, usePlatesOfHand, type PartsNow, type PlatesByHand } from '../printing/handPlaces';
import type { PrintCost } from '../export/shownPart';
import { toast } from '../state/app';
import type { ByHand } from './PrintTab';
import { spotNow, type PlatesShown } from './plates';
import { clashWords } from './clashWords';

type Look = Extract<FigureLook, { ok: true }>;
/** One of the files the plates are for. `only`: which of the held parts are in it, in the order of the look. */
export interface HandFile { file: 0 | 1; look: Look; only: readonly number[] }

/** The parts of a file by their keys; undefined: of another figure. The loose pegs come after the parts. */
const keysOf = ({ only }: HandFile, held: readonly string[]) => (i: number): string | undefined => (only[i] === undefined ? undefined : only[i] === held.length ? PEGS : held[only[i]]);
/** Where each part is now. Not one in several colours, which gets its place by itself. */
export const partsNow = (files: readonly HandFile[], held: readonly string[]): PartsNow => Object.fromEntries(files.flatMap((f) => f.look.parts.flatMap((p, i) => { const key = keysOf(f, held)(i); return key === undefined || p.filaments.length > 1 ? [] : [[key, { file: f.file, plate: p.plate, at: spotNow(p) }]]; })));
/** What the check of the plates found after parts were moved, by their keys. */
export const clashesNow = (files: readonly HandFile[], held: readonly string[]) => files.flatMap((f) => (f.look.clashes ?? []).map((c) => ({ why: c.why, file: f.file, keys: c.parts.map((i) => keysOf(f, held)(i) ?? '') as [string, string] })));
export type KeyClash = ReturnType<typeof clashesNow>[number];
/** A plate of the page: its file, and which one it is there, from 0. */
export const plateIn = (key: string): { file: 0 | 1; plate: number } => { const [a, b] = key.split(' '); return b === undefined ? { file: 0, plate: Number(a) } : { file: a === '1' ? 1 : 0, plate: Number(b) }; };
/** Each plate with what it takes, where that is known. */
export const withTakes = (shown: PlatesShown, costs: Readonly<Record<number, PrintCost | undefined>>): PlatesShown => ({ ...shown, plates: shown.plates.map((p) => { const { file, plate } = plateIn(p.key), cost = costs[file], each = cost && !('problem' in cost) ? cost.each : undefined, on = shown.plates.filter((q) => plateIn(q.key).file === file).length, t = each?.length === on ? each[plate] : undefined; return t ? { ...p, takes: { ...t, about: true } } : p; }) });
const listed = (names: readonly string[]): string => (names.length > 3 ? `${names.length} parts` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');
/** What was put where by hand, in one line; null: nothing. */
export function movedWords(hand: PlatesByHand | null, nameOf: (key: string) => string, heldPlates: number): string | null {
  const moved = Object.entries(hand?.parts ?? {}).filter(([, p]) => p.by !== 'app').map(([k]) => nameOf(k)), list = [...(moved.length ? [`You moved ${listed(moved)}.`] : []), ...(heldPlates ? [heldPlates === 1 ? 'One plate is held.' : `${heldPlates} plates are held.`] : [])];
  return list.length ? list.join(' ') : null;
}

export interface HandPlates { hand: ByHand; /** Null while the app's plates are shown. */ said: string | null; /** What was found, the worst first. */ found: readonly { key: string; severity: 'error' | 'warning' | 'info'; message: string }[]; /** Nothing may be saved like that. */ wrong: boolean; back: () => void }
/** `files`: null while the plates are laid out again, `ready` false then. */
export function useHandPlates({ subject, files, held, shown, disabled, nameOf, fileName, picked, choose }: { subject: string; files: readonly HandFile[]; held: readonly string[]; shown: PlatesShown | null; /** They are laid out again, or saved. */ disabled: boolean; nameOf: (key: string) => string; /** What a file is called, where there are two. */ fileName: (file: number) => string; /** The part that is chosen, by its id on the plates. */ picked: string | null; choose: (part: string | null) => void }): HandPlates {
  const was = usePlatesOfHand(subject), now = useMemo(() => partsNow(files, held), [files, held]), clashes = useMemo(() => clashesNow(files, held), [files, held]), lost = new Set(clashes.flatMap((c) => (c.why === 'room' ? [c.keys[0]] : [])));
  const plates = shown?.plates ?? [], keyOf = (id: string): string => (Number(id) === held.length ? PEGS : held[Number(id)] ?? id), onPlate = (k: number): string[] => plates[k]?.parts.map((p) => keyOf(p.id)).filter((key) => now[key]) ?? [], put = (next: PlatesByHand): void => putPlates(subject, next);
  const to = (part: string, k: number): void => {
    const key = keyOf(part), from = now[key];
    if (!from) return;
    const at = plates[k] ? plateIn(plates[k].key) : { file: from.file, plate: plates.filter((p) => plateIn(p.key).file === from.file).length };
    if (at.file !== from.file) toast(`${nameOf(key)} is in the file for the ${fileName(from.file)}. It can go to a plate of that file only.`, 'info');
    else if (at.plate !== from.plate) put(partTo(was, now, lost, key, at));
  };
  const heldOn = (k: number): boolean => onPlate(k).some((key) => was?.held.includes(key)), plateOf = (key: string): string => { const p = now[key]; return plates.find((q) => p && plateIn(q.key).file === p.file && plateIn(q.key).plate === p.plate)?.name ?? 'another plate'; };
  const found = clashes.map(({ why, keys }) => ({ key: `${why} ${keys.join()}`, severity: why === 'left' ? 'info' as const : why === 'room' ? 'warning' as const : 'error' as const, message: why === 'left' ? `${nameOf(keys[0])} made room and is on ${plateOf(keys[0])} now.` : clashWords({ parts: [0, 1], why }, (i) => nameOf(keys[i]!)) }));
  return {
    said: movedWords(was, nameOf, plates.filter((_, k) => heldOn(k)).length), wrong: found.some((f) => f.severity === 'error'), found: [...found].sort((a, b) => WORST.indexOf(a.severity) - WORST.indexOf(b.severity)), back: () => putPlates(subject, null),
    hand: {
      pick: picked, picked: (part) => part === picked, choose: (part) => choose(part === picked ? null : part), movable: (part) => !!now[keyOf(part)], disabled, drop: to, to, held: heldOn, help: HELP,
      move: (part, by) => { const key = keyOf(part); if (now[key]) put(partBy(was, now, lost, key, by)); },
      hold: (k, on) => put(holdThese(was, now, lost, onPlate(k), on)),
    },
  };
}
const WORST = ['error', 'warning', 'info'];
const HELP = [
  'Drag a part from one picture to another, or to “New plate”. It stays there. The others on that plate are laid round it, and one without room goes to another plate.',
  'With the keyboard: Tab goes to a part, the arrow keys move it to the plate before or after.',
  'A plate that is held stays as it is: tick “Hold this plate” under “One plate”.',
  'After every move the room for the print head is checked again.',
  'All pictures have the same scale. ≈ is an estimate made here, not by the slicer.',
] as const;
