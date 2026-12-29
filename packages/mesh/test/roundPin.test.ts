import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { joinFace, joinShow, joinStart, roundPinTest, checkMesh, connect, cutAtPlane, drillAt, halfPin, inchBit, loadEngine, nextDrill, pegKinds, pegMesh, pegParts, pegsToPrint, withSpares, type Engine, type Peg, type PegOptions, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

/** Round pins in holes of drill sizes (owner, 2026-12-29). */
const sizes = splitterDefaults.pegs, L = sizes.loose, R = L.round;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const block = (x: number, y: number, z = 60): Local[] => cutAtPlane(engine, meshOf(engine.Manifold.cube([x, y, z], true)), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local);
const dowel = (more: object = {}): PegOptions => ({ joints: () => ({ mode: 'dowel', ...more }) });
const jointOf = (parts: Local[], options: PegOptions) => { const r = pegParts(engine, parts, sizes, [], options); expect(r.joints).toHaveLength(1); for (const p of r.parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 }); return { ...r, joint: r.joints[0]! }; };
/** A bit, or the way it goes, along the pin. */
const bit = (p: Peg, widthMm: number, from: number, to: number): Manifold => engine.Manifold.cylinder(to - from, widthMm / 2, widthMm / 2, 128).translate([p.at[0], p.at[1], from]);

describe('the sizes of round pins', () => {
  it('are those of drill bits, with the nearest inch bit', () => {
    expect(R.drillsMm).toEqual([1.5, 2, 2.5, 3, 4, 5, 6]);
    expect(R.drillsMm.map((d) => inchBit(d, R).name)).toEqual(['1/16', '5/64', '3/32', '1/8', '5/32', '3/16', '1/4']);
    expect(inchBit(3, R).widerMm).toBeCloseTo(0.175);
    expect(inchBit(5, R).widerMm).toBeCloseTo(-0.2375);
    expect(R.drillsMm.map((d) => nextDrill(d, R))).toEqual([2, 2.5, 3, 4, 5, 6, 7]);
    expect([1, 1.5, 2.9, 3, 9].map((v) => drillAt(v, R))).toEqual([1.5, 1.5, 2.5, 3, 6]);
  });
  it('make halves whose flat side is the widest but for its cut edge, and that are no higher than half the hole', () => {
    for (const d of R.drillsMm) {
      const p = halfPin(d, R.fit.roomMm, R), wide = Math.max(...p.map(([u]) => u)), high = Math.max(...p.map(([, v]) => v));
      expect(wide).toBeLessThanOrEqual(d / 2 - R.fit.roomMm + 1e-9);
      expect(high).toBeCloseTo(d / 2 - R.fit.roomMm - R.glueMm / 2, 2);
      const foot = Math.max(...p.filter(([, v]) => v < 1e-9).map(([u]) => u));
      expect(wide - foot).toBeGreaterThan(0.1);
    }
  });
});

describe('a joint with round pins', () => {
  it('gets two, in holes as wide as the bit in both parts, straight and on one line', () => {
    const given = block(40, 30), { joint, parts } = jointOf(given, dowel());
    expect(joint).toMatchObject({ prints: 'loose', pegs: [{ widthMm: 4, drill: { nextMm: 5 } }, { widthMm: 4 }] });
    expect(joint.turns).toBeUndefined();
    for (const p of joint.pegs) {
      expect(Math.abs(p.way[2])).toBeCloseTo(1);
      const deep = p.lengthMm / 2 + R.endMm;
      for (const part of parts) {
        const solid = solidOf(part);
        // A bit of its size goes all the way in and takes next to nothing off; the next one cuts.
        expect(solid.intersect(bit(p, p.widthMm - 0.02, -deep + 0.01, deep - 0.01)).volume()).toBeLessThan(1e-6);
        expect(solid.intersect(bit(p, p.widthMm + 0.1, -deep, deep)).volume()).toBeGreaterThan(1);
        // Straight in from the face, far out.
        expect(solid.intersect(bit(p, p.widthMm - 0.02, part.positions.some((_, i) => i % 3 === 2 && part.positions[i]! > 1) ? -R.reachMm : 0.01, part.positions.some((_, i) => i % 3 === 2 && part.positions[i]! > 1) ? -0.01 : R.reachMm)).volume()).toBeLessThan(1e-6);
      }
    }
  });
  it('keeps the wall round each hole also after the next bit', () => {
    for (const [x, y] of [[40, 30], [18, 9], [12, 8]] as const) {
      const { joint } = jointOf(block(x, y), dowel());
      expect(joint.pegs.length).toBeGreaterThan(0);
      for (const p of joint.pegs) expect(Math.min(x / 2 - Math.abs(p.at[0]), y / 2 - Math.abs(p.at[1])) - p.drill!.nextMm / 2).toBeGreaterThan(L.wallMm - 0.02);
    }
  });
  it('fills the hole with two halves, but for the room and the glue', () => {
    const { joint, parts } = jointOf(block(40, 30), dowel({ widthMm: 5, depthMm: 6, count: 1 })), p = joint.pegs[0]!;
    expect(p).toMatchObject({ widthMm: 5, lengthMm: 12 });
    const pin = solidOf(pegMesh(engine, p, sizes)), two = pin.decompose();
    expect(two).toHaveLength(2);
    expect(two[0]!.minGap(two[1]!, 1)).toBeCloseTo(R.glueMm, 3);
    for (const part of parts) expect(pin.minGap(solidOf(part), 1)).toBeCloseTo(R.fit.roomMm, 2);
    expect(pin.volume()).toBeGreaterThan(0.85 * Math.PI * 2.5 ** 2 * 12);
  });
  it('says when there is room for one only, which lets the part turn, and when a size is not there', () => {
    const one = jointOf(block(11, 11), dowel({ widthMm: 4 })).joint;
    expect(one.pegs).toHaveLength(1);
    expect(one.turns).toBe(true);
    // Two were asked for: they are thinner. And two that have no room at all are one.
    const two = jointOf(block(11, 11), dowel({ widthMm: 6, count: 2 })).joint;
    expect(two.pegs).toHaveLength(2);
    expect(two.pegs[0]!.widthMm).toBeLessThan(4);
    expect(two.smaller).toMatchObject({ widthMm: 6 });
    const narrow = jointOf(block(5.5, 5.5), dowel({ widthMm: 6, count: 2 })).joint;
    expect(narrow.pegs).toHaveLength(1);
    expect(narrow.smaller).toMatchObject({ count: 2, widthMm: 6 });
    // Between two bits it is the one below.
    expect(jointOf(block(40, 30), dowel({ widthMm: 3.4 })).joint.pegs[0]!.widthMm).toBe(3);
    expect(jointOf(block(4, 4), dowel()).joint).toMatchObject({ pegs: [], why: 'no-room' });
  });
  it('goes nowhere that a bit does not reach', () => {
    // A cup over a post: straight above each place of the lower face is open, under the upper one a shelf of the same part is in the way.
    const box = (size: Vec3, at: Vec3): Manifold => engine.Manifold.cube(size, true).translate(at);
    const shelf = box([30, 20, 20], [0, 0, 10]).add(box([4, 20, 40], [17, 0, 0])).add(box([38, 20, 8], [0, 0, -24])), low = box([30, 20, 16], [0, 0, -8]);
    const on = (s: Manifold): Local => { const m = meshOf(s), x = m.indices; return { ...m, source: Int32Array.from({ length: x.length / 3 }, (_, t) => ([0, 1, 2].every((k) => Math.abs(m.positions[3 * x[3 * t + k]! + 2]!) < 1e-4) ? -1 : t)) }; };
    expect(jointOf([on(low), on(shelf)], dowel()).joint).toMatchObject({ pegs: [], why: 'no-room' });
    expect(jointOf([on(low), on(box([30, 20, 20], [0, 0, 10]))], dowel()).joint.pegs).toHaveLength(2);
  });
  it('is not made for a small part unless it is chosen there', () => {
    const small = cutAtPlane(engine, meshOf(engine.Manifold.cube([40, 40, 40], true).translate([0, 0, -20]).add(engine.Manifold.cube([9, 9, 9], true).translate([0, 0, 0.5]))), { normal: [0, 0, 1], point: [0, 0, 1e-3] }).parts.map((p) => p.mesh as Local);
    expect(jointOf(small, { kind: 'dowel' }).joint).toMatchObject({ pegs: [], why: 'small' });
    expect(jointOf(small, dowel()).joint.pegs.length).toBeGreaterThan(0);
    expect(jointOf(block(40, 30), { kind: 'dowel' }).joint.pegs).toHaveLength(2);
  });
});

describe('round pins before they are made', () => {
  it('are shown in the sizes of drill bits, with the wall the joint keeps', () => {
    const face = (x: number, y: number) => { const [a, b] = block(x, y); return joinFace(engine, a!, b!, 0.5).face!; };
    expect(joinStart(engine, face(40, 30), 'dowel', sizes)).toMatchObject({ kind: 'peg', drill: true, loose: true, widthMm: 4, lengthMm: 8, gapMm: R.fit.roomMm });
    // 5.5 mm wide: a hole of 2.5 mm with 1.45 mm round it.
    const small = joinStart(engine, face(5.5, 5.5), 'dowel', sizes);
    expect(small).toMatchObject({ widthMm: 2.5 });
    const shown = joinShow(engine, face(40, 30), { ...small, widthMm: 3, lengthMm: 5 } as never, sizes, 0);
    expect(shown.fits).toBe(true);
    const [plug, hole] = [shown.plug!, shown.hole!].map((m) => solidOf(m).boundingBox());
    expect(hole!.max[0] - hole!.min[0]).toBeCloseTo(3, 1);
    expect(plug!.max[0] - plug!.min[0]).toBeCloseTo(3 - 2 * R.fit.roomMm, 1);
    expect(joinShow(engine, face(3, 3), small, sizes, 0).fits).toBe(false);
  });
});

describe('the test piece', () => {
  it('has a hole of the bit for each step, and two halves for it, longer the tighter they are', () => {
    const rooms = R.testStepsMm.map((s) => R.fit.roomMm + s), piece = roundPinTest(engine, [3, 4], rooms, sizes), all = solidOf(piece).decompose(), pins = all.filter((s) => s.boundingBox().max[2] < 5);
    expect(rooms.map((r) => Math.round(100 * r))).toEqual([5, 0, -5]);
    expect(all).toHaveLength(1 + 12);
    expect(pins).toHaveLength(12);
    const long = pins.map((s) => { const b = s.boundingBox(); return Math.round(b.max[0] - b.min[0]); });
    expect([...new Set(long)].sort((a, b) => a - b)).toEqual([12, 14, 16]);
    for (const s of pins) expect(s.boundingBox().min[2]).toBeCloseTo(0, 5);
    // The next bit keeps its wall in the block too.
    expect(checkMesh(engine, piece).ready).toBe(true);
  });
});

describe('the pins to print', () => {
  it('are halves that lie flat and need nothing under them, one pin more than needed', () => {
    const { joint } = jointOf(block(40, 30), dowel({ widthMm: 3 })), all = withSpares(joint.pegs), m = pegsToPrint(engine, all, sizes);
    expect(pegKinds(joint.pegs)).toMatchObject([{ needed: 2, print: 3 }]);
    const lying = solidOf(m), box = lying.boundingBox();
    expect(lying.decompose()).toHaveLength(6);
    expect(box.min[2]).toBeCloseTo(0, 5);
    expect(box.max[2]).toBeCloseTo(1.5 - R.fit.roomMm - R.glueMm / 2, 2);
    // All of them on the plate, and nothing hangs over: no layer is wider than the one under it by more than the cut edge.
    const at = (z: number): number => lying.slice(z).area();
    expect(at(0.01)).toBeGreaterThan(0.8 * at(0.2));
    for (let z = 0.25; z < box.max[2]; z += 0.1) expect(at(z)).toBeLessThanOrEqual(at(z - 0.05) + 0.01);
  });
});
