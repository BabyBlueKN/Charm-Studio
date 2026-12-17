/** Steps of the 2D view's grid and rulers, in round numbers of the unit on screen. All results in mm. */
import { MM_PER_INCH, type LengthUnit } from '../state/units';

export interface RulerScale {
  /** Between two grid lines or ticks. */
  step: number;
  /** Every how many steps a stronger line. */
  every: number;
  /** Every how many steps a tick carries its number. */
  label: number;
}

/** Grid lines are at least this many pixels apart, numbers at least the second. */
const LINE_PX = 9, LABEL_PX = 42;
const MM: [step: number, every: number][] = [[0.1, 10], [0.5, 2], [1, 10], [5, 2], [10, 10], [50, 2], [100, 5]];
const INCH: [step: number, every: number][] = [[1 / 16, 4], [1 / 8, 4], [1 / 4, 4], [1 / 2, 2], [1, 4], [4, 3]];
/** Number every so many steps: the ones that give round numbers. */
const TIMES_MM = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000], TIMES_INCH = [1, 2, 4, 8, 16, 32, 64];

/** For `pxPerMm` screen pixels per millimetre. */
export function rulerScale(pxPerMm: number, unit: LengthUnit): RulerScale {
  const mm = unit === 'in' ? MM_PER_INCH : 1, s = pxPerMm * mm;
  const list = unit === 'in' ? INCH : MM, times = unit === 'in' ? TIMES_INCH : TIMES_MM;
  const [step, every] = list.find(([x]) => x * s >= LINE_PX) ?? list[list.length - 1]!;
  // A number stands on a round value: 0.5, 1, 2, 5, 10 mm and so on, never 2.5 or 25.
  const round = (x: number) => unit === 'in' || /^[125]0*$/.test(String(Math.round(x * 10)));
  const label = times.find((k) => k * step * s >= LABEL_PX && round(k * step)) ?? times[times.length - 1]!;
  return { step: step * mm, every, label };
}

export interface Tick { mm: number; size: 'short' | 'long'; label: boolean }

/** The ticks between two places on a ruler. */
export function rulerTicks(from: number, to: number, { step, every, label }: RulerScale): Tick[] {
  const out: Tick[] = [];
  for (let i = Math.ceil(from / step - 1e-9); i * step <= to + 1e-9; i++) {
    const named = i % label === 0;
    out.push({ mm: i * step, size: named || i % every === 0 ? 'long' : 'short', label: named });
  }
  return out;
}
