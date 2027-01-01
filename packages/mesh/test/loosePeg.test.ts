import { createHash } from 'node:crypto';
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, cutPull, loadEngine, NEW_PEG_SHAPES, PEG_SHAPES, pegKinds, pegMesh, pegParts, pegsToPrint, withSpares, type Engine, type Peg, type PegOptions, type PegPlace, type PegSizes, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { withSolids } from '../src/engine';
import { keptSolids } from '../src/pegs';
import { sphere } from './shapes';

/** Peg layout 13 (owner, 2026-12-27): a peg is part of a part only where it prints well there, else it is a loose one of a few sizes. */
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
/** A bar cut across, too long to be a small part. */
const bar = (x: number, y: number): Local[] => [engine.Manifold.cube([x, y, 60], true).translate([0, 0, -30]), engine.Manifold.cube([x, y, 40], true).translate([0, 0, 20])].map((s) => cutOn(s, level));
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
  it('is built in on the largest part, where it stands straight up as that lies flat, and is thick enough', () => {
    const { joint } = jointOf(block(), standing);
    expect(joint).toMatchObject({ pegs: [], prints: 'up' });
    expect(joint.posts).toHaveLength(1);
    expect(joint.posts![0]).toMatchObject({ on: 0 });
    expect(joint.posts![0]!.widthMm).toBeGreaterThanOrEqual(L.leastMm);
  });
  it('is never built in on a part that is not the largest, however well it stands there: an arm, hair or a flower gets a hole', () => {
    // Only the smaller, upper part would carry it upright.
    const { joint } = jointOf(block(), { down: (i) => (i === 0 ? [1, 0, 0] : [0, 0, 1]) as Vec3, flat: () => true });
    expect(joint.posts).toBeUndefined();
    expect(joint).toMatchObject({ prints: 'loose', pegs: [{ widthMm: 5, lengthMm: 10 }] });
  });
  it('is loose where it would stick out to the side, lean, or stand on a part that does not lie flat, or where that is not known', () => {
    const tilt = (deg: number): PegOptions => ({ ...standing, down: () => [Math.sin((deg * Math.PI) / 180), 0, -Math.cos((deg * Math.PI) / 180)] as Vec3 });
    for (const o of [lying, tilt(L.uprightDeg + 2), { ...standing, flat: () => false }, {}]) {
      const given = block(), { joint, parts } = jointOf(given, o);
      expect(joint.posts).toBeUndefined();
      expect(joint).toMatchObject({ prints: 'loose', pegs: [{ widthMm: 5, lengthMm: 10, sized: true }] });
      fits(joint.pegs[0]!, given, parts);
    }
    expect(jointOf(block(), tilt(L.uprightDeg - 2)).joint.posts).toHaveLength(1);
  });
  it('replays layout 16 narrow blocks byte for byte from f62448bfa', () => {
    const hash = createHash('sha256');
    for (const [wide, widthMm] of [[8.6, 5], [8, 5], [7.4, 3], [6.6, 3], [6, 3], [5.4, 1.75], [4.6, 1.75]] as const) {
      const { joints, parts } = jointOf(bar(wide, wide), { ...standing, layout: 16 });
      expect(joints[0]!.pegs[0]!.widthMm).toBe(widthMm);
      hash.update(JSON.stringify(joints));
      for (const p of parts) hash.update(p.positions).update(p.indices).update(p.source);
    }
    expect(hash.digest('hex')).toBe('15c690f11a4c4cad7bc6c8d9ae12c48be9820628c784fcdccf125745e9070830');
  });
  it('is as large as the joint has room for: 5 mm, 3 mm, or a piece of filament', () => {
    // The opening with 1.2 mm around it needs 8.5 mm for the large one, 6.5 mm for the small one, 4.4 mm for filament.
    for (const [wide, widthMm] of [[8.6, 5], [8, 3], [7.4, 3], [6.6, 3], [6, 1.75], [5.4, 1.75], [4.6, 1.75]] as const) {
      const given = bar(wide, wide), { joint, parts } = jointOf(given, { ...standing, layout: 17 }), [p] = joint.pegs;
      expect(p, `${wide} mm`).toMatchObject({ widthMm });
      expect(Math.hypot(p!.at[0], p!.at[1])).toBeLessThan(0.1);
      if (widthMm > 2) fits(p!, given, parts);
    }
    expect(jointOf(bar(4, 4), standing).joint).toMatchObject({ pegs: [], why: 'no-room' });
  });
  it('leaves the wall round the hole also right at the face, where a thin neck joins two wide parts', () => {
    // 0.2 mm of neck on either side of the cut: thinner than what is looked at further in (the independent review of 2026-12-27).
    const { Manifold: M } = engine, neck = (wide: number, high = 0.2): Local[] => [1, -1].map((s) => M.cube([10, 10, 30], true).translate([0, 0, s * (15 + high)]).add(M.cube([wide, wide, high + 0.1], true).translate([0, 0, (s * (high + 0.1)) / 2]))).map((s) => cutOn(s, level));
    const skin = (wide: number, high = 0.2): void => {
      const given = neck(wide, high), { joint, parts } = jointOf(given, standing), [p] = joint.pegs;
      if (!p) return;
      // Seen just beside the cut, the neck still goes all the way round the hole, 0.8 mm wide at the least.
      const around = engine.CrossSection.square([wide, wide], true);
      for (const part of parts) {
        const cut = solidOf(part).slice(solidOf(part).boundingBox().min[2] < -1 ? -0.02 : 0.02), [hole, ...more] = around.subtract(cut).decompose().filter((q) => q.area() > 0.01);
        expect([cut.numContour(), more.length], `${wide} wide, ${high} high`).toEqual([2, 0]);
        expect(hole!.offset(0.8, 'Miter').subtract(around).area(), `${wide} wide, ${high} high`).toBeLessThan(1e-3);
      }
      if (!p.filament) fits(p, given, parts);
    };
    for (const wide of [4.6, 5.4, 6, 7.4, 8]) for (const high of [0.1, 0.2, 0.3, 1]) skin(wide, high);
    expect(jointOf(neck(5.4), standing).joint.pegs[0]).toMatchObject({ widthMm: 1.75 });
    expect(jointOf(neck(4), standing).joint).toMatchObject({ pegs: [], why: 'no-room' });
  });
  it('stands in the middle wherever the joint is, also seen from the other side, and is measured from there', () => {
    const given = bar(8, 8).map((p) => ({ ...p, positions: p.positions.map((v, i) => v + [7, 11, 0][i % 3]!) }));
    for (const parts of [given, [given[1]!, given[0]!]]) {
      const { joint } = jointOf(parts, standing), [p] = joint.pegs;
      expect(Math.hypot(p!.at[0] - 7, p!.at[1] - 11)).toBeLessThan(0.1);
      expect(Math.hypot(...joint.place!.at)).toBeLessThan(0.01);
    }
  });
  it('is a longer one where the joint slopes, and goes far enough into both', () => {
    const { Manifold: M } = engine, slope = 40 * (Math.PI / 180), n: Vec3 = [Math.sin(slope), 0, Math.cos(slope)], whole = M.cube([7, 7, 90], true), [top, bottom] = whole.splitByPlane(n, 0);
    const given = [bottom, top].map((q) => cutOn(q, (p) => Math.abs(p[0] * n[0] + p[2] * n[2]) < 1e-4)), at: PegPlace = { at: [0, 0, 0], way: [0, 0, 1], side: [1, 0, 0], widthMm: 4, deepMm: 4, riseMm: 3.5 };
    const { joint, parts } = jointOf(given, { ...lying, places: [at] }), [p] = joint.pegs;
    expect(p).toMatchObject({ widthMm: 3, lengthMm: 9, sized: true });
    expect((p!.lengthMm - p!.apartMm!) / 2).toBeGreaterThanOrEqual(L.leastDeepMm);
    fits(p!, given, parts);
  });
  it('grows with a part wider than 100 mm', () => {
    expect(jointOf(block(200, 60), lying).joint.pegs[0]!.widthMm).toBeGreaterThan(8);
  });
  it('is what a person chose, whatever prints better, with the size they chose', () => {
    expect(jointOf(block(), { ...lying, joints: () => ({ mode: 'on', loose: false }) }).joint.posts).toHaveLength(1);
    const { joint } = jointOf(block(), { ...standing, joints: () => ({ mode: 'on', loose: true }) });
    expect(joint).toMatchObject({ prints: 'loose', pegs: [{ widthMm: 5, lengthMm: 10 }] });
    const hand = jointOf(block(), { ...standing, joints: () => ({ mode: 'on', loose: true, widthMm: 7, depthMm: 5 }) }).joint.pegs[0]!;
    expect(hand).toMatchObject({ widthMm: 7, lengthMm: 10 });
    expect(hand.sized).toBeUndefined();
    const moved = jointOf(block(), { ...standing, joints: () => ({ mode: 'on', loose: true, at: [6, 0] }) }).joint;
    expect(moved.place!.at[0]).toBeCloseTo(6, 0);
  });
  it('comes out as before in a split kept with layout 12', () => {
    const { joint } = jointOf(block(), { ...lying, layout: 12 });
    expect(joint.pegs).toEqual([]);
    expect(joint.posts).toHaveLength(1);
  });
});

describe('a piece of filament in a thin joint', () => {
  it('has two round holes of 2 mm, 4 mm deep, and is not printed', () => {
    const given = bar(4.6, 4.6), { joint, parts } = jointOf(given, standing), p = joint.pegs[0]!;
    expect(p).toMatchObject({ widthMm: 1.75, lengthMm: 7.5, shape: 'round', filament: { holeMm: 2 } });
    given.forEach((g, i) => expect(solidOf(g).volume() - solidOf(parts[i]!).volume()).toBeCloseTo(Math.PI * 4, 0));
    expect(withSpares([p])).toEqual([]);
    expect(pegKinds([p])).toEqual([]);
  });
  it('says that one alone lets the part turn, takes two where there is room, and one where another joint or the shape holds it', () => {
    expect(jointOf(bar(4.6, 4.6), standing).joint.turns).toBe(true);
    const { joint } = jointOf(bar(16, 4.6), standing), [p, q] = joint.pegs;
    expect(joint.turns).toBeUndefined();
    expect(joint.pegs).toHaveLength(2);
    expect(Math.abs(p!.at[0] - q!.at[0])).toBeGreaterThan(8);
    // Both as far from the middle.
    expect(p!.at[0] + q!.at[0]).toBeLessThan(0.2);
    expect(p!.way).toEqual(q!.way);
  });
  it('goes into both shoulders of a pair of arms the same way, each in the middle of its own', () => {
    const { Manifold: M } = engine, body = M.cube([30, 20, 40], true).translate([0, 0, -20]), arm = (x: number): Manifold => M.cube([4.6, 4.6, 12]).translate([x - 2.3, -2.3, 0]), arms = arm(-9).add(arm(9)).add(M.cube([22.6, 4.6, 4]).translate([-11.3, -2.3, 12]));
    const { joint } = jointOf([body, arms].map((s) => cutOn(s, level)), lying);
    expect(joint.pegs).toHaveLength(2);
    expect(joint.turns).toBeUndefined();
    expect(joint.pegs.map((p) => Math.sign(p.at[0])).sort((a, b) => a - b)).toEqual([-1, 1]);
    for (const p of joint.pegs) { expect(Math.abs(Math.abs(p.at[0]) - 9)).toBeLessThan(0.15); expect(p.way[2]).toBeCloseTo(1, 6); expect(p.filament).toBeDefined(); expect(Math.abs(p.at[1])).toBeLessThan(0.1); }
  });
});

describe('filament chosen as the connector', () => {
  const F = L.filament, F_ = { mode: 'filament' } as const;
  it('keeps the wall round its own hole when its part is locked, not round that of a peg', () => {
    const { joint } = jointOf(block(), { ...standing, joints: () => F_ });
    withSolids((own) => {
      const all = keptSolids(engine, own, joint, sizes, 0.84), sum = (l: readonly { solid: Manifold }[]): number => l.reduce((v, q) => v + q.solid.volume(), 0);
      expect(all.length).toBeGreaterThan(0);
      for (const k of all) expect(sum(k.round.flat())).toBeCloseTo(sum(k.free), 3);
    });
  });
  /** Two round holes of 2 mm in line and as deep as each other, with the wall all round them and behind them. */
  const holds = (given: Local[], r: { joint: { pegs: Peg[] }; parts: Local[] }, wall = L.wallMm): void => {
    expect(r.joint.pegs.length).toBeGreaterThan(0);
    for (const p of r.joint.pegs) {
      expect(p).toMatchObject({ widthMm: F.widthMm, shape: 'round', filament: { holeMm: F.holeMm } });
      const rod = solidOf(pegMesh(engine, p, sizes)), taken = given.map((g, i) => solidOf(g).subtract(solidOf(r.parts[i]!)));
      const [a, b] = taken.map((t) => t.intersect(engine.Manifold.sphere(9, 24).translate(p.at))), deep = [a!, b!].map((t) => t.volume() / (Math.PI * (F.holeMm / 2) ** 2));
      expect(Math.abs(deep[0]! - deep[1]!)).toBeLessThan(0.05);
      expect(deep[0]!).toBeGreaterThan(F.deepMm.at(-1)!);
      // Nothing of the part is nearer to the hole than the wall, but at the face that the hole comes out of.
      const whole = given.map((g) => solidOf(g)).reduce((x, y) => x.add(y)), box = engine.Manifold.cube([200, 200, 200], true);
      expect(box.subtract(whole).minGap(a!.add(b!), 5)).toBeGreaterThan(wall - 0.02);
      // Straight in and straight out again.
      for (const by of [0, 0.5, 2, 5]) for (const [i, s] of [[0, 1], [1, -1]] as const) expect(rod.translate(p.way.map((v) => v * s * by) as Vec3).intersect(solidOf(r.parts[i]!)).volume()).toBeLessThan(1e-3);
    }
  };
  const small = (r = 5, high = 5): Local[] => [engine.Manifold.cube([40, 40, 30], true).translate([0, 0, -15]), engine.Manifold.cylinder(high, r, r, 48)].map((s) => cutOn(s, level));
  it('is made on a small part that gets nothing by itself, for its joint or for all, and both parts still lie flat', () => {
    const given = small();
    expect(jointOf(given, lying).joint).toMatchObject({ why: 'small', pegs: [] });
    for (const o of [{ joints: () => F_ }, { kind: 'filament' as const }]) {
      const r = jointOf(given, { ...lying, ...o });
      expect(r.joint).toMatchObject({ why: null, prints: 'loose', size: { flat: true } });
      expect(r.joint.posts ?? r.joint.pins).toBeUndefined();
      expect(r.joint.roomy).toBeUndefined();
      holds(given, r);
      // Nothing stands out of either part.
      r.parts.forEach((p, i) => expect(solidOf(p).subtract(solidOf(given[i]!)).volume()).toBeLessThan(1e-3));
    }
  });
  it('comes in twos where there is room, so that the part cannot turn, else one that says that it can', () => {
    expect(jointOf(small(7, 7), { ...lying, joints: () => F_ }).joint).toMatchObject({ pegs: [{}, {}] });
    const one = jointOf(small(2.6), { ...lying, joints: () => F_ });
    expect(one.joint).toMatchObject({ pegs: [{}], turns: true });
    holds(small(2.6), one);
  });
  it('goes in deep and a little nearer to each other sooner than short and far apart', () => {
    // Thick in the middle, only 3.7 mm at both ends.
    const M = engine.Manifold, given = [M.cube([30, 12, 30], true).translate([0, 0, -15]), M.cube([30, 12, 3.7], true).translate([0, 0, 1.85]).add(M.cube([12, 12, 14], true).translate([0, 0, 7]))].map((s) => cutOn(s, level)), r = jointOf(given, { ...lying, joints: () => F_ });
    expect(r.joint.pegs).toHaveLength(2);
    for (const p of r.joint.pegs) expect(p.lengthMm).toBe(7.5);
    holds(given, r);
  });
  it('does not go where a wall would get too thin, to the side or behind it, and never through the skin', () => {
    for (const parts of [small(2), small(6, 2.5)]) {
      const r = jointOf(parts, { ...lying, joints: () => F_ });
      expect(r.joint).toMatchObject({ pegs: [], why: 'no-room' });
      r.parts.forEach((p, i) => expect(p).toBe(parts[i]));
    }
  });
  it('is also taken on a large joint, which then says that a printed peg has room', () => {
    const given = block(), r = jointOf(given, { ...standing, joints: () => F_ });
    expect(r.joint).toMatchObject({ roomy: true, prints: 'loose' });
    expect(r.joint.posts).toBeUndefined();
    holds(given, r);
    expect(jointOf(bar(5.4, 5.4), { ...standing, joints: () => F_ }).joint.roomy).toBeUndefined();
  });
  it('keeps its hole of 2 mm when the model gets another size, and is judged anew', () => {
    const at = (k: number): Local[] => [engine.Manifold.cube([40 * k, 40 * k, 30 * k], true).translate([0, 0, -15 * k]), engine.Manifold.cylinder(7 * k, 5 * k, 5 * k, 48)].map((s) => cutOn(s, level));
    for (const k of [1, 2, 4]) holds(at(k), jointOf(at(k), { ...lying, joints: () => F_ }));
    expect(jointOf(at(4), { ...lying, joints: () => F_ }).joint.roomy).toBe(true);
    expect(jointOf(at(0.4), { ...lying, joints: () => F_ }).joint).toMatchObject({ pegs: [], why: 'no-room' });
  });
});

describe('parts that go together in the order they were cut', () => {
  it('get their pegs along the ways of the cuts, also when one has to come off sideways before another lifts', () => {
    // A clamp round the block and its lid, under the one and over the other: the lid only lifts once the sheet went off to the side.
    const { Manifold: M } = engine, box = (from: Vec3, to: Vec3): Manifold => M.cube([to[0] - from[0], to[1] - from[1], to[2] - from[2]]).translate(from);
    const body = box([-20, -20, -40], [20, 20, 0]), lid = box([-20, -20, 0], [20, 20, 12]), sheet = box([20, -20, -42], [40, 20, 14]).add(box([-20, -20, 12], [20, 20, 14])).add(box([-20, -20, -42], [20, 20, -40])), flat = (p: Vec3, z: number): boolean => Math.abs(p[2] - z) < 1e-4, beside = (p: Vec3): boolean => Math.abs(p[0] - 20) < 1e-4;
    const parts = [cutOn(body, (p) => flat(p, 0) || flat(p, -40) || beside(p)), cutOn(lid, (p) => flat(p, 0) || flat(p, 12) || beside(p)), cutOn(sheet, (p) => p[0] < 20.01 && p[2] > -40.01 && p[2] < 12.01 && (flat(p, 12) || flat(p, -40) || beside(p)))];
    const of = (o: PegOptions, a: number, b: number) => pegParts(engine, parts, sizes, [], o).joints.find((j) => j.parts.includes(a) && j.parts.includes(b))!;
    const x: Vec3 = [1, 0, 0], ways: Record<string, Vec3> = { '01': [0, 0, 1], '02': x, '12': x }, apart = (a: number, b: number): Vec3 => (a < b ? ways[`${a}${b}`]! : (ways[`${b}${a}`]!.map((v) => -v) as Vec3));
    const lidOn = of({ ...lying, apart }, 0, 1), clamp = of({ ...lying, apart }, 0, 2);
    expect(lidOn).toMatchObject({ why: null, pegs: [{ widthMm: 5 }] });
    expect(Math.abs(lidOn.pegs[0]!.way[2])).toBeCloseTo(1, 6);
    expect(clamp.why).toBeNull();
    expect(Math.abs(clamp.pegs[0]!.way[0])).toBeCloseTo(1, 6);
    // Without the ways of the cuts the clamp lies around the others, as far as anyone can tell from the faces.
    expect(of(lying, 0, 2).pegs).toEqual([]);
  });
  it('never turn a peg to a way in which the part runs into something further on, that hung on the other one in the cut', () => {
    // A thin plate that went off to the side and a little up, from under a roof. Only a peg straight up has room in it, and that way the roof is.
    const { Manifold: M } = engine, plate = cutOn(M.cube([20, 20, 7], true).translate([0, 0, 3.5]), level), roof = cutOn(M.cube([30, 30, 5], true).translate([0, 0, 25]), () => false);
    const parts = [cutOn(M.cube([40, 40, 40], true).translate([0, 0, -20]), level), plate, roof], off: Vec3 = [0.95, 0, Math.sqrt(1 - 0.95 ** 2)];
    const asked = { ...lying, apart: (a: number, b: number): Vec3 | undefined => (a === 0 && b === 1 ? off : a === 1 && b === 0 ? (off.map((v) => -v) as Vec3) : undefined) };
    const pegs = (o: PegOptions) => pegParts(engine, parts, sizes, [], o).joints.find((j) => j.parts.includes(0) && j.parts.includes(1))!.pegs;
    expect(Math.abs(pegs(asked)[0]!.way[2])).toBeCloseTo(1, 3);
    expect(pegs({ ...asked, sides: (a, b) => [a === 1 ? [1] : [0, 2], b === 1 ? [1] : [0, 2]] })).toEqual([]);
  });
});

describe('a joint that is not level', () => {
  /** An upper part that sits in a wide hollow of the lower one, with a little room between: no flat face anywhere. */
  const bowl = (): Local[] => { const whole = engine.Manifold.cube([40, 40, 60], true), ball = (r: number): Manifold => engine.Manifold.sphere(r, 128).translate([0, 0, 30]); return [whole.subtract(ball(26)), whole.intersect(ball(25.9))].map((s) => cutOn(s, (p) => Math.abs(Math.hypot(p[0], p[1], p[2] - 30) - 26) < 0.15)); };
  const place = (widthMm: number, riseMm: number): PegPlace => ({ at: [3, 0, 4.05 + riseMm / 2], way: [0, 0, 1], side: [1, 0, 0], widthMm, deepMm: 6, riseMm });
  it('is found by the cut of a cap on a ball, which makes no peg there itself, and gets one loose peg that holds the cap from both sides', () => {
    const m = sphere(20, 60), on = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number([0, 1, 2].reduce((n, k) => n + m.positions[3 * m.indices[3 * t + k]! + 2]! / 3, 0) > 8)), cut = cutPull(engine, m, on, { ...splitterDefaults.pull, pegGapMm: sizes.gapMm }, undefined, undefined, undefined, undefined, true);
    expect(cut.places).toHaveLength(cut.pegs.length);
    expect(cut.places.length).toBeGreaterThan(0);
    const given = cut.parts.map((p) => p.mesh as Local), r = jointOf(given, { ...lying, places: cut.places });
    expect(r.joint.pegs).toMatchObject([{ widthMm: 5, sized: true }]);
    expect(Math.hypot(r.joint.pegs[0]!.at[0], r.joint.pegs[0]!.at[1])).toBeLessThan(0.5);
    // The sliders for its place start at 0.
    expect(Math.hypot(...r.joint.place!.at)).toBeLessThan(0.01);
    fits(r.joint.pegs[0]!, given, r.parts);
  }, 120_000);
  it('gets it in the middle, not where the cut found room beside it, whichever way round the parts are given', () => {
    const given = bowl();
    for (const parts of [given, [given[1]!, given[0]!]]) {
      const r = jointOf(parts, { ...lying, places: [place(6, 0.8)] }), [p] = r.joint.pegs;
      expect(r.joint).toMatchObject({ prints: 'loose', pegs: [{ widthMm: 5, lengthMm: 10, sized: true }] });
      expect(Math.hypot(p!.at[0], p!.at[1])).toBeLessThan(0.1);
      fits(p!, parts, r.parts);
    }
  });
  it('gets it built in where that stands up on the largest part, and nothing of a place that lies in no joint', () => {
    expect(jointOf(bowl(), { ...standing, places: [place(6, 0.8)] }).joint).toMatchObject({ pegs: [], prints: 'up', posts: [{ on: 0 }] });
    const off: PegPlace = { ...place(6, 0.8), at: [0, 0, -15] };
    expect(jointOf(block(), { ...lying, places: [off] }).joint.pegs[0]!.at[2]).toBeCloseTo(2, 3);
  });
  it('gives a small part nothing by itself, and a peg when one was asked for', () => {
    const lower = engine.Manifold.cube([40, 40, 30], true).translate([0, 0, -15]), upper = engine.Manifold.cube([12, 12, 7], true).translate([0, 0, 3.5]), parts = [lower, upper].map((s) => cutOn(s, level)), at: PegPlace = { at: [0, 0, 0], way: [0, 0, 1], side: [1, 0, 0], widthMm: 4, deepMm: 4, riseMm: 0 };
    expect(jointOf(parts, { ...lying, places: [at] }).joint).toMatchObject({ pegs: [], why: 'small' });
    expect(jointOf(parts, { ...lying, places: [{ ...at, asked: true }] }).joint.pegs[0]).toMatchObject({ widthMm: 5 });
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
  it('are beveled at both ends', () => {
    const { pegs: [p] } = jointOf(block(), lying).joint, end = solidOf(pegMesh(engine, { ...p!, side: [1, 0, 0] }, sizes)).slice(p!.at[2] + p!.lengthMm / 2 - 0.01).bounds();
    expect(end.max[0] - end.min[0]).toBeCloseTo(3, 1);
  });
  it('have no spares in a split from before', () => {
    const old = [peg(5, 10, false), peg(5, 10, false)];
    expect(withSpares(old)).toEqual(old);
  });
});

describe('a half round peg (owner, 2026-12-28: "all pegs type should be either half round or square")', () => {
  const half = (over: object = {}): PegOptions => ({ ...lying, joints: () => ({ mode: 'on' as const, shape: 'half' as const, ...over }) });
  it('goes as deep into both parts as a square one, with the same room all round, and cannot turn', () => {
    const given = block(), { joint, parts } = jointOf(given, half()), [p] = joint.pegs;
    expect(p).toMatchObject({ shape: 'half', widthMm: 5, lengthMm: 10, sized: true });
    fits(p!, given, parts);
    const bare = solidOf(pegMesh(engine, p!, sizes));
    // Turned by a quarter about its own axis it runs into the walls of its holes.
    const turned = bare.translate([-p!.at[0], -p!.at[1], 0]).rotate([0, 0, 90]).translate([p!.at[0], p!.at[1], 0]);
    expect(parts.reduce((v, m) => v + turned.intersect(solidOf(m)).volume(), 0)).toBeGreaterThan(5);
  });
  it('lies on its flat side to print, and nothing on it leans out', () => {
    const { joint } = jointOf(block(), half()), m = pegsToPrint(engine, joint.pegs, sizes), box = solidOf(m).boundingBox(), p = m.positions;
    expect(box.min[2]).toBeCloseTo(0, 4);
    expect(box.max[2]).toBeCloseTo(2.5, 1);
    let flat = 0, under = 0;
    for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => { const v = 3 * m.indices[i + k]!; return [p[v]!, p[v + 1]!, p[v + 2]!]; }) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
      const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n);
      if (l < 1e-9) continue;
      if (Math.max(a[2]!, b[2]!, c[2]!) < 1e-3) flat += l / 2;
      // Steeper than 45 degrees everywhere else, the small bevels beside the flat among them.
      else if (n[2]! / l < -Math.SQRT1_2 - 0.02) under += l / 2;
    }
    expect(flat).toBeGreaterThan(25);
    expect(under).toBeLessThan(1e-3);
  });
  it('is loose also where a square one would be built in, and is taken for all joints when that is chosen', () => {
    expect(jointOf(block(), { ...standing, shape: 'half' }).joint).toMatchObject({ prints: 'loose', pegs: [{ shape: 'half' }] });
    expect(jointOf(block(), { ...standing, shape: 'half' }).joint.posts).toBeUndefined();
    // Too thin for it: filament, as for a square one.
    expect(jointOf(bar(5.4, 5.4), { ...standing, shape: 'half' }).joint.pegs[0]).toMatchObject({ widthMm: 1.75, shape: 'round' });
  });
  it('is the only shape to choose besides the square one; the others are still read', () => {
    expect(NEW_PEG_SHAPES).toEqual(['square', 'half']);
    expect(PEG_SHAPES).toEqual(['square', 'round', 'hex', 'd', 'half']);
  });
});

describe('how tight a loose peg sits', () => {
  const fit = (roomMm: number, smallerMm: number): PegSizes => ({ ...sizes, loose: { ...L, fit: { ...L.fit, roomMm, smallerMm } } });
  const made = (s: PegSizes, o: PegOptions = lying) => { const r = pegParts(engine, block(), s, [], o); return { ...r, peg: r.joints[0]!.pegs[0]! }; };
  const wide = (m: TriMesh): number => { const b = solidOf(m).boundingBox(); return b.max[2] - b.min[2]; };
  it('has one number for the room, now that of all other pegs, and one for how much smaller a peg comes out, now none', () => {
    expect(L.fit).toEqual({ roomMm: sizes.gapMm, smallerMm: 0, instead: sizes.gapMm });
  });
  it.each(['square', 'half'] as const)('makes the hole of a %s one by the first, and the peg to print by the second', (shape) => {
    const o: PegOptions = { ...lying, shape };
    for (const [roomMm, smallerMm] of [[0.15, 0], [0.05, 0], [0.1, 0.1], [0.05, 0.05]] as const) {
      const s = fit(roomMm, smallerMm), { peg, parts } = made(s, o);
      // As it comes out of the printer, that much smaller than it is drawn, it has the room.
      for (const p of parts) expect(solidOf(pegMesh(engine, { ...peg, growMm: undefined } as unknown as Peg, s)).minGap(solidOf(p), 2)).toBeCloseTo(roomMm, 2);
      expect(wide(pegsToPrint(engine, [peg], s)) - wide(pegsToPrint(engine, made(fit(roomMm, 0), o).joints[0]!.pegs, s))).toBeCloseTo(2 * smallerMm, 3);
      expect(solidOf(pegsToPrint(engine, [peg], s)).boundingBox().min[2]).toBeCloseTo(0, 4);
    }
  });
  it('leaves a gap that a person chose, for one joint or for all, a built-in peg and a piece of filament', () => {
    const s = fit(0.05, 0), gap = (parts: Local[], peg: Peg, of: PegSizes): number => solidOf(pegMesh(engine, peg, of)).minGap(solidOf(parts[0]!), 2);
    const one = made(s, { ...lying, joints: () => ({ mode: 'on' as const, gapMm: 0.3 }) }), all = made({ ...s, gapMm: 0.2 });
    expect(gap(one.parts, one.peg, s)).toBeCloseTo(0.3, 2);
    expect(gap(all.parts, all.peg, s)).toBeCloseTo(0.2, 2);
    expect(made(s, standing).parts.map((p) => solidOf(p).volume())).toEqual(jointOf(block(), standing).parts.map((p) => solidOf(p).volume()));
    const [was, now] = [sizes, s].map((q) => pegParts(engine, bar(5.4, 5.4), q, [], standing).parts.map((p) => solidOf(p).volume()));
    expect(now).toEqual(was);
  });
  it('touches nothing in a split kept with layout 12', () => {
    const [was, now] = [sizes, fit(0.05, 0.1)].map((s) => pegParts(engine, block(), s, [], { ...lying, layout: 12 }).parts.map((p) => solidOf(p).volume()));
    expect(now).toEqual(was);
  });
});

describe('two or three loose pegs in one joint', () => {
  const many = (parts: Local[], count: 1 | 2 | 3, more: object = {}) => jointOf(parts, { ...lying, joints: () => ({ mode: 'on' as const, count, ...more }) });
  const apart = (pegs: readonly Peg[]): number => Math.min(...pegs.flatMap((p, i) => pegs.slice(i + 1).map((q) => Math.hypot(...p.at.map((v, k) => v - q.at[k]!)))));
  it('are of the few sizes, all alike, far apart, and each with its room and its wall', () => {
    for (const count of [2, 3] as const) for (const shape of ['square', 'half'] as const) {
      const given = block(), { joint, parts } = many(given, count, { shape });
      expect(joint.pegs, `${count} ${shape}`).toHaveLength(count);
      expect(joint.smaller).toBeUndefined();
      for (const p of joint.pegs) {
        expect(p).toMatchObject({ widthMm: 5, lengthMm: 10, sized: true, ...(shape === 'half' && { shape }) });
        expect(Math.min(20 - Math.abs(p.at[0]), 15 - Math.abs(p.at[1]))).toBeGreaterThan(2.5 + sizes.gapMm + L.wallMm - 0.2);
        fits(p, given, parts);
      }
      expect(apart(joint.pegs)).toBeGreaterThan(20);
      expect(pegKinds(joint.pegs)).toMatchObject([{ needed: count, print: count + 1 }]);
    }
  });
  it('are thinner, or fewer, where there is no room for all, and that is said', () => {
    expect(many(bar(30, 7), 2).joint.pegs.map((p) => p.widthMm)).toEqual([3, 3]);
    const { joint } = many(bar(13, 13), 3);
    expect(joint.pegs.length).toBeLessThan(3);
    expect(joint.pegs.length).toBeGreaterThan(0);
    expect(joint.smaller).toMatchObject({ count: 3 });
  });
  it('is one when one was asked for', () => { expect(many(block(), 1).joint.pegs).toHaveLength(1); });
});

describe('a part that catches straight off', () => {
  // `apart`: the way the model says the cut took it; `aside`: the free way beside it. Whichever of the two the model gives as the way of the cut, the pegs go along the free one.
  const tilted = (deg: number): Vec3 => [Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)], Z: Vec3 = [0, 0, 1], of = (w: Vec3, apart?: Vec3): PegOptions => ({ loose: () => Z, pulled: () => true, aside: () => w, ...(apart && { apart: () => apart }) });
  it.each([6, 12])('has its loose pegs along the way beside that, %i degrees, in every layout and whatever the way of the cut is given as', (deg) => {
    const w = tilted(deg), given = cutAtPlane(engine, meshOf(engine.Manifold.cube([48, 48, 48], true)), { normal: Z, point: [0, 0, 2] }).parts.map((p) => p.mesh as Local);
    for (const layout of [11, 12, 13]) for (const apart of layout < 13 ? [undefined] : [undefined, Z, w, w.map((v) => -v) as Vec3]) for (const count of [1, 2] as const) {
      const { joints: [j], parts } = pegParts(engine, given, sizes, [], { layout, ...of(w, apart), joints: () => ({ mode: 'on', count, loose: true }) });
      expect(j!.pegs, `layout ${layout}, ${String(apart)}`).toHaveLength(count);
      for (const p of j!.pegs) expect(Math.abs(p.way[0] * w[0] + p.way[2] * w[2])).toBeCloseTo(1, 6);
      for (const p of parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    }
  });
  it.each([0, 6, 9, 12])('goes on along the free way with every kind of loose connector, %i degrees beside the way of its cut', (deg) => {
    const w = tilted(deg), given = cutAtPlane(engine, meshOf(engine.Manifold.cube([48, 48, 48], true)), { normal: Z, point: [0, 0, 2] }).parts.map((p) => p.mesh as Local);
    const kinds = { square: { mode: 'on', loose: true }, 'half round': { mode: 'on', loose: true, shape: 'half' }, 'round pin': { mode: 'dowel' }, filament: { mode: 'filament' } } as const;
    for (const [name, kind] of Object.entries(kinds)) for (const count of [1, 2] as const) {
      const { joints: [j], parts } = pegParts(engine, given, sizes, [], { ...of(w, Z), joints: () => ({ ...kind, count }) }), why = `${name}, ${count}`;
      // Filament takes no number: two pieces, or one where it stands slanted on the face, as the part cannot turn on that.
      expect(j!.pegs, why).toHaveLength(kind.mode === 'filament' ? (deg < 9 ? 2 : 1) : count);
      for (const p of j!.pegs) expect(Math.abs(p.way[0] * w[0] + p.way[2] * w[2]), why).toBeCloseTo(1, 6);
      for (const p of parts) expect(checkMesh(engine, p), why).toMatchObject({ ready: true, shells: 1 });
      // The finished parts: the upper one comes down onto the lower one with its pegs in, along the free way, and nothing is in its way.
      const [low, high] = parts.map(solidOf).sort((a, b) => a.boundingBox().min[2] - b.boundingBox().min[2]), pegs = j!.pegs.map((p) => solidOf(pegMesh(engine, p, sizes)));
      const caught = (along: Vec3): number => Math.max(...Array.from({ length: 40 }, (_, i) => { const at = high!.translate(along.map((v) => (v * i) / 2) as Vec3); return Math.max(at.intersect(low!).volume(), ...pegs.map((p) => at.intersect(p).volume())); }));
      expect(caught(w), why).toBeLessThan(0.01);
      // Straight down the pegs would be in the way of it.
      if (deg) expect(caught(Z), why).toBeGreaterThan(0.1);
    }
  });
  it('has them straight where there is no room for one along the way beside it', () => {
    // A thin bar: only a piece of filament fits, and one that leans 30 degrees comes out at the side.
    const w = tilted(30), given = bar(4.8, 4.8), straight = pegParts(engine, given, sizes, [], { loose: () => Z, pulled: () => true, apart: () => Z, joints: () => ({ mode: 'on', loose: true }) }).joints[0]!;
    expect(straight.pegs.length).toBe(1);
    for (const apart of [Z, w]) {
      const j = pegParts(engine, given, sizes, [], { ...of(w, apart), joints: () => ({ mode: 'on', loose: true }) }).joints[0]!;
      expect(j.pegs, String(apart)).toHaveLength(1);
      expect(Math.abs(j.pegs[0]!.way[2]), String(apart)).toBeCloseTo(1, 6);
    }
  });
});

describe('one more cut in a split that was kept before', () => {
  // A foot, and a smaller block on it that is then cut across: only the joint of its two pieces is new.
  const foot = (): Local => cutOn(engine.Manifold.cube([40, 30, 100], true).translate([0, 0, -50]), level), top = (): Manifold => engine.Manifold.cube([40, 30, 80], true).translate([0, 0, 40]);
  const cutTop = (): Local[] => [engine.Manifold.cube([40, 30, 40], true).translate([0, 0, 20]), engine.Manifold.cube([40, 30, 40], true).translate([0, 0, 60])].map((s) => cutOn(s, (p) => level(p) || Math.abs(p[2] - 40) < 1e-4));
  const old = { is: (a: number, b: number): boolean => a === 0 || b === 0 }, of = (r: { joints: { parts: [number, number] }[] }, a: number, b: number) => r.joints.find((j) => j.parts.includes(a) && j.parts.includes(b)) as ReturnType<typeof pegParts>['joints'][number];
  it('leaves the part that may be printed the very same, whatever layout its peg had, and gives the new joint the newest', () => {
    for (const layout of [1, 2, 4, 5, 8, 12, 13]) {
      const was = pegParts(engine, [foot(), cutOn(top(), level)], sizes, [], { ...lying, layout }), given = [foot(), ...cutTop()], now = pegParts(engine, given, sizes, [], { ...lying, older: { ...old, layout } }), plain = pegParts(engine, given, sizes, [], lying);
      expect(now.parts[0]!.positions, `layout ${layout}`).toEqual(was.parts[0]!.positions);
      expect(now.parts[0]!.indices).toEqual(was.parts[0]!.indices);
      const before = of(was, 0, 1), after = of(now, 0, 1);
      expect([after.pegs, after.posts, after.why]).toEqual([before.pegs, before.posts, before.why]);
      expect(before.pegs.length + (before.posts?.length ?? 0)).toBeGreaterThan(0);
      expect(of(now, 1, 2).pegs).toEqual(of(plain, 1, 2).pegs);
      expect(of(now, 1, 2).pegs[0]).toMatchObject({ widthMm: 5, lengthMm: 10, sized: true });
      for (const p of now.parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    }
  });
  it('gives nothing to a joint that had no pegs', () => {
    const given = [foot(), ...cutTop()], now = pegParts(engine, given, sizes, [], { ...lying, older: old });
    expect(now.parts[0]).toBe(given[0]);
    expect(of(now, 0, 1)).toMatchObject({ pegs: [], why: 'off' });
    expect(of(now, 1, 2).pegs).toHaveLength(1);
  });
  it('keeps what was chosen by hand for the joint from before', () => {
    const joints = (a: number, b: number) => (old.is(a, b) ? { mode: 'pin' as const, on: 0 } : undefined), was = pegParts(engine, [foot(), cutOn(top(), level)], sizes, [], { ...lying, layout: 8, joints }), now = pegParts(engine, [foot(), ...cutTop()], sizes, [], { ...lying, joints, older: { ...old, layout: 8 } });
    expect(of(was, 0, 1).pins!.length).toBeGreaterThan(0);
    expect(now.parts[0]!.positions).toEqual(was.parts[0]!.positions);
  });
});
