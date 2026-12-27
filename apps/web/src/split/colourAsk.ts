/**
 * What is chosen for the colours of the parts after a cut (owner, 2026-12-27): whether they are made clean, and the parts that are to be of
 * one colour. It is no step of the split: the parts stay as they are, only what they show changes, in the view, the filaments and the files.
 */
import { splitterDefaults } from '@charm-studio/defaults';

/** `one`: names of parts; one that is cut again gives it on to its pieces. */
export interface TidyColours { on: boolean; one: string[] }
/** The same for the worker, with all parts of the split: what lies beside a cut is seen on the parts on both sides of it. */
export interface ColourAsk extends TidyColours { keys: string[] }

const isOf = (key: string, from: string): boolean => key === from || key.startsWith(`${from}.`);
export const inOneColour = ({ one }: TidyColours, key: string): boolean => one.some((o) => isOf(key, o));
/** One part in one colour, or back in its own. `keys`: all parts there are now; pieces of one that was chosen before keep it. */
export function withOneColour(tidy: TidyColours, key: string, on: boolean, keys: readonly string[]): TidyColours {
  const others = tidy.one.filter((o) => !isOf(key, o)), kept = tidy.one.filter((o) => isOf(key, o)).flatMap((o) => keys.filter((k) => k !== key && isOf(k, o)));
  return { ...tidy, one: [...new Set([...others, ...kept, ...(on ? [key] : [])])] };
}
/** Null when nothing is to be changed: off and no part chosen, or not cut. */
export const colourAsk = (tidy: TidyColours, keys: readonly string[]): ColourAsk | null => (keys.length > 1 && (tidy.on || keys.some((k) => inOneColour(tidy, k))) ? { on: tidy.on, one: keys.filter((k) => inOneColour(tidy, k)), keys: [...keys] } : null);

/** As kept with a model: missing for one that was cut before there was this, so that it opens as it was. */
export function readTidy(raw: unknown): TidyColours | undefined {
  const t = raw as Partial<TidyColours> | null | undefined;
  return t && typeof t === 'object' && typeof t.on === 'boolean' && Array.isArray(t.one) && t.one.length <= 10000 && t.one.every((k) => typeof k === 'string' && k.length < 1000) ? { on: t.on, one: [...t.one] } : undefined;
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
