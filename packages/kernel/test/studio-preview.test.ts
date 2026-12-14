import { expect, it } from 'vitest';
import { cookieShape, difference, draftProfile, offset } from '@charm-studio/contours';
import { studioDefaults, twistLock } from '@charm-studio/defaults';
import { defaultCutterSettings, defaultStampSettings } from '@charm-studio/document';
import { studioPreview } from '../src/occt/stampNodes';

it('measures the actual bore after fitting the handle on a 30 mm Studio circle', () => {
  const outline = cookieShape('circle', 30, 30);
  const rim = offset(outline, -studioDefaults.borderInsetMm, 0.01);
  const detail = difference(rim, offset(rim, -studioDefaults.borderWidthMm, 0.01));
  for (const revision of ['V6.1', twistLock.revision] as const) {
    const stamp = defaultStampSettings('deboss', revision);
    stamp.backingClearanceMm = 0;
    const flare = draftProfile(stamp.detailMm, stamp.draftDeg, stamp.filletMm, 0.02).at(-1)!.s;
    const silhouette = offset(outline, -flare, 0.01);
    const cutter = defaultCutterSettings();
    const { bore, sizeMm } = studioPreview({ stamp, cutter, detail, silhouette });
    expect(bore.width).toBeCloseTo(revision === 'V6.1' ? 35.72 : 30.71, 2);
    expect(bore.depth).toBeCloseTo(bore.width, 2);
    expect(sizeMm.width).toBeCloseTo(bore.width + 2 * (cutter.baseWallMm + cutter.lipExtensionMm), 1);
  }
});
