/** Detachable handle (Phase 3). */
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, makeBox, measureVolume } from 'replicad';
import { handleDefaults, stampDefaults } from '@webcad/defaults';
import { buildHandle, handleHeight, validateHandle, type HandleParams } from '../src/occt/handle';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const defaults = (): HandleParams => ({
  baseWidthMm: handleDefaults.base.widthMm,
  baseLengthMm: handleDefaults.base.lengthMm,
  baseThicknessMm: handleDefaults.base.thicknessMm,
  ...handleDefaults.body,
});

describe('handle', () => {
  it('base is 15.0 × 15.0 × 1.5 mm and fits the 15.5 × 15.5 × 1.6 mm recess with 0.25 mm per side', () => {
    const s = buildHandle(defaults());
    const c = new (getOC().BRepCheck_Analyzer)(s.wrapped as never, true, false, false);
    expect(c.IsValid()).toBe(true);
    const bb = s.boundingBox.bounds;
    expect(bb[0][2]).toBeCloseTo(0, 9);
    expect(bb[1][2]).toBeCloseTo(handleHeight(defaults()), 6);
    const r = stampDefaults.handleRecess;
    expect((r.widthMm - handleDefaults.base.widthMm) / 2).toBeCloseTo(0.25, 12);
    expect(r.depthMm - handleDefaults.base.thicknessMm).toBeCloseTo(0.1, 12);
    // The slab under the stem (z 0 … 1.5) is exactly the 15 × 15 base.
    const slab = s.intersect(makeBox([-50, -50, 0], [50, 50, 1.5]));
    expect(measureVolume(slab)).toBeCloseTo(15 * 15 * 1.5, 6);
    const sb = slab.boundingBox.bounds;
    expect(sb[1][0] - sb[0][0]).toBeCloseTo(15, 9);
    expect(sb[1][1] - sb[0][1]).toBeCloseTo(15, 9);
  });

  it('every body size is editable; stem taller by 5 mm adds a 10 mm cylinder of 5 mm', () => {
    const a = buildHandle(defaults());
    const b = buildHandle({ ...defaults(), stemHeightMm: 15 });
    expect(measureVolume(b) - measureVolume(a)).toBeCloseTo(Math.PI * 5 * 5 * 5, 3);
    expect(b.boundingBox.bounds[1][2] - a.boundingBox.bounds[1][2]).toBeCloseTo(5, 6);
  });

  it('rejects a stem wider than the base, or a grip narrower than the stem', () => {
    expect(validateHandle({ ...defaults(), stemDiameterMm: 16 })).toMatch(/stem/);
    expect(validateHandle({ ...defaults(), gripDiameterMm: 8 })).toMatch(/grip/);
    expect(validateHandle(defaults())).toBeNull();
  });
});
