/**
 * What is chosen for the colours of the parts after a cut (owner, 2026-12-27): whether they are made clean, and the parts that are to be of
 * one colour. It is no step of the split: the parts stay as they are, only what they show changes, in the view, the filaments and the files.
 */
import { splitterDefaults } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/mesh';
import { looksFor, type LockedLook, type Locks } from './lockParts';
import { inOneColour } from './partColour';

/** A place on the model that is to take the colour round it, chosen by hand. It is kept by where it lies, so it holds for whatever part has it after "Cut again". */
export interface CleanedPlace { at: Vec3; hex: string; mm2: number }

/** `one`: names of parts; one that is cut again gives it on to its pieces. */
export interface TidyColours { on: boolean; one: string[]; places?: CleanedPlace[] }
/** The same for the worker, with all parts of the split: what lies beside a cut is seen on the parts on both sides of it. */
export interface ColourAsk extends TidyColours { keys: string[]; /** Parts that were deleted: they lay beside a cut too, so the others look as they did before. */ gone?: string[]; /** Parts that are locked, and what they show whatever is chosen. */ locked?: Record<string, LockedLook> }

/** Null when nothing is to be changed: off and no part chosen, or not cut. A locked part shows what it showed, also when that is how it was cut. */
export function colourAsk(tidy: TidyColours, keys: readonly string[], gone: readonly string[] = [], locks: Locks = {}): ColourAsk | null {
  const locked = looksFor(locks, keys), one = keys.filter((k) => !locked?.[k] && inOneColour(tidy, k)), kept = !!locked && Object.values(locked).some((l) => l.one !== undefined || l.runs);
  if (keys.length + gone.length < 2 || !(tidy.on || one.length || kept)) return null;
  return { on: tidy.on, one, keys: [...keys], ...(gone.length && { gone: [...gone] }), ...(tidy.on && tidy.places?.length && { places: tidy.places }), ...(locked && { locked }) };
}

/** As kept with a model: missing for one that was cut before there was this, so that it opens as it was. */
export function readTidy(raw: unknown): TidyColours | undefined {
  const t = raw as Partial<TidyColours> | null | undefined;
  return t && typeof t === 'object' && typeof t.on === 'boolean' && Array.isArray(t.one) && t.one.length <= 10000 && t.one.every((k) => typeof k === 'string' && k.length < 1000) ? { on: t.on, one: [...t.one], ...(readPlaces(t.places) && { places: readPlaces(t.places)! }) } : undefined;
}
/** Damaged ones are left out, and the other choices stay. */
function readPlaces(raw: unknown): CleanedPlace[] | undefined {
  const list = Array.isArray(raw) ? (raw as Partial<CleanedPlace>[]).slice(0, 10000).flatMap((p) => (p && Array.isArray(p.at) && p.at.length === 3 && p.at.every((v) => Number.isFinite(v)) && typeof p.hex === 'string' && /^#[0-9a-f]{6}$/i.test(p.hex) && Number.isFinite(p.mm2) && p.mm2! > 0 ? [{ at: [...p.at] as Vec3, hex: p.hex, mm2: p.mm2! }] : [])) : [];
  return list.length ? list : undefined;
}
const KEY = 'charm-studio:splitter-clean-colors';
/** The choice for new splits, as it was made last in this browser. */
export function usualTidy(): TidyColours {
  try {
    const v = localStorage.getItem(KEY);
    return { on: v === null ? splitterDefaults.cleanColours.on : v === 'on', one: [] };
  } catch {
    return { on: splitterDefaults.cleanColours.on, one: [] };
  }
}
export function rememberTidy(on: boolean): void {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* kept until the page is closed */ }
}
