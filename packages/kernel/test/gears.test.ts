/** Gears as exact solids (W-86): closed, one piece, with exactly the outline that tools/gear-fit.test.ts rolls. */
import { beforeAll, describe, expect, it } from 'vitest';
import { gearPair, gearMeasures, gearOf, gearOutline, holeFor, hubFor, mechPoints, outlinePoints, type GearPart } from '@charm-studio/document';
import { joined, isSound, volumeOf } from '../src/occt/joining';
import { buildMechanical } from '../src/occt/mechParts';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
const area = (p: GearPart): number => { const q = outlinePoints(gearOutline(p), 60); let a = 0; q.forEach((v, i) => { const w = q[(i + 1) % q.length]!; a += v[0] * w[1] - w[0] * v[1]; }); return a / 2; };
/** Looks at it, measures it, frees it; the volume. */
function look(p: GearPart, what: string): number {
  const s = buildMechanical(p);
  try {
    expect(isSound(s), what).toBe(true);
    expect(s.solids.length, what).toBe(1);
    const all = s.mesh({ tolerance: 0.01, angularTolerance: 0.15 }).vertices, says = mechPoints(p);
    for (const k of [0, 1, 2]) for (const way of [1, -1]) {
      let is = -Infinity;
      for (let i = k; i < all.length; i += 3) is = Math.max(is, way * all[i]!);
      const most = Math.max(...says.map((q) => way * q[k]!));
      expect(is, `${what} ${k}`).toBeLessThan(most + 2e-3);
      expect(is, `${what} ${k}`).toBeGreaterThan(most - 0.03);
    }
    return volumeOf(s);
  } finally { s.delete(); }
}

describe('gears', () => {
  it.each([['wheel', 20], ['wheel', 8], ['wheel', 45], ['rack', 12], ['rack', 5]] as const)('a %s of %i teeth, straight, slanted and with arrows, has the volume of its outline', (form, teeth) => {
    for (const slant of ['straight', 'slanted', 'arrow'] as const) {
      const p = gearOf(form, { teeth, slant, hole: 'none' }), is = area(p) * p.wideMm;
      expect(Math.abs(look(p, slant) / is - 1), slant).toBeLessThan(2e-5);
    }
  }, 90_000);
  it('a ring is a round disk less the inside', () => {
    for (const [teeth, slant] of [[48, 'straight'], [24, 'slanted'], [30, 'arrow']] as const) {
      const p = gearOf('ring', { teeth, slant }), r = gearMeasures(p).foot + p.rimMm;
      expect(look(p, slant) / ((Math.PI * r * r - area(p)) * p.wideMm)).toBeCloseTo(1, 4);
    }
  }, 60_000);
  it('has a hole for a shaft of every kind, and a collar with a screw', () => {
    const full = area(gearOf('wheel')) * 8;
    for (const h of ['round', 'flat', 'key'] as const) {
      const p = gearOf('wheel', holeFor(h, 8)), r = 4.1, out = look(p, h), a = Math.acos((p.flatMm - r) / r), seg = r * r * (a - Math.sin(2 * a) / 2);
      if (h === 'round') expect(full - out).toBeCloseTo(Math.PI * r * r * 8, 1);
      if (h === 'flat') expect(full - out).toBeCloseTo((Math.PI * r * r - seg) * 8, 1);
      if (h === 'key') expect((full - out) / 8 - Math.PI * r * r).toBeGreaterThan(2);
      const hub = { ...p, ...hubFor(p, true) }, v = look(hub, `${h} collar`), ring = (Math.PI / 4) * (hub.hubMm ** 2) * hub.hubHighMm;
      expect(v).toBeGreaterThan(out + 0.6 * ring);
      expect(v).toBeLessThan(out + ring);
    }
  }, 60_000);
});

it('3 leaves no common solid between adjusted collars', () => {
  const gear = gearOf('wheel', { teeth: 20, moduleMm: 2, hubMm: 42, hubHighMm: 7 });
  const pair = gearPair(gear, gear);
  if (typeof pair === 'string') throw Error(pair);
  const a = buildMechanical(pair.a ?? gear);
  const b = buildMechanical(pair.b ?? gear).rotate(189, [0, 0, 0], [0, 0, 1]).translate([pair.apartMm, 0, 0]);
  const common = joined(a, b, 'common');
  expect(common.solids).toHaveLength(0);
  common.delete();
  a.delete();
  b.delete();
});
