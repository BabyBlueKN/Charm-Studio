/**
 * Bolts, nuts, washers and threaded rods to print (W-86, docs/design/MECHANICAL.md). Millimetres. As in mechanical.ts every table names
 * where its numbers are from, and what stands under `print` is this project's own start value, not proven until a test piece was printed.
 */
export const BOLT_SIZES = ['M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12'] as const;
export type BoltSize = (typeof BOLT_SIZES)[number];
type Sized<T> = Record<BoltSize, T>;

/** Thread pitch, coarse: ISO 262 (as in the table of Wikipedia's "ISO metric screw thread"; the same at fasten.it for ISO 4017). */
const pitch: Sized<number> = { M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75 };

/** `hex`: ISO 4017, width across the flats and nominal height (fasten.it, edition 2014). `socket`: ISO 4762 without knurling. `button`: ISO 7380-1 (both fasten.it). `flat`: ISO 10642, edition 2020. `key`: width of the hexagon in the head, `keyDeep` its least depth. */
const heads: Sized<{ hex: { flats: number; high: number }; socket: { wide: number; high: number; key: number; keyDeep: number }; button: { wide: number; high: number; key: number; keyDeep: number }; flat: { wide: number; key: number; keyDeep: number } }> = {
  M3: { hex: { flats: 5.5, high: 2 }, socket: { wide: 5.5, high: 3, key: 2.5, keyDeep: 1.3 }, button: { wide: 5.7, high: 1.65, key: 2, keyDeep: 1.04 }, flat: { wide: 6.72, key: 2, keyDeep: 1.1 } },
  M4: { hex: { flats: 7, high: 2.8 }, socket: { wide: 7, high: 4, key: 3, keyDeep: 2 }, button: { wide: 7.6, high: 2.2, key: 2.5, keyDeep: 1.3 }, flat: { wide: 8.96, key: 2.5, keyDeep: 1.4 } },
  M5: { hex: { flats: 8, high: 3.5 }, socket: { wide: 8.5, high: 5, key: 4, keyDeep: 2.5 }, button: { wide: 9.5, high: 2.75, key: 3, keyDeep: 1.56 }, flat: { wide: 11.2, key: 3, keyDeep: 1.75 } },
  M6: { hex: { flats: 10, high: 4 }, socket: { wide: 10, high: 6, key: 5, keyDeep: 3 }, button: { wide: 10.5, high: 3.3, key: 4, keyDeep: 2.08 }, flat: { wide: 13.44, key: 4, keyDeep: 2.2 } },
  M8: { hex: { flats: 13, high: 5.3 }, socket: { wide: 13, high: 8, key: 6, keyDeep: 4 }, button: { wide: 14, high: 4.4, key: 5, keyDeep: 2.6 }, flat: { wide: 17.92, key: 5, keyDeep: 2.9 } },
  M10: { hex: { flats: 16, high: 6.4 }, socket: { wide: 16, high: 10, key: 8, keyDeep: 5 }, button: { wide: 17.5, high: 5.5, key: 6, keyDeep: 3.12 }, flat: { wide: 22.4, key: 6, keyDeep: 3.5 } },
  M12: { hex: { flats: 18, high: 7.5 }, socket: { wide: 18, high: 12, key: 10, keyDeep: 6 }, button: { wide: 21, high: 6.6, key: 8, keyDeep: 4.16 }, flat: { wide: 26.88, key: 8, keyDeep: 4.3 } },
};

/** Heads to turn by hand: DIN 464, high type (fasten.it), M6 to M10. The others are this project's own, in the same proportion. */
const thumb: Sized<{ wide: number; high: number }> = { M3: { wide: 12, high: 3 }, M4: { wide: 16, high: 4 }, M5: { wide: 20, high: 5 }, M6: { wide: 24, high: 5 }, M8: { wide: 30, high: 6 }, M10: { wide: 36, high: 8 }, M12: { wide: 42, high: 10 } };

/** Nuts: `hex` ISO 4032 (wermac.org), widest and highest; `square` DIN 562 (fasten.it), which ends at M10. */
const nuts: Sized<{ hex: { flats: number; high: number }; square: { flats: number; high: number } | null }> = {
  M3: { hex: { flats: 5.5, high: 2.4 }, square: { flats: 5.5, high: 1.8 } },
  M4: { hex: { flats: 7, high: 3.2 }, square: { flats: 7, high: 2.2 } },
  M5: { hex: { flats: 8, high: 4.7 }, square: { flats: 8, high: 2.7 } },
  M6: { hex: { flats: 10, high: 5.2 }, square: { flats: 10, high: 3.2 } },
  M8: { hex: { flats: 13, high: 6.8 }, square: { flats: 13, high: 4 } },
  M10: { hex: { flats: 16, high: 8.4 }, square: { flats: 16, high: 5 } },
  M12: { hex: { flats: 18, high: 10.8 }, square: null },
};

/** Washers, normal series: ISO 7089 (boltsparts.github.io and the sheet of JC Fasteners; the hole of M10 from the sheet). */
const washers: Sized<{ inner: number; outer: number; high: number }> = {
  M3: { inner: 3.2, outer: 7, high: 0.5 },
  M4: { inner: 4.3, outer: 9, high: 0.8 },
  M5: { inner: 5.3, outer: 10, high: 1 },
  M6: { inner: 6.4, outer: 12, high: 1.6 },
  M8: { inner: 8.4, outer: 16, high: 1.6 },
  M10: { inner: 10.5, outer: 20, high: 2 },
  M12: { inner: 13, outer: 24, high: 2.5 },
};

/**
 * This project's own start values for a 0.4 mm nozzle, not proven in print yet.
 *
 * - `boltRoomMm`, `nutRoomMm`: so far the flanks of a printed thread stand back from the standard's, square to the flank. Together 0.25 mm
 *   on each side; published advice for this way of printing is 0.1 to 0.2 mm a side (All3DP, Sovol), and a hole comes out smaller than a rod.
 * - `leastSize`: printed threads are offered without a warning from M6 up (Sovol: M6 and larger, pitch 1 mm or more).
 * - `keyRoomMm`: added to the hexagon in a head, so that the key goes in.
 * - `lyingAt`: a bolt that prints lying down is cut flat so far under its middle, as a share of its width.
 */
const print = { boltRoomMm: 0.1, nutRoomMm: 0.15, leastSize: 'M6' as BoltSize, keyRoomMm: 0.3, lyingAt: 0.4 } as const;

export const boltDefaults = {
  size: 'M8' as BoltSize,
  lengthMm: 20,
  rodMm: 50,
  pitch,
  heads,
  thumb,
  nuts,
  washers,
  print,
  limits: { wideMm: [2, 60], pitchMm: [0.35, 8], lengthMm: [2, 300], acrossMm: [3, 150], highMm: [0.4, 80], roomMm: [0, 1] },
} as const;

export const BOLT_SOURCES = {
  bolt: 'ISO 262 for the thread; ISO 4017, ISO 4762, ISO 7380-1, ISO 10642 and DIN 464 for the heads',
  nut: 'ISO 262 for the thread; ISO 4032 and DIN 562 for the shape',
  washer: 'ISO 7089',
} as const;
