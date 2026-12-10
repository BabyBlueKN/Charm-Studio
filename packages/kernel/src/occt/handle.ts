/**
 * Detachable stamp handle (spec §9.1): a square mounting base that fits the stamp's rear recess,
 * and a parametric knob body. Print orientation: base on the plate. The 45° flare between stem
 * and grip keeps every overhang printable without supports.
 */
import { draw, drawRectangle, type Shape3D } from 'replicad';

export interface HandleParams {
  baseWidthMm: number;
  baseLengthMm: number;
  baseThicknessMm: number;
  stemDiameterMm: number;
  stemHeightMm: number;
  gripDiameterMm: number;
  gripHeightMm: number;
  topRoundMm: number;
}

export function validateHandle(p: HandleParams): string | null {
  const pos = Object.entries(p).find(([k, v]) => !(Number.isFinite(v) && (v > 0 || (k === 'topRoundMm' && v === 0))));
  if (pos) return `Handle ${pos[0]} must be a positive number.`;
  if (p.stemDiameterMm > Math.min(p.baseWidthMm, p.baseLengthMm)) return 'The handle stem must not be wider than its base.';
  if (p.gripDiameterMm < p.stemDiameterMm) return 'The handle grip must be at least as wide as the stem.';
  if (p.topRoundMm >= Math.min(p.gripHeightMm, p.gripDiameterMm / 2)) return 'The grip top rounding must be smaller than the grip height and radius.';
  return null;
}

/** Total height of the handle (mm). */
export const handleHeight = (p: HandleParams) => p.baseThicknessMm + p.stemHeightMm + (p.gripDiameterMm - p.stemDiameterMm) / 2 + p.gripHeightMm;

export function buildHandle(p: HandleParams): Shape3D {
  const err = validateHandle(p);
  if (err) throw new Error(err);
  const t = p.baseThicknessMm;
  const base = drawRectangle(p.baseWidthMm, p.baseLengthMm).sketchOnPlane('XY').extrude(t) as Shape3D;
  const rs = p.stemDiameterMm / 2, rg = p.gripDiameterMm / 2;
  const z1 = t + p.stemHeightMm;
  const z2 = z1 + (rg - rs); // 45° flare
  const top = handleHeight(p);
  // Half profile in XZ (x = radius), revolved about Z.
  let pen = draw([0, t]).lineTo([rs, t]).lineTo([rs, z1]);
  if (rg > rs) pen = pen.lineTo([rg, z2]);
  pen = pen.lineTo([rg, top]);
  if (p.topRoundMm > 0) pen = pen.customCorner(p.topRoundMm);
  const body = pen.lineTo([0, top]).close().sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D;
  return base.fuse(body) as Shape3D;
}
