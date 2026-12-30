/**
 * The parts of a split model that somebody put on another plate on the Print page, and the plates that are held (W-83 f). With them it is kept where all the other parts were at that
 * moment: those stay there too, but make room (`platesByHand` in packages/bambu3mf). Kept in this browser; without any of it the app lays the plates by itself.
 */
import { create } from 'zustand';
import type { Stay } from '@charm-studio/bambu3mf';
import { placesKept } from './placesKept';

type At = NonNullable<Stay['at']>;
/** `file`: 1 is the second one, for the small parts and a finer nozzle; plates are counted in their file. `by`: the app put it there; somebody put it on that plate, or at that very spot. */
export interface PutPart { file: 0 | 1; plate: number; at?: At; by: 'app' | 'plate' | 'spot' }
export interface PlatesByHand { parts: Readonly<Record<string, PutPart>>; /** The parts on plates that are held. */ held: readonly string[] }
/** Where each part is now, by its key. */
export type PartsNow = Readonly<Record<string, Required<Omit<PutPart, 'by'>>>>;
/** The loose pegs have no key of their own among the parts. */
export const PEGS = 'loose pegs';

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function readPart(v: unknown): PutPart | null {
  if (!isObject(v)) return null;
  const { file, plate, at, by } = v, spot = isObject(at) ? { x: at.x, y: at.y, spin: at.spin } : undefined;
  if ((file !== 0 && file !== 1) || !Number.isInteger(plate) || (plate as number) < 0 || (by !== 'app' && by !== 'plate' && by !== 'spot') || (at !== undefined && !(spot && Object.values(spot).every(Number.isFinite)))) return null;
  return { file, plate: plate as number, ...(spot && { at: spot as At }), by };
}
/** Of whatever was stored, what can be read; null: nothing. */
export function readPlates(raw: unknown): PlatesByHand | null {
  if (!isObject(raw) || !isObject(raw.parts)) return null;
  const parts = Object.fromEntries(Object.entries(raw.parts).flatMap(([k, v]) => { const p = readPart(v); return p ? [[k, p]] : []; }));
  return Object.keys(parts).length ? { parts, held: Array.isArray(raw.held) ? raw.held.filter((k): k is string => typeof k === 'string' && k in parts) : [] } : null;
}
const store = placesKept('charm-studio:hand-plates:v1', readPlates), useHand = create<{ of: Readonly<Record<string, PlatesByHand | null>> }>(() => ({ of: store.read() }));
useHand.subscribe(({ of }, was) => store.write(of, was.of));
/** The same object as long as nothing changes; null: the app's plates. */
export const platesOfHand = (subject: string): PlatesByHand | null => useHand.getState().of[subject] ?? null;
export const usePlatesOfHand = (subject: string): PlatesByHand | null => useHand((s) => s.of[subject] ?? null);
/** Nothing was put anywhere and nothing is held: then the app lays them again. */
export const putPlates = (subject: string, next: PlatesByHand | null): void => useHand.setState((s) => ({ of: { ...s.of, [subject]: next && (next.held.length || Object.values(next.parts).some((p) => p.by !== 'app')) ? next : null } }));

/** All of them where they are now. One that is held or was moved, and is left out for now, keeps its place until it is back. `lost`: had no room on the plate they were put on, so the app put them where they are. */
function kept(was: PlatesByHand | null, now: PartsNow, lost: ReadonlySet<string>): Record<string, PutPart> {
  const away = Object.entries(was?.parts ?? {}).filter(([k, p]) => !now[k] && (p.by !== 'app' || was!.held.includes(k)));
  return { ...Object.fromEntries(away), ...Object.fromEntries(Object.entries(now).map(([k, p]) => [k, { ...p, by: (!lost.has(k) && was?.parts[k]?.by) || 'app' }])) };
}
/** A part goes to a plate, one more than there are for a new one: there it finds its place by itself. */
export const partTo = (was: PlatesByHand | null, now: PartsNow, lost: ReadonlySet<string>, key: string, to: { file: 0 | 1; plate: number }): PlatesByHand => ({ parts: { ...kept(was, now, lost), [key]: { ...to, by: 'plate' } }, held: (was?.held ?? []).filter((k) => k !== key) });
/** A part is moved on its plate, mm. */
export const partBy = (was: PlatesByHand | null, now: PartsNow, lost: ReadonlySet<string>, key: string, [x, y]: readonly [number, number]): PlatesByHand => { const p = now[key]!; return { parts: { ...kept(was, now, lost), [key]: { ...p, at: { ...p.at, x: p.at.x + x, y: p.at.y + y }, by: 'spot' } }, held: was?.held ?? [] }; };
/** These, all on one plate, stay as they are, or no longer. */
export const holdThese = (was: PlatesByHand | null, now: PartsNow, lost: ReadonlySet<string>, keys: readonly string[], on: boolean): PlatesByHand => ({ parts: kept(was, now, lost), held: [...(was?.held ?? []).filter((k) => !keys.includes(k)), ...(on ? keys : [])] });

/** What stays in one of the files, as the file is asked for it. */
export function staysIn(hand: PlatesByHand | null, file: 0 | 1): Readonly<Record<string, Stay>> | undefined {
  const list = Object.entries(hand?.parts ?? {}).flatMap(([k, { file: f, by, plate, at }]): [string, Stay][] => (f !== file ? [] : [[k, hand!.held.includes(k) && at ? { plate, at, full: true } : { plate, ...(at && { at }), ...(by !== 'spot' && { by }) }]]));
  return list.length ? Object.fromEntries(list) : undefined;
}
/** Without these parts. The pegs are made for all joints together, so they are other ones then too. */
export function platesWithout(was: PlatesByHand | null, gone: (key: string) => boolean): PlatesByHand | null {
  if (!was || !Object.keys(was.parts).some(gone)) return was;
  const stays = (k: string): boolean => !gone(k) && k !== PEGS;
  return { parts: Object.fromEntries(Object.entries(was.parts).filter(([k]) => stays(k))), held: was.held.filter(stays) };
}
/** Another cut makes other parts under the same keys. */
export function forgetPlaces(subject: string, gone: (key: string) => boolean): void {
  const was = platesOfHand(subject), next = platesWithout(was, gone);
  if (next !== was) putPlates(subject, next);
}
export const onPlates = (told: () => void): (() => void) => useHand.subscribe(told);
