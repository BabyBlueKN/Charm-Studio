/**
 * Stamp backing shapes (spec §13): outlines with an exact width × height bounding box, automatic
 * fitting around the design (which is never scaled or distorted), and the "too small" check for
 * manual sizes. Shapes with points or lobes are rounded so they print cleanly.
 */
import { backingDefaults } from '@charm-studio/defaults';
import { bounds, closing, difference, mapRegions, normalize, opening, regionArea, union } from './clip';
import type { Issue, Region, Ring, Vec2 } from './types';

export type BackingShape = 'auto' | 'pill' | 'rectangle' | 'square' | 'roundedRect' | 'circle' | 'ellipse' | 'star' | 'cloud' | 'heart' | 'custom';
export const BACKING_SHAPES: readonly BackingShape[] = ['auto', 'pill', 'rectangle', 'square', 'roundedRect', 'circle', 'ellipse', 'star', 'cloud', 'heart', 'custom'];

export interface BackingSpec {
  shape: BackingShape;
  /** 'auto': sized around the design; 'manual': the given width and height. */
  sizing: 'auto' | 'manual';
  widthMm: number;
  heightMm: number;
  cornerRadiusMm: number;
  starPoints: number;
  starInnerRatio: number;
  /** Outline for the 'custom' shape (any size; it is scaled uniformly). */
  custom: Region[] | null;
}

export interface BackingFit {
  backing: Region[];
  widthMm: number;
  heightMm: number;
  /** Smallest width × height of this shape that holds the design (auto fit), for warnings. */
  minWidthMm: number;
  minHeightMm: number;
  issues: Issue[];
}

const ARC_TOL = 0.005;
const arcSteps = (r: number, sweep: number) => Math.max(4, Math.ceil(sweep / (2 * Math.acos(Math.max(0, 1 - ARC_TOL / Math.max(r, ARC_TOL))))));

function ellipseRing(rx: number, ry: number): Ring {
  // A multiple of 4 puts vertices on both axes, so the bounding box is exactly 2rx × 2ry.
  const n = Math.ceil(arcSteps(Math.max(rx, ry), 2 * Math.PI) / 4) * 4;
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    out.push([rx * Math.cos(t), ry * Math.sin(t)]);
  }
  return out;
}

function roundedRectRing(w: number, h: number, r: number): Ring {
  r = Math.min(Math.max(0, r), w / 2, h / 2);
  if (r <= 0) return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const out: Ring = [];
  const n = arcSteps(r, Math.PI / 2);
  const corners: [number, number, number][] = [[w / 2 - r, -h / 2 + r, -Math.PI / 2], [w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, Math.PI / 2], [-w / 2 + r, -h / 2 + r, Math.PI]];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= n; i++) {
    const a = a0 + (Math.PI / 2) * (i / n);
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** Scale and centre regions so their bounding box is exactly w × h around the origin. */
function fitBox(rs: Region[], w: number, h: number): Region[] {
  const b = bounds(rs)!;
  const sx = w / (b.max[0] - b.min[0]), sy = h / (b.max[1] - b.min[1]);
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  return mapRegions(rs, ([x, y]) => [(x - cx) * sx, (y - cy) * sy]);
}

/** Round convex tips and concave notches by r (mm), then restore the exact box. */
function rounded(rs: Region[], w: number, h: number, r: number): Region[] {
  const rr = Math.min(r, Math.min(w, h) / 6);
  return rr > 0 ? fitBox(closing(opening(rs, rr), rr), w, h) : rs;
}

function starRegion(w: number, h: number, points: number, inner: number): Region[] {
  const n = Math.max(3, Math.min(24, Math.round(points)));
  const ring: Ring = [];
  for (let i = 0; i < 2 * n; i++) {
    const r = i % 2 === 0 ? 1 : Math.min(0.95, Math.max(0.1, inner));
    const a = Math.PI / 2 + (Math.PI * i) / n;
    ring.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return rounded(fitBox(normalize([{ outer: ring, holes: [] }]), w, h), w, h, backingDefaults.minCornerRadiusMm);
}

function heartRegion(w: number, h: number): Region[] {
  const ring: Ring = [];
  const n = 720;
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    ring.push([16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]);
  }
  return rounded(fitBox(normalize([{ outer: ring, holes: [] }]), w, h), w, h, backingDefaults.minCornerRadiusMm);
}

/**
 * A natural-looking cloud: a flat, softly rounded base with lobes of different sizes on top
 * (largest just right of centre), not a symmetric rounded star.
 */
function cloudRegion(w: number, h: number): Region[] {
  // Unit design about 2.0 × 1.25.
  const lobes: [number, number, number][] = [
    [-0.66, -0.14, 0.34],
    [-0.32, 0.12, 0.42],
    [0.12, 0.26, 0.5],
    [0.55, 0.06, 0.4],
    [0.78, -0.18, 0.26],
  ];
  let shape: Region[] = [{ outer: roundedRectRing(1.7, 0.42, 0.2).map(([x, y]) => [x + 0.04, y - 0.33] as Vec2), holes: [] }];
  for (const [cx, cy, r] of lobes) shape = union(shape, [{ outer: ellipseRing(r, r).map(([x, y]) => [x + cx, y + cy] as Vec2), holes: [] }]);
  const boxed = fitBox(shape, w, h);
  // Soften the notches between lobes a little (they stay visible).
  return fitBox(closing(boxed, Math.min(w, h) * 0.04), w, h);
}

/** The shape's outline, centred on the origin, with a bounding box of exactly w × h (custom: uniform scale to fit). */
export function shapeOutline(spec: BackingSpec, w: number, h: number): Region[] {
  switch (spec.shape) {
    case 'rectangle':
      return [{ outer: roundedRectRing(w, h, 0), holes: [] }];
    case 'square': {
      const s = Math.min(w, h);
      return [{ outer: roundedRectRing(s, s, 0), holes: [] }];
    }
    case 'roundedRect':
      return [{ outer: roundedRectRing(w, h, spec.cornerRadiusMm), holes: [] }];
    case 'pill':
      return [{ outer: roundedRectRing(w, h, Math.min(w, h) / 2), holes: [] }];
    case 'circle': {
      const d = Math.min(w, h);
      return [{ outer: ellipseRing(d / 2, d / 2), holes: [] }];
    }
    case 'ellipse':
      return [{ outer: ellipseRing(w / 2, h / 2), holes: [] }];
    case 'star':
      return starRegion(w, h, spec.starPoints, spec.starInnerRatio);
    case 'heart':
      return heartRegion(w, h);
    case 'cloud':
      return cloudRegion(w, h);
    case 'custom': {
      if (!spec.custom?.length) throw new Error('The custom backing shape has no outline. Import a shape first.');
      const cb = bounds(spec.custom)!;
      const s = Math.min(w / (cb.max[0] - cb.min[0]), h / (cb.max[1] - cb.min[1]));
      return fitBox(spec.custom, (cb.max[0] - cb.min[0]) * s, (cb.max[1] - cb.min[1]) * s);
    }
    case 'auto':
      throw new Error('The automatic backing follows the design; it has no fixed outline.');
  }
}

/** Shapes whose width and height can change independently (others keep their proportions). */
const INDEPENDENT_SIZES = new Set<BackingShape>(['rectangle', 'roundedRect', 'pill', 'ellipse', 'cloud']);

const translate = (rs: Region[], d: Vec2) => mapRegions(rs, ([x, y]) => [x + d[0], y + d[1]]);
const outside = (design: Region[], shape: Region[]) => difference(design, shape).reduce((a, g) => a + Math.abs(regionArea(g)), 0);
/** Contained within 0.001 mm² (Clipper rounding). */
const contains = (shape: Region[], design: Region[]) => outside(design, shape) < 1e-3;

/** Base proportions of the shape for a design box bw × bh; the fit scales these by s ≥ 1. */
function proportions(spec: BackingSpec, bw: number, bh: number, grow: number): [number, number] {
  const m = Math.max(bw, bh);
  switch (spec.shape) {
    case 'rectangle':
      return [bw, bh];
    case 'square':
    case 'circle':
    case 'star':
    case 'heart':
      return [m * grow, m * grow];
    case 'roundedRect':
      return [bw + 2 * (grow - 1) * m, bh + 2 * (grow - 1) * m];
    case 'pill': {
      const hh = bh + 2 * (grow - 1) * m;
      return [bw + hh, hh];
    }
    case 'cloud': {
      // Clouds are wider than tall; text sits in the body below the top lobes.
      const ww = Math.max(bw, bh * 1.4) * grow;
      return [ww, Math.max(bh * grow * 1.35, ww / 1.9)];
    }
    case 'custom': {
      const cb = bounds(spec.custom ?? [])!;
      const aw = cb.max[0] - cb.min[0], ah = cb.max[1] - cb.min[1];
      const s = Math.max(bw / aw, bh / ah) * grow;
      return [aw * s, ah * s];
    }
    default:
      return [bw * grow, bh * grow];
  }
}

/**
 * Fit a backing shape around `design` (already grown by the detail flare and the edge
 * clearance), centred on the design. `accept` (e.g. "the handle recess fits") can ask for a
 * larger backing in auto mode. The design itself is never changed.
 */
export function fitBacking(design: Region[], spec: BackingSpec, accept?: (backing: Region[]) => boolean): BackingFit {
  const b = bounds(design);
  if (!b) throw new Error('The design is empty: there is nothing to fit a backing around.');
  const bw = b.max[0] - b.min[0], bh = b.max[1] - b.min[1];
  const c: Vec2 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];
  const at = (g: number) => {
    const [w, h] = proportions(spec, bw, bh, g);
    return { w, h, shape: translate(shapeOutline(spec, w, h), c) };
  };
  // Smallest growth factor that contains the design (containment is monotone in the factor).
  let hi = 1;
  let best = at(hi);
  if (spec.shape === 'circle') {
    // Exact: the circle about the design centre through its farthest point.
    let r = 0;
    for (const g of design) for (const ring of [g.outer, ...g.holes]) for (const p of ring) r = Math.max(r, Math.hypot(p[0] - c[0], p[1] - c[1]));
    const d = 2 * r + 0.002;
    best = { w: d, h: d, shape: translate(shapeOutline(spec, d, d), c) };
  } else if (spec.shape !== 'rectangle' && !contains(best.shape, design)) {
    while (!contains((best = at((hi *= 1.5))).shape, design)) if (hi > 50) throw new Error('The backing shape cannot hold this design.');
    let lo = hi / 1.5;
    while ((hi - lo) * Math.max(bw, bh) > 0.01) {
      const mid = (lo + hi) / 2;
      const m = at(mid);
      if (contains(m.shape, design)) {
        hi = mid;
        best = m;
      } else lo = mid;
    }
  }
  const minW = best.w, minH = best.h;
  const issues: Issue[] = [];
  /**
   * The smallest larger size, from w × h, that still holds the design and lets the recess fit.
   * Shapes whose width and height are independent grow only the side that needs it when that is
   * enough (a pill around a short name gets taller, not also wider); the smallest area wins.
   */
  const growForRecess = (w0: number, h0: number): typeof best | null => {
    const free = INDEPENDENT_SIZES.has(spec.shape);
    for (let g = 1.02; g <= backingDefaults.maxRecessGrowth + 1e-9; g *= 1.02) {
      const sizes: [number, number][] = free ? [[w0, h0 * g], [w0 * g, h0], [w0 * g, h0 * g]] : [[w0 * g, h0 * g]];
      for (const [w, h] of sizes.sort((a, b) => a[0] * a[1] - b[0] * b[1])) {
        const shape = translate(shapeOutline(spec, w, h), c);
        if (contains(shape, design) && accept!(shape)) return { w, h, shape };
      }
    }
    return null;
  };
  if (spec.sizing === 'manual') {
    const shape = translate(shapeOutline(spec, spec.widthMm, spec.heightMm), c);
    if (!contains(shape, design)) {
      issues.push({
        severity: 'error',
        code: 'backing-too-small',
        message: `The ${spec.widthMm} × ${spec.heightMm} mm backing is too small for the design and its edge clearance. It needs at least ${minW.toFixed(1)} × ${minH.toFixed(1)} mm. Use Auto fit, enlarge the backing, make the text smaller, or reduce the edge clearance.`,
      });
    } else if (accept && !accept(shape)) {
      // A size the user chose is never changed: say which size would hold the recess.
      const need = growForRecess(spec.widthMm, spec.heightMm);
      issues.push({
        severity: 'warning',
        code: 'backing-recess-size',
        message: need
          ? `The handle recess does not fit the ${spec.widthMm} × ${spec.heightMm} mm backing. A ${Math.ceil(need.w * 10) / 10} × ${Math.ceil(need.h * 10) / 10} mm backing holds it, or use Fit the design, which sizes the backing for the recess.`
          : `The handle recess does not fit the ${spec.widthMm} × ${spec.heightMm} mm backing. Use Fit the design, a larger backing, or a smaller recess.`,
      });
    }
    return { backing: shape, widthMm: spec.widthMm, heightMm: spec.heightMm, minWidthMm: minW, minHeightMm: minH, issues };
  }
  if (accept && !accept(best.shape)) {
    // Grow until the recess fits, up to the configured limit.
    const base = best;
    const found = growForRecess(base.w, base.h);
    if (!found) issues.push({ severity: 'warning', code: 'backing-recess-growth', message: `The handle recess does not fit even with a backing ${backingDefaults.maxRecessGrowth}× the fitted size; the recess is left out.` });
    else {
      best = found;
      const how = Math.abs(found.w - base.w) < 1e-9 ? 'made taller' : Math.abs(found.h - base.h) < 1e-9 ? 'made wider' : 'enlarged';
      issues.push({ severity: 'info', code: 'backing-grown-for-recess', message: `The backing was ${how} to ${best.w.toFixed(1)} × ${best.h.toFixed(1)} mm so the handle recess fits.` });
    }
  }
  return { backing: best.shape, widthMm: best.w, heightMm: best.h, minWidthMm: minW, minHeightMm: minH, issues };
}

/**
 * The automatic backing must be one connected piece: if separate words or details leave islands,
 * they are bridged by a closing just large enough to join them (reported).
 */
export function connectBacking(rs: Region[]): { backing: Region[]; bridgedMm: number } {
  if (rs.length <= 1) return { backing: rs, bridgedMm: 0 };
  const b = bounds(rs)!;
  let lo = 0, hi = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1]) / 2;
  if (closing(rs, hi).length > 1) return { backing: rs, bridgedMm: 0 };
  while (hi - lo > 0.05) {
    const mid = (lo + hi) / 2;
    if (closing(rs, mid).length === 1) hi = mid;
    else lo = mid;
  }
  // A little more than the bare minimum, so the bridge is a real wall rather than a sliver.
  const r = hi + 1;
  return { backing: union(rs, closing(rs, r)), bridgedMm: r };
}
