/** Gears that cannot run, or cannot be made, are refused in words with the nearest number of teeth that does (W-86). Each case was found by an independent reader. */
import { describe, expect, it } from 'vitest';
import { gearDefaults as G } from '@charm-studio/defaults';
import { gearFor, gearOf, gearPair, gearUndercut, gearWall, holeFor, shiftFor, validateGear, type GearPart } from '@charm-studio/document';

const ratio = (a: GearPart, b: GearPart): number => { const p = gearPair(a, b); if (typeof p === 'string') throw new Error(p); return p.overlap; };
const none = { hole: 'none' as const };

describe('pairs that cannot run', () => {
  it('teeth that stand too far in have no distance for their shafts', () => {
    const p = gearOf('wheel', { ...none, teeth: 8, shift: -0.5 });
    expect(validateGear(p)).toBeNull();
    expect(gearPair(p, { ...p })).toMatch(/run into each other/);
  });
  it('a ring made without a gear in mind does not take one of 8 teeth', () => {
    const ring = gearOf('ring', { teeth: 24, shift: 0 });
    expect(typeof gearPair(ring, gearFor(ring, 'wheel', 8))).toBe('string');
  });
  it('two of 8 teeth let go too early; room between the teeth makes it worse, and larger ones carry on', () => {
    for (const roomMm of [0, 0.05, 0.06]) { const p = gearOf('wheel', { ...none, teeth: 8, moduleMm: 0.5, roomMm }); expect(gearPair(p, gearFor(p, 'wheel', 8)), `${roomMm}`).toMatch(/lets go/); }
    const p = gearOf('wheel', { ...none, teeth: 8, moduleMm: 2 });
    expect(gearPair(p, gearFor(p, 'wheel', 8))).toMatch(/lets go/);
    expect(ratio(p, gearFor(p, 'wheel', 12))).toBeGreaterThan(G.overlap.least);
  });
  it('arrow teeth of another thickness do not meet; slanted ones push as far as both reach, whichever is first', () => {
    const keep = { slantDeg: 25, ...none }, a = gearOf('wheel', { ...keep, teeth: 20, slant: 'arrow', wideMm: 8 }), b = gearFor(a, 'wheel', 40);
    expect(ratio(a, b)).toBeCloseTo(ratio(b, a), 9);
    expect(gearPair(a, { ...b, wideMm: 16 })).toMatch(/same thickness/);
    const s = gearOf('wheel', { ...keep, teeth: 20, slant: 'slanted', wideMm: 8 }), t = { ...gearFor(s, 'wheel', 40), wideMm: 16 };
    expect(ratio(s, t)).toBeCloseTo(ratio(t, s), 9);
    expect(ratio(s, t)).toBeCloseTo(ratio(s, { ...t, wideMm: 8 }), 9);
  });
});
describe('gears that cannot be made', () => {
  it('the sides of the teeth of a ring must not cross', () => {
    const p = gearOf('ring', { teeth: 24, angleDeg: 30, shift: 0, roomMm: 0 });
    expect(validateGear(p)).toMatch(/would cross/);
    for (let teeth = 24; teeth <= 60; teeth++) expect(validateGear(gearOf('ring', { teeth })), `${teeth}`).toBeNull();
  });
  it('few teeth get strong feet at every pressure angle and slant', () => {
    for (const angleDeg of [14.5, 20, 25, 30]) for (const slant of ['straight', 'slanted', 'arrow'] as const) for (let teeth = 8; teeth <= 40; teeth++) {
      const p = gearOf('wheel', { ...none, teeth, angleDeg, slant }), what = `${angleDeg} ${slant} ${teeth}`;
      expect(gearUndercut(p), what).toBe(false);
      // Not further out than they need.
      if (p.shift > 0.05) expect(gearUndercut({ ...p, shift: p.shift - 0.05 }), what).toBe(true);
    }
    expect(gearUndercut(gearOf('wheel', { ...none, teeth: 20, angleDeg: 14.5, shift: 0 }))).toBe(true);
    expect([shiftFor(17), shiftFor(60)]).toEqual([0, 0]);
  });
  it('the corner of the groove for a key counts, not only its middle', () => {
    const p = gearOf('wheel', { teeth: 20, moduleMm: 1, wideMm: 20, slant: 'slanted', slantDeg: 5, ...holeFor('key', 12) });
    expect(gearWall(p)).toBeCloseTo(0.614, 2);
    expect(validateGear(p)).toMatch(/too wide/);
  });
  it('a slanted bar is as long as its teeth stick out', () => {
    const p = gearOf('rack', { teeth: 112, moduleMm: 1, slant: 'slanted', slantDeg: 45, wideMm: 100 });
    expect(validateGear(p)).toMatch(/598 mm/);
    expect(validateGear({ ...p, slant: 'straight' })).toBeNull();
  });
});
