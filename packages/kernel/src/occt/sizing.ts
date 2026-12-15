import { bounds, cookieShape, cookieShapeBox, difference, draftProfile, offset, silhouetteCutter, stampBackingFit, type CookieShape, type Region } from '@charm-studio/contours';
import { studioDefaults } from '@charm-studio/defaults';
import { defaultCutterSettings, stampSettingsForMount, type CutterSettings, type HandleMount, type StampSettings } from '@charm-studio/document';
import { stampParams } from './stampNodes';
import type { FinishedSize } from '../sizing';

type Artwork = { detail: Region[]; silhouette: Region[]; detailHeights?: number[] };

/** Use the same planar boundaries as buildStampNode and buildCutterNode, including
 * balance-point growth and the cutter's chord/simplification compensation. */
function boundaries(art: Artwork, settings: StampSettings, cutterSettings = defaultCutterSettings()) {
  const fit = stampBackingFit(art.detail, art.silhouette, stampParams(settings, art));
  const problem = fit.issues.find((i) => i.severity === 'error');
  if (problem) throw new Error(problem.message);
  const cutter = silhouetteCutter(fit.backing, cutterSettings);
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
  return boundaries(art, settings, cutterSettings).size;
}

/** `handle`: true is the V7 lock (kept for callers), false no handle and no recess. */
export function shapeTrial(id: CookieShape, mm: number, handle: boolean | HandleMount, profile?: { heightMm: number; cuttingEdgeMm: number }) {
  const outline = cookieShape(id, ...cookieShapeBox(id, mm));
  const settings = stampSettingsForMount('deboss', handle === true ? 'lock' : handle === false ? 'none' : handle);
  settings.backingClearanceMm = studioDefaults.shapeBackingClearanceMm;
  const flare = draftProfile(settings.detailMm, settings.draftDeg, settings.filletMm, 0.02).at(-1)!.s;
  const rim = offset(outline, -studioDefaults.borderInsetMm, 0.01);
  const detail = difference(rim, offset(rim, -studioDefaults.borderWidthMm, 0.01));
  const artwork = { detail, silhouette: offset(outline, -flare, 0.01) };
  const { size, cutter } = boundaries(artwork, settings, { ...defaultCutterSettings(), ...profile });
  return { artwork, size, lip: cutter.lip, wall: difference(cutter.edge, cutter.inner), bore: cutter.inner };
}
