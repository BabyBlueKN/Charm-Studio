/**
 * Offline colour segmentation (assignment §4): deterministic k-means in CIE L*a*b* over the
 * artwork's opaque, non-background pixels, then merging of perceptually indistinguishable
 * clusters. The result is a label per pixel and a palette; each label can be traced on its own with
 * the shared contours pipeline (see layers.ts), which keeps the source colour on every region for
 * colour-based selection. No randomness: the same picture always gives the same segmentation.
 */
import type { Raster } from '@charm-studio/contours';

export type Lab = [number, number, number];

export interface PaletteEntry {
  /** Label value in `labels`. */
  label: number;
  lab: Lab;
  /** sRGB hex of the cluster mean, for display and `source.colour`. */
  hex: string;
  pixels: number;
}

export interface Segmentation {
  width: number;
  height: number;
  /** Label per pixel, row-major; -1 = background or transparent. */
  labels: Int16Array;
  palette: PaletteEntry[];
}

export interface SegmentOptions {
  /** Upper bound on colours; fewer are returned when clusters merge. 1–32. */
  colours: number;
  /** Alpha below this counts as transparent background. */
  alphaThreshold: number;
  /** 'border': the dominant colour along the picture border is background (within backgroundDeltaE). */
  background: 'alpha' | 'border' | 'none';
  backgroundDeltaE: number;
  /** Clusters closer than this ΔE (CIE76) are merged. */
  mergeDeltaE: number;
  /** Most pixels sampled to fit the clusters (all pixels are labelled). */
  maxSamples: number;
}

export function defaultSegmentOptions(): SegmentOptions {
  return { colours: 6, alphaThreshold: 128, background: 'border', backgroundDeltaE: 12, mergeDeltaE: 8, maxSamples: 60_000 };
}

const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

/** sRGB 8-bit → CIE L*a*b* (D65). */
export function rgbToLab(r: number, g: number, b: number): Lab {
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, y = 0.2126 * R + 0.7152 * G + 0.0722 * B, z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function labToHex([L, a, b]: Lab): string {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const x = inv(fx) * 0.95047, y = inv(fy), z = inv(fz) * 1.08883;
  const R = 3.2406 * x - 1.5372 * y - 0.4986 * z, G = -0.9689 * x + 1.8758 * y + 0.0415 * z, B = 0.0557 * x - 0.204 * y + 1.057 * z;
  const g = (c: number) => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));
  return '#' + [R, G, B].map((c) => g(c).toString(16).padStart(2, '0')).join('');
}

export const deltaE = (p: Lab, q: Lab) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

/** Dominant border colour (median of opaque border pixels per channel), or null if the border is transparent. */
function borderColour(img: Raster, alphaThreshold: number): Lab | null {
  const ch: number[][] = [[], [], []];
  const take = (x: number, y: number) => {
    const i = (y * img.width + x) * 4;
    if (img.data[i + 3]! >= alphaThreshold) for (let k = 0; k < 3; k++) ch[k]!.push(img.data[i + k]!);
  };
  for (let x = 0; x < img.width; x++) { take(x, 0); take(x, img.height - 1); }
  for (let y = 1; y < img.height - 1; y++) { take(0, y); take(img.width - 1, y); }
  if (ch[0]!.length < (img.width + img.height)) return null; // mostly transparent border
  const med = ch.map((v) => v.sort((a, b) => a - b)[v.length >> 1]!);
  return rgbToLab(med[0]!, med[1]!, med[2]!);
}

export function segmentColours(img: Raster, o: SegmentOptions = defaultSegmentOptions()): Segmentation {
  const k0 = Math.round(o.colours);
  if (!(k0 >= 1 && k0 <= 32)) throw new Error('Choose between 1 and 32 colours');
  const n = img.width * img.height;
  const labs = new Float32Array(n * 3), fg = new Uint8Array(n);
  const bg = o.background === 'border' ? borderColour(img, o.alphaThreshold) : null;
  let count = 0;
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (o.background !== 'none' && img.data[i + 3]! < o.alphaThreshold) continue;
    const lab = rgbToLab(img.data[i]!, img.data[i + 1]!, img.data[i + 2]!);
    if (bg && deltaE(lab, bg) <= o.backgroundDeltaE) continue;
    labs.set(lab, p * 3); fg[p] = 1; count++;
  }
  const labels = new Int16Array(n).fill(-1);
  if (!count) return { width: img.width, height: img.height, labels, palette: [] };
  // Deterministic sample: every s-th foreground pixel.
  const step = Math.max(1, Math.floor(count / o.maxSamples));
  const sample: number[] = [];
  for (let p = 0, c = 0; p < n; p++) if (fg[p] && c++ % step === 0) sample.push(p);
  const at = (p: number): Lab => [labs[p * 3]!, labs[p * 3 + 1]!, labs[p * 3 + 2]!];
  // Farthest-point initialisation from the sample mean.
  const mean: Lab = [0, 0, 0];
  for (const p of sample) { const l = at(p); mean[0] += l[0] / sample.length; mean[1] += l[1] / sample.length; mean[2] += l[2] / sample.length; }
  // First centre: the sample farthest from the mean; then repeatedly the sample farthest from all centres.
  const farthest = (d: (j: number) => number) => { let best = 0, bestD = -1; for (let j = 0; j < sample.length; j++) { const v = d(j); if (v > bestD) { bestD = v; best = j; } } return { best, bestD }; };
  const centres: Lab[] = [at(sample[farthest((j) => deltaE(at(sample[j]!), mean)).best]!)];
  const dist = Float64Array.from(sample, (p) => deltaE(at(p), centres[0]!));
  while (centres.length < k0) {
    const { best, bestD } = farthest((j) => dist[j]!);
    if (bestD < 1e-6) break; // fewer distinct colours than requested
    const c = at(sample[best]!);
    centres.push(c);
    sample.forEach((p, j) => { dist[j] = Math.min(dist[j]!, deltaE(at(p), c)); });
  }
  const nearest = (l: Lab) => { let b = 0, d = Infinity; centres.forEach((c, j) => { const e = deltaE(l, c); if (e < d) { d = e; b = j; } }); return b; };
  for (let it = 0; it < 25; it++) {
    const sum = centres.map(() => [0, 0, 0, 0]);
    for (const p of sample) { const l = at(p), s = sum[nearest(l)]!; s[0]! += l[0]; s[1]! += l[1]; s[2]! += l[2]; s[3]!++; }
    let moved = 0;
    centres.forEach((c, j) => {
      const s = sum[j]!;
      if (!s[3]) return;
      const nc: Lab = [s[0]! / s[3]!, s[1]! / s[3]!, s[2]! / s[3]!];
      moved = Math.max(moved, deltaE(c, nc));
      centres[j] = nc;
    });
    if (moved < 0.05) break;
  }
  // Merge clusters closer than mergeDeltaE (greedy, in order).
  const map = centres.map((_, j) => j);
  for (let j = 0; j < centres.length; j++)
    for (let i = 0; i < j; i++)
      if (map[i] === i && map[j] === j && deltaE(centres[i]!, centres[j]!) < o.mergeDeltaE) map[j] = i;
  const pixels = new Array<number>(centres.length).fill(0), acc = centres.map(() => [0, 0, 0]);
  for (let p = 0; p < n; p++) {
    if (!fg[p]) continue;
    const l = at(p), c = map[nearest(l)]!;
    labels[p] = c; pixels[c]!++;
    acc[c]![0]! += l[0]; acc[c]![1]! += l[1]; acc[c]![2]! += l[2];
  }
  // Renumber surviving clusters by pixel count (largest first), so labels are stable and meaningful.
  const live = centres.map((_, j) => j).filter((j) => pixels[j]! > 0).sort((a, b) => pixels[b]! - pixels[a]! || a - b);
  const renum = new Map(live.map((j, r) => [j, r]));
  for (let p = 0; p < n; p++) if (labels[p]! >= 0) labels[p] = renum.get(labels[p]!)!;
  const palette = live.map((j, r): PaletteEntry => {
    const lab: Lab = [acc[j]![0]! / pixels[j]!, acc[j]![1]! / pixels[j]!, acc[j]![2]! / pixels[j]!];
    return { label: r, lab, hex: labToHex(lab), pixels: pixels[j]! };
  });
  return { width: img.width, height: img.height, labels, palette };
}

/** Merge `from` labels into `into` (user correction); palette counts are updated, colour kept from `into`. */
export function mergeLabels(s: Segmentation, from: readonly number[], into: number): Segmentation {
  if (!s.palette.some((e) => e.label === into)) throw new Error('Unknown colour');
  const drop = new Set(from.filter((l) => l !== into));
  const labels = s.labels.map((l) => (drop.has(l) ? into : l)) as Int16Array;
  const moved = s.palette.filter((e) => drop.has(e.label)).reduce((a, e) => a + e.pixels, 0);
  return { ...s, labels, palette: s.palette.filter((e) => !drop.has(e.label)).map((e) => (e.label === into ? { ...e, pixels: e.pixels + moved } : e)) };
}

/** Black-on-white opaque mask of the given labels, ready for the shared tracer (background 'none', fixed threshold). */
export function labelMask(s: Segmentation, labels: readonly number[]): Raster {
  const want = new Set(labels), data = new Uint8ClampedArray(s.width * s.height * 4);
  for (let p = 0; p < s.labels.length; p++) {
    const v = want.has(s.labels[p]!) ? 0 : 255;
    data[p * 4] = data[p * 4 + 1] = data[p * 4 + 2] = v; data[p * 4 + 3] = 255;
  }
  return { width: s.width, height: s.height, data };
}
