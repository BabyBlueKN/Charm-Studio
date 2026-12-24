/**
 * Whether what is at home is enough for a print (W-71): the grams each filament has to give against the grams left, less what saved prints
 * that wait still take. Pure. The rule and its words are in docs/design/INVENTORY.md, "The counter".
 */
import { ROLLS_MAX } from '../printing/ownedLimits';
import { gramsLeft, withLeft, type Filament } from './filaments';

/** A filament as a file has it: also one that the catalogue does not know. */
export interface UsedSpool { productId: string | null; vendor: string; name: string; colourName: string; hex: string }
/** What a print takes of one filament, g, with what is thrown away at changes. */
export interface Use { of: UsedSpool; grams: number; /** So much an estimate could really be. */ most?: number }

/** What stands on one row of the list, or on several of the same filament. */
type Held = Pick<Filament, 'rolls' | 'grams' | 'left'>;
/** What each row gives, g: the most used one first, so that opened rolls are finished before new ones. */
export function takeFrom(rows: readonly Held[], grams: number): number[] {
  const out = rows.map(() => 0);
  let rest = Math.max(0, grams);
  for (const i of rows.map((_, k) => k).sort((a, b) => gramsLeft(rows[a]!) - gramsLeft(rows[b]!) || a - b)) {
    out[i] = Math.min(rest, gramsLeft(rows[i]!));
    rest -= out[i]!;
  }
  return out;
}
/** Used: rolls that are empty go. Nothing left is used up, which stays on the list. */
export function lessGrams(f: Filament, grams: number): Filament {
  const left = Math.max(0, Math.round(gramsLeft(f) - grams)), rolls = Math.min(f.rolls, Math.ceil(left / f.grams));
  return { ...f, rolls, left: left === rolls * f.grams ? null : left };
}
/** What was taken off by mistake comes back. */
export const moreGrams = (f: Filament, grams: number): Filament => withLeft({ ...f, rolls: Math.min(f.rolls, ROLLS_MAX) }, gramsLeft(f) + grams);

/** `tight`: it is enough only if the estimate is right. */
export type Lasts = 'enough' | 'tight' | 'second' | 'short';
export interface Level {
  lasts: Lasts;
  /** On all rolls, before anything that waits, g. */
  left: number;
  planned: number;
  /** On the opened roll once the prints that wait are done, g. */
  open: number;
  /** A full roll alone would do. */
  full: boolean;
  /** All rolls together may not last if the estimate is too low. */
  hair: boolean;
  /** Missing, g. */
  short: number;
}
/** `most`: so much it could really be, with what saved prints could take beyond their own estimate. */
export function levelOf(need: number, rows: readonly Held[], planned = 0, most = need): Level {
  const taken = takeFrom(rows, planned), after = rows.map((r, i) => gramsLeft(r) - taken[i]!), left = rows.reduce((n, r) => n + gramsLeft(r), 0);
  const rest = after.reduce((n, g) => n + g, 0) - Math.max(0, planned - left), used = rows.map((r, i) => after[i]! % r.grams || Math.min(after[i]!, r.grams)), open = Math.max(0, ...used), full = rows.some((r, i) => after[i]! >= r.grams && r.grams >= need);
  const short = need - rest;
  return { lasts: short > 0 ? 'short' : need > open ? 'second' : most > open ? 'tight' : 'enough', left, planned, open, full, hair: most > rest, short: Math.max(0, short) };
}
