import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { axisOf, checkMesh, connect, cutAtPlane, holeMeshes, joinFace, joinShow, loadEngine, pegParts, type Engine, type JoinAsk, type PegJoint, type PegOverride, type TaperShape, type TriMesh, type Vec3 } from '../src';
import { evenSolids, highest, plugIn, withSections } from '../src/builtIn';
import type { Local } from '../src/cut';
import { withSolids } from '../src/engine';
import { TriTree } from '../src/tree';

/** A taper comes out again, also round an opening, and its gap is the number that is shown (found by a second reader, 2026-12-29). */
const sizes = splitterDefaults.pegs, NEAR_MM = 0.03;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const low = (m: TriMesh): number => m.positions.reduce((s, v, i) => (i % 3 === 2 ? Math.min(s, v) : s), Infinity);
const halves = (s: Manifold): Local[] => cutAtPlane(engine, meshOf(s), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => low(a) - low(b));
const box = (x: number, y: number, z = 40): Local[] => halves(engine.Manifold.cube([x, y, z], true));
/** Codex's blocks: 40 by 40 by 20 mm each, with an opening of 16 by 16 mm through both. */
const ring = (): Local[] => halves(engine.Manifold.cube([40, 40, 40], true).subtract(engine.Manifold.cube([16, 16, 50], true)));
const make = (raw: Local[], taper: Partial<TaperShape> = {}, more: PegOverride = {}, layout?: number): { joint: PegJoint; low: TriMesh; high: TriMesh } => {
  const { joints, parts } = pegParts(engine, raw, sizes, [], { joints: () => ({ mode: 'taper', on: 0, taper, ...more }), down: () => [0, 0, -1], ...(layout && { layout }) });
  parts.forEach((p) => expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 }));
  return { joint: joints[0]!, low: parts[0]!, high: parts[1]! };
};
/** How much the two run into each other at every tenth of the way out, along the way the plug goes in, mm3. */
const caught = ({ joint, low, high }: ReturnType<typeof make>): number => {
  const a = solidOf(low), b = solidOf(high), way = axisOf({ way: [0, 0, 1], ...(joint.tilt && { tilt: joint.tilt }) }), far = joint.taper!.shape.heightMm + 1;
  return Math.max(...Array.from({ length: 11 }, (_, i) => b.translate(way.map((v) => (v * far * i) / 10) as Vec3).intersect(a).volume()));
};
/** The room square to the wall, from points all over the plug to the hole, and from the hole to the plug: the least of all. `most`: from the plug, without the
 * tenth that has most, in the corner of an opening: the point of a corner lies further from both walls beside it than the gap. */
function room({ joint, low, high }: ReturnType<typeof make>, raw: readonly Local[]): { least: number; most: number; points: number } {
  const plug = connect(low), hole = connect(high), skin = new TriTree(raw[1]!.positions, raw[1]!.indices), H = joint.taper!.shape.heightMm, up = joint.tilt ? H * Math.cos((joint.tilt.deg * Math.PI) / 180) : H;
  let least = Infinity, points = 0;
  const rooms: number[] = [];
  for (const [from, to] of [[plug, hole], [hole, plug]] as const) {
    const tree = new TriTree(to.positions, to.indices), p = from.positions, x = from.indices;
    for (let t = 0; t < x.length; t += 3) {
      const c = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[t + k]! + a]!)) as [Vec3, Vec3, Vec3], u = c[1].map((v, a) => v - c[0][a]!), w = c[2].map((v, a) => v - c[0][a]!), n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n);
      // Walls only: neither the faces of the cut nor the ends.
      if (l < 1e-6 || Math.abs(n[2]! / l) > 0.97) continue;
      const steps = Math.min(12, Math.max(2, Math.ceil(Math.sqrt(l) / 0.6)));
      for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) {
        const q = [0, 1, 2].map((a) => c[0][a]! + (u[a]! * i + w[a]! * j) / steps) as Vec3;
        // Between the face, where the foot is, and the end of the plug; nothing that was skin before.
        if (q[2] < 0.6 || q[2] > up - 0.6 || skin.nearest(q[0], q[1], q[2], 0.01) < 0.01) continue;
        const d = tree.nearest(q[0], q[1], q[2]);
        least = Math.min(least, d); points++;
        if (from === plug) rooms.push(d);
      }
    }
  }
  rooms.sort((a, b) => a - b);
  return { least, most: rooms[Math.floor(0.9 * rooms.length)]!, points };
}

describe('a taper can be pulled out', () => {
  it('round an opening, at every angle', () => {
    for (const taper of [{}, { taperDeg: 0 }, { taperDeg: 20 }, { taperDeg: 30, heightMm: 10 }, { taperDeg: 30, coverShare: 0.7, gapMm: 0.05 }]) {
      const made = make(ring(), taper), about = JSON.stringify(taper);
      expect(made.joint.why, about).toBeNull();
      expect(caught(made), about).toBeLessThan(0.01);
      // Nothing of it stands in the opening.
      expect(solidOf(made.low).intersect(engine.Manifold.cube([15.99, 15.99, 60], true)).volume(), about).toBeLessThan(0.01);
    }
  });
  it('is refused with the reason where the other part reaches round behind it', () => {
    // A plate held in a clamp: it comes out sideways, and with a taper on it no longer, as the jaw behind it is nearer than the least taper is high.
    const cube = (x: number, y: number, z: number, at: Vec3): Manifold => engine.Manifold.cube([x, y, z], true).translate(at), plate = meshOf(cube(40, 40, 2, [0, 0, -1]));
    const clamp = (jaw: number): TriMesh => meshOf(cube(50, 40, 20, [5, 0, 10]).add(cube(6, 40, 26 + jaw, [27, 0, 7 - jaw / 2])).add(cube(50, 40, 4, [5, 0, -4 - jaw])));
    /** With the face at height 0 marked as the cut. */
    const cut = (m: TriMesh): Local => ({ ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => ([0, 1, 2].every((k) => Math.abs(m.positions[3 * m.indices[3 * t + k]! + 2]!) < 1e-4) ? -1 : t)) });
    const why = (jaw: number): string | null => pegParts(engine, [cut(plate), cut(clamp(jaw))], sizes, [], { joints: () => ({ mode: 'taper', on: 0, taper: { heightMm: 8 } }), down: () => [0, 0, -1] }).joints[0]!.why;
    expect(why(1)).toBe('caught');
    expect(why(12)).toBeNull();
  });
  it('is made less high where it would come to a point, and says so; where it would be hardly a millimetre high there is none, with the reason', () => {
    const { joint } = make(ring(), { taperDeg: 30, heightMm: 10 });
    expect(joint.taper!.shape.heightMm).toBeLessThan(6);
    expect(joint.taper!.shape.taperDeg).toBe(30);
    expect(joint.smaller).toMatchObject({ depthMm: 10 });
    // A tube, whose wall is as thin everywhere.
    const tube = (): Local[] => halves(engine.CrossSection.circle(20, 96).subtract(engine.CrossSection.circle(9, 96)).extrude(40).translate([0, 0, -20])), none = make(tube(), { taperDeg: 30, coverShare: 0.1 }).joint;
    expect(none).toMatchObject({ why: 'sharp' });
    expect(none.taper).toBeUndefined();
    // What the words offer instead: less lean, or a larger size.
    expect(make(tube(), { taperDeg: 8, coverShare: 0.1 }).joint.why).toBeNull();
    expect(make(tube(), { taperDeg: 30, coverShare: 0.45 }).joint.why).toBeNull();
  });
});

describe('the gap of a taper', () => {
  it('is the number shown, at every height and angle of the sliders', () => {
    const { heightMm, taperDeg, coverShare, gapMm } = sizes.hand.taper;
    for (const gap of [gapMm[0], 0.15, gapMm[1]]) for (const deg of [taperDeg[0], 8, taperDeg[1]]) for (const high of [heightMm[0], 6, 12]) for (const raw of [box(20, 20), box(40, 24)]) {
      const made = make(raw, { gapMm: gap, taperDeg: deg, heightMm: high, coverShare: 0.45 }), about = `gap ${gap}, ${deg} degrees, ${high} high`;
      if (made.joint.taper!.shape.heightMm < 1.5) expect.fail(`${about}: ${made.joint.taper!.shape.heightMm}`);
      const { least, most, points } = room(made, raw);
      expect(points, about).toBeGreaterThan(high > 2 ? 20 : 5);
      expect(least, about).toBeGreaterThan(gap - NEAR_MM);
      expect(most, about).toBeLessThan(gap + NEAR_MM);
      expect(caught(made), about).toBeLessThan(0.01);
    }
    expect(coverShare[0]).toBeLessThan(0.45);
  });
  it('round an opening, inside and outside, and with an outline that is no box', () => {
    const star = engine.CrossSection.circle(12, 48).add(engine.CrossSection.square([44, 9], true)).add(engine.CrossSection.square([9, 34], true)).extrude(40).translate([0, 0, -20]);
    for (const raw of [ring(), halves(star)]) for (const taper of [{ gapMm: 0.05, taperDeg: 30 }, { gapMm: 0.5, taperDeg: 30 }, { gapMm: 0.3 }]) {
      const made = make(raw, { coverShare: 0.6, ...taper }), { least, most } = room(made, raw), about = JSON.stringify(taper);
      expect(least, about).toBeGreaterThan(taper.gapMm - NEAR_MM);
      expect(most, about).toBeLessThan(taper.gapMm + NEAR_MM);
      expect(caught(made), about).toBeLessThan(0.01);
    }
  });
  it('also where it leans', () => {
    for (const tiltDeg of [20, 45]) for (const towardDeg of [0, 110]) for (const taper of [{ gapMm: 0.5, taperDeg: 20 }, { gapMm: 0.5, taperDeg: 30 }, { gapMm: 0.1, taperDeg: 8 }]) {
      const raw = box(80, 60, 60), made = make(raw, { coverShare: 0.12, heightMm: 5, ...taper }, { tiltDeg, towardDeg }), { least, most } = room(made, raw), about = `${tiltDeg} toward ${towardDeg}, ${JSON.stringify(taper)}`;
      expect(made.joint.tilt?.deg, about).toBe(tiltDeg);
      expect(least, about).toBeGreaterThan(taper.gapMm - NEAR_MM);
      expect(most, about).toBeLessThan(taper.gapMm + NEAR_MM);
      expect(caught(made), about).toBeLessThan(0.01);
    }
  });
});

describe('walls that all lean in alike', () => {
  it('are sound on any outline: wavy, rough, with an opening, at any angle, height and gap', () => {
    for (let k = 1; k <= 24; k++) withSolids((own) => withSections((keep) => {
      let seed = 7919 * k;
      const any = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647), wide = 6 + 30 * any(), count = 60 + Math.floor(340 * any()), waves = Array.from({ length: 6 }, () => [any() * 0.16, any() * 6.28] as const), rough = any() < 0.5 ? 0.02 : 0.15;
      const loop = (r: number, x = 0, y = 0): [number, number][] => Array.from({ length: count }, (_, i) => { const a = (2 * Math.PI * i) / count, q = r * (1 + waves.reduce((s, [m, p], j) => s + m * Math.sin((j + 2) * a + p), 0)) + rough * (any() - 0.5); return [x + q * Math.cos(a), y + q * Math.sin(a)]; });
      const round = keep(new engine.CrossSection([loop(wide)])), all = any() < 0.6 ? keep(round.subtract(keep(new engine.CrossSection([loop(wide * (0.1 + 0.3 * any()), wide * 0.3 * any(), wide * 0.2 * any())])))) : round;
      const plug = plugIn(all, 0.1 + 0.75 * any(), sizes.taper, keep), taperDeg = Math.round(30 * any()), gapMm = 0.05 + 0.45 * any(), heightMm = plug ? Math.min(1.5 + 13.5 * any(), highest(plug, taperDeg, 0, sizes.taper, keep)) : 0;
      if (!plug || heightMm < 1.5) return;
      const { add, hole } = evenSolids(engine, own, plug, { heightMm, taperDeg, coverShare: 0.4, gapMm }, 0, 0.4, sizes.taper, keep), about = `outline ${k}, ${taperDeg} degrees, ${heightMm.toFixed(1)} high, gap ${gapMm.toFixed(2)}`;
      expect([add.status(), hole.status()], about).toEqual(['NoError', 'NoError']);
      const block = own(own(own(engine.Manifold.cube([200, 200, heightMm + 3], true)).translate([0, 0, (heightMm + 3) / 2])).subtract(hole)), walls = own(own(add.trimByPlane([0, 0, 1], 0.4)).trimByPlane([0, 0, -1], 0.1 - heightMm));
      expect(Math.abs(walls.minGap(block, 2) - gapMm), about).toBeLessThan(0.02);
      for (const out of [0.02, 0.5, heightMm / 2, heightMm]) expect(own(own(add.translate([0, 0, -out])).intersect(block)).volume(), about).toBeLessThan(1e-3);
    }));
  }, 120_000);
});

describe('what is seen and what is kept', () => {
  it('shows the taper that is made: as high, with the same hole', () => {
    for (const raw of [ring(), box(20, 20)]) for (const taperDeg of [8, 30]) {
      const { joint } = make(raw, { taperDeg, heightMm: 10, gapMm: 0.5 }), { face } = joinFace(engine, raw[0]!, raw[1]!, 1, { way: [0, 0, 1], middle: joint.centre });
      const ask: JoinAsk = { kind: 'taper', shape: { heightMm: 10, taperDeg, coverShare: 0.45, gapMm: 0.5 }, at: [0, 0] }, shown = joinShow(engine, face!, ask, sizes, 0);
      expect(shown.got).toMatchObject({ kind: 'taper' });
      if (shown.got.kind === 'taper') expect(shown.got.shape.heightMm).toBeCloseTo(joint.taper!.shape.heightMm, 1);
      const [hole] = holeMeshes(engine, joint, sizes), volume = solidOf(connect(hole!.shape)).volume();
      expect(Math.abs(solidOf(connect(shown.hole!)).volume() / volume - 1)).toBeLessThan(0.02);
    }
  });
  it('a split from before is made again just as it was', () => {
    const was = make(box(40, 24), {}, {}, 11), old = was.joint.taper!;
    expect(old).not.toHaveProperty('even');
    // Volumes measured before the change.
    expect([solidOf(was.low).volume(), solidOf(was.high).volume()].map((v) => +v.toFixed(2))).toEqual(BEFORE);
  });
  it('and so is every one with peg layout 5 to 14, also round an opening', () => {
    for (let layout = 5; layout < 15; layout++) {
      const was = make(ring(), {}, {}, layout);
      expect(was.joint.taper, `layout ${layout}`).not.toHaveProperty('even');
      expect([solidOf(was.low).volume(), solidOf(was.high).volume()].map((v) => +v.toFixed(2)), `layout ${layout}`).toEqual([29218.12, 24178.42]);
    }
    expect(make(ring()).joint.taper).toMatchObject({ even: true });
  });
});
const BEFORE = [20829.59, 17361.7];
