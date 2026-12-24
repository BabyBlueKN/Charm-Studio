/** Where the two DuoLock latches go (R23.5 §3): on real outlines, always two or a plain reason. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { balancePoint, cookieShape, countPoints, defaultContourOptions, difference, duoLockSpec, intersection, lockEar, lockFits, lockFootprint, lockPoint, mapRegions, offset, placeLocks, pointInRing, rect, stampBacking, totalArea, traceRaster, type LockSite, type Region, type Vec2 } from '../src/index';
import { decodePng } from './png';

const { ear, groove, placement, receiver, rail } = duoLockSpec;
const PIVOT = duoLockSpec.pivotX - duoLockSpec.stampEdgeX;
const art = (file: string, longestMm: number, smoothing = defaultContourOptions().smoothing) => {
  const a = traceRaster(decodePng(readFileSync(new URL(`../../../fixtures/artwork/${file}`, import.meta.url))), { ...defaultContourOptions(), smoothing, size: { mode: 'fit', longestMm } });
  return stampBacking(a.detail, a.silhouette, { mode: 'deboss', backingMm: 4, detailMm: 3, draftDeg: 5, filletMm: 0, backingClearanceMm: 1.5, mirror: true, minFaceWallMm: 0.5, minRemainingMm: 1.5, recess: null });
};
const handleOn = (b: Region[]) => ({ center: balancePoint(b, b, { mirror: false, mode: 'deboss' })!, diameterMm: 15 });
const disc = (c: Vec2, d: number): Region => ({ outer: Array.from({ length: 180 }, (_, i) => [c[0] + (d / 2) * Math.cos((i * Math.PI) / 90), c[1] + (d / 2) * Math.sin((i * Math.PI) / 90)] as Vec2), holes: [] });
const boxAt = (s: LockSite, x0: number, x1: number, y0: number, y1: number): Region => ({ outer: ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Vec2[]).map((p) => lockPoint(s, p)), holes: [] });
const left = (a: Region[], b: Region[]) => totalArea(difference(a, b));

/** Every placement rule again with polygon clipping, independent of the search's own arithmetic. */
function audit(b: Region[], sites: readonly LockSite[], handle: { center: Vec2; diameterMm: number }) {
  const bore = offset(b, duoLockSpec.cutter.clearance, 0.002), wall = offset(b, 2.35, 0.002);
  for (const s of sites) {
    const end = groove.from + groove.length;
    expect(left([boxAt(s, 0.36, end + 1.5, -groove.head / 2 - 1.5, groove.head / 2 + 1.5)], b)).toBeLessThan(1e-3); // groove and its wall
    const x0 = receiver.from - duoLockSpec.stampEdgeX;
    expect(left([boxAt(s, x0, x0 + rail.length, -(receiver.side + receiver.width), -receiver.side)], offset(bore, -0.19, 0.002))).toBeLessThan(1e-3); // receiver inside the bore
    const pivot = lockPoint(s, [PIVOT, 0]), park = lockPoint(s, [PIVOT, -duoLockSpec.dimpleRadius]);
    expect(totalArea(intersection([disc(pivot, ear.clipRoom - 0.02), disc(park, ear.parkingHole + 2 * placement.holeToWall - 0.02)], wall))).toBeLessThan(1e-3); // clear of the cutter's wall
    const parts = lockEar(s, bore);
    expect(parts).toHaveLength(1);
    expect(left([disc(pivot, ear.pivotHole + 2), disc(park, ear.pad - 0.02)], [...parts, ...offset(bore, 2.07)])).toBeLessThan(1e-3); // whole rims
    expect(totalArea(intersection(parts, wall))).toBeLessThan(1e-6);
    expect(totalArea(intersection(lockFootprint(s), [disc(handle.center, handle.diameterMm + 2 * placement.handleGap - 0.02)]))).toBeLessThan(0.02);
    expect(lockFits(b, s, { handle })).toBe(true);
  }
  const [p, q] = sites.map((s) => lockFootprint(s));
  expect(totalArea(intersection(p!, q!))).toBe(0);
}

describe('placeLocks', () => {
  it.each<[string, () => Region[]]>([
    ['circle 70', () => cookieShape('circle', 70, 70)],
    ['circle 50', () => cookieShape('circle', 50, 50)],
    ['heart 70', () => cookieShape('heart', 70, 65)],
    ['square 40', () => cookieShape('square', 40, 40)],
    ['fluted circle 70', () => cookieShape('flutedCircle', 70, 70)],
    ['star 70', () => cookieShape('star', 70, 66.7)],
    ['gingerbread 70', () => cookieShape('gingerbread', 60, 70)],
    ['goat 70', () => art('goat.png', 66.5)],
    ['jumpsuit 70', () => art('jumpsuit-decoded.png', 66.5)],
  ])('%s: two sites far apart that pass every rule', (_, make) => {
    const b = make(), handle = handleOn(b);
    const r = placeLocks(b, { handle });
    expect(r.reason).toBeUndefined();
    const [p, q] = r.sites!, far = r.sites ? r.separationMm : 0;
    const size = Math.max(...[0, 1].map((k) => Math.max(...b[0]!.outer.map((v) => v[k]!)) - Math.min(...b[0]!.outer.map((v) => v[k]!))));
    expect(far).toBeCloseTo(Math.hypot(p.x - q.x, p.y - q.y), 9);
    expect(far).toBeGreaterThan(0.55 * size);
    audit(b, r.sites!, handle);
    expect(placeLocks(b, { handle })).toEqual(r); // same input, same answer
  });

  it.each(['circle', 'heart'] as const)('a 40 mm %s has no room beside the handle, and says so', (id) => {
    const b = cookieShape(id, 40, 40), r = placeLocks(b, { handle: handleOn(b) });
    expect(r.sites).toBeNull();
    expect(r).toMatchObject({ code: 'handle', reason: expect.stringMatching(/too small.*handle.*larger/) });
  });

  it('gives a plain reason for outlines without a usable edge', () => {
    expect(placeLocks([])).toMatchObject({ sites: null, code: 'no-backing' });
    expect(placeLocks([rect(0, 0, 60, 60), rect(80, 0, 140, 60)])).toMatchObject({ sites: null, code: 'several-pieces' });
    // Teeth every 4 mm: no edge long enough for a receiver.
    const n = 110, saw: Region = { outer: Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, q = i % 2 ? 35 : 31; return [q * Math.cos(a), q * Math.sin(a)] as Vec2; }), holes: [] };
    expect(placeLocks([saw])).toMatchObject({ sites: null, code: 'no-edge' });
    expect(placeLocks(cookieShape('square', 12, 12))).toMatchObject({ sites: null });
    // The older cutter (1 mm gap, 3 mm wall) leaves no room for the clip between the pivot and the wall.
    expect(placeLocks(cookieShape('square', 70, 70), { clearanceMm: 1, wallMm: 3 })).toMatchObject({ sites: null, code: 'cutter-wall' });
  });

  it('keeps clear of holes in the backing and of a handle away from the middle', () => {
    const b = difference(cookieShape('square', 70, 70), [rect(-34, 16, -10, 30)]);
    const handle = { center: [18, -18] as Vec2, diameterMm: 15 };
    const r = placeLocks(b, { handle });
    expect(r.sites).not.toBeNull();
    audit(b, r.sites!, handle);
  });

  it('turns with the outline', () => {
    // Not the goat: places are tried at steps from the outline's first point, and its best pair just
    // fits from one start and not from another (both are sound; the same holds for goat.svg before W-64).
    const b = art('jumpsuit-decoded.png', 66.5), a = (25 * Math.PI) / 180;
    const turned = mapRegions(b, ([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
    const p = placeLocks(b), q = placeLocks(turned);
    expect(Math.abs(p.sites![0].x * Math.cos(a) - p.sites![0].y * Math.sin(a) - q.sites![0].x)).toBeLessThan(1.5);
    expect(Math.abs(p.sites![1].x * Math.cos(a) - p.sites![1].y * Math.sin(a) - q.sites![1].x)).toBeLessThan(1.5);
  });

  it('rejects a site pushed into a corner or off the edge', () => {
    const b = cookieShape('square', 70, 70);
    const site = { x: -35, y: 0, angleDeg: 0, insetMm: 0 };
    expect(lockFits(b, site)).toBe(true);
    expect(lockFits(b, { ...site, y: 30 })).toBe(false);
    expect(lockFits(b, { ...site, x: -33 })).toBe(false);
    expect(lockFits(b, site, { handle: { center: [-18, 0], diameterMm: 15 } })).toBe(false);
    for (const p of [[PIVOT, 0], [PIVOT, -duoLockSpec.dimpleRadius]] as Vec2[]) expect(pointInRing(lockPoint(site, p), b[0]!.outer)).toBe(false);
  });

  it('is quick on a detailed outline', () => {
    // As traced, steps and all: a fair outline has fewer points.
    const b = art('goat.png', 66.5, 0), handle = handleOn(b);
    expect(countPoints(b)).toBeGreaterThan(800);
    placeLocks(b, { handle });
    const t = performance.now();
    for (let i = 0; i < 5; i++) placeLocks(b, { handle });
    // Aim: 50 ms each (about 10-20 ms on the development machine); the limit allows for a busy one.
    expect((performance.now() - t) / 5).toBeLessThan(150);
  });
});
