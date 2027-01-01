/** 2D point in millimetres (or pixels before scaling), Y up after scaling. */
export type Vec2 = [number, number];

/** Closed polyline; the closing edge is implicit (last point is not repeated). */
export type Ring = Vec2[];

/**
 * One connected filled area: an outer boundary (counter-clockwise) and its holes (clockwise).
 * An island inside a hole is a separate region.
 */
export interface Region {
  outer: Ring;
  holes: Ring[];
}

/** RGBA8 pixels, row-major, top row first (the layout of ImageData). */
export interface Raster {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

export interface Bounds2 {
  min: Vec2;
  max: Vec2;
}

export type Severity = 'info' | 'warning' | 'error';

export interface Issue {
  severity: Severity;
  code: string;
  message: string;
  /** Where it is, in the part's own coordinates (mm). */
  at?: Vec2[];
  /** Original detail indices involved in this depth conflict. */
  pieces?: number[];
}
