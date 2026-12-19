import { bounds, cookieShape, cookieShapeBox, difference, draftProfile, offset, silhouetteCutter, stampBackingFit, type CookieShape, type Region } from '@charm-studio/contours';
import { studioDefaults } from '@charm-studio/defaults';
import { defaultCutterSettings, stampSettingsForMount, type CutterSettings, type HandleMount, type StampSettings } from '@charm-studio/document';
import { measureCutter, stampParams } from './stampNodes';
import type { FinishedSize } from '../sizing';

type Artwork = { detail: Region[]; silhouette: Region[]; detailHeights?: number[] };

/** Use the same planar boundaries as buildStampNode and buildCutterNode, including
 * balance-point growth and the cutter's chord/simplification compensation. */
function boundaries(art: Artwork, settings: StampSettings, cutterSettings = defaultCutterSettings(), reuse = false) {
  const fit = stampBackingFit(art.detail, art.silhouette, stampParams(settings, art));
  const problem = fit.issues.find((i) => i.severity === 'error');
  if (problem) throw new Error(problem.message);
  const cutter = reuse ? measureCutter(fit.backing, cutterSettings) : silhouetteCutter(fit.backing, cutterSettings);
  const b = bounds(cutter.inner)!;
  const size = {
    stamp: Math.max(fit.widthMm, fit.heightMm),
    bore: Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]),
    outer: Math.max(cutter.sizeMm.width, cutter.sizeMm.depth),
  };
  return { size, cutter };
}

/**
 * The finished sizes of a set. Pass the settings of the stamp's own cutter (and the artwork's
 * per-piece heights) to measure an existing set as it is built; without them a new set's defaults
 * apply.
 */
export function measureSet(art: Artwork, settings: StampSettings, cutterSettings?: CutterSettings): FinishedSize {
  return boundaries(art, settings, cutterSettings, true).size;
}

/** Estimate the next stamp-size trial without constructing a speculative cutter. */
export function stampSpan(art: Artwork, settings: StampSettings): number {
  const fit = stampBackingFit(art.detail, art.silhouette, stampParams(settings, art));
  return Math.max(fit.widthMm, fit.heightMm);
}

/**
 * One stamp shape that holds every one of these designs, with the handle in its place on each: the
 * size for a list of names that shares one cutter. Each design is fitted on its own first; the widest
 * and the tallest of those are then enlarged together until every design and its handle fit.
 */
export function sharedShapeSize(arts: readonly Artwork[], settings: StampSettings): { widthMm: number; heightMm: number } {
  if (!arts.length) throw new Error('There is nothing to size');
  if (settings.backing.shape === 'auto') throw new Error('A shape that follows the design cannot be shared');
  const fitted = arts.map((a) => stampBackingFit(a.detail, a.silhouette, stampParams({ ...settings, backing: { ...settings.backing, sizing: 'auto' } }, a)));
  const up = (v: number) => Math.ceil(v * 10 - 1e-6) / 10;
  const w = Math.max(...fitted.map((f) => f.widthMm)), h = Math.max(...fitted.map((f) => f.heightMm));
  for (let g = 1; g <= 2; g *= 1.02) {
    const size = { widthMm: up(w * g), heightMm: up(h * g) };
    const tried: StampSettings = { ...settings, backing: { ...settings.backing, sizing: 'manual', ...size } };
    if (arts.every((a) => stampBackingFit(a.detail, a.silhouette, stampParams(tried, a)).issues.every((i) => i.code !== 'backing-too-small' && i.code !== 'backing-recess-size'))) return size;
  }
  throw new Error('No single shape of this kind holds all the names');
}

/** `handle`: true is the V7.1 lock (kept for callers), false no handle and no recess. */
export function shapeTrial(id: CookieShape, mm: number, handle: boolean | HandleMount, profile?: { heightMm: number; cuttingEdgeMm: number }, handleSizeMm?: number) {
  const outline = cookieShape(id, ...cookieShapeBox(id, mm));
  const settings = stampSettingsForMount('deboss', handle === true ? 'lock' : handle === false ? 'none' : handle, undefined, handleSizeMm);
  settings.backingClearanceMm = studioDefaults.shapeBackingClearanceMm;
  const flare = draftProfile(settings.detailMm, settings.draftDeg, settings.filletMm, 0.02).at(-1)!.s;
  const rim = offset(outline, -studioDefaults.borderInsetMm, 0.01);
  const detail = difference(rim, offset(rim, -studioDefaults.borderWidthMm, 0.01));
  const artwork = { detail, silhouette: offset(outline, -flare, 0.01) };
  const { size, cutter } = boundaries(artwork, settings, { ...defaultCutterSettings(), ...profile });
  return { artwork, size, lip: cutter.lip, wall: difference(cutter.edge, cutter.inner), bore: cutter.inner };
}
