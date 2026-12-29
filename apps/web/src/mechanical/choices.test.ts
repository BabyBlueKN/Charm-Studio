/** Parts of their own on the plate (W-86): the partner of a bolt, another choice that keeps what was typed, and a second gear where it runs with the first. */
import { describe, expect, it } from 'vitest';
import { quatFromEulerDeg, quatRotate, vec3, type Vec3 } from '@charm-studio/core';
import { THREAD_SIZES } from '@charm-studio/defaults';
import { boltOf, gearFor, gearOf, nutOf, transformToMatrix, validateMechanical, type BoltPart, type Transform } from '@charm-studio/document';
import { besidePlace, firstPart, noPartner, partner, pick } from './choices';


describe('mechanical parts', () => {
  it('every button gives a part that can be made', () => {
    for (const kind of ['bolt', 'nut', 'washer', 'rod', 'gear', 'ring', 'rack'] as const) expect(validateMechanical(firstPart(kind)), kind).toBeNull();
  });
  it('the partner has the same thread, also with numbers of one\'s own', () => {
    expect(partner(boltOf('M10', 'flat'))).toMatchObject({ type: 'nut', size: 'M10', pitchMm: 1.5 });
    const own = partner({ ...nutOf('M8', 'hex'), size: null, wideMm: 14, pitchMm: 3, acrossMm: 24 });
    expect(own).toMatchObject({ type: 'bolt', size: null, wideMm: 14, pitchMm: 3 });
    expect(validateMechanical(own)).toBeNull();
  });
  it('says why there is no nut or bolt for numbers of one\'s own', () => {
    const fine: BoltPart = { ...boltOf('M6', 'none'), size: null, wideMm: 2, pitchMm: 0.5, roomMm: 0 };
    expect(validateMechanical(fine)).toBeNull();
    expect(noPartner(fine)).toMatch(/^There is no nut for these numbers\. .*nothing left to hold on to/);
    for (const size of THREAD_SIZES) expect([noPartner(boltOf(size, 'hex')), noPartner(nutOf(size, 'hex'))]).toEqual([null, null]);
  });
  it('another size or head keeps the length that was typed', () => {
    const b = { ...boltOf('M8', 'hex'), lengthMm: 33 };
    expect(pick(b, { size: 'M12' })).toMatchObject({ size: 'M12', lengthMm: 33, wideMm: 12, head: 'hex' });
    expect(pick(b, { head: 'button' })).toMatchObject({ lengthMm: 33, lying: true });
    for (const head of ['flat', 'thumb', 'socket', 'button'] as const) expect(validateMechanical(pick({ ...b, lengthMm: 2 }, { head })), head).toBeNull();
  });
  it('a second gear stands at the right distance however the first is turned, and one that does not fit is refused', () => {
    const a = gearOf('wheel'), t: Transform = { position: [7, 8, 9], rotation: [30, 40, 50], mirror: [false, false, false] }, b = besidePlace(a, transformToMatrix(t), gearFor(a, 'wheel', 41)), axis = (q: Transform): Vec3 => quatRotate(quatFromEulerDeg(q.rotation), [0, 0, 1]);
    if (typeof b === 'string') throw new Error(b);
    const way = b.position.map((v, i) => v - t.position[i]!) as Vec3;
    expect(Math.hypot(...way)).toBeCloseTo(61, 6);
    expect(vec3.dot(way, axis(t))).toBeCloseTo(0, 6);
    axis(b).forEach((v, i) => expect(v).toBeCloseTo(axis(t)[i]!, 6));
    expect(besidePlace(a, transformToMatrix(t), gearOf('wheel', { moduleMm: 3 }))).toMatch(/tooth size/);
  });
});
