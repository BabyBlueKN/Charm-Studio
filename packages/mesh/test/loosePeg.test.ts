import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, cutPull, loadEngine, pegKinds, pegMesh, pegParts, pegsToPrint, withSpares, type Engine, type Peg, type PegOptions, type PegPlace, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { sphere } from './shapes';

/** Peg layout 10 (owner, 2026-12-27): a peg is part of a part only where it prints well there, else it is a loose one of a few sizes. */
const sizes = splitterDefaults.pegs, L = sizes.loose;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** With its triangles on the face of the cut marked as such. */
const cutOn = (s: Manifold, on: (p: Vec3) => boolean): Local => { const m = meshOf(s), p = m.positions, x = m.indices; return { ...m, source: Int32Array.from({ length: x.length / 3 }, (_, t) => ([0, 1, 2].every((k) => { const i = 3 * x[3 * t + k]!; return on([p[i]!, p[i + 1]!, p[i + 2]!]); }) ? -1 : t)) }; };
const level = (p: Vec3): boolean => Math.abs(p[2]) < 1e-4;
const halves = (s: Manifold, z = 2): Local[] => cutAtPlane(engine, meshOf(s), { normal: [0, 0, 1], point: [0, 0, z] }).parts.map((p) => p.mesh as Local);
const block = (x = 40, y = 30): Local[] => halves(engine.Manifold.cube([x, y, 80], true));
/** Each part stands as it was: the lower one with its cut face up. */
const standing: PegOptions = { down: () => [0, 0, -1] as Vec3, flat: () => true };
/** The face of the cut looks to the side on both. */
const lying: PegOptions = { down: () => [1, 0, 0] as Vec3, flat: () => true };
const jointOf = (parts: Local[], options: PegOptions) => { const r = pegParts(engine, parts, sizes, [], options); expect(r.joints).toHaveLength(1); for (const p of r.parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 }); return { ...r, joint: r.joints[0]! }; };
/** The peg is clear of both parts by the gap, and goes as deep into the one as into the other. */
function fits(peg: Peg, given: Local[], made: Local[]): void {
  const solid = solidOf(pegMesh(engine, peg, sizes));
  for (const p of made) expect(solid.minGap(solidOf(p), 2)).toBeCloseTo(sizes.gapMm, 2);
  const [a, b] = given.map((p) => solid.intersect(solidOf(p)).volume());
  expect(Math.min(a!, b!)).toBeGreaterThan(0.35 * solid.volume());
}

describe('a peg that is part of a part, or a loose one', () => {
  it('is built in where it stands straight up on a part that lies flat, and is thick enough', () => {
    const { joint } = jointOf(block(), standing);
    expect(joint).toMatchObject({ pegs: [], prints: 'up' });
    expect(joint.posts).toHaveLength(1);
    expect(joint.posts![0]).toMatchObject({ on: 0 });
    expect(joint.posts![0]!.widthMm).toBeGreaterThanOrEqual(L.leastMm);
  });
  it('is loose where it would stick out to the side, lean, or stand on a part that does not lie flat, or where that is not known', () => {
    const tilt = (deg: number): PegOptions => ({ ...standing, down: () => [Math.sin((deg * Math.PI) / 180), 0, -Math.cos((deg * Math.PI) / 180)] as Vec3 });
    for (const o of [lying, tilt(L.uprightDeg + 2), { ...standing, flat: () => false }, {}]) {
      const given = block(), { joint, parts } = jointOf(given, o);
      expect(joint.posts).toBeUndefined();
      expect(joint).toMatchObject({ prints: 'loose', pegs: [{ widthMm: 10, lengthMm: 16, sized: true }] });
      fits(joint.pegs[0]!, given, parts);
    }
    expect(jointOf(block(), tilt(L.uprightDeg - 2)).joint.posts).toHaveLength(1);
  });
  it('is loose where it would be thinner than 5 mm, however well it stands', () => {
    const { joint } = jointOf(block(13, 13), standing);
    expect(joint.posts).toBeUndefined();
    expect(joint.pegs).toHaveLength(1);
    expect(joint.pegs[0]).toMatchObject({ widthMm: 4, lengthMm: 8, sized: true });
  });
  it('is what a person chose, whatever prints better, with the size they chose', () => {
    expect(jointOf(block(), { ...lying, joints: () => ({ mode: 'on', loose: false }) }).joint.posts).toHaveLength(1);
    const { joint } = jointOf(block(), { ...standing, joints: () => ({ mode: 'on', loose: true }) });
    expect(joint).toMatchObject({ prints: 'loose', pegs: [{ widthMm: 10, lengthMm: 16 }] });
    const hand = jointOf(block(), { ...standing, joints: () => ({ mode: 'on', loose: true, widthMm: 7, depthMm: 5 }) }).joint.pegs[0]!;
    expect(hand).toMatchObject({ widthMm: 7, lengthMm: 10 });
    expect(hand.sized).toBeUndefined();
  });
  it('comes out as before in a split kept with layout 9', () => {
    const { joint } = jointOf(block(), { ...lying, layout: 9 });
    expect(joint.pegs).toEqual([]);
    expect(joint.posts).toHaveLength(1);
  });
});

describe('a place that the cut found', () => {
  /** An upper part that sits in a wide hollow of the lower one, with a little room between: no flat face anywhere. */
  const bowl = (): Local[] => { const whole = engine.Manifold.cube([40, 40, 60], true), ball = (r: number): Manifold => engine.Manifold.sphere(r, 128).translate([0, 0, 30]); return [whole.subtract(ball(26)), whole.intersect(ball(25.9))].map((s) => cutOn(s, (p) => Math.abs(Math.hypot(p[0], p[1], p[2] - 30) - 26) < 0.15)); };
  const place = (widthMm: number, riseMm: number): PegPlace => ({ at: [0, 0, 4.05 + riseMm / 2], way: [0, 0, 1], side: [1, 0, 0], widthMm, deepMm: 6, riseMm });
  it('is found by the cut of a cap on a ball, which makes no peg there itself, and holds the cap from both sides', () => {
    const m = sphere(20, 60), on = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number([0, 1, 2].reduce((n, k) => n + m.positions[3 * m.indices[3 * t + k]! + 2]! / 3, 0) > 8)), cut = cutPull(engine, m, on, { ...splitterDefaults.pull, ...splitterDefaults.pullPlaces, pegGapMm: sizes.gapMm }, undefined, undefined, undefined, true);
    expect(cut.places).toHaveLength(cut.pegs.length);
    expect(cut.places.length).toBeGreaterThan(0);
    const given = cut.parts.map((p) => p.mesh as Local), r = jointOf(given, { ...lying, places: cut.places });
    expect(r.joint.pegs).toHaveLength(cut.places.length);
    for (const q of r.joint.pegs) { expect(q.sized).toBe(true); fits(q, given, r.parts); }
  }, 120_000);
  it('gets a loose peg across a curved face, whichever way round the parts are given', () => {
    const given = bowl();
    for (const parts of [given, [given[1]!, given[0]!]]) {
      const r = jointOf(parts, { ...lying, places: [place(6, 0.8)] });
      expect(r.joint).toMatchObject({ prints: 'loose', pegs: [{ widthMm: 6, lengthMm: 12, sized: true }] });
      fits(r.joint.pegs[0]!, parts, r.parts);
    }
  });
  it('gets it built in where that stands up, and nothing of a place that lies in no joint', () => {
    const { joint } = jointOf(bowl(), { ...standing, places: [place(6, 0.8)] });
    expect(joint).toMatchObject({ pegs: [], prints: 'up', posts: [{ on: 0, widthMm: 6 }] });
    const off: PegPlace = { ...place(6, 0.8), at: [0, 0, -15] };
    expect(jointOf(block(), { ...lying, places: [off] }).joint.pegs[0]!.at[2]).toBeCloseTo(2, 3);
  });
  it('takes a smaller size where the larger one has no wall round it', () => {
    const lower = engine.Manifold.cube([9, 9, 30], true).translate([0, 0, -15]), upper = engine.Manifold.cube([40, 40, 30], true).translate([0, 0, 15]);
    const { joint } = jointOf([lower, upper].map((s) => cutOn(s, level)), { ...lying, places: [{ at: [0, 0, 0], way: [0, 0, 1], side: [1, 0, 0], widthMm: 10, deepMm: 8, riseMm: 0 }] });
    expect(joint.pegs[0]).toMatchObject({ widthMm: 6, sized: true });
  });
  it('gives a small part nothing by itself, and a peg when one was asked for', () => {
    const lower = engine.Manifold.cube([40, 40, 30], true).translate([0, 0, -15]), upper = engine.Manifold.cube([12, 12, 7], true).translate([0, 0, 3.5]), parts = [lower, upper].map((s) => cutOn(s, level)), at: PegPlace = { at: [0, 0, 0], way: [0, 0, 1], side: [1, 0, 0], widthMm: 4, deepMm: 4, riseMm: 0 };
    expect(jointOf(parts, { ...lying, places: [at] }).joint).toMatchObject({ pegs: [], why: 'small' });
    expect(jointOf(parts, { ...lying, places: [{ ...at, asked: true }] }).joint.pegs).toMatchObject([{ widthMm: 4 }]);
  });
});

describe('loose pegs to print', () => {
  const peg = (widthMm: number, lengthMm: number, sized = true): Peg => ({ at: [0, 0, 0], way: [0, 0, 1], side: [1, 0, 0], widthMm, lengthMm, ...(sized && { sized: true as const }) });
  it('come with one spare of each size, the largest first, and lie on their side', () => {
    const all = [peg(4, 8), peg(10, 16), peg(4, 8)];
    expect(pegKinds(all).map(({ peg: p, needed, print }) => [p.widthMm, needed, print])).toEqual([[10, 1, 2], [4, 2, 3]]);
    const list = withSpares(all), m = pegsToPrint(engine, list, sizes), box = solidOf(m).boundingBox();
    expect(list.map((p) => p.widthMm)).toEqual([10, 10, 4, 4, 4]);
    expect(solidOf(m).decompose()).toHaveLength(5);
    expect(box.min[2]).toBeCloseTo(0, 4);
    expect(box.max[2]).toBeCloseTo(10, 4);
  });
  it('are bevelled at both ends', () => {
    const { pegs: [p] } = jointOf(block(), lying).joint, end = solidOf(pegMesh(engine, { ...p!, side: [1, 0, 0] }, sizes)).slice(p!.at[2] + p!.lengthMm / 2 - 0.01).bounds();
    expect(end.max[0] - end.min[0]).toBeCloseTo(6, 1);
  });
  it('have no spares in a split from before', () => {
    const old = [peg(5, 10, false), peg(5, 10, false)];
    expect(withSpares(old)).toEqual(old);
  });
});
