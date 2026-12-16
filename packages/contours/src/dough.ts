/**
 * "Will it cut?" (W-29): parts of the cookie itself that are so narrow that the dough may tear.
 * Works on the cookie's outline (the cutter's inside edge). Advice only: nothing is refused, and
 * nothing changes unless the user asks for it.
 */
import { contourDefaults, doughAdvice } from '@charm-studio/defaults';
import { thinParts } from './analysis';
import { difference, offset, opening, simplify, totalArea, touching, union } from './clip';
import { medialEnvelope } from './medial';
import type { Region } from './types';

/** Search arcs (mm): dough does not need more. */
const TOL = 0.02;
const EPS = 0.002;
const filled = (rs: Region[]): Region[] => union(rs.map((g) => ({ outer: g.outer, holes: [] })), []);

/**
 * Parts narrower than `w` that the dough has to hold together or lift out: a neck between two wider
 * parts, a long thin arm, or a whole piece that is thin. The tips of ordinary points (a star, a
 * heart) are narrow too, but short and held by what is behind them, so they are not reported.
 */
export function thinDough(outline: Region[], w: number = doughAdvice.minWidthMm): Region[] {
  const solid = filled(outline);
  const thin = thinParts(solid, w, TOL);
  if (!thin.length) return [];
  const wide = opening(solid, Math.max(0, w / 2 - EPS), TOL);
  const held = offset(wide, doughAdvice.armLengthFactor * w, TOL);
  return thin.filter((g) => totalArea(difference([g], held)) > 1e-3 || touching(wide, offset([g], 0.01), 1e-9).length > 1);
}

/** How wide the narrowest of those parts is, to about 0.1 mm: the width from which on it is no longer reported. */
export function thinDoughWidth(outline: Region[], w: number = doughAdvice.minWidthMm): number {
  let lo = 0, hi = w;
  while (hi - lo > 0.1) {
    const mid = (lo + hi) / 2;
    if (thinDough(outline, mid).length) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The shape to follow so that the thin parts come out at least `w` wide, everything else unchanged.
 * `shape` is what the cookie follows and `outline` the cookie made from it, `marginMm` further out.
 */
export function widenDough(shape: Region[], outline: Region[], marginMm: number, w: number = doughAdvice.minWidthMm): Region[] {
  const thin = thinDough(outline, w);
  if (!thin.length) return shape;
  const d = contourDefaults;
  // Square ends are rounded for the search only: a centre line runs into every corner, and a disk there would leave a knob.
  const round = opening(filled(outline), 0.4 * thinDoughWidth(outline, w), TOL);
  const env = medialEnvelope(round, thin, { widthMm: w + 2 * d.thickenCentreLineMarginMm, pixelMm: d.thickenRasterMm, maxPixels: d.thickenMaxPixels });
  // Back by the margin the cookie adds again. A neck that only the margin makes keeps a core to grow from.
  const core = offset(env, -Math.min(marginMm, w / 2 - 0.1), TOL);
  return filled(union(shape, simplify(core, 0.005)));
}
