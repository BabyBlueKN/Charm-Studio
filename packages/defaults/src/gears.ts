/**
 * Gears (W-86, docs/design/MECHANICAL.md). Millimetres and degrees. As in mechanical.ts every table names where its numbers are from, and what
 * stands under `print` is this project's own start value, not proven until a test piece was printed.
 */
/** Tooth sizes ("modules"): the first ones of series I of ISO 54:1996 (as in IS 2535 part 2, which reprints it). */
export const GEAR_MODULES = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5] as const;
/** Shafts from a short list. */
export const SHAFTS = [3, 4, 5, 6, 8, 10, 12] as const;
export type Shaft = (typeof SHAFTS)[number];

/** The rack that every tooth follows from: ISO 53:1998, profile A, in modules. */
const rack = { angleDeg: 20, over: 1, under: 1.25, fillet: 0.38 } as const;

/** Keys: width of the groove and its depth in the hub, for shafts over `over` up to and with `to` (DIN 6885-1, as in the sheet of Maryland Metrics). */
const keys = [
  { over: 6, to: 8, wide: 2, hub: 1 },
  { over: 8, to: 10, wide: 3, hub: 1.4 },
  { over: 10, to: 12, wide: 4, hub: 1.8 },
  { over: 12, to: 17, wide: 5, hub: 2.3 },
  { over: 17, to: 22, wide: 6, hub: 2.8 },
  { over: 22, to: 30, wide: 8, hub: 3.3 },
  { over: 30, to: 38, wide: 10, hub: 3.3 },
] as const;

/** A shaft with a flat side: 5 mm wide, 0.5 mm taken off (Pololu, stepper motor 2267). Other widths in the same proportion, this project's own. */
const flatShare = 0.1;

/**
 * This project's own start values for a 0.4 mm nozzle, not proven in print yet.
 *
 * - `roomMm`: so far each side of each tooth stands back. Two gears together leave 0.2 mm along the line on which they push, the upper end of
 *   what is published for printed gears (0.1, and 0.15 to 0.2 when they run stiff).
 * - `holeRoomMm`: added to the width of a hole for a shaft, because printed holes come out narrower (Sovol, from the guides of universities).
 * - `fineModule`: below this a 0.4 mm nozzle has trouble (Sovol; it calls 1.5 to 2 the best).
 */
const print = { roomMm: 0.05, holeRoomMm: 0.2, fineModule: 1.5 } as const;

export const gearDefaults = {
  module: 2,
  teeth: 20,
  partner: 40,
  wideMm: 8,
  slantDeg: { slanted: 20, arrow: 25 },
  rimMm: 5,
  shaft: 5 as Shaft,
  rack,
  keys,
  flatShare,
  print,
  /** A gear with fewer teeth than this gets them moved outward, or their feet would be cut thin: 2 / sin² 20°, rounded (KHK, "Addendum modification and undercut"). */
  whole: 17,
  /** A ring needs so many more teeth than the gear in it (KHK, "Internal ring gears": more than 9). */
  ringMore: 10,
  /** A tip is never narrower than this share of the module; the tooth is made lower instead. */
  tipShare: 0.25,
  limits: { module: [0.5, 10], teeth: [8, 200], ringTeeth: [24, 200], rackTeeth: [3, 200], angleDeg: [14.5, 30], shift: [-0.5, 0.8], wideMm: [1, 100], slantDeg: [5, 45], holeMm: [1, 150], hubHighMm: [0, 60], rimMm: [1.5, 60], roomMm: [0, 0.5], acrossMm: 500 },
} as const;

export const GEAR_SOURCES = 'ISO 53 for the shape of the teeth, ISO 54 for their sizes, DIN 6885-1 for keys, KHK for the least numbers of teeth';
