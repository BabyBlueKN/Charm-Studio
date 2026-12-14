/** Detachable handle: V3 fin (default) and the 1.0 knob. */
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, makeBox, measureVolume, type Shape3D } from 'replicad';
import { handleDefaults, stampDefaults } from '@charm-studio/defaults';
import { defaultHandleSettings, handleBaseInsetMm, recessInsetMm } from '@charm-studio/document';
import { buildHandle, buildStandingHandle, handleHeight, validateHandle, type HandleParams } from '../src/occt/handle';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const valid = (s: Shape3D) => {
  const c = new (getOC().BRepCheck_Analyzer)(s.wrapped as never, true, false, false);
  const ok = c.IsValid();
  c.delete();
  return ok;
};
/** Bounding box of the part of a standing handle between two heights. */
const slab = (s: Shape3D, lo: number, hi: number) => s.intersect(makeBox([-100, -100, lo], [100, 100, hi])).boundingBox.bounds;
const width = (b: number[][]) => b[1]![0]! - b[0]![0]!;
const length = (b: number[][]) => b[1]![1]! - b[0]![1]!;

const fin = (): HandleParams => defaultHandleSettings('legacy');
const knob = (): HandleParams => ({
  ...defaultHandleSettings(),
  style: 'knob',
  baseWidthMm: handleDefaults.legacyBase.widthMm,
  baseLengthMm: handleDefaults.legacyBase.lengthMm,
  baseThicknessMm: handleDefaults.legacyBase.thicknessMm,
  baseStraightMm: handleDefaults.legacyBase.thicknessMm,
  baseChamferDeg: 0,
  pinHole: { ...handleDefaults.pinHole, enabled: false },
});

it.each([2.2, 2.25, 2.3])('straight V3 socket %f and grip bore', (d) => {
  const p = defaultHandleSettings();
  p.pinHole.diameterMm = p.pinHole.bottomDiameterMm = d;
  const s = buildStandingHandle(p);
  expect(valid(s)).toBe(true);
  expect(width(slab(s, 0, 0.01))).toBeCloseTo(14.8, 5);
  const filled = buildStandingHandle({ ...p, pinHole: { ...p.pinHole, enabled: false } });
  expect(measureVolume(filled) - measureVolume(s)).toBeCloseTo(Math.PI * d * d * 2.15 / 4, 3);
  const plain = buildStandingHandle({ ...p, standard: 'legacy' });
  expect(measureVolume(plain) - measureVolume(s)).toBeCloseTo(Math.PI * 1.5 ** 2 * 14.8, 3);
});

describe('legacy chamfered fin handle', () => {
  it('lies on its side on the plate: 14.8 wide, 16.9 long, 14.8 tall, one valid solid', () => {
    const s = buildHandle(fin());
    expect(valid(s)).toBe(true);
    const bb = s.boundingBox.bounds;
    expect(bb[0][2]).toBeCloseTo(0, 9);
    expect(bb[1][2] - bb[0][2]).toBeCloseTo(14.8, 6); // the base length is the print height
    expect(bb[1][0] - bb[0][0]).toBeCloseTo(14.8, 6);
    expect(bb[1][1] - bb[0][1]).toBeCloseTo(1.9 + 15.0, 6);
    expect(handleHeight(fin())).toBeCloseTo(16.9, 12);
  });

  it('base: 14.8 square straight part, mounting face chamfered at 40° to 11.94 mm', () => {
    const s = buildStandingHandle(fin());
    const inset = handleBaseInsetMm(fin());
    expect(inset).toBeCloseTo(1.2 / Math.tan((40 * Math.PI) / 180), 12);
    const face = slab(s, 0, 0.001);
    expect(width(face)).toBeCloseTo(14.8 - 2 * inset, 2);
    expect(length(face)).toBeCloseTo(14.8 - 2 * inset, 2);
    const straight = slab(s, 1.25, 1.85);
    expect(width(straight)).toBeCloseTo(14.8, 6);
    expect(length(straight)).toBeCloseTo(14.8, 6);
    // The fin root (just above the fillet) is 3.0 thick and as deep as the base.
    const root = slab(s, 1.9 + 1.3, 1.9 + 1.4);
    expect(width(root)).toBeGreaterThan(3.0);
    expect(width(root)).toBeLessThan(3.2);
    expect(length(root)).toBeCloseTo(14.8, 6);
    const top = slab(s, 16.0, 16.2);
    expect(width(top)).toBeGreaterThan(4.3);
    expect(width(top)).toBeLessThanOrEqual(4.5 + 1e-6);
  });

  it('fits the default socket with 0.1 mm per side at every height, and 0.1 mm under the ceiling', () => {
    const r = stampDefaults.handleRecess, h = fin();
    expect(r.depthMm - h.baseThicknessMm).toBeCloseTo(0.1, 12);
    const rInset = recessInsetMm({ depthMm: r.depthMm, straightMm: r.straightMm, chamferDeg: r.chamferDeg });
    const hInset = handleBaseInsetMm(h);
    // Socket half-width at depth d from the rear face; the seated base's mounting face is at d = 1.9.
    const socket = (d: number) => r.widthMm / 2 - (d <= r.straightMm ? 0 : (rInset * (d - r.straightMm)) / (r.depthMm - r.straightMm));
    const handle = (d: number) => {
      const z = h.baseThicknessMm - d; // height above the mounting face
      const c = h.baseThicknessMm - h.baseStraightMm;
      return h.baseWidthMm / 2 - (z >= c ? 0 : (hInset * (c - z)) / c);
    };
    for (let d = 0; d <= h.baseThicknessMm + 1e-9; d += 0.1) {
      const gap = socket(d) - handle(d);
      // Horizontal gap: 0.1 on the straight part; on the parallel chamfer, 0.1 mm measured square to the faces.
      expect(gap).toBeGreaterThanOrEqual(0.1 - 1e-9);
      expect(gap).toBeLessThan(0.25);
    }
  });

  it('pin hole: Ø2.28 after a 0.25 mm entrance chamfer, 2.15 deep, tapered to Ø2.08', () => {
    const withHole = buildStandingHandle(fin());
    const without = buildStandingHandle({ ...fin(), pinHole: { ...fin().pinHole, enabled: false } });
    const h = handleDefaults.pinHole;
    const r = h.diameterMm / 2, rb = h.bottomDiameterMm / 2, ch = h.entranceChamferMm;
    // Volume: entrance cone frustum (r + ch → r over ch) plus the taper (r → rb over depth − ch).
    const frustum = (a: number, b: number, l: number) => (Math.PI * l * (a * a + a * b + b * b)) / 3;
    const expected = frustum(r + ch, r, ch) + frustum(r, rb, h.depthMm - ch);
    expect(measureVolume(without) - measureVolume(withHole)).toBeCloseTo(expected, 2);
  });

  it('every fin size is editable; a 5 mm taller fin is 5 mm longer on the plate', () => {
    const a = buildHandle(fin());
    const b = buildHandle({ ...fin(), fin: { ...fin().fin, heightMm: 20 } });
    expect(b.boundingBox.bounds[1][1] - b.boundingBox.bounds[0][1] - (a.boundingBox.bounds[1][1] - a.boundingBox.bounds[0][1])).toBeCloseTo(5, 6);
    expect(valid(b)).toBe(true);
  });

  it('rejects impossible fins and chamfers', () => {
    expect(validateHandle({ ...fin(), fin: { ...fin().fin, rootThicknessMm: 14 } })).toMatch(/fin/);
    expect(validateHandle({ ...fin(), baseChamferDeg: 5 })).toMatch(/chamfer/);
    expect(validateHandle({ ...fin(), baseStraightMm: 3 })).toMatch(/straight/);
    expect(validateHandle(fin())).toBeNull();
  });
});

describe('knob handle (1.0)', () => {
  it('base is 15.0 × 15.0 × 1.5 mm with square edges, standing on the plate', () => {
    const s = buildHandle(knob());
    expect(valid(s)).toBe(true);
    const bb = s.boundingBox.bounds;
    expect(bb[0][2]).toBeCloseTo(0, 9);
    expect(bb[1][2]).toBeCloseTo(handleHeight(knob()), 6);
    const sl = s.intersect(makeBox([-50, -50, 0], [50, 50, 1.5]));
    expect(measureVolume(sl)).toBeCloseTo(15 * 15 * 1.5, 6);
  });

  it('every body size is editable; stem taller by 5 mm adds a 10 mm cylinder of 5 mm', () => {
    const a = buildHandle(knob());
    const b = buildHandle({ ...knob(), stemHeightMm: 15 });
    expect(measureVolume(b) - measureVolume(a)).toBeCloseTo(Math.PI * 5 * 5 * 5, 3);
  });

  it('rejects a stem wider than the base, or a grip narrower than the stem', () => {
    expect(validateHandle({ ...knob(), stemDiameterMm: 16 })).toMatch(/stem/);
    expect(validateHandle({ ...knob(), gripDiameterMm: 8 })).toMatch(/grip/);
    expect(validateHandle(knob())).toBeNull();
  });
});
