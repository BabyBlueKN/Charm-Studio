/**
 * Smooth widening of thin strokes along their centre line (1.1.3).
 *
 * The thin parts' medial axis is found on a fine raster (exact Euclidean distance and feature
 * transforms), and every medial point is given a disk of the minimum width. The union of those
 * disks is an even-width stroke with round ends that runs smoothly into the thick parts around it
 * (a disk of the minimum width already fits inside any part at least that wide). It replaces
 * growing thin parts a step at a time, which left a ledge wherever a grown piece met an ungrown
 * one, and lumps where neighbouring pieces grew different amounts.
 *
 * Only the envelope is computed here; the caller keeps the original artwork (exact) and the
 * spacing rules. The raster only shapes added material: its accuracy (half a pixel) never moves an
 * edge of the drawing.
 */
import { bounds, ringsToRegions } from './clip';
import { marchingSquares } from './trace';
import type { Region, Ring } from './types';

const INF = 1e20;
/** No squared distance on a raster (pixels²) is as large as this. */
const FAR = 2 ** 30;
/** Fewer touching cells than this are the tip of a corner, not a line. */
const TIP_CELLS = 24;

/** Fill `mask` (nx × ny, pixel centres at x0 + (i + from + ½)·px, y0 + (j + from + ½)·px) with the even-odd interior of the rings. */
export function rasterize(rs: Region[], x0: number, y0: number, px: number, nx: number, ny: number, mask: Uint8Array, from = 0): void {
  const edges: number[] = [];
  for (const g of rs)
    for (const r of [g.outer, ...g.holes])
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!, b = r[(i + 1) % r.length]!;
        if (a[1] === b[1]) continue;
        edges.push(a[0], a[1], b[0], b[1]);
      }
  // Bucket edges by the rows they span.
  const rows: number[][] = Array.from({ length: ny }, () => []);
  for (let k = 0; k < edges.length; k += 4) {
    const ya = edges[k + 1]!, yb = edges[k + 3]!;
    const j0 = Math.max(0, Math.ceil((Math.min(ya, yb) - y0) / px - 0.5) - from);
    const j1 = Math.min(ny - 1, Math.floor((Math.max(ya, yb) - y0) / px - 0.5) - from);
    for (let j = j0; j <= j1; j++) rows[j]!.push(k);
  }
  const xs: number[] = [];
  for (let j = 0; j < ny; j++) {
    const yc = y0 + (j + from + 0.5) * px;
    xs.length = 0;
    for (const k of rows[j]!) {
      const ax = edges[k]!, ay = edges[k + 1]!, bx = edges[k + 2]!, by = edges[k + 3]!;
      if ((ay <= yc) === (by <= yc)) continue;
      xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k]! - x0) / px - 0.5) - from);
      const i1 = Math.min(nx - 1, Math.ceil((xs[k + 1]! - x0) / px - 0.5) - 1 - from);
      for (let i = i0; i <= i1; i++) mask[j * nx + i] = 1;
    }
  }
}

/** For every pixel the row of the nearest site in its own column, the earlier one on ties; −1 without any. */
function nearestInColumn(site: Uint8Array, nx: number, ny: number): Int32Array {
  const colRow = new Int32Array(nx * ny);
  for (let j = 0, k = 0; j < ny; j++)
    for (let i = 0; i < nx; i++, k++) colRow[k] = site[k] ? j : j ? colRow[k - nx]! : -1;
  const below = new Int32Array(nx).fill(-1);
  for (let j = ny - 1; j >= 0; j--) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (site[k]) below[i] = j;
      const up = colRow[k]!, down = below[i]!;
      if (down >= 0 && (up < 0 || down - j < j - up)) colRow[k] = down;
    }
  }
  return colRow;
}

/**
 * Exact squared Euclidean distance transform (Felzenszwalb–Huttenlocher) to the pixels where
 * `site` is 1, with the index of the nearest site (feature transform). Distances are in pixels².
 */
export function edt(site: Uint8Array, nx: number, ny: number): { d2: Float64Array; near: Int32Array } {
  const n = nx * ny;
  const d2 = new Float64Array(n);
  const near = new Int32Array(n).fill(-1);
  // Pass 1, columns: distance to the nearest site in the same column, and its row.
  // Contiguous scans avoid strided writes. Preserve the earlier row on ties.
  const colRow = nearestInColumn(site, nx, ny);
  const v = new Int32Array(nx);
  const z = new Float64Array(nx + 1);
  const f = new Float64Array(nx);
  for (let j = 0; j < ny; j++) {
    const row = j * nx;
    for (let i = 0; i < nx; i++) {
      const y = colRow[row + i]!;
      f[i] = y < 0 ? INF : (j - y) * (j - y);
    }
    let k = -1;
    for (let q = 0; q < nx; q++) {
      // A site is its own nearest point. In a run of sites only the
      // endpoints can win for any other pixel.
      if (f[q]! >= INF || (f[q] === 0 && f[q - 1] === 0 && f[q + 1] === 0)) continue;
      if (k < 0) {
        k = 0;
        v[0] = q;
        z[0] = -INF;
        z[1] = INF;
        continue;
      }
      let s: number;
      for (;;) {
        const p = v[k]!;
        s = (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
        if (s <= z[k]! && k > 0) k--;
        else break;
      }
      if (s <= z[k]!) {
        // k === 0 and the new parabola dominates everywhere.
        v[0] = q;
        z[0] = -INF;
        z[1] = INF;
        continue;
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    if (k < 0) {
      for (let i = 0; i < nx; i++) d2[row + i] = INF;
      continue;
    }
    let m = 0;
    for (let x = 0; x < nx; x++) {
      if (f[x] === 0) {
        near[row + x] = row + x;
        continue;
      }
      while (z[m + 1]! < x) m++;
      const p = v[m]!;
      d2[row + x] = (x - p) * (x - p) + f[p]!;
      near[row + x] = colRow[row + p]! * nx + p;
    }
  }
  return { d2, near };
}

export interface MedialOptions {
  /** Width every thin stroke is widened to (mm). */
  widthMm: number;
  /** Only where the artwork is narrower than this (mm); default `widthMm`: a wider part holds the disk anyway. */
  below?: number;
  /** Only where it is at least this wide (mm); default everywhere. */
  from?: number;
  /**
   * How far apart the two nearest edge points must be, as a share of the distance to the edge, to
   * count as the middle of a line; default 1.6. Two sides of a line give 2, a square corner 1.41.
   */
  jump?: number;
  /** Leave out centre lines that are only raster noise in the tip of a corner; default false. */
  noTips?: boolean;
  /** Raster cell (mm). */
  pixelMm: number;
  /** Most raster cells; the cell grows to stay under it. */
  maxPixels: number;
}

/**
 * Envelope of disks of diameter `widthMm` on the medial axis of `artwork` inside `thin` (the thin
 * parts to widen). Returns regions that contain the thin parts, widened; it does not include the
 * rest of the artwork.
 */
export function medialEnvelope(artwork: Region[], thin: Region[], o: MedialOptions): Region[] {
  const tb = bounds(thin);
  if (!tb) return [];
  const R = o.widthMm / 2;
  const pad = 2 * o.widthMm + 1;
  const wMm = tb.max[0] - tb.min[0] + 2 * pad, hMm = tb.max[1] - tb.min[1] + 2 * pad;
  const px = Math.max(o.pixelMm, Math.sqrt((wMm * hMm) / o.maxPixels));
  // The disks reach no farther than their radius: whole cells of the margin beyond that are left out, on the same grid.
  const spare = Math.max(0, Math.floor((pad - R) / px) - 6);
  const nx = Math.ceil(wMm / px) - 2 * spare, ny = Math.ceil(hMm / px) - 2 * spare;
  const x0 = tb.min[0] - pad, y0 = tb.min[1] - pad;
  const n = nx * ny;
  const inside = new Uint8Array(n);
  rasterize(artwork, x0, y0, px, nx, ny, inside, spare);
  const thinMask = new Uint8Array(n);
  rasterize(thin, x0, y0, px, nx, ny, thinMask, spare);
  // Distance from inside pixels to the nearest outside pixel, with that pixel (the boundary point).
  const outside = new Uint8Array(n);
  for (let k = 0; k < n; k++) outside[k] = inside[k] ? 0 : 1;
  const colRow = nearestInColumn(outside, nx, ny);
  // Medial pixels: where the nearest boundary point jumps across the stroke between neighbours.
  // A real centre line separates the two sides of a stroke (about 2·D apart); a boundary wiggle
  // makes only a small jump, so it adds no spur.
  const seed = new Uint8Array(n);
  const rPx = R / px;
  const below = (o.below ?? o.widthMm) / 2 / px, from = (o.from ?? 0) / 2 / px;
  let seeds = 0;
  // Lines cover a small part of the raster, and only their pixels need the nearest boundary point:
  // each looks along its own row, as far as a nearer one can be (the same answer as `edt`).
  const near = new Int32Array(n).fill(-2);
  const nearest = (k: number) => {
    if (near[k]! !== -2) return near[k]!;
    const j = Math.floor(k / nx), i = k - j * nx;
    let best = below + 3, at = -1;
    best *= best;
    for (let dx = 0; dx * dx <= best; dx++)
      for (let side = dx ? -1 : 1; side <= 1; side += 2) {
        const x = i + side * dx;
        if (x < 0 || x >= nx) continue;
        const y = colRow[j * nx + x]!;
        if (y < 0) continue;
        const d = dx * dx + (y - j) * (y - j);
        // Ties: the leftmost.
        if (d < best || (d === best && (at < 0 || x < at % nx))) { best = d; at = y * nx + x; }
      }
    return (near[k] = at);
  };
  const jump = (a: number, b: number) => {
    const fa = nearest(a), fb = nearest(b);
    if (fa < 0 || fb < 0) return 0;
    const dx = (fa % nx) - (fb % nx), dy = Math.floor(fa / nx) - Math.floor(fb / nx);
    return dx * dx + dy * dy;
  };
  for (let j = 1; j < ny - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (!inside[k] || !thinMask[k]) continue;
      const at = nearest(k);
      if (at < 0) continue;
      const D = Math.hypot((at % nx) - i, Math.floor(at / nx) - j) - 0.5; // to the boundary, half a pixel nearer than the outside pixel centre
      if (D >= below || D < from) continue; // a disk here would lie inside the artwork anyway
      const lim = Math.max(3, (o.jump ?? 1.6) * D);
      const lim2 = lim * lim;
      if (jump(k, k + 1) > lim2 || jump(k, k - 1) > lim2 || jump(k, k + nx) > lim2 || jump(k, k - nx) > lim2) {
        seed[k] = 1;
        seeds++;
      }
    }
  if (seeds && o.noTips) seeds -= dropTips(seed, nx, ny);
  if (!seeds) return [];
  // Distance to the nearest medial pixel; the envelope is where it is under the radius. The centre
  // line is marked about two pixels wide (both pixels beside it), so the radius is measured from
  // half a pixel inside the marked band.
  // Only samples within one cell of a disk can participate in a crossing.
  // For sparse seeds stamp exact squared distances in that neighbourhood.
  const reach = Math.ceil(rPx + 1);
  const e = seeds * (2 * reach + 1) ** 2 < 40 * n
    ? diskDistances(seed, nx, ny, reach)
    : edt(seed, nx, ny).d2;
  const field = new Float32Array(n).fill(-INF);
  for (let k = 0; k < n; k++) if (e[k]! < FAR) field[k] = rPx - 0.5 - Math.sqrt(e[k]!);
  const rings = marchingSquares(field, nx, ny, 0);
  const mm: Ring[] = rings.map((r) => r.map(([x, y]) => [x0 + (x + spare) * px, y0 + (y + spare) * px] as [number, number]));
  return ringsToRegions(mm);
}

/** Clear small groups of cells, as in the tip of a corner; returns how many cells went. */
function dropTips(seed: Uint8Array, nx: number, ny: number): number {
  const seen = new Uint8Array(seed.length);
  let gone = 0;
  for (let k0 = 0; k0 < seed.length; k0++) {
    if (!seed[k0] || seen[k0]) continue;
    const group = [k0];
    seen[k0] = 1;
    for (let q = 0; q < group.length; q++) {
      const k = group[q]!, x = k % nx, y = Math.floor(k / nx);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const i = x + dx, j = y + dy, n = j * nx + i;
          if (i < 0 || j < 0 || i >= nx || j >= ny || !seed[n] || seen[n]) continue;
          seen[n] = 1;
          group.push(n);
        }
    }
    if (group.length >= TIP_CELLS) continue;
    for (const k of group) seed[k] = 0;
    gone += group.length;
  }
  return gone;
}

function diskDistances(seed: Uint8Array, nx: number, ny: number, reach: number): Int32Array {
  const distances = new Int32Array(seed.length).fill(FAR);
  for (let k = 0; k < seed.length; k++) {
    if (!seed[k]) continue;
    const x = k % nx, y = Math.floor(k / nx);
    const left = Math.max(-reach, -x), right = Math.min(reach, nx - 1 - x);
    for (let dy = Math.max(-reach, -y); dy <= reach && y + dy < ny; dy++) {
      const row = k + dy * nx;
      for (let dx = left; dx <= right; dx++) {
        const d = dy * dy + dx * dx;
        if (d < distances[row + dx]!) distances[row + dx] = d;
      }
    }
  }
  return distances;
}
