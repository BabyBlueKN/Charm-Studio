/**
 * Loose round pins in holes of drill sizes (owner, 2026-12-29: "The reason for round pin connectors is that they can easily be fixed using
 * drill bits"). The hole is a plain cylinder in both parts, of one width, its middle on one line through both: a bit of that size cleans it,
 * the next one makes it wider. The pin is printed as two halves that lie on their flat side, layers along it; flat on flat they fill the hole.
 */

/** `pegs.loose.round` of the defaults, where each number is chosen. */
export interface RoundPinSizes {
  /** The holes there are, mm, and the bit that is next after the last of them. */
  drillsMm: readonly number[];
  nextMm: number;
  /** The nearest inch bit of each: as it is called, and mm. */
  inches: readonly (readonly [string, number])[];
  /** Those the app takes by itself, the first that fits; and how deep a pin goes into each part, times its width, at least and at most, mm. */
  ownMm: readonly number[];
  deep: readonly number[];
  leastDeepMm: number;
  mostDeepMm: number;
  /** Room round the pin on each side; so much smaller than drawn it comes out of the printer, on each side; the line of glue between its halves. */
  fit: { roomMm: number; smallerMm: number };
  glueMm: number;
  /** The first layer is pressed wider: the two edges of the flat side are cut back by this. */
  footMm: number;
  /** Its ends are slanted over this share of its width. The holes are longer than it by `endMm` at each end, where a bit leaves its cone. */
  tip: number;
  endMm: number;
  /** So far in front of a hole nothing of its own part may be in the way of the bit, which has this much room round it, mm. */
  reachMm: number;
  asideMm: number;
  /** One pin that a part turns on (`Peg.pivot`): the wall round its hole, which is not made wider later, its room, and the sizes the app takes by itself. */
  pivot: { wallMm: number; roomMm: number; ownMm: readonly number[] };
}

/** The bit after this one: the wall round a hole is measured from there, so that it can be made wider once. */
export const nextDrill = (mm: number, { drillsMm, nextMm }: Pick<RoundPinSizes, 'drillsMm' | 'nextMm'>): number => drillsMm.find((d) => d > mm + 1e-6) ?? nextMm;
/** The size a number stands for: the largest that is no wider, else the smallest there is. */
export const drillAt = (mm: number, { drillsMm }: Pick<RoundPinSizes, 'drillsMm'>): number => drillsMm.filter((d) => d <= mm + 1e-6).at(-1) ?? drillsMm[0]!;
/** The nearest inch bit, and how much wider than the hole it is, mm (less than 0: narrower). */
export function inchBit(mm: number, { inches }: Pick<RoundPinSizes, 'inches'>): { name: string; widerMm: number } {
  const [name, wide] = inches.reduce((best, b) => (Math.abs(b[1] - mm) < Math.abs(best[1] - mm) ? b : best));
  return { name, widerMm: wide - mm };
}

const SIDES = 64;
/**
 * One half seen from its end, lying on its flat side (v = 0), counterclockwise. `offMm`: smaller than the hole by this on its round side.
 * The middle of the hole lies `glueMm` / 2 under the flat side.
 */
export function halfPin(widthMm: number, offMm: number, { glueMm, footMm }: Pick<RoundPinSizes, 'glueMm' | 'footMm'>): [number, number][] {
  const r = widthMm / 2 - offMm, low = glueMm / 2;
  if (!(r > low + 0.05)) return [];
  const wide = Math.sqrt(r * r - low * low), foot = Math.min(footMm, 0.15 * widthMm, wide / 2), from = Math.asin(low / r);
  // Off the edge the round side starts where the cut of 45 degrees meets it.
  const round = Array.from({ length: SIDES / 2 + 1 }, (_, i) => { const a = from + (i / (SIDES / 2)) * (Math.PI - 2 * from); return [r * Math.cos(a), r * Math.sin(a) - low] as [number, number]; });
  const base = wide - foot, inside = round.filter(([u, v]) => Math.abs(u) - v < base - 1e-9), up = (Math.sqrt((base + low) ** 2 - 2 * (base ** 2 + low ** 2 - r * r)) - base - low) / 2;
  return [[-base, 0], [base, 0], [base + up, up], ...inside, [-base - up, up]];
}
