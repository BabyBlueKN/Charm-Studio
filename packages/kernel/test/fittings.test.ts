/** Screw posts, knobs and hinges as exact solids (W-86): closed, one piece, of the size they say, with the holes they promise. */
import { beforeAll, describe, expect, it } from 'vitest';
import { SHAFTS } from '@charm-studio/defaults';
import { chosen, firstChoice, hingeMeasures, hingeOf, knobFor, knobOf, mechPoints, pinHoleMm, postOf, postSizes, type FittingPart, type HardwareHole } from '@charm-studio/document';
import { makeBaseBox, makeCylinder, type Shape3D } from 'replicad';
import { cutHardware } from '../src/occt/hardware';
import { isSound, joined, volumeOf } from '../src/occt/joining';
import { buildMechanical } from '../src/occt/mechParts';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
/** How much of a round bar from `at` along `way` meets the solid, mm³. */
function meets(s: Shape3D, r: number, long: number, at: [number, number, number], way: [number, number, number] = [0, 0, 1]): number {
  const bar = makeCylinder(r, long, at, way), met = joined(s, bar as unknown as Shape3D, 'common', false);
  try { return volumeOf(met); } finally { bar.delete(); met.delete(); }
}
function look(p: FittingPart, what: string, more?: (s: Shape3D) => void): void {
  const s = buildMechanical(p);
  try {
    expect(isSound(s), what).toBe(true);
    expect(s.solids.length, what).toBe(1);
    const all = s.mesh({ tolerance: 0.01, angularTolerance: 0.1 }).vertices, says = mechPoints(p);
    for (const k of [0, 1, 2]) for (const way of [1, -1]) {
      let is = -Infinity;
      for (let i = k; i < all.length; i += 3) is = Math.max(is, way * all[i]!);
      const most = Math.max(...says.map((q) => way * q[k]!));
      expect(is, `${what} ${k} ${way}`).toBeLessThan(most + 2e-3);
      expect(is, `${what} ${k} ${way}`).toBeGreaterThan(most - 0.03);
    }
    more?.(s);
  } finally { s.delete(); }
}

describe('screw posts', () => {
  it.each(['insert', 'tapped', 'through'] as const)('%s, every size, with a hole of the right width', (hold) => {
    for (const size of postSizes(hold)) for (const ribs of hold === 'through' ? ([0] as const) : ([4, 3] as const)) {
      const p = postOf(hold, size, { ribs }), deep = p.hole.depthMm ?? p.highMm;
      look(p, `${hold} ${size} ${ribs}`, (s) => {
        expect(meets(s, p.hole.holeMm / 2 - 0.01, deep - 0.02, [0, 0, p.highMm - deep + 0.01])).toBeLessThan(1e-6);
        expect(meets(s, p.hole.holeMm / 2 + 0.05, deep - 1, [0, 0, p.highMm - deep + 0.01])).toBeGreaterThan(0.1);
      });
    }
  }, 60_000);
});
describe('knobs', () => {
  it('star and round, for screws and for shafts', () => {
    for (const shape of ['star', 'round'] as const) {
      for (const hold of ['insert', 'nut'] as const) for (const size of ['M3', 'M6'] as const) look(knobOf(shape, hold, size), `${shape} ${hold} ${size}`);
      for (const shaftMm of [SHAFTS[0], 6, 12]) for (const flat of [true, false]) {
        const p = knobFor(knobOf(shape), { shaftMm, flat }), top = p.highMm + p.neckHighMm;
        look(p, `${shape} shaft ${shaftMm} ${flat}`, (s) => {
          // The shaft itself goes in.
          const bar = makeCylinder(shaftMm / 2, p.shaft!.deepMm - 0.1, [0, 0, top - p.shaft!.deepMm + 0.05]) as unknown as Shape3D, met = joined(s, bar, 'common', false);
          if (flat) expect(volumeOf(met)).toBeGreaterThan(0.1); else expect(volumeOf(met)).toBeLessThan(1e-6);
          bar.delete(); met.delete();
        });
      }
    }
    look({ ...knobOf(), neckHighMm: 0, highMm: 14 }, 'no neck');
    look({ ...knobOf('round'), wideMm: 80 }, 'wide');
  }, 90_000);
});
describe('hinges', () => {
  it('both halves, with every pin, let the pin through and hold it', () => {
    for (const half of ['outer', 'inner'] as const) for (const pin of ['1.75', 'M3', 'M5'] as const) {
      const p = hingeOf({ half, pinMm: pinHoleMm(pin), knuckles: pin === 'M3' ? 3 : 5, longMm: 50, leafMm: 24 }), { r } = hingeMeasures(p);
      look(p, `${half} ${pin}`, (s) => {
        expect(meets(s, p.pinMm / 2 - 0.01, p.longMm + 2, [0, -p.longMm / 2 - 1, r], [0, 1, 0])).toBeLessThan(1e-6);
        expect(meets(s, p.pinMm / 2 + 0.1, p.longMm + 2, [0, -p.longMm / 2 - 1, r], [0, 1, 0])).toBeGreaterThan(1);
      });
    }
    look(hingeOf({ hole: null }), 'no screws');
  }, 60_000);
  it('turn from lying flat to closed without touching', () => {
    const p = hingeOf(), a = buildMechanical(p), b = buildMechanical({ ...p, half: 'inner' }), { r } = hingeMeasures(p);
    // The other half lies on the other side of the pin; both are the same from either end.
    const flat = b.rotate(180, [0, 0, 0], [0, 0, 1]) as Shape3D;
    for (const deg of [0, 20, 45, 90, 135, 170, 180]) {
      const c = flat.clone().rotate(deg, [0, 0, r], [0, 1, 0]) as Shape3D, met = joined(a, c, 'common', false);
      expect(volumeOf(met), `${deg}`).toBeLessThan(1e-6);
      if (deg === 90) expect(c.boundingBox.bounds[1][2]).toBeGreaterThan(p.leafMm);
      c.delete(); met.delete();
    }
    a.delete(); flat.delete();
  }, 60_000);
});
describe('a seat for a bearing', () => {
  it('holds the bearing on its ledge, and lets the shaft through', () => {
    for (const size of ['623', '608', '6002'] as const) for (const fit of ['close', 'normal'] as const) {
      const box = makeBaseBox(50, 50, 20) as unknown as Shape3D, h: HardwareHole = { ...chosen(firstChoice('bearing'), { size, fit }), own: false, point: [3, 2, 20], normal: [0, 0, 1], turnDeg: 0 }, s = cutHardware(box, h);
      expect(isSound(s)).toBe(true);
      expect(meets(s, h.topMm / 2 - 0.01, h.topDeepMm - 0.01, [3, 2, 20 - h.topDeepMm + 0.005])).toBeLessThan(1e-6);
      expect(meets(s, h.topMm / 2 - 0.01, 1, [3, 2, 20 - h.topDeepMm - 1])).toBeGreaterThan(1);
      expect(meets(s, h.holeMm / 2 - 0.01, 22, [3, 2, -1])).toBeLessThan(1e-6);
      box.delete(); s.delete();
    }
  }, 60_000);
});
