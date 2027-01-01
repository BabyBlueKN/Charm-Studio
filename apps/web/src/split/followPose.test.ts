/** The cuts of a split on the same figure after it was posed: a made-up one. */
import { beforeAll, describe, expect, it } from 'vitest';
import { poseDefaults, splitterDefaults } from '@charm-studio/defaults';
import { Pose, loadEngine, outlines, spotOf, type TriMesh } from '@charm-studio/mesh';
import type { Vec3 } from '@charm-studio/core';
import { PLACES, clicked, poseFigure } from '../../../../packages/mesh/test/poseFigure';
import { Follow } from './followPose';
import type { CutStep, Plane, StraightStep } from './recipe';

const DEG = Math.PI / 180, dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], off = (a: Vec3, b: Vec3): number => Math.hypot(...a.map((v, k) => v - b[k]!));
/** Across the upper arm on the right, below the shoulder, and across the left arm. */
const arm = (side: 1 | -1): Plane => { const way: Vec3 = [side * 10, 0, -14], l = Math.hypot(...way); return { normal: way.map((v) => v / l) as Vec3, point: [side * 16, 0, 53] }; };
let was: TriMesh, now: TriMesh, follow: Follow;
const spotsOf = (m: TriMesh, p: Plane) => outlines(m, p.normal, dot(p.normal, p.point)).map(spotOf), nearest = (m: TriMesh, p: Plane) => spotsOf(m, p).sort((a, b) => off(a.centre, p.point) - off(b.centre, p.point))[0]!;
beforeAll(async () => {
  const f = poseFigure(await loadEngine(), 1.6), found = Pose.between(f, clicked(f, PLACES.elbow), clicked(f, PLACES.hand), poseDefaults.sizes);
  if ('why' in found) throw new Error(found.why);
  was = { positions: f.positions, indices: f.indices };
  now = { positions: found.pose.bent([-40 * DEG, 0, 0], found.pose.reach([-40 * DEG, 0, 0], null)), indices: f.indices };
  follow = new Follow(was, now, splitterDefaults.followPose);
}, 60_000);

describe('a split that goes along with the pose', () => {
  it('a place goes with the skin it lies on, also one a little off it', () => {
    const { triangle: t } = clicked(was, PLACES.hand), at = (m: TriMesh): Vec3 => [0, 1, 2].map((d) => [0, 1, 2].reduce((n, k) => n + m.positions[3 * m.indices[3 * t + k]! + d]! / 3, 0)) as Vec3;
    expect(off(at(was), at(now))).toBeGreaterThan(5);
    expect(off(follow.place(at(was)), at(now))).toBeLessThan(1e-4);
    expect(off(follow.place([0, -15, 83]), [0, -15, 83])).toBeLessThan(1e-4);
  });
  it('a cut where nothing moved stays where it is', () => {
    const plane = arm(-1), r = follow.plane(plane, [nearest(was, plane)])!;
    expect(r.offMm).toBeLessThan(0.01);
    expect(dot(r.plane.normal, plane.normal)).toBeGreaterThan(0.99999);
    expect(off(r.at![0]!.centre, nearest(was, plane).centre)).toBeLessThan(0.01);
  });
  it('a cut beyond the bend turns with the limb and is as large as before', () => {
    const plane: Plane = { normal: [0, 0, -1], point: [24.6, 0, 37.5] }, place = nearest(was, plane), r = follow.plane(plane, [place])!;
    expect(Math.acos(dot(r.plane.normal, plane.normal)) / DEG).toBeGreaterThan(20);
    expect(off(r.at![0]!.centre, place.centre)).toBeGreaterThan(3);
    expect(r.at![0]!.areaMm2 / place.areaMm2).toBeGreaterThan(0.9);
    expect(r.at![0]!.areaMm2 / place.areaMm2).toBeLessThan(1.1);
    expect(r.offMm).toBeLessThan(0.5);
  });
  it('where the chin comes down over an aslant cut of the neck, a plane beside it still goes round the neck alone', async () => {
    const f = poseFigure(await loadEngine(), 2), r = Pose.between(f, clicked(f, PLACES.neck), clicked(f, PLACES.nose), poseDefaults.sizes);
    if ('why' in r) throw new Error(r.why);
    const turn: Vec3 = [30 * DEG, 0, 0], a = { positions: f.positions, indices: f.indices }, bent = new Follow(a, { positions: r.pose.bent(turn, r.pose.reach(turn, null)), indices: f.indices }, splitterDefaults.followPose);
    // From the nape up under the chin.
    const plane: Plane = { normal: [-0.05, 0.659, 0.75].map((v) => v / Math.hypot(0.05, 0.659, 0.75)) as Vec3, point: [0, 0, 64] }, neck = nearest(a, plane), q = bent.plane(plane, [neck])!;
    expect(neck.areaMm2).toBeLessThan(200);
    expect(new Follow(a, { positions: r.pose.bent(turn, r.pose.reach(turn, null)), indices: f.indices }, { ...splitterDefaults.followPose, tilts: [] }).plane(plane, [neck])).toBeNull();
    expect(q.at![0]!.areaMm2 / neck.areaMm2).toBeGreaterThan(0.67);
    expect(q.at![0]!.areaMm2 / neck.areaMm2).toBeLessThan(1.5);
    expect(q.offMm).toBeLessThan(2);
    // One that lies too far off the old line is no longer the same cut.
    expect(new Follow(a, { positions: r.pose.bent(turn, r.pose.reach(turn, null)), indices: f.indices }, { ...splitterDefaults.followPose, off: 0.05 }).plane(plane, [neck])).toBeNull();
  }, 60_000);
  it('what was chosen by triangles stays, what a step made is forgotten, and lines go along', () => {
    const eye = { part: '0', object: 'abc', made: [1, 2] } as CutStep, dots: Vec3[] = [[21, -3.6, 46], [25, -4.2, 33.5]];
    expect(follow.step(eye)!.step).toEqual({ part: '0', object: 'abc' });
    const seam = follow.step({ part: '0', seam: { dots, groove: false } })!.step as unknown as { seam: { dots: Vec3[] } };
    expect(off(seam.seam.dots[1]!, follow.place(dots[1]!))).toBeLessThan(1e-9);
    const straight = { part: '0.2', plane: arm(1), at: null, made: [3] } as StraightStep & { made: number[] }, next = follow.step(straight)!;
    expect(next.step).not.toHaveProperty('made');
  });
  it('a claw that stands on a shelf cannot go along, and another model is refused', () => {
    expect(follow.step({ part: '0', object: 'abc', stand: { way: [0, 0, -1], at: 3 } } as CutStep)).toBeNull();
    expect(() => new Follow(was, { positions: now.positions, indices: now.indices.slice(3) }, splitterDefaults.followPose)).toThrow('same triangles');
  });
});
