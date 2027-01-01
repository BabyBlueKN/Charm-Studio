/**
 * Bolts, nuts, washers and threaded rods to print (W-86, docs/design/MECHANICAL.md). Millimetres. As in mechanical.ts every table names
 * where its numbers are from, and what stands under `print` is this project's own start value, not proven until a test piece was printed.
 */
export const BOLT_SIZES = ['M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12'] as const;
export type BoltSize = (typeof BOLT_SIZES)[number];
/** Threads worth printing: beside the room that printing needs, an M5 pair would hold on to each other by 0.1 mm only, M6 by 0.25 mm. */
export const THREAD_SIZES = ['M6', 'M8', 'M10', 'M12'] as const;
export type ThreadSize = (typeof THREAD_SIZES)[number];
type Sized<T> = Record<BoltSize, T>;
type Threaded<T> = Record<ThreadSize, T>;

/** Thread pitch, coarse: ISO 262 (as in the table of Wikipedia's "ISO metric screw thread"; the same at fasten.it for ISO 4017). */
const pitch: Threaded<number> = { M6: 1, M8: 1.25, M10: 1.5, M12: 1.75 };

/** `hex`: ISO 4017, width across the flats and nominal height (fasten.it, edition 2014). `socket`: ISO 4762 without knurling. `button`: ISO 7380-1 (both fasten.it). `flat`: ISO 10642, edition 2020. `key`: width of the hexagon in the head, `keyDeep` its least depth. */
const heads: Threaded<{ hex: { flats: number; high: number }; socket: { wide: number; high: number; key: number; keyDeep: number }; button: { wide: number; high: number; key: number; keyDeep: number }; flat: { wide: number; key: number; keyDeep: number } }> = {
  M6: { hex: { flats: 10, high: 4 }, socket: { wide: 10, high: 6, key: 5, keyDeep: 3 }, button: { wide: 10.5, high: 3.3, key: 4, keyDeep: 2.08 }, flat: { wide: 13.44, key: 4, keyDeep: 2.2 } },
  M8: { hex: { flats: 13, high: 5.3 }, socket: { wide: 13, high: 8, key: 6, keyDeep: 4 }, button: { wide: 14, high: 4.4, key: 5, keyDeep: 2.6 }, flat: { wide: 17.92, key: 5, keyDeep: 2.9 } },
  M10: { hex: { flats: 16, high: 6.4 }, socket: { wide: 16, high: 10, key: 8, keyDeep: 5 }, button: { wide: 17.5, high: 5.5, key: 6, keyDeep: 3.12 }, flat: { wide: 22.4, key: 6, keyDeep: 3.5 } },
  M12: { hex: { flats: 18, high: 7.5 }, socket: { wide: 18, high: 12, key: 10, keyDeep: 6 }, button: { wide: 21, high: 6.6, key: 8, keyDeep: 4.16 }, flat: { wide: 26.88, key: 8, keyDeep: 4.3 } },
};

/** Heads to turn by hand: DIN 464, high type (fasten.it), M6 to M10. The others are this project's own, in the same proportion. */
const thumb: Threaded<{ wide: number; high: number }> = { M6: { wide: 24, high: 5 }, M8: { wide: 30, high: 6 }, M10: { wide: 36, high: 8 }, M12: { wide: 42, high: 10 } };

/** Nuts: `hex` ISO 4032 (wermac.org), widest and highest; `square` DIN 562 (fasten.it), which ends at M10. */
const nuts: Threaded<{ hex: { flats: number; high: number }; square: { flats: number; high: number } | null }> = {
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
const print = { keyWallMm: 0.4, boltRoomMm: 0.1, nutRoomMm: 0.15, leastSize: 'M6' as ThreadSize, keyRoomMm: 0.3, lyingAt: 0.4 } as const;

export const boltDefaults = {
  size: 'M8' as ThreadSize,
  lengthMm: 20,
  rodMm: 50,
  pitch,
  heads,
  thumb,
  nuts,
  washers,
  print,
  /** How fine the triangles of a thread are, on the screen and in a file: a turned surface needs many, and finer ones would not show in a print. */
  mesh: { display: { tolerance: 0.04, angularTolerance: 0.3 }, file: { tolerance: 0.02, angularTolerance: 0.2 } },
  limits: { wideMm: [2, 60], pitchMm: [0.35, 8], lengthMm: [2, 300], acrossMm: [3, 150], highMm: [0.4, 80], roomMm: [0, 1] },
} as const;

export const BOLT_SOURCES = {
  bolt: 'ISO 262 for the thread; ISO 4017, ISO 4762, ISO 7380-1, ISO 10642 and DIN 464 for the heads',
  nut: 'ISO 262 for the thread; ISO 4032 and DIN 562 for the shape',
  washer: 'ISO 7089',
} as const;
