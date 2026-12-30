import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, loadEngine, pegParts, taperShow, wayOf, type Engine, type PegOptions, type PegOverride, type TriMesh } from '../src';
import type { Local } from '../src/cut';

/** The simple connectors (CX-57): a plain square peg, round pins that are part of one of the two, and a taper. */
const sizes = splitterDefaults.pegs;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidMesh = (s: Manifold): TriMesh => { const m = s.getMesh(); return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }; };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** The lower part first. */
const halves = (s: Manifold, z = 0): Local[] => cutAtPlane(engine, meshOf(s), { normal: [0, 0, 1], point: [0, 0, z] }).parts.map((p) => p.mesh as Local).sort((a, b) => Math.min(...zs(a)) - Math.min(...zs(b)));
const zs = (m: TriMesh): number[] => Array.from(m.positions).filter((_, i) => i % 3 === 2);
const box = (x: number, y: number, z = 40): Local[] => halves(engine.Manifold.cube([x, y, z], true), 2);
/** As laid out before a peg had to print well to be built in (layout 13: loosePeg.test.ts). */
const make = (parts: Local[], options: PegOptions) => { const r = pegParts(engine, parts, sizes, [], { layout: 12, ...options }); return { ...r, joint: r.joints[0]! }; };
const one = (parts: Local[], o: PegOverride) => make(parts, { joints: () => o });
/** The least there is between the parts beside the face they meet in: the upper one is lifted a hair, so that the faces do not count. */
const overlap = (a: TriMesh, b: TriMesh): number => solidOf(a).intersect(solidOf(b)).volume();
/** What is left of the outside: nothing may come through the skin. */
const skin = (x: number, y: number, z: number): Manifold => engine.Manifold.cube([x + 0.02, y + 0.02, z + 0.02], true).subtract(engine.Manifold.cube([x, y, z], true));

describe('a square peg', () => {
  const down = (...d: [number, number, number][]): PegOptions => ({ down: (i) => d[i]! }), post = (parts: Local[], o: PegOptions) => { const r = make(parts, o); return { ...r, post: r.joint.posts![0]! }; };
  it('is part of one piece, with a hole all round it in the other, no wider than a third of the joint', () => {
    for (const [x, y] of [[40, 30], [25, 25], [60, 45], [90, 24]] as const) {
      const parts = box(x, y), { joint, parts: out, post: p } = post(parts, down([0, 0, -1], [0, 0, -1]));
      expect(joint).toMatchObject({ pegs: [], why: null });
      expect(joint.posts).toHaveLength(1);
      // The lower part looks up at the joint, the upper one lies on it.
      expect(p).toMatchObject({ on: 0, into: 1 });
      expect(p.at[2]).toBeCloseTo(2, 3);
      expect(p.widthMm).toBeLessThanOrEqual(Math.min(sizes.plain.mostMm, Math.min(x, y) * sizes.plain.share + 0.5));
      expect(p.widthMm).toBeGreaterThan(Math.min(sizes.plain.mostMm, Math.min(x, y) * sizes.plain.share) - 1.5);
      out.forEach((q) => expect(checkMesh(engine, q)).toMatchObject({ ready: true, shells: 1 }));
      expect(Math.max(...zs(out[0]!))).toBeCloseTo(2 + p.lengthMm, 3);
      expect(solidOf(parts[0]!).subtract(solidOf(out[0]!)).volume()).toBeLessThan(1e-3);
      expect(solidOf(out[1]!).subtract(solidOf(parts[1]!)).volume()).toBeLessThan(1e-3);
      expect(solidOf(out[0]!).subtract(solidOf(parts[0]!)).volume()).toBeGreaterThan(0.9 * p.widthMm ** 2 * p.lengthMm);
      const room = solidOf(out[0]!).trimByPlane([0, 0, 1], 2 + 1).minGap(solidOf(out[1]!), 2);
      expect(room).toBeGreaterThan(sizes.gapMm - 0.01);
      expect(room).toBeLessThan(sizes.gapMm + 0.05);
      // It goes straight on, and both print without support.
      expect(overlap(out[0]!, solidMesh(solidOf(out[1]!).translate([0, 0, 3])))).toBeLessThan(1e-3);
      for (const q of out) expect(wayOf(q, [0, 0, -1], splitterDefaults.wayUp).supportMm3).toBeLessThan(1);
    }
  });
  it('is on the part whose face looks up, else to the side, never on a face its part lies on', () => {
    const up: [number, number, number] = [0, 0, -1], over: [number, number, number] = [0, 0, 1], side: [number, number, number] = [0, 1, 0], parts = box(40, 30);
    // The upper part upside down looks up at the joint, and the lower one upside down lies on it.
    expect(post(parts, down(over, over)).post.on).toBe(1);
    expect(post(parts, down(side, up)).post.on).toBe(0);
    expect(post(parts, down(side, over)).post.on).toBe(1);
    expect(post(parts, { ...down(over, over), joints: () => ({ mode: 'on', on: 0 }) }).post.on).toBe(0);
    // Both lie on it: a loose piece is left.
    const loose = make(parts, down(over, up)).joint;
    expect(loose.posts).toBeUndefined();
    expect(loose.pegs).toHaveLength(1);
    // Beside a magnet, and in splits kept before, as well.
    expect(make(parts, { ...down(up, up), held: [[0, 1]], joints: () => ({ mode: 'on' }) }).joint.pegs).toHaveLength(1);
    expect(make(parts, { ...down(up, up), layout: 4 }).joint.pegs).toHaveLength(1);
  });
  it('stands on an edge where it sticks out to the side, so that no side of it hangs level', () => {
    const { post: p } = post(box(40, 30), down([0, 1, 0], [0, 0, -1]));
    expect(p.on).toBe(0);
    expect(Math.abs(p.side[1])).toBeCloseTo(Math.SQRT1_2, 3);
  });
  it('is smaller at the end of a thin tail, where one with a wall round it in both parts has no room', () => {
    const { joint, parts } = make(box(8, 8), down([0, 0, -1], [0, 0, -1]));
    expect(joint.posts).toHaveLength(1);
    expect(joint.posts![0]!.widthMm).toBeGreaterThanOrEqual(3);
    parts.forEach((q) => expect(checkMesh(engine, q)).toMatchObject({ ready: true, shells: 1 }));
    expect(solidOf(box(8, 8)[1]!).subtract(solidOf(parts[1]!)).minGap(skin(8, 8, 40), 3)).toBeGreaterThan(sizes.post.small.wallMm - 0.45);
  });
  it('keeps a width and length chosen by hand, and leaves the wall also then', () => {
    expect(one(box(40, 30), { widthMm: 6, depthMm: 5 }).joint.posts![0]).toMatchObject({ widthMm: 6, lengthMm: 5 });
    const wide = one(box(40, 30), { widthMm: 40 }).joint;
    expect(wide.posts![0]!.widthMm).toBeLessThanOrEqual(30 - 2 * sizes.wallMm - 2 * sizes.gapMm);
    expect(wide.smaller).toEqual({ widthMm: 40 });
  });
});

describe('round pins', () => {
  const shell = (): PegOptions => ({ joints: () => ({ mode: 'pin', on: 1 }) });
  it('stand on one part and go into holes in the other, with room all round and in one direction', () => {
    const parts = box(60, 24), { joint, parts: out } = make(parts, shell()), pins = joint.pins!;
    expect(joint.pegs).toHaveLength(0);
    expect(joint.why).toBeNull();
    expect(pins).toHaveLength(2);
    for (const p of pins) {
      expect(p).toMatchObject({ on: 1, into: 0, widthMm: 6, lengthMm: 6 });
      expect(p.way[2]).toBeCloseTo(-1, 5);
      expect(p.at[2]).toBeCloseTo(2, 3);
      // On the long middle line.
      expect(Math.abs(p.at[1])).toBeLessThan(1.5);
    }
    expect(Math.abs(pins[0]!.at[0] - pins[1]!.at[0])).toBeGreaterThan(25);
    out.forEach((p) => expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 }));
    // Only the upper part has something added, and it sticks out by the length of the pin; the lower one only has holes.
    expect(Math.min(...zs(out[1]!))).toBeCloseTo(2 - 6, 3);
    expect(solidOf(out[0]!).subtract(solidOf(parts[0]!)).volume()).toBeLessThan(1e-3);
    expect(solidOf(parts[1]!).subtract(solidOf(out[1]!)).volume()).toBeLessThan(1e-3);
    // Room round each pin, also when the part goes in or sits a little off; none past the room.
    expect(overlap(out[0]!, out[1]!)).toBeLessThan(1e-3);
    const pinsOnly = solidOf(out[1]!).trimByPlane([0, 0, -1], -1.4), room = pinsOnly.minGap(solidOf(out[0]!), 2);
    expect(room).toBeGreaterThan(sizes.gapMm - 0.02);
    expect(room).toBeLessThan(sizes.gapMm + 0.05);
    expect(solidOf(out[1]!).translate([0, 0, 3]).intersect(solidOf(out[0]!)).volume()).toBeLessThan(1e-3);
    // Turned a little it runs into its hole: the parts cannot turn.
    expect(solidOf(out[1]!).trimByPlane([0, 0, -1], -1.9).rotate([0, 0, 2]).intersect(solidOf(out[0]!)).volume()).toBeGreaterThan(0.05);
    // Never near the skin.
    const taken = solidOf(parts[0]!).subtract(solidOf(out[0]!));
    expect(taken.minGap(skin(60, 24, 40), 3)).toBeGreaterThan(sizes.pin.wallMm - 0.1);
  });
  it('are smaller where the joint is, one where two do not fit, and none, with the reason, where none does', () => {
    const small = one(box(24, 10), { mode: 'pin', on: 0 }).joint.pins!;
    expect(small.length).toBeGreaterThan(0);
    expect(small[0]!.widthMm).toBeLessThan(6);
    expect(small[0]).toMatchObject({ on: 0, into: 1 });
    expect(one(box(12, 12), { mode: 'pin' }).joint.pins).toHaveLength(1);
    expect(one(box(4, 4), { mode: 'pin' }).joint).toMatchObject({ pegs: [], why: 'no-room' });
  });
  it('stay out of a thin wall behind the face, and out of each other from two sides of a slice', () => {
    // The lower part is only 7 mm high: a pin of 6 mm would go through.
    const parts = halves(engine.Manifold.cube([60, 24, 40], true), -13), { joint, parts: out } = make(parts, shell());
    expect(joint.pins!.length).toBeGreaterThan(0);
    for (const p of joint.pins!) expect(p.lengthMm).toBeLessThan(7 - sizes.endGapMm - sizes.pin.wallMm);
    expect(solidOf(parts[0]!).subtract(solidOf(out[0]!)).minGap(skin(60, 24, 40), 3)).toBeGreaterThan(sizes.pin.wallMm - 0.1);
  });
  it('take the width and length chosen by hand, and any choice for all joints', () => {
    expect(one(box(60, 24), { mode: 'pin', widthMm: 4, depthMm: 3 }).joint.pins![0]).toMatchObject({ widthMm: 4, lengthMm: 3 });
    expect(make(box(60, 24), { kind: 'pin' }).joint.pins).toHaveLength(2);
    expect(make(box(60, 24), { kind: 'pin', joints: () => ({ mode: 'on' }) }).joint.posts).toHaveLength(1);
  });
});

describe('a taper', () => {
  it('has the outline of the cut, narrower and leaning in, on one part with a hole in the other', () => {
    const parts = box(40, 24), { joint, parts: out } = one(parts, { mode: 'taper', on: 1 }), t = joint.taper!;
    expect(t).toMatchObject({ on: 1, into: 0 });
    expect(t.way[2]).toBeCloseTo(-1, 5);
    out.forEach((p) => expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 }));
    expect(Math.min(...zs(out[1]!))).toBeCloseTo(2 - t.shape.heightMm, 3);
    const at = (z: number): number => solidOf(out[1]!).slice(z).area();
    expect(at(1.8)).toBeCloseTo(0.45 * 40 * 24, -1);
    expect(at(2.2 - t.shape.heightMm)).toBeLessThan(at(1.8));
    expect(overlap(out[0]!, out[1]!)).toBeLessThan(1e-3);
    expect(solidOf(parts[0]!).subtract(solidOf(out[0]!)).minGap(skin(40, 24, 40), 3)).toBeGreaterThan(sizes.taper.wallMm - 0.1);
  });
  it('follows its four numbers, makes what does not fit smaller and says so, and is shown as it is made', () => {
    const { loopPlug } = splitterDefaults, { taper } = sizes;
    expect(taper).toMatchObject({ heightMm: loopPlug.heightMm, taperDeg: loopPlug.taperDeg, coverShare: loopPlug.coverShare });
    expect(sizes.gapMm).toBe(loopPlug.gapMm);
    const shape = { heightMm: 7, taperDeg: 3, coverShare: 0.6, gapMm: 0.3 }, { joint, parts: out } = one(box(40, 24), { mode: 'taper', on: 1, taper: shape }), t = joint.taper!;
    expect(t.shape).toEqual(shape);
    expect(joint.smaller).toBeUndefined();
    const upper = solidOf(out[1]!), side = upper.trimByPlane([0, 0, -1], -1.5).minGap(solidOf(out[0]!), 2);
    expect(side).toBeGreaterThan(0.27);
    expect(side).toBeLessThan(0.32);
    const show = taperShow(engine, t.face, t.shape, taper, t.apartMm, sizes.endGapMm)!;
    // The plug that is shown is the one that was made.
    expect(solidOf(show.plug).subtract(upper).volume()).toBeLessThan(1e-2);
    expect(solidOf(show.face).volume() / 0.02).toBeCloseTo(40 * 24, 0);
    const tall = one(box(40, 24), { mode: 'taper', on: 1, taper: { heightMm: 25 } }).joint;
    expect(tall.taper!.shape.heightMm).toBeLessThan(22 - taper.wallMm);
    expect(tall.smaller).toEqual({ depthMm: 25 });
  });
  it('is made on the floor of a cut along a line, across the room there', () => {
    const [lower, upper] = box(40, 24), lifted = { ...upper!, positions: upper!.positions.map((v, i) => (i % 3 === 2 ? v + 0.3 : v)) } as Local;
    const { joint, parts: out } = one([lower!, lifted], { mode: 'taper', on: 1 }), t = joint.taper!;
    expect(t.apartMm).toBeCloseTo(0.3, 3);
    expect(Math.min(...zs(out[1]!))).toBeCloseTo(2 - t.shape.heightMm, 2);
    expect(overlap(out[0]!, out[1]!)).toBeLessThan(1e-3);
  });
});
