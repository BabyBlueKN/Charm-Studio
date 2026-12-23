/**
 * Local feature-width analysis (spec §8.3) by mathematical morphology on exact polygons.
 *
 * - A part of shape A is thinner than w where a disk of diameter w does not fit inside A:
 *   thin(A, w) = A − opening(A, w/2).
 * - A gap is narrower than g where a disk of diameter g does not fit in the empty space:
 *   narrow(A, g) = closing(A, g/2) − A. This covers gaps between separate features and letter
 *   counters alike.
 *
 * Opening also trims the tips of convex corners (and closing fills concave corners), which are not
 * thin strokes. A fragment only counts when part of it lies farther than a quarter of w (or g) from
 * the material a disk can reach, which keeps right-angle corners out and keeps genuinely thin
 * spurs, strokes and sharp spikes in.
 */
import { bounds, countHoles, difference, intersection, offset as exactOffset, rect, regionArea, searchOffset, totalArea, touching } from './clip';
import type { Issue, Region } from './types';

/** Numerical slack so a stroke exactly w wide is not reported as thinner than w. */
const EPS = 0.002;

/** With a tolerance given, parts are looked for or reported: the fast offset does, within that tolerance. Without one, as ever. */
const offset = (rs: Region[], d: number, tol?: number) => (tol ? searchOffset(rs, d, tol) : exactOffset(rs, d));
/** Tolerance of the report on widths (mm). */
const REPORT_TOL = 0.002;
const opening = (rs: Region[], r: number, tol?: number) => offset(offset(rs, -r, tol), r, tol);
const closing = (rs: Region[], r: number, tol?: number) => offset(offset(rs, r, tol), -r, tol);

export function thinParts(rs: Region[], w: number, arcToleranceMm?: number): Region[] {
  return rs.length === 0 || w <= 0 ? [] : thinnerThan(rs, opening(rs, Math.max(0, w / 2 - EPS), arcToleranceMm), w, arcToleranceMm);
}

/** `thinParts`, with the opened artwork already made. */
function thinnerThan(rs: Region[], open: Region[], w: number, arcToleranceMm?: number): Region[] {
  const t = difference(rs, open);
  if (t.length === 0) return [];
  const sig = difference(t, offset(open, 0.25 * w, arcToleranceMm));
  return touching(t, sig, 1e-5);
}

/**
 * Thin parts (from `thinParts`) that are only the tip of a sharp corner on a thick stroke: they
 * hang on full-width material on one side and end less than `w` away from it. Printing rounds such
 * a corner a little; no stroke is lost. A hairline between two thick parts touches both, and a thin
 * stroke or tail reaches farther, so neither is a corner tip. Parts can hang together by slivers a
 * few thousandths of a millimetre wide along an edge, so each piece is judged without them.
 */
export function cornerTips(rs: Region[], thin: Region[], w: number, arcToleranceMm?: number, open = thin.length ? opening(rs, Math.max(0, w / 2 - EPS), arcToleranceMm) : []): Region[] {
  if (!thin.length) return [];
  if (!open.length) return [];
  // With a tolerance given, only what lies near the thin parts is worked with: it alone decides.
  if (arcToleranceMm) {
    open = intersection(open, thin.map((x) => { const b = bounds([x])!, p = 1.5 * w; return rect(b.min[0] - p, b.min[1] - p, b.max[0] + p, b.max[1] + p); }));
    if (!open.length) return [];
  }
  const beyond = difference(thin, offset(open, w, arcToleranceMm));
  // Only what is near a piece is compared with it: the rest cannot touch it, and there can be a lot of it.
  const boxes = open.map((r) => bounds([r])!);
  const oneSided = (piece: Region) => {
    const wide = offset([piece], 4 * EPS, arcToleranceMm), b = bounds(wide);
    const near = open.filter((_, i) => b && [0, 1].every((k) => boxes[i]!.min[k]! <= b.max[k]! && boxes[i]!.max[k]! >= b.min[k]!));
    return intersection(wide, near).filter((c) => totalArea([c]) > 1e-6).length === 1;
  };
  return thin.filter((g) => {
    if (beyond.length && touching([g], beyond, 1e-5).length) return false;
    const pieces = opening([g], 2 * EPS, arcToleranceMm);
    return pieces.length > 0 && pieces.every(oneSided);
  });
}

/** Parts thinner than `w` that are strokes: `thinParts` without the tips of sharp corners. */
export function thinLines(rs: Region[], w: number, arcToleranceMm?: number): Region[] {
  if (rs.length === 0 || w <= 0) return [];
  const open = opening(rs, Math.max(0, w / 2 - EPS), arcToleranceMm), thin = thinnerThan(rs, open, w, arcToleranceMm);
  const tips = new Set(cornerTips(rs, thin, w, arcToleranceMm, open));
  return thin.filter((g) => !tips.has(g));
}

/** Gaps narrower than `g` between lines: `narrowGaps` without the ends of sharp notches, such as the top of a heart. */
export const crowdedGaps = (rs: Region[], g: number, arcToleranceMm?: number): Region[] => betweenLines(rs, narrowGaps(rs, g, arcToleranceMm), g, arcToleranceMm);

function betweenLines(rs: Region[], gaps: Region[], g: number, arcToleranceMm?: number): Region[] {
  if (!gaps.length) return [];
  // Only the space around a gap decides what it is; the whole picture takes several times as long.
  const pad = 2.5 * g, around = gaps.map((x) => { const b = bounds([x])!; return rect(b.min[0] - pad, b.min[1] - pad, b.max[0] + pad, b.max[1] + pad); });
  const notches = new Set(cornerTips(difference(around, rs), gaps, g, arcToleranceMm));
  return gaps.filter((x) => !notches.has(x));
}

/**
 * The artwork without its parts thinner than `w` (as `thinParts` finds them): what cannot be
 * printed is taken out, everything at full width is kept exactly. Crumbs left detached from any
 * full-width part are dropped too. Removes artwork: only on request, never by default.
 */
export function removeThinParts(rs: Region[], w: number, arcToleranceMm?: number): { regions: Region[]; removed: Region[] } {
  const thin = thinParts(rs, w, arcToleranceMm);
  if (!thin.length) return { regions: rs, removed: [] };
  const open = opening(rs, Math.max(0, w / 2 - EPS), arcToleranceMm);
  // A hair wider than the thin parts, so no zero-width seam of them is left on the cut edge.
  const regions = touching(difference(rs, offset(thin, 0.001)), open, 1e-5);
  return { regions, removed: difference(rs, regions) };
}

export function narrowGaps(rs: Region[], g: number, arcToleranceMm?: number): Region[] {
  if (rs.length === 0 || g <= 0) return [];
  const r = Math.max(0, g / 2 - EPS);
  const closed = closing(rs, r, arcToleranceMm), n = difference(closed, rs);
  if (n.length === 0) return [];
  // Everything outside the closed artwork is wide free space: a gap that matters reaches deeper in than its edge.
  const sig = intersection(n, offset(closed, -0.25 * g, arcToleranceMm));
  return touching(n, sig, 1e-5);
}

/** Perimeter of a region, holes included. */
function perimeter(g: Region): number {
  let p = 0;
  for (const r of [g.outer, ...g.holes]) for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!;
    p += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return p;
}

/**
 * Typical width of a thin part or gap: 2 × area ÷ perimeter, which is exactly the width of a long
 * strip. (The narrowest point is not used: every pointed tip narrows to zero, which says nothing
 * about how thin the strokes of the design are.)
 */
export const typicalWidth = (g: Region) => (2 * Math.abs(regionArea(g))) / Math.max(1e-12, perimeter(g));

export interface WidthAnalysisOptions {
  minFeatureWidthMm: number;
  minGapMm: number;
  /** Nozzle of the selected printer, to flag features that print as a single line. */
  nozzleMm?: number;
  /** Leave out the very tips of sharp corners on thick lines (`thinLines`). */
  sharpCorners?: boolean;
}

export interface WidthAnalysis {
  /** Parts thinner than the minimum feature width. */
  thin: Region[];
  /** Gaps and counters narrower than the minimum gap. */
  narrowGaps: Region[];
  /** Typical width of each thin part (same order as `thin`). */
  thinWidthsMm: number[];
  /** Typical width of each narrow gap (same order as `narrowGaps`). */
  gapWidthsMm: number[];
  /** Thinnest typical stroke width among the thin parts; null when nothing is thin. */
  minWidthMm: number | null;
  /** Narrowest typical gap width; null when no gap is narrow. */
  minGapMm: number | null;
  holes: number;
  issues: Issue[];
}

export function analyzeWidths(rs: Region[], o: WidthAnalysisOptions): WidthAnalysis {
  const issues: Issue[] = [];
  const thin = (o.sharpCorners ? thinLines : thinParts)(rs, o.minFeatureWidthMm, REPORT_TOL);
  const gaps = narrowGaps(rs, o.minGapMm, REPORT_TOL);
  const thinWidths = thin.map(typicalWidth);
  const gapWidths = gaps.map(typicalWidth);
  const minWidth = thinWidths.length ? Math.min(...thinWidths) : null;
  const minGap = gapWidths.length ? Math.min(...gapWidths) : null;
  // A sharp notch closes at its end because that is its shape: nothing there can merge that should not.
  const crowded = betweenLines(rs, gaps, o.minGapMm, REPORT_TOL);
  if (thin.length && minWidth !== null) {
    issues.push({
      severity: 'warning',
      code: 'thin',
      message: `${thin.length} part${thin.length === 1 ? ' is' : 's are'} thinner than the ${fmt(o.minFeatureWidthMm)} mm minimum (thinnest strokes about ${fmt(minWidth)} mm wide).`,
    });
  }
  if (crowded.length) {
    issues.push({
      severity: 'warning',
      code: 'narrow-gap',
      message: `${crowded.length} gap${crowded.length === 1 ? ' is' : 's are'} narrower than ${fmt(o.minGapMm)} mm (narrowest about ${fmt(Math.min(...crowded.map(typicalWidth)))} mm); neighbouring details may merge when printed or pressed.`,
    });
  }
  if (o.nozzleMm && o.nozzleMm > 0) {
    const narrowest = minWidth ?? o.minFeatureWidthMm;
    if (narrowest < 2 * o.nozzleMm) {
      issues.push({
        severity: 'warning',
        code: 'nozzle',
        message: `Features narrower than ${fmt(2 * o.nozzleMm)} mm (two ${fmt(o.nozzleMm)} mm nozzle lines) may print as a single line or be skipped by the slicer.`,
      });
    }
  }
  return { thin, narrowGaps: gaps, thinWidthsMm: thinWidths, gapWidthsMm: gapWidths, minWidthMm: minWidth, minGapMm: minGap, holes: countHoles(rs), issues };
}

export const fmt = (x: number) => (Math.round(x * 100) / 100).toString();
export { totalArea };
