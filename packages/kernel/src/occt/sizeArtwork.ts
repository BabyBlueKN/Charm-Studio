import { bounds, mapRegions, silhouetteCutter, stampBackingFit, type Region } from '@charm-studio/contours';
import { stampDefaults, toleranceDefaults } from '@charm-studio/defaults';
import {
  defaultCutterSettings, defaultStampSettings, validateCutterSettings, validateStampArtwork,
  validateStampSettings, type CutterSettings, type ReliefRevision, type StampArtwork, type StampSettings,
} from '@charm-studio/document';
import { stampParams } from './stampNodes';

export interface SizeArtworkRequest extends ReliefRevision {
  /** New readable artwork only. Never pass a locked assembly or dimensioned text. */
  artwork: StampArtwork;
  stamp?: StampSettings;
  cutter?: CutterSettings;
  boreMm?: number;
  stampMm?: number;
  /** Measure the trace as is, so the caller can re-trace at the corrected physical resolution. */
  measureOnly?: boolean;
  stampOnly?: boolean;
}

function longest(regions: Region[]) {
  const box = bounds(regions);
  if (!box) throw new Error('Cannot measure an empty outline.');
  return Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1]);
}

/** Propose a uniform source scale. Recompute the actual offsets and fixed-size recess at each step. */
export function sizeArtwork(req: SizeArtworkRequest) {
  const { artwork, stamp = defaultStampSettings(), cutter = defaultCutterSettings(), boreMm } = req;
  const error = validateStampArtwork(artwork) ?? validateStampSettings(stamp) ?? validateCutterSettings(cutter);
  if (error) throw new Error(error);
  if (artwork.text || stamp.backing.shape !== 'auto' || stamp.recess.manual)
    throw new Error('Review dimensioned text, custom backing or fixed hardware separately.');
  if (boreMm !== undefined && (req.stampMm !== undefined || req.stampOnly)) throw new Error('Conflicting size targets.');
  const target = boreMm === undefined ? (req.stampMm ?? stampDefaults.nominalLongestMm) : boreMm;
  if (!Number.isFinite(target) || target <= 0) throw new Error('Invalid target size.');
  const params = stampParams(stamp);
  const span = longest([...artwork.silhouette, ...artwork.detail]);
  let scale = req.measureOnly ? 1 : target / span;
  // Use measured residuals because recess pads and offset rounding can alter the extents.
  for (let i = 0; i < 8 && scale > 0 && Number.isFinite(scale); i++) {
    const resize = (regions: Region[]) => mapRegions(regions, ([x,y]) => [x*scale,y*scale]);
    const proposed = { ...artwork, detail: resize(artwork.detail), silhouette: resize(artwork.silhouette) };
    const fit = stampBackingFit(proposed.detail, proposed.silhouette, params);
    const stampMm = Math.max(fit.widthMm, fit.heightMm);
    if (!req.measureOnly && boreMm === undefined && Math.abs(stampMm - target) > toleranceDefaults.criticalLinearMm) {
      scale += (target - stampMm) / span;
      continue;
    }
    const body = req.stampOnly ? undefined : silhouetteCutter(fit.backing, cutter);
    const issues = [...fit.issues, ...(body?.issues ?? [])];
    const failure = issues.find(issue => issue.severity === 'error');
    if (failure) throw new Error(failure.message);
    if (body && body.inner.length !== 1) throw new Error('Size separate designs individually.');
    const insideMm = body ? longest(body.inner) : null;
    const residual = target - (boreMm === undefined ? stampMm : insideMm!);
    if (req.measureOnly || Math.abs(residual) <= toleranceDefaults.criticalLinearMm) {
      return { projectId: req.projectId, revision: req.revision, scale, artwork: proposed, issues,
        stampMm, insideMm, outerMm: body ? longest(body.lip) : null, target, basis: boreMm === undefined ? 'stamp' : 'bore' };
    }
    scale += residual / span;
  }
  throw new Error('Cannot achieve the target with fixed clearances and hardware. Review the size.');
}
