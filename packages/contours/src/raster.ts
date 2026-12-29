/**
 * Raster artwork → scalar fields for contour tracing.
 *
 * Two fields are produced, both sampled at pixel centres and traced at an iso level, so
 * anti-aliased edges give sub-pixel boundaries:
 * - silhouette: everything that is not background (the artwork's footprint)
 * - detail: the dark "ink" inside the footprint (lines, letters, facial features)
 */
import { rasterDefaults } from '@charm-studio/defaults';
import type { Issue, Raster } from './types';

export type BackgroundMode = 'auto' | 'alpha' | 'color' | 'none';

export interface RasterOptions {
  background: BackgroundMode;
  /** Colour distance (0..441) from the border colour that still counts as background. */
  backgroundTolerance: number;
  /** Alpha 0..255 at which a pixel counts as opaque. */
  alphaThreshold: number;
  /** Luminance 0..255 below which a pixel is ink; null = automatic (Otsu). */
  threshold: number | null;
  /** Ink is the light part of the artwork instead of the dark part. */
  invert: boolean;
}

export interface Fields {
  width: number;
  height: number;
  silhouette: Float32Array;
  silhouetteIso: number;
  detail: Float32Array;
  detailIso: number;
  /** Background mode actually used. */
  background: Exclude<BackgroundMode, 'auto'>;
  /** Luminance threshold actually used (0..255). */
  threshold: number;
  /** True when the artwork is a single flat colour, so detail equals the silhouette. */
  singleColour: boolean;
  issues: Issue[];
}

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Luminance of a pixel composited over white paper. */
function paperLum(d: Raster['data'], i: number): number {
  if (d[i + 3] === 255) return lum(d[i]!, d[i + 1]!, d[i + 2]!);
  const a = d[i + 3]! / 255;
  return lum(d[i]!, d[i + 1]!, d[i + 2]!) * a + 255 * (1 - a);
}

function borderIndices(w: number, h: number): number[] {
  const out: number[] = [];
  for (let x = 0; x < w; x++) {
    out.push(x);
    if (h > 1) out.push((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    out.push(y * w);
    if (w > 1) out.push(y * w + w - 1);
  }
  return out;
}

/** Otsu's threshold over a 256-bin histogram. Returns the threshold and the class separation (0..1). */
export function otsu(hist: Float64Array): { t: number; separation: number } {
  let total = 0, sum = 0;
  for (let i = 0; i < 256; i++) {
    total += hist[i]!;
    sum += i * hist[i]!;
  }
  if (total === 0) return { t: 128, separation: 0 };
  const mean = sum / total;
  let variance = 0;
  for (let i = 0; i < 256; i++) variance += hist[i]! * (i - mean) ** 2;
  variance /= total;
  let wB = 0, sumB = 0, best = -1, t = 128;
  for (let i = 0; i < 255; i++) {
    wB += hist[i]!;
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += i * hist[i]!;
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = (wB / total) * (wF / total) * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      t = i + 0.5;
    }
  }
  return { t, separation: variance > 0 ? best / variance : 0 };
}

/**
 * Move a threshold to the midpoint of the two class means (Ridler–Calvard iteration). Otsu's
 * threshold is pulled towards the larger class by anti-aliased edge pixels; the midpoint of the
 * means is where an edge pixel is 50 % covered, so traced boundaries land on the true edge.
 */
export function refineThreshold(hist: Float64Array, t0: number): number {
  let t = t0;
  for (let k = 0; k < 20; k++) {
    let w0 = 0, s0 = 0, w1 = 0, s1 = 0;
    for (let i = 0; i < 256; i++) {
      if (i < t) {
        w0 += hist[i]!;
        s0 += i * hist[i]!;
      } else {
        w1 += hist[i]!;
        s1 += i * hist[i]!;
      }
    }
    if (w0 === 0 || w1 === 0) return t;
    const nt = (s0 / w0 + s1 / w1) / 2;
    if (Math.abs(nt - t) < 0.01) return nt;
    t = nt;
  }
  return t;
}

/** Separable square min or max filter of radius r (van Herk/Gil–Werman would be O(1); a sliding deque is O(n) per pass too). */
function rankFilter(src: Float32Array, w: number, h: number, r: number, max: boolean): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const q = new Int32Array(Math.max(w, h));
  // The numbers of the window lie beside their places, so that no other line of the picture has to be fetched for them.
  const held = new Float32Array(q.length);
  /** `on`: from one line to the next; `along`: from one point of a line to the next. */
  const pass = (from: Float32Array, to: Float32Array, len: number, lines: number, on: number, along: number) => {
    for (let line = 0; line < lines; line++) {
      const start = line * on;
      let head = 0, tail = 0;
      // Window [k - r, k + r]; indices enter at k + r.
      for (let k = -r; k < len; k++) {
        const e = k + r;
        if (e < len) {
          const v = from[start + e * along]!;
          if (max) while (tail > head && v >= held[tail - 1]!) tail--;
          else while (tail > head && v <= held[tail - 1]!) tail--;
          held[tail] = v;
          q[tail++] = e;
        }
        if (k < 0) continue;
        while (q[head]! < k - r) head++;
        to[start + k * along] = held[head]!;
      }
    }
  };
  pass(src, tmp, w, h, w, 1);
  pass(tmp, out, h, w, 1, w);
  return out;
}

/**
 * Layered artwork (line art over coloured fills, e.g. a cartoon with brown horns): the dark side of
 * the histogram splits again into the line art and the mid-tone fills. Returns the line-art
 * threshold, or null for plain two-tone artwork.
 */
export function layeredInkThreshold(hist: Float64Array, t: number): number | null {
  const sub = new Float64Array(256);
  let total = 0;
  for (let i = 0; i < Math.min(256, Math.floor(t)); i++) {
    sub[i] = hist[i]!;
    total += hist[i]!;
  }
  if (total === 0) return null;
  const s = otsu(sub);
  const td = refineThreshold(sub, s.t);
  let w0 = 0, m0 = 0, w1 = 0, m1 = 0;
  for (let i = 0; i < 256; i++) {
    if (i < td) {
      w0 += sub[i]!;
      m0 += i * sub[i]!;
    } else {
      w1 += sub[i]!;
      m1 += i * sub[i]!;
    }
  }
  if (w0 === 0 || w1 === 0) return null;
  m0 /= w0;
  m1 /= w1;
  const d = rasterDefaults.layered;
  // Two well-separated dark groups, each a real share of the dark pixels (not anti-aliased fringes).
  return s.separation >= d.minSeparation && m1 - m0 >= d.minClassGap && w0 / total >= d.minShare && w1 / total >= d.minShare ? td : null;
}

export function computeFields(img: Raster, o: RasterOptions): Fields {
  const { width: w, height: h, data: d } = img;
  if (w < 1 || h < 1 || d.length < w * h * 4) throw new Error('The image is empty or truncated.');
  const n = w * h;
  const issues: Issue[] = [];
  const border = borderIndices(w, h);

  let mode = o.background;
  let transparent = 0;
  for (let i = 0; i < n; i++) if (d[i * 4 + 3]! < o.alphaThreshold) transparent++;
  let borderTransparent = 0;
  for (const i of border) if (d[i * 4 + 3]! < o.alphaThreshold) borderTransparent++;

  // Median border colour (over white), for colour-key background removal.
  const bg = [0, 1, 2].map((c) => {
    const vals = border.map((i) => {
      const a = d[i * 4 + 3]! / 255;
      return d[i * 4 + c]! * a + 255 * (1 - a);
    });
    vals.sort((x, y) => x - y);
    return vals[vals.length >> 1]!;
  }) as [number, number, number];
  const dist = (i: number) => {
    if (d[i + 3] === 255) {
      const r = d[i]! - bg[0], g = d[i + 1]! - bg[1], b = d[i + 2]! - bg[2];
      return Math.sqrt(r * r + g * g + b * b);
    }
    const a = d[i + 3]! / 255;
    const dr = d[i]! * a + 255 * (1 - a) - bg[0];
    const dg = d[i + 1]! * a + 255 * (1 - a) - bg[1];
    const db = d[i + 2]! * a + 255 * (1 - a) - bg[2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  if (mode === 'auto') {
    if (borderTransparent > border.length * 0.05 || transparent > n * 0.01) mode = 'alpha';
    else {
      let near = 0;
      for (const i of border) if (dist(i * 4) <= o.backgroundTolerance) near++;
      mode = near >= border.length * 0.6 ? 'color' : 'none';
    }
  }
  if (mode === 'alpha' && transparent === 0) {
    issues.push({ severity: 'warning', code: 'no-transparency', message: 'The image has no transparent pixels, so transparency cannot separate the artwork from its background.' });
  }
  if (mode === 'none') {
    issues.push({ severity: 'warning', code: 'no-background', message: 'No background was removed: the whole image is treated as artwork. Choose colour background removal if the image has a plain background.' });
  }

  // Silhouette field.
  const sil = new Float32Array(n);
  let silIso = 0.5;
  const isBg = new Uint8Array(n);
  if (mode === 'alpha') {
    for (let i = 0; i < n; i++) {
      sil[i] = d[i * 4 + 3]!;
      if (d[i * 4 + 3]! < o.alphaThreshold) isBg[i] = 1;
    }
    silIso = o.alphaThreshold - 0.5;
  } else if (mode === 'color') {
    // Flood fill from the border through background-coloured pixels (4-connected). Every pixel is measured once.
    const tol = Math.max(1, o.backgroundTolerance), far = new Float64Array(n), stack = new Int32Array(n);
    for (let i = 0; i < n; i++) far[i] = dist(i * 4);
    let top = 0;
    const visit = (j: number) => {
      if (isBg[j] || far[j]! > tol) return;
      isBg[j] = 1;
      stack[top++] = j;
    };
    border.forEach(visit);
    while (top) {
      const i = stack[--top]!, x = i % w;
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < n - w) visit(i + w);
    }
    // Background pixels map to [0, 0.5], foreground to (0.5, 1]; edge pixels interpolate by colour distance.
    for (let i = 0; i < n; i++) {
      const dd = far[i]!;
      sil[i] = isBg[i] ? Math.min(0.5, dd / (2 * tol)) : dd > tol ? Math.min(1, dd / (2 * tol)) : 1;
      if (!isBg[i] && sil[i]! <= 0.5) sil[i] = 0.5001;
    }
  } else {
    sil.fill(1);
  }

  // Detail field: paper luminance inside the footprint, white outside it.
  const pl = new Float32Array(n);
  const hist = new Float64Array(256);
  const opaqueHist = new Float64Array(256);
  let fg = 0;
  for (let i = 0; i < n; i++) {
    const L = isBg[i] ? 255 : paperLum(d, i * 4);
    pl[i] = L;
    if (!isBg[i]) {
      fg++;
      hist[Math.min(255, Math.max(0, Math.round(L)))]! += 1;
      if (d[i * 4 + 3]! >= 250) opaqueHist[Math.round(lum(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!))]! += 1;
    }
  }
  if (fg === 0) {
    issues.push({ severity: 'error', code: 'empty', message: 'No artwork was found: every pixel was classified as background.' });
  }

  // A flat single-colour artwork (common for line art on transparency): anti-aliased fringe pixels
  // would otherwise split into their own "light" class.
  let singleColour = false;
  {
    let tot = 0, s = 0, s2 = 0;
    for (let i = 0; i < 256; i++) {
      tot += opaqueHist[i]!;
      s += i * opaqueHist[i]!;
      s2 += i * i * opaqueHist[i]!;
    }
    const sd = tot > 0 ? Math.sqrt(Math.max(0, s2 / tot - (s / tot) ** 2)) : 0;
    const sep = otsu(hist).separation;
    if (o.threshold === null && (tot > 0 && sd < 12 ? true : sep < 0.5)) singleColour = true;
  }

  let threshold = o.threshold ?? refineThreshold(hist, otsu(hist).t);
  const det = new Float32Array(n);
  let detIso: number;
  const lineArt = !singleColour && !o.invert && o.threshold === null ? layeredInkThreshold(hist, threshold) : null;
  if (lineArt !== null) {
    // Ink is the line art (darker than the line-art threshold), plus thin lines clearly darker than
    // their surroundings among the mid tones (a black top-hat: e.g. ridges drawn on a brown horn).
    // Large mid-tone fills stay flat, so they keep their outlines and inner lines instead of
    // turning into solid blobs.
    const d = rasterDefaults.layered;
    const r = Math.max(2, Math.round(Math.max(w, h) * d.lineRadiusFraction));
    const bgL = rankFilter(rankFilter(pl, w, h, r, true), w, h, r, false);
    const contrast = d.minLineContrast;
    for (let i = 0; i < n; i++) {
      const L = pl[i]!;
      const f1 = lineArt - L;
      const f2 = Math.min(threshold - L, bgL[i]! - L - contrast);
      det[i] = 128 + Math.max(f1, f2);
    }
    detIso = 128;
    issues.push({ severity: 'info', code: 'layered', message: `Line art over coloured fills: the darkest lines (below ${Math.round(lineArt)}) and thin lines drawn on the fills are raised; large mid-tone fills stay flat. Set the threshold by hand to raise the fills too.` });
    threshold = lineArt;
  } else if (singleColour) {
    det.set(sil);
    detIso = silIso;
    threshold = o.threshold ?? 128;
    issues.push({ severity: 'info', code: 'single-colour', message: 'The artwork is a single colour, so its detail is its whole shape.' });
  } else if (!o.invert) {
    // Dark is ink: field 255 − L, inside when above 255 − T.
    for (let i = 0; i < n; i++) det[i] = 255 - pl[i]!;
    detIso = 255 - threshold;
  } else {
    // Light is ink, but only inside the footprint.
    for (let i = 0; i < n; i++) det[i] = isBg[i] ? 0 : pl[i]!;
    detIso = threshold;
  }
  return { width: w, height: h, silhouette: sil, silhouetteIso: silIso, detail: det, detailIso: detIso, background: mode, threshold, singleColour, issues };
}
