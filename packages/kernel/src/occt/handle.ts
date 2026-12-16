/**
 * Detachable stamp handle (spec §9.1): a square mounting base that fits the stamp's rear socket,
 * and a body. Two styles:
 *
 * - 'fin' (owner's V3 design, default): a flat grip as deep as the base, widening from root to
 *   top, joined to the base by a fillet. Printed lying on its side (the fin's profile on the
 *   plate), so it needs no support and its layers run along the pull direction.
 * - 'knob' (1.0): a round stem, a 45° flare and a grip with a rounded top, printed base down.
 *
 * The base's mounting face can be chamfered to match the socket, and can hold a tapered hole for
 * the socket's locating pin. Built standing (mounting face on z = 0, body up +Z), then laid down
 * for the fin.
 */
import { fixedHandleBrep } from './twistLockParts';
import { isFixedHandle, charm } from '@charm-studio/defaults';
import { deserializeShape, makeCylinder, draw, drawRectangle, makeBox, type Shape3D, type Sketch } from 'replicad';

import { handleBaseInsetMm, validateHandleSettings, type HandleSettings } from '@charm-studio/document';

/** Same fields as the document's handle settings. */
export type HandleParams = HandleSettings;

export const validateHandle = (p: HandleParams): string | null => validateHandleSettings(p);

/** Height of the standing handle, mounting face to top (mm). */
export const handleHeight = (p: HandleParams) =>
  p.style === 'fin' ? p.baseThicknessMm + p.fin.heightMm : p.baseThicknessMm + p.stemHeightMm + (p.gripDiameterMm - p.stemDiameterMm) / 2 + p.gripHeightMm;

/** Base slab with an optional chamfer at the mounting face (z = 0 … t). */
function buildBase(p: HandleParams, t: number): Shape3D {
  const inset = handleBaseInsetMm(p);
  const c = inset > 0 ? Math.max(0, t - p.baseStraightMm) : 0;
  const straight = drawRectangle(p.baseWidthMm, p.baseLengthMm).sketchOnPlane('XY', c).extrude(t - c) as Shape3D;
  if (c <= 0) return straight;
  const bottom = drawRectangle(p.baseWidthMm - 2 * inset, p.baseLengthMm - 2 * inset).sketchOnPlane('XY', 0);
  const top = drawRectangle(p.baseWidthMm, p.baseLengthMm).sketchOnPlane('XY', c);
  const frustum = (bottom as Sketch).loftWith(top as Sketch, { ruled: true }) as Shape3D;
  return straight.fuse(frustum) as Shape3D;
}

/** Fin body standing on the base top (z = t), as deep as the base (Y), centred. */
function buildFin(p: HandleParams, t: number): Shape3D {
  const f = p.fin;
  const W = p.baseWidthMm, top = t + f.heightMm;
  // Profile in XZ, starting on the base top just inside its edge so the root fillets can be drawn
  // in 2D; the strip overlaps the base and is fused with it.
  const e = Math.min(W / 2, f.rootThicknessMm / 2 + f.rootFilletMm + 0.5);
  const z0 = t - Math.min(0.5, t / 2);
  let pen = draw([-e, z0]).lineTo([e, z0]).lineTo([e, t]).lineTo([f.rootThicknessMm / 2, t]);
  if (f.rootFilletMm > 0) pen = pen.customCorner(f.rootFilletMm);
  pen = pen.lineTo([f.topThicknessMm / 2, top]);
  if (f.topRoundMm > 0) pen = pen.customCorner(f.topRoundMm);
  pen = pen.lineTo([-f.topThicknessMm / 2, top]);
  if (f.topRoundMm > 0) pen = pen.customCorner(f.topRoundMm);
  pen = pen.lineTo([-f.rootThicknessMm / 2, t]);
  if (f.rootFilletMm > 0) pen = pen.customCorner(f.rootFilletMm);
  pen = pen.lineTo([-e, t]);
  const body = pen.close().sketchOnPlane('XZ').extrude(p.baseLengthMm) as Shape3D;
  const bb = body.boundingBox.bounds;
  return body.translate([0, -(bb[0][1] + bb[1][1]) / 2, 0]) as Shape3D;
}

function buildKnob(p: HandleParams, t: number): Shape3D {
  const rs = p.stemDiameterMm / 2, rg = p.gripDiameterMm / 2;
  const z1 = t + p.stemHeightMm;
  const z2 = z1 + (rg - rs); // 45° flare
  const top = handleHeight(p);
  // Half profile in XZ (x = radius), revolved about Z.
  let pen = draw([0, t]).lineTo([rs, t]).lineTo([rs, z1]);
  if (rg > rs) pen = pen.lineTo([rg, z2]);
  pen = pen.lineTo([rg, top]);
  if (p.topRoundMm > 0) pen = pen.customCorner(p.topRoundMm);
  return pen.lineTo([0, top]).close().sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D;
}

/** Tapered pin hole with a 45° entrance chamfer, up from the mounting face. */
function pinHole(p: HandleParams): Shape3D {
  const h = p.pinHole;
  const r = h.diameterMm / 2, rb = h.bottomDiameterMm / 2, ch = Math.min(h.entranceChamferMm, h.depthMm / 2);
  // Starts a little below the face so the cut is clean.
  let pen = draw([0, -0.5]).lineTo([r + ch + 0.5, -0.5]);
  pen = ch > 0 ? pen.lineTo([r + ch, 0]).lineTo([r, ch]) : pen.lineTo([r, 0]);
  return pen.lineTo([rb, h.depthMm]).lineTo([0, h.depthMm]).close().sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D;
}

/** Standing handle: mounting face on z = 0, body up +Z, base centred on the origin. */
export function buildStandingHandle(p: HandleParams): Shape3D {
  const err = validateHandle(p);
  if (err) throw new Error(err);
  if (isFixedHandle(p.standard)) return deserializeShape(fixedHandleBrep(p.standard)) as Shape3D;
  const t = p.baseThicknessMm;
  let s = buildBase(p, t).fuse(p.style === 'fin' ? buildFin(p, t) : buildKnob(p, t)) as Shape3D;
  if (p.style === 'fin' && p.standard === charm.revision) {
    const drill = makeCylinder(charm.gripHoleMm / 2, 2 * p.baseLengthMm, [0, -p.baseLengthMm, t + p.fin.heightMm / 2], [0, 1, 0]);
    s = s.cut(drill) as Shape3D;
  }
  if (p.pinHole.enabled) s = s.cut(pinHole(p)) as Shape3D;
  return s;
}

/**
 * The handle in print orientation, on the plate (z ≥ 0) and centred in XY: a fin lies on its
 * side (its depth becomes the height), a knob stands on its base.
 */
export function buildHandle(p: HandleParams): Shape3D {
  let s = buildStandingHandle(p);
  if (isFixedHandle(p.standard)) return s;
  if (p.style === 'fin') s = s.rotate(90, [0, 0, 0], [1, 0, 0]) as Shape3D;
  const bb = s.boundingBox.bounds;
  return s.translate([-(bb[0][0] + bb[1][0]) / 2, -(bb[0][1] + bb[1][1]) / 2, -bb[0][2]]) as Shape3D;
}

/** Tests: the standing handle's cross-section box at a height (for fit checks). */
export const sliceBox = (lo: number, hi: number) => makeBox([-500, -500, lo], [500, 500, hi]);
