/**
 * Mechanical parts (W-86, docs/design/MECHANICAL.md): sizes of common metal hardware and the holes for it. Millimetres.
 *
 * Every table names where its numbers are from. What stands under `print` is this project's own start value for a 0.4 mm nozzle:
 * nothing of it is proven until a test piece has been printed. A design keeps the numbers a hole was made with, so a value that is
 * changed here later never changes a saved design.
 */

export const INSERT_SIZES = ['M2', 'M2.5', 'M3', 'M4', 'M5', 'M6'] as const;
export type InsertSize = (typeof INSERT_SIZES)[number];
export const HARDWARE_SIZES = [...INSERT_SIZES, 'M8', 'M10', 'M12'] as const;
export type HardwareSize = (typeof HARDWARE_SIZES)[number];
type Sized<T> = Record<HardwareSize, T>;

/** Outer width of the thread: the number in the name. */
export const threadMm = (size: HardwareSize): number => Number(size.slice(1));

/**
 * Heat-set inserts. `hole`, `lengths` first entry, `outer` and `wall`: the maker's table of ruthex (as shown at 3djake.ch, read 2026-12-29).
 * PEM (IUTB, straight wall, catalog.pemnet.com) asks for 4.01, 5.67, 6.43 and 8.03 from M3 to M6, and Accu lists the same as ruthex for
 * M3, M5 and M6, so these are the sizes most makers share. Albany County Fasteners asks for less at M2.5, M4 and M6 (3.7, 5.3, 7.6).
 * Shorter lengths: Prusa's list of CNC Kitchen inserts (M3 3, M4 4, M5 5.8) and Albany's (M2 3, M2.5 4, M6 8).
 */
const inserts: Record<InsertSize, { hole: number; outer: number; wall: number; lengths: readonly number[] }> = {
  M2: { hole: 3.2, outer: 3.6, wall: 1.3, lengths: [4, 3] },
  'M2.5': { hole: 4.0, outer: 4.6, wall: 1.6, lengths: [5.7, 4] },
  M3: { hole: 4.0, outer: 4.6, wall: 1.6, lengths: [5.7, 3] },
  M4: { hole: 5.6, outer: 6.3, wall: 2.1, lengths: [8.1, 4] },
  M5: { hole: 6.4, outer: 7.1, wall: 2.6, lengths: [9.5, 5.8] },
  M6: { hole: 8.0, outer: 8.7, wall: 3.3, lengths: [12.7, 8] },
};

// Short entries correspond to lengths[1] above. Metric hole, outside diameter and wall tables:
// https://www.albanycountyfasteners.com/media/64/3d/5a/1764619189/heat-set-insert-specs.pdf
// https://www.3djake.ch/en-CH/cnc-kitchen/threaded-inserts-m4-short
const shortInserts = {
  M2: { maker: 'Albany County Fasteners', hole: 3.2, outer: 3.5, wall: 0.75 },
  'M2.5': { maker: 'Albany County Fasteners', hole: 3.7, outer: 4, wall: 0.75 },
  M3: { maker: 'CNC Kitchen', hole: 4, outer: 4.6, wall: 1.6 },
  M4: { maker: 'CNC Kitchen', hole: 5.6, outer: 6.3, wall: 2.1 },
  M5: { maker: 'CNC Kitchen', hole: 6.4, outer: 7.1, wall: 2.6 },
  M6: { maker: 'Albany County Fasteners', hole: 7.6, outer: 8.4, wall: 1.55 },
};

/** Thread pitch, coarse (table of DIN 562 nuts at fasten.it; the pitches of ISO 261; from M8 up ISO 262). */
const pitch: Sized<number> = { M2: 0.4, 'M2.5': 0.45, M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75 };

/** Holes a screw goes through: ISO 273 (read in IS 1821:1987, which is identical), series fine ("close") and medium ("normal"). */
const through: Sized<{ close: number; normal: number }> = {
  M2: { close: 2.2, normal: 2.4 },
  'M2.5': { close: 2.7, normal: 2.9 },
  M3: { close: 3.2, normal: 3.4 },
  M4: { close: 4.3, normal: 4.5 },
  M5: { close: 5.3, normal: 5.5 },
  M6: { close: 6.4, normal: 6.6 },
  M8: { close: 8.4, normal: 9 },
  M10: { close: 10.5, normal: 11 },
  M12: { close: 13, normal: 13.5 },
};

/** Heads. `socket`: ISO 4762, widest with knurling and highest (fasten.it). `flat`: ISO 10642, 90 degrees, widest at the sharp corner (Westfield; M2 and M2.5 are the maker's, the standard begins at M3). */
const heads: Sized<{ socket: { wide: number; high: number }; flat: { wide: number } }> = {
  M2: { socket: { wide: 3.98, high: 2 }, flat: { wide: 4.7 } },
  'M2.5': { socket: { wide: 4.68, high: 2.5 }, flat: { wide: 5.88 } },
  M3: { socket: { wide: 5.68, high: 3 }, flat: { wide: 6.72 } },
  M4: { socket: { wide: 7.22, high: 4 }, flat: { wide: 8.96 } },
  M5: { socket: { wide: 8.72, high: 5 }, flat: { wide: 11.2 } },
  M6: { socket: { wide: 10.22, high: 6 }, flat: { wide: 13.44 } },
  M8: { socket: { wide: 13.27, high: 8 }, flat: { wide: 17.92 } },
  M10: { socket: { wide: 16.27, high: 10 }, flat: { wide: 22.4 } },
  M12: { socket: { wide: 18.27, high: 12 }, flat: { wide: 26.88 } },
};

/** Nuts, widest across the flats and thickest. `hex`: ISO 4032 (wermac.org). `square`: thin square nuts, DIN 562 (fasten.it), which ends at M10. */
const nuts: Sized<{ hex: { flats: number; high: number }; square: { flats: number; high: number } | null }> = {
  M2: { hex: { flats: 4, high: 1.6 }, square: { flats: 4, high: 1.2 } },
  'M2.5': { hex: { flats: 5, high: 2 }, square: { flats: 5, high: 1.6 } },
  M3: { hex: { flats: 5.5, high: 2.4 }, square: { flats: 5.5, high: 1.8 } },
  M4: { hex: { flats: 7, high: 3.2 }, square: { flats: 7, high: 2.2 } },
  M5: { hex: { flats: 8, high: 4.7 }, square: { flats: 8, high: 2.7 } },
  M6: { hex: { flats: 10, high: 5.2 }, square: { flats: 10, high: 3.2 } },
  M8: { hex: { flats: 13, high: 6.8 }, square: { flats: 13, high: 4 } },
  M10: { hex: { flats: 16, high: 8.4 }, square: { flats: 16, high: 5 } },
  M12: { hex: { flats: 18, high: 10.8 }, square: null },
};

/**
 * This project's own start values, for a 0.4 mm nozzle, not proven in print yet.
 *
 * - `insertPitches`: so many thread pitches deeper than the insert, room for the plastic it pushes down (design paper of SPIROL).
 * - `leadMm`: a small slope round the mouth that centres an insert or a screw.
 * - `headRoomMm`, `nutRoomMm`: added to the width, `...DeepMm` to the depth.
 * - `tapRoomMm`: added to the inner width of the thread (outer width less 1.0825 pitches, ISO 724) where the screw cuts its own thread.
 *   EJOT (Delta PT) asks for 0.8 of the screw's width, a user's print test found 2.6 for M3 and 3.4 for M4; both agree with it.
 * - `tapDeep`: a hole of that kind is so many screw widths deep.
 * - `wallMm`: least wall round a hole that carries no insert, two lines and a bit. `floorMm`: least that stays under a hole that ends in the part.
 * - `slotAtMm`: so far under the face a nut slides in from the side.
 */
const print = {
  insertPitches: 2,
  leadMm: 0.3,
  headRoomMm: 0.4,
  headDeepMm: 0.3,
  nutRoomMm: 0.2,
  nutDeepMm: 0.2,
  tapRoomMm: 0.1,
  tapDeep: 2.5,
  wallMm: 1.2,
  floorMm: 0.8,
  slotAtMm: 3,
} as const;

/**
 * Solid plastic round what holds a thread (owner, 2026-12-29: "close to 100% infill" round a thread or a heat insert).
 *
 * - `insertWide`: twice as wide as the insert. SPIROL (inserts for 3D printed assemblies): the most an insert can hold is reached with plastic
 *   twice as wide as its knurl, and it holds more the denser the filling is.
 * - `screwWall`: round a thread as thick as the screw is wide (Hubs, FDM design guide).
 * - `underMm`: so much of it also under the end of the hole, this project's own value: six layers of 0.2 mm.
 * - `settings`: how the slicer fills it, `walls` the fewest walls in it. `solid-round-check.ts` in tools/bambu slices a block of 15 % filling with them.
 *   Measured on 2026-12-29 in an M3 and an M4 pocket: the filling alone leaves one layer near the top at 80 %, six walls alone leave gaps under
 *   the hole; both together are full in every layer, for 1.7 g and 4 minutes more. Walls round the hole also matter most in Sovol's tests of
 *   heat-set inserts (4 to 6 of them).
 */
const solid = { insertWide: 2, screwWall: 1, underMm: 1.2, settings: { sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag' }, walls: 6 } as const;

export const mechanicalDefaults = {
  size: 'M3' as HardwareSize,
  inserts, shortInserts,
  pitch,
  through,
  heads,
  nuts,
  print,
  solid,
  /** Full angle of a flat screw head (ISO 10642). */
  sinkDeg: 90,
  /** What own numbers may be. A tapered hole for tapered inserts is 8 degrees in all (SPIROL). */
  limits: { holeMm: [0.5, 60], depthMm: [0.5, 500], topMm: [0.5, 100], taperDeg: [0, 15], holesPerPart: 60 },
} as const;

/** Where the numbers are from, for the "?" beside each kind. */
export const HARDWARE_SOURCES = {
  insert: 'ruthex and PEM',
  through: 'ISO 273',
  countersunk: 'ISO 10642',
  counterbored: 'ISO 4762',
  nut: 'ISO 4032 and DIN 562',
  tapped: 'ISO 724',
  threaded: 'ISO 262 and ISO 68-1',
  bearing: 'igus and NSK',
} as const;
