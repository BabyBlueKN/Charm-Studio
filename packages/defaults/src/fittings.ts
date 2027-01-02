/**
 * Bearings, screw posts, knobs and hinges (W-86, docs/design/MECHANICAL.md). Millimetres.
 *
 * Sizes of bearings are the makers'. Proportions name the design guide they follow. What stands under `print` is this project's own start
 * value for a 0.4 mm nozzle: nothing of it is proven until a test piece has been printed.
 */

export const BEARING_SIZES = ['623', '624', '625', '626', '608', '688', '6000', '6001', '6002'] as const;
export type BearingSize = (typeof BEARING_SIZES)[number];

/** Ball bearings: the hole for the shaft, the outside, the thickness. Table of igus (ball bearing dimension table, read 2026-12-29); 6000 also NSK, 6000 to 6002 also JIS B 1512-1 as shown by Miki Pulley. */
const bearings: Record<BearingSize, { inner: number; outer: number; high: number }> = {
  '623': { inner: 3, outer: 10, high: 4 },
  '624': { inner: 4, outer: 13, high: 5 },
  '625': { inner: 5, outer: 16, high: 5 },
  '626': { inner: 6, outer: 19, high: 6 },
  '608': { inner: 8, outer: 22, high: 7 },
  '688': { inner: 8, outer: 16, high: 5 },
  '6000': { inner: 10, outer: 26, high: 8 },
  '6001': { inner: 12, outer: 28, high: 8 },
  '6002': { inner: 15, outer: 32, high: 9 },
};

/**
 * - `seatRoomMm`: added to the width of the seat. Printed holes come out about 0.2 mm narrower (Sovol, citing university guides), so `close` ends
 *   up tight and `normal` goes in by hand. A printed 608 seat that others use is 0.2 to 0.3 mm wider than the bearing.
 * - `shoulder`: the ledge a bearing rests on is so much of the ring between shaft and outside. It must touch only the outer ring; NSK and JIS let
 *   the opening of a 6000 be at most 24 and 23.5 mm, and this gives 22.
 * - `kneeMm`: room between the knuckles of a hinge, at each end of each. `pinRoomMm`: added to a pin of filament, which turns in it (0.30 to 0.40 in all, see `pegs.tightMm`). `foldMm`: from a knuckle to the other leaf.
 * - `ribMm`: least thickness of a rib, three lines.
 */
const print = { seatRoomMm: { close: 0.1, normal: 0.25 }, seatLeadMm: 0.4, shoulder: 0.125, kneeMm: 0.3, foldMm: 0.4, pinRoomMm: 0.3, ribMm: 1.2, edgeMm: 1 } as const;

export const HINGE_PINS = ['1.75', 'M3', 'M4', 'M5'] as const;
export type HingePin = (typeof HINGE_PINS)[number];

export const fittingDefaults = {
  bearing: '608' as BearingSize,
  bearings,
  print,
  /**
   * A post round a screw. `insertWide`: twice as wide as the insert (Xcentric, boss design). `threadWall`: round a screw that cuts its thread, as thick as the screw (Hubs).
   * `rib`: of the wall (50 to 60 %, Team Rapid Tooling). `ribHigh`, `ribOut`: of the height and of the width of the post. `slim`: from so many widths up it wants ribs (HLH Rapid).
   */
  post: { highMm: 10, insertWide: 2, threadWall: 1, rib: 0.6, ribHigh: 0.7, ribOut: 0.5, slim: 3, ribs: 4 },
  knob: { wideMm: 30, highMm: 10, neckMm: 14, neckHighMm: 4, lobes: 6, fineMm: 6 },
  /** `wall`: round the pin. The holes for screws are those of `mechanicalDefaults`. */
  hinge: { pin: 'M3' as HingePin, longMm: 40, leafMm: 20, thickMm: 3, knuckles: 3, wallMm: 2, screw: 'M3' as const },
  limits: { wideMm: [3, 150], highMm: [1, 300], neckMm: [0, 100], ribMm: [0.8, 20], longMm: [10, 300], leafMm: [6, 200], thickMm: [1, 20], pinMm: [1, 20], knuckles: [3, 15] },
} as const;

export const FITTING_SOURCES = {
  bearing: 'igus and NSK',
  post: 'design guides of Xcentric, Hubs and HLH Rapid for the wall and the ribs; the screw holes are those of the list on the left',
} as const;
