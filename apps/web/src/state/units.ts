/**
 * Millimetres or inches for the sizes people see and type (W-16c). Only what is shown changes: the
 * design, the engine and every file stay in millimetres, and a size is converted once, on its way
 * to the screen or from the keyboard. Printer, nozzle and layer sizes stay in millimetres, as they
 * are sold.
 */
import { useMemo } from 'react';
import { fmt } from '../ui/expr';
import { useWorkspace, type LengthUnit } from './workspace';

export type { LengthUnit };
export const MM_PER_INCH = 25.4;
/** Decimals an inch is shown with; the same as the most a millimetre gets. */
const INCH_DECIMALS = 4;

/** A stored length in the unit on screen. */
export const toShown = (mm: number, unit: LengthUnit): number => (unit === 'in' ? mm / MM_PER_INCH : mm);
/** A typed length in millimetres, without the noise of the multiplication (2.5 in is 63.5, not 63.49999…). */
export const toStored = (shown: number, unit: LengthUnit): number => (unit === 'in' ? Number((shown * MM_PER_INCH).toPrecision(12)) : shown);

/** The step of an arrow key or a slider: in inches the round number (1, 2 or 5) nearest the step in millimetres. */
export function shownStep(stepMm: number, unit: LengthUnit): number {
  if (unit === 'mm') return stepMm;
  const x = stepMm / MM_PER_INCH;
  const ten = 10 ** Math.floor(Math.log10(x));
  const best = [1, 2, 5, 10].map((k) => k * ten).reduce((a, b) => (Math.abs(Math.log(b / x)) < Math.abs(Math.log(a / x)) ? b : a));
  return Math.max(10 ** -INCH_DECIMALS, Number(best.toPrecision(3)));
}

/** The smallest or largest allowed size, rounded inwards so that typing the number in the message is accepted. */
export function shownLimit(mm: number, unit: LengthUnit, end: 'min' | 'max'): string {
  if (unit === 'mm') return String(mm);
  const k = 10 ** INCH_DECIMALS, v = (mm / MM_PER_INCH) * k;
  return fmt((end === 'min' ? Math.ceil(v - 1e-9) : Math.floor(v + 1e-9)) / k);
}

// "65 mm", and the numbers before it in "15 × 14.8 mm" or "10 to 20 mm". Not mm², mm/s, or the size of a nozzle or a layer.
const IN_TEXT = /((?:-?\d+(?:\.\d+)?\s*(?:×|to|and|–)\s*)*)(-?\d+(?:\.\d+)?)(\s?)mm\b(?!\s*[²³/])(?!\s+(?:nozzle|layer|main|auxiliary|stainless))/g;

/** The sizes named inside a sentence, such as a note from the engine. */
export function lengthsInText(text: string, unit: LengthUnit): string {
  if (unit === 'mm') return text;
  const n = (s: string) => fmt(Number(s) / MM_PER_INCH, INCH_DECIMALS);
  return text.replace(IN_TEXT, (_, before: string, last: string) => `${before.replace(/-?\d+(?:\.\d+)?/g, n)}${n(last)} in`);
}

export interface Lengths {
  unit: LengthUnit;
  /** The number alone. `decimals` is for millimetres; an inch gets one more. */
  num: (mm: number, decimals?: number) => string;
  /** The same, with its last zeros kept. */
  fixed: (mm: number, decimals: number) => string;
  /** "65 mm" */
  len: (mm: number, decimals?: number) => string;
  /** "65 × 40 mm" */
  size: (mm: readonly number[], decimals?: number) => string;
  /** Sizes written beside a part in a view: "6.8 mm", "6.8 × 0.45 mm". One decimal, two below a millimetre. */
  seen: (...mm: number[]) => string;
  /** A sentence with sizes in it. */
  text: (s: string) => string;
}

export function lengthsFor(unit: LengthUnit): Lengths {
  const places = (d: number) => (unit === 'in' ? Math.min(INCH_DECIMALS, d + 1) : d);
  const num = (mm: number, decimals = 4) => fmt(toShown(mm, unit), places(decimals));
  return {
    unit,
    num,
    fixed: (mm, decimals) => toShown(mm, unit).toFixed(places(decimals)),
    len: (mm, decimals) => `${num(mm, decimals)} ${unit}`,
    size: (mm, decimals) => `${mm.map((v) => num(v, decimals)).join(' × ')} ${unit}`,
    seen: (...mm) => `${mm.map((v) => num(v, Math.abs(v) < 1 ? 2 : 1)).join(' × ')} ${unit}`,
    text: (s) => lengthsInText(s, unit),
  };
}

/** For components: they draw again when the choice changes. */
export function useLengths(): Lengths {
  const unit = useWorkspace((s) => s.units);
  return useMemo(() => lengthsFor(unit), [unit]);
}
/** For messages made outside a component. */
export const lengths = (): Lengths => lengthsFor(useWorkspace.getState().units);
