/**
 * Artwork import pipeline: PNG pixels or SVG text → validated, millimetre-scaled regions.
 *
 * Output coordinates are millimetres, y up, centred on the origin. `detail` is the artwork's ink
 * (with its holes and counters); `silhouette` is the outer footprint (outer boundaries only), the
 * basis for cutters and contoured backings.
 */
import { contourDefaults } from '@charm-studio/defaults';
import { bounds, countHoles, countPoints, mapRegions, normalize, opening, regionArea, ringArea, ringsToRegions, totalArea, union, SCALE } from './clip';
import { insideBorder } from './border';
import { applyAreaEdits, type AreaEdit } from './edits';
import { computeFields, type BackgroundMode } from './raster';
import { fairRings, type FairOptions } from './fair';
import { faintLines } from './faint';
import { redrawn, type Drawing } from './redraw';
import { settleOutline, trimFringe } from './settle';
import { cornerAnalysis, simplifyRing } from './smooth';
import { importSvg } from './svg';
import { marchingSquares } from './trace';
import type { Bounds2, Issue, Raster, Region, Ring, Vec2 } from './types';
import { validateRegions, type ValidationReport } from './validate';

export type SizeSpec = { mode: 'fit'; longestMm: number } | { mode: 'box'; widthMm: number; heightMm: number } | { mode: 'native' };

export interface ContourOptions {
  background: BackgroundMode;
  backgroundTolerance: number;
  alphaThreshold: number;
  threshold: number | null;
  invert: boolean;
  /** 0..1; for pictures, and for SVG paths that are traced polygons (true curves are kept as drawn). */
  smoothing: number;
  cornerAngleDeg: number;
  simplifyMm: number;
  noiseAreaMm2: number;
  size: SizeSpec;
  /** Raster only: areas removed or added after detection, in source pixels, applied in order. */
  edits?: readonly AreaEdit[];
  /** Raster only: look for the border of a sticker (border.ts) and leave it out; `keep`: only say that there is one. Without it nobody looks. */
  stickerBorder?: 'leave-out' | 'keep';
  /** Raster only: draw thin lines anew, as with a pen (redraw.ts), instead of as their pixels were traced. */
  redraw?: boolean;
}

export function defaultContourOptions(): ContourOptions {
  const d = contourDefaults;
  return {
    background: 'auto',
    backgroundTolerance: d.backgroundTolerance,
    alphaThreshold: d.alphaThreshold,
    threshold: d.threshold,
    invert: false,
    smoothing: d.smoothing,
    cornerAngleDeg: d.cornerAngleDeg,
    simplifyMm: d.simplifyMm,
    noiseAreaMm2: d.noiseAreaMm2,
    size: { mode: 'fit', longestMm: d.targetLongestMm },
  };
}

export interface Artwork {
  source: 'png' | 'svg';
  /** How the traced edges were made fair (null: true curves of an SVG, or no smoothing); also for what is added to them. */
  fair: FairOptions | null;
  detail: Region[];
  silhouette: Region[];
  widthMm: number;
  heightMm: number;
  /** Millimetres per source pixel (PNG) or per SVG millimetre, along x and y. */
  scale: [number, number];
  /**
   * Raster only: the source pixel position (x right, y down) that lands on the origin, so
   * mm = [(px - x0) · scale[0], -(py - y0) · scale[1]].
   */
  pixelOrigin?: Vec2;
  /** Raster only: background mode and ink threshold actually used. */
  background?: Exclude<BackgroundMode, 'auto'>;
  threshold?: number;
  /** Raster only: the picture has the border of a sticker, and whether it is in `detail`. */
  stickerBorder?: 'left-out' | 'kept';
  /** The lines `detail` was drawn from (`redraw`), to draw them thicker; only while a picture is worked on. */
  drawing?: Drawing;
  stats: { regions: number; holes: number; points: number; silhouetteRegions: number };
  validation: ValidationReport;
  issues: Issue[];
}

/** Drop specks and pinholes smaller than `minArea` (mm²). */
export function removeNoise(rs: Region[], minArea: number): { regions: Region[]; specks: number; pinholes: number } {
  if (minArea <= 0) return { regions: rs, specks: 0, pinholes: 0 };
  let specks = 0, pinholes = 0;
  const out: Region[] = [];
  for (const g of rs) {
    if (Math.abs(ringArea(g.outer)) - 0 < minArea && regionArea(g) < minArea) {
      specks++;
      continue;
    }
    const holes = g.holes.filter((h) => {
      const keep = Math.abs(ringArea(h)) >= minArea;
      if (!keep) pinholes++;
      return keep;
    });
    out.push({ outer: g.outer, holes });
  }
  return { regions: out, specks, pinholes };
}

/** Separate boundaries that touch at single points (they make invalid solid faces). Moves geometry by at most 0.0005 mm. */
function repair(rs: Region[]): { regions: Region[]; report: ValidationReport; repaired: boolean } {
  const report = validateRegions(rs);
  if (report.touchings === 0 && report.valid) return { regions: rs, report, repaired: false };
  let fixed = opening(normalize(rs), 0.0005);
  // Many rings that nearly touch: the engine can give a hole to the wrong shape. The rings are right, so they are sorted anew.
  if (Math.abs(totalArea(fixed) - totalArea(rs)) > 0.01 * totalArea(rs)) fixed = ringsToRegions(fixed.flatMap((g) => [g.outer, ...g.holes]));
  const r2 = validateRegions(fixed);
  if (r2.issues.length <= report.issues.length) return { regions: fixed, report: r2, repaired: true };
  return { regions: rs, report, repaired: false };
}

function sizeTransform(b: Bounds2, size: SizeSpec, unitMm: [number, number]): { sx: number; sy: number; cx: number; cy: number } {
  const w = (b.max[0] - b.min[0]) * unitMm[0];
  const h = (b.max[1] - b.min[1]) * unitMm[1];
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  if (size.mode === 'box' && w > 0 && h > 0) return { sx: (size.widthMm / w) * unitMm[0], sy: (size.heightMm / h) * unitMm[1], cx, cy };
  if (size.mode === 'fit' && Math.max(w, h) > 0) {
    const k = size.longestMm / Math.max(w, h);
    return { sx: k * unitMm[0], sy: k * unitMm[1], cx, cy };
  }
  return { sx: unitMm[0], sy: unitMm[1], cx, cy };
}

function finish(source: 'png' | 'svg', detail: Region[], silhouette: Region[], scale: [number, number], issues: Issue[], o: ContourOptions, extra: Partial<Artwork> = {}): Artwork {
  const nd = removeNoise(detail, o.noiseAreaMm2);
  const ns = removeNoise(silhouette, o.noiseAreaMm2);
  if (nd.specks + nd.pinholes > 0) {
    issues.push({ severity: 'info', code: 'noise', message: `Removed ${nd.specks} speck${nd.specks === 1 ? '' : 's'} and filled ${nd.pinholes} pinhole${nd.pinholes === 1 ? '' : 's'} smaller than ${o.noiseAreaMm2} mm².` });
  }
  const d = repair(nd.regions);
  const s = repair(ns.regions.map((g) => ({ outer: g.outer, holes: [] })));
  if (d.repaired || s.repaired) issues.push({ severity: 'info', code: 'repaired', message: 'Boundaries that touched at single points were separated (by less than 0.001 mm).' });
  for (const i of d.report.issues) issues.push({ ...i, message: `Detail: ${i.message}` });
  for (const i of s.report.issues) issues.push({ ...i, message: `Outline: ${i.message}` });
  // Smoothing and simplification move extreme points by a few hundredths of a pixel: restore the
  // requested size exactly (a uniform correction, well under 1 %).
  const ex = exactSize(d.regions, s.regions, o.size);
  d.regions = ex.detail;
  s.regions = ex.silhouette;
  // The centring shift happened in millimetres at the first scale: carry it back to pixels.
  const po = extra.pixelOrigin;
  if (po) extra = { ...extra, pixelOrigin: [po[0] + ex.cx / scale[0], po[1] - ex.cy / scale[1]] };
  if (extra.drawing) {
    const at = (p: Vec2): Vec2 => [(p[0] - ex.cx) * ex.kx, (p[1] - ex.cy) * ex.ky], k = Math.sqrt(ex.kx * ex.ky);
    extra = { ...extra, drawing: scaledDrawing(extra.drawing, at, k) };
  }
  scale = [scale[0] * ex.kx, scale[1] * ex.ky];
  const b = bounds(s.regions) ?? bounds(d.regions);
  if (d.regions.length === 0 && !issues.some((i) => i.code === 'empty')) issues.push({ severity: 'error', code: 'empty', message: 'No artwork remained after background and noise removal.' });
  return {
    source,
    fair: null,
    detail: d.regions,
    silhouette: s.regions,
    widthMm: b ? b.max[0] - b.min[0] : 0,
    heightMm: b ? b.max[1] - b.min[1] : 0,
    scale,
    stats: { regions: d.regions.length, holes: countHoles(d.regions), points: countPoints(d.regions), silhouetteRegions: s.regions.length },
    validation: d.report,
    issues,
    ...extra,
  };
}

/** Remove outer rings (specks) and hole rings (pinholes) smaller than `minArea`, before rings become regions. */
function dropSpecks(rings: Ring[], minArea: number): Ring[] {
  // Every ring smaller than the noise area goes: a speck if it is an outer boundary, a pinhole if
  // it is a hole (removing a hole ring under the even-odd rule fills it).
  return rings.filter((r) => Math.abs(ringArea(r)) >= minArea);
}

/** How closely fair curves follow a trace whose steps are `grainMm` long; null when smoothing is off. */
export function fairOptions(grainMm: number, o: Pick<ContourOptions, 'smoothing' | 'cornerAngleDeg'>): FairOptions | null {
  const k = 2 * Math.max(0, Math.min(1, o.smoothing)), d = contourDefaults.fair;
  if (k === 0) return null;
  return {
    grainMm,
    toleranceMm: Math.max(Math.min(d.toleranceGrains * grainMm, d.maxToleranceMm), d.leastToleranceGrains * grainMm) * k,
    waveMm: Math.min(d.waveGrains * grainMm, d.maxWaveMm) * k,
    cornerAngleDeg: o.cornerAngleDeg,
    raggedMm: d.raggedMm * Math.min(1, k),
    sagMm: d.sagMm,
    turnDeg: d.turnDeg,
    pieceMm: d.pieceMm,
  };
}

/** Fair curves for growth on artwork that is not traced from a picture: as at the size of a usual import. */
export const usualFair = (o: Pick<ContourOptions, 'smoothing' | 'cornerAngleDeg'> = contourDefaults) => fairOptions(contourDefaults.targetLongestMm / contourDefaults.fair.svgGrains, o);

/** The footprint of traced artwork whose lines were widened: it takes over their outer edge, so the two do not cross. */
export function settleFootprint(a: Pick<Artwork, 'silhouette' | 'fair'>, detail: Region[]): Region[] {
  return a.fair ? settleOutline(a.silhouette, detail, contourDefaults.fair.settleGrains * a.fair.grainMm, a.fair) : a.silhouette;
}

/** Scale (about the footprint centre) so the footprint is exactly the requested size. */
function exactSize(detail: Region[], silhouette: Region[], size: SizeSpec): { detail: Region[]; silhouette: Region[]; kx: number; ky: number; cx: number; cy: number } {
  const b = bounds(silhouette) ?? bounds(detail);
  if (!b || size.mode === 'native') return { detail, silhouette, kx: 1, ky: 1, cx: 0, cy: 0 };
  const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
  let kx = 1, ky = 1;
  if (size.mode === 'fit' && Math.max(w, h) > 0) kx = ky = size.longestMm / Math.max(w, h);
  if (size.mode === 'box' && w > 0 && h > 0) {
    kx = size.widthMm / w;
    ky = size.heightMm / h;
  }
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  const f = (p: Vec2): Vec2 => [(p[0] - cx) * kx, (p[1] - cy) * ky];
  return { detail: mapRegions(detail, f), silhouette: mapRegions(silhouette, f), kx, ky, cx, cy };
}

function ringBounds(rings: Ring[]): Bounds2 | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  return minX <= maxX ? { min: [minX, minY], max: [maxX, maxY] } : null;
}

/** Trace a decoded raster image (RGBA). */
export function traceRaster(img: Raster, o: ContourOptions): Artwork {
  return sizeRaster(tracePixels(img, o), o);
}

/** The lines of a trace drawn anew at the one size at which that is done, by all that they depend on. `drawing` null: the traced edges are kept. */
export interface Redrawn { of: string; regions: Region[]; drawing: Drawing | null }

/** Pixel-space rings are independent of physical size. Keep noise filtering in sizeRaster. */
export function tracePixels(img: Raster, o: ContourOptions) {
  const limit = contourDefaults.limits.maxPixels;
  if (img.width * img.height > limit) throw new Error(`The image has ${(img.width * img.height / 1e6).toFixed(1)} megapixels; the limit is ${limit / 1e6}. Reduce its resolution first.`);
  const f = computeFields(img, o);
  if (o.edits?.length) applyAreaEdits(f, o.edits);
  const detail = marchingSquares(o.redraw ? faintLines(f) : f.detail, f.width, f.height, f.detailIso);
  const silhouette = f.singleColour ? detail : marchingSquares(f.silhouette, f.width, f.height, f.silhouetteIso);
  const inner = o.stickerBorder ? insideBorder(detail) : null, out = !!inner && o.stickerBorder === 'leave-out';
  return { ...(out ? inner : { detail, silhouette }), singleColour: f.singleColour, issues: f.issues, background: f.background, threshold: f.threshold, stickerBorder: inner ? (out ? 'left-out' as const : 'kept' as const) : undefined, redrawn: [] as Redrawn[] };
}

/** The outer edge of a trace at its size, for whoever waits: known long before the lines are drawn anew. */
export function traceOutline(f: Pick<Traced, 'silhouette'>, o: Pick<ContourOptions, 'size' | 'noiseAreaMm2'>): Region[] {
  const b = ringBounds(f.silhouette);
  if (!b) return [];
  const t = sizeTransform(b, o.size, [1, 1]);
  const rings = dropSpecks(f.silhouette, o.noiseAreaMm2 / (t.sx * t.sy)).map((r) => simplifyRing(r.map((p): Vec2 => [(p[0] - t.cx) * t.sx, -(p[1] - t.cy) * t.sy]), 0.05, []));
  return union(ringsToRegions(rings.filter((r) => r.length > 2)).map((g) => ({ outer: g.outer, holes: [] })), []);
}

export type Traced = ReturnType<typeof tracePixels>;

/** `f` keeps the lines that were drawn anew, for the next size. */
export function sizeRaster(f: Traced, o: ContourOptions): Artwork {
  const issues = [...f.issues];
  let rawDet = f.detail;
  let rawSil = f.silhouette;
  // Specks outside the artwork would enlarge the footprint used for sizing: drop them first, at
  // the provisional scale, then size from what remains.
  const b0 = ringBounds(rawSil) ?? ringBounds(rawDet);
  if (b0 && o.noiseAreaMm2 > 0) {
    const t0 = sizeTransform(b0, o.size, [1, 1]);
    const minPx = o.noiseAreaMm2 / (t0.sx * t0.sy);
    const before = rawDet.length;
    rawDet = dropSpecks(rawDet, minPx);
    rawSil = f.singleColour ? rawDet : dropSpecks(rawSil, minPx);
    const dropped = before - rawDet.length;
    if (dropped > 0) issues.push({ severity: 'info', code: 'noise', message: `Removed ${dropped} speck${dropped === 1 ? '' : 's'} or pinhole${dropped === 1 ? '' : 's'} smaller than ${o.noiseAreaMm2} mm².` });
  }
  const b = ringBounds(rawSil) ?? ringBounds(rawDet);
  if (!b) return finish('png', [], [], [1, 1], [...issues.filter((i) => i.code !== 'empty'), { severity: 'error', code: 'empty', message: 'No artwork was found in the image.' }], o);
  // Pixels are square: 1 px = 1 unit before sizing.
  const t = sizeTransform(b, o.size, [1, 1]);
  const fair = fairOptions(Math.sqrt(Math.abs(t.sx * t.sy)), o);
  /** The traced edges, `k` times as large as asked for. */
  const finalizeAt = (raw: Ring[], k: number, fair: FairOptions | null) => {
    const sx = t.sx * k, sy = t.sy * k, plain = (r: Ring) => simplifyRing(r, o.simplifyMm, r.length >= 8 ? cornerAnalysis(r, o.cornerAngleDeg, 2 * Math.sqrt(Math.abs(sx * sy))).anchors : []);
    const rings = raw.map((r) => r.map((p): Vec2 => [(p[0] - t.cx) * sx, -(p[1] - t.cy) * sy]));
    return ringsToRegions(fair ? fairRings(rings, fair, plain) : rings.map(plain));
  };
  const finalize = (raw: Ring[]) => finalizeAt(raw, 1, fair);
  // Lines are drawn anew at one size, whatever size is asked for: some limits are in millimetres, and the same picture has to give the same lines.
  // That takes longer than all the rest here, so they are kept for the next size. The scales are compared to the last digit: they come out as one of
  // two or three neighbouring numbers, and at a place where the drawing could go either way even that decides (0.09 mm on the jumpsuit).
  const anewAt = () => {
    const k = contourDefaults.redraw.sizeMm / Math.max((b.max[0] - b.min[0]) * t.sx, (b.max[1] - b.min[1]) * t.sy);
    const of = JSON.stringify([t.sx * k, t.sy * k, fair!.grainMm * k, t.cx, t.cy, rawDet.length, o.smoothing, o.cornerAngleDeg, o.simplifyMm]);
    let r = f.redrawn.find((x) => x.of === of);
    if (!r) {
      const fine = fairOptions(fair!.grainMm * k, o)!, { regions, drawing } = redrawn(finalizeAt(rawDet, k, fine), fine);
      f.redrawn.push(r = { of, regions: drawing ? regions : [], drawing });
    }
    const at = (p: Vec2): Vec2 => [p[0] / k, p[1] / k];
    return r.drawing && { regions: mapRegions(r.regions, at), drawing: scaledDrawing(r.drawing, at, 1 / k) };
  };
  const anew = o.redraw && fair ? anewAt() : null, detail = anew?.regions ?? finalize(rawDet);
  const silAll = f.singleColour ? detail : finalize(fair ? trimFringe(ringsToRegions(rawSil), 1).map((g) => g.outer) : rawSil);
  let silhouette = union(silAll.map((g) => ({ outer: g.outer, holes: [] })), []);
  if (fair && !f.singleColour) silhouette = settleOutline(silhouette, detail, contourDefaults.fair.settleGrains * fair.grainMm, fair);
  return finish('png', detail, silhouette, [t.sx, t.sy], issues, o, { fair, background: f.background, threshold: f.threshold, stickerBorder: f.stickerBorder, pixelOrigin: [t.cx, t.cy], ...(anew ? { drawing: anew.drawing } : {}) });
}

/** Lines at another size. */
const scaledDrawing = (d: Drawing, at: (p: Vec2) => Vec2, k: number): Drawing => ({ strokes: d.strokes.map((x) => ({ ...x, p: x.p.map(at), half: x.half.map((h) => h * k), usual: x.usual * k })), areas: mapRegions(d.areas, at) });

/** Import SVG text. */
export function importSvgArtwork(text: string, o: ContourOptions): Artwork {
  const d = contourDefaults;
  const longest = o.size.mode === 'fit' ? o.size.longestMm : o.size.mode === 'box' ? Math.max(o.size.widthMm, o.size.heightMm) : d.targetLongestMm;
  const fair = fairOptions(longest / d.fair.svgGrains, o);
  const res = importSvg(text, {
    fair,
    flatteningMm: d.svgFlatteningMm,
    targetLongestMm: o.size.mode === 'fit' ? o.size.longestMm : o.size.mode === 'box' ? Math.max(o.size.widthMm, o.size.heightMm) : null,
    threshold: o.threshold,
    invert: o.invert,
    removeBackground: o.background !== 'none',
    limits: d.limits,
  });
  const issues = [...res.issues];
  if (o.size.mode === 'native' && !res.physicalSize) issues.push({ severity: 'warning', code: 'svg-native-size', message: 'The SVG does not state a physical size, so its native size is a guess (96 units per inch).' });
  const b = bounds(res.silhouette) ?? bounds(res.detail);
  if (!b) return finish('svg', [], [], [1, 1], issues, o);
  const t = sizeTransform(b, o.size, [1, 1]);
  // A faired edge is laid on the grid that every later step works on, so that none of them moves it by a rounding.
  const grid = (v: number) => (res.faired ? Math.round(v * SCALE) / SCALE : v);
  const f = (p: Vec2): Vec2 => [grid((p[0] - t.cx) * t.sx), grid((p[1] - t.cy) * t.sy)];
  const detail = mapRegions(res.detail, f);
  let silhouette = mapRegions(res.silhouette, f);
  if (fair && res.faired) silhouette = settleOutline(silhouette, detail, d.fair.settleGrains * fair.grainMm, fair);
  return finish('svg', detail, silhouette, [t.sx, t.sy], issues, o, { fair: res.faired ? fair : null });
}
