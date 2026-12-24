import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { acrossOf, axisOf, checkMesh, connect, cutAtPlane, holeMeshes, joinFace, joinMade, joinShow, loadEngine, pegParts, slantHangs, type Engine, type JoinAsk, type PegOverride, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

/** Connectors at a slant (CX-57): the hole follows with the same gap all round, the way together stays free, and no wall is broken. */
const sizes = splitterDefaults.pegs;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const zs = (m: TriMesh): number[] => Array.from(m.positions).filter((_, i) => i % 3 === 2);
const box = (x: number, y: number, z = 60): Local[] => cutAtPlane(engine, meshOf(engine.Manifold.cube([x, y, z], true)), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => Math.min(...zs(a)) - Math.min(...zs(b)));
const make = (raw: Local[], o: PegOverride) => pegParts(engine, raw, sizes, [], { joints: () => ({ on: 0, ...o }), down: () => [0, 0, -1] });
const KINDS: PegOverride[] = [{ mode: 'on', widthMm: 8 }, { mode: 'pin', count: 1, widthMm: 6 }, { mode: 'pin', count: 2, widthMm: 5, betweenMm: 24 }, { mode: 'taper', taper: { coverShare: 0.15, gapMm: 0.2 } }];
const tiltOf = (j: { tilt?: { deg: number } }): number => j.tilt?.deg ?? 0;

describe('a connector at a slant', () => {
  it('goes the way it leans: 0 is right and 90 is up', () => {
    const way: Vec3 = [0, 0, 1], { right, up } = acrossOf(way), at = (deg: number, toward: number) => axisOf({ way, tilt: { deg, toward } });
    at(30, 0).forEach((v, k) => expect(v).toBeCloseTo(Math.cos(Math.PI / 6) * way[k]! + 0.5 * right[k]!, 9));
    at(30, 90).forEach((v, k) => expect(v).toBeCloseTo(Math.cos(Math.PI / 6) * way[k]! + 0.5 * up[k]!, 9));
    expect(at(0, 70)).toEqual(way);
  });
  it('has the same gap all round at every slant, closed, with nothing left open at its foot', () => {
    for (const o of KINDS) for (const tiltDeg of [0, 20, 45]) {
      const { joints: [j], parts } = make(box(80, 60), { ...o, tiltDeg, towardDeg: 30 }), [low, high] = parts as [TriMesh, TriMesh], gap = o.taper?.gapMm ?? sizes.gapMm;
      expect(j!.smaller, `${o.mode} ${tiltDeg}`).toBeUndefined();
      expect(tiltOf(j!)).toBe(tiltDeg);
      parts.forEach((q) => expect(checkMesh(engine, q)).toMatchObject({ ready: true, shells: 1 }));
      const axis = axisOf({ way: [0, 0, 1], tilt: { deg: tiltDeg, toward: 30 } }), plug = solidOf(low), other = solidOf(high);
      expect(plug.intersect(other).volume()).toBeLessThan(1e-3);
      // Across its own axis: it can be moved by a little less than the gap to every side, and not by more. Above the slanted mouth.
      const flat: Vec3 = Math.hypot(axis[0], axis[1]) > 1e-6 ? [axis[1] / Math.hypot(axis[0], axis[1]), -axis[0] / Math.hypot(axis[0], axis[1]), 0] : [1, 0, 0], third: Vec3 = [axis[1] * flat[2] - axis[2] * flat[1], axis[2] * flat[0] - axis[0] * flat[2], axis[0] * flat[1] - axis[1] * flat[0]];
      const top = plug.trimByPlane([0, 0, 1], 1.5), hits = (by: number, turn: number): number => top.translate([0, 1, 2].map((k) => by * (Math.cos(turn) * flat[k]! + Math.sin(turn) * third[k]!)) as Vec3).intersect(other).volume();
      for (let i = 0; i < 8; i++) {
        expect(hits(0.85 * gap, (i * Math.PI) / 4), `${o.mode} ${tiltDeg} side ${i}`).toBeLessThan(1e-3);
        expect(hits(gap * 1.5 + 0.05, (i * Math.PI) / 4), `${o.mode} ${tiltDeg} side ${i}`).toBeGreaterThan(1e-3);
      }
      // Out along its axis it comes free all the way.
      for (const by of [1, 3, 8, 20]) expect(plug.intersect(other.translate(axis.map((v) => v * by) as Vec3)).volume()).toBeLessThan(1e-3);
      // At the face its foot is as wide as just over it: no wedge of air.
      const near = plug.slice(0.02).area(), over = plug.slice(0.5).area();
      expect(near).toBeGreaterThan(over * 0.98);
    }
  });
  it('leans both pins of a joint alike', () => {
    const { joints: [j] } = make(box(80, 60), { mode: 'pin', count: 2, widthMm: 5, betweenMm: 24, tiltDeg: 25, towardDeg: 90 });
    expect(j!.pins).toHaveLength(2);
    expect(axisOf(j!.pins![0]!)).toEqual(axisOf(j!.pins![1]!));
    expect(joinMade(j!, sizes)).toMatchObject({ ask: { kind: 'pin', tiltDeg: 25, towardDeg: 90 }, axis: [expect.any(Number), expect.any(Number), expect.any(Number)] });
  });
  it('leans a loose peg, whose two holes are one line', () => {
    const { joints: [j], parts } = pegParts(engine, box(80, 60), sizes, [], { joints: () => ({ mode: 'on', loose: true, tiltDeg: 20, towardDeg: 0 } as PegOverride), down: () => [0, 0, -1] }); const pegs = j!.pegs;
    if (!pegs.length) return expect(j!.posts?.length).toBeGreaterThan(0);
    parts.forEach((q) => expect(checkMesh(engine, q)).toMatchObject({ ready: true }));
    expect(tiltOf(j!)).toBe(20);
    expect(pegs[0]!.way[2]).toBeCloseTo(Math.cos(Math.PI / 9), 6);
  });
  it('leans less where a wall would get too thin, and says so', () => {
    const { joints: [j], parts } = make(box(20, 60), { mode: 'on', widthMm: 8, depthMm: 12, tiltDeg: 45, towardDeg: 0 });
    expect(tiltOf(j!)).toBeGreaterThan(0);
    expect(tiltOf(j!)).toBeLessThan(45);
    expect(j!.smaller).toMatchObject({ tiltDeg: 45 });
    parts.forEach((q) => expect(checkMesh(engine, q)).toMatchObject({ ready: true, shells: 1 }));
    const skin = engine.Manifold.cube([21, 61, 62], true).subtract(engine.Manifold.cube([20, 60, 80], true));
    expect(solidOf(box(20, 60)[1]!).subtract(solidOf(parts[1]!)).minGap(skin, 5)).toBeGreaterThan(0.75);
  });
  it('does not lean where the parts would no longer go together', () => {
    // The upper part sits in a recess with walls: it only goes straight in.
    const cup = engine.Manifold.cube([60, 60, 40], true).subtract(engine.Manifold.cube([40, 40, 20], true).translate([0, 0, 20])), lid = engine.Manifold.cube([40, 40, 30], true).translate([0, 0, 25]), raw = [cup, lid].map((s) => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) } as Local; });
    const straight = make(raw, { mode: 'on', widthMm: 8 }).joints[0]!, { joints: [j], parts } = make(raw, { mode: 'on', widthMm: 8, tiltDeg: 30, towardDeg: 0 });
    expect(straight.posts?.length).toBeGreaterThan(0);
    expect(j!.tilt).toBeUndefined();
    expect(j!.smaller).toMatchObject({ tiltDeg: 30 });
    expect(j!.posts).toEqual(straight.posts);
    expect(solidOf(parts[0]!).volume()).toBeCloseTo(solidOf(make(raw, { mode: 'on', widthMm: 8 }).parts[0]!).volume(), 3);
  });
  it('is shown as it is made, and draws its hole', () => {
    const o = { widthMm: 8, depthMm: 7, turnDeg: 20, gapMm: 0.3, at: [5, 4] as [number, number], tiltDeg: 30, towardDeg: 120 }, [low, high] = box(80, 60) as [Local, Local], { joints: [j], parts } = make(box(80, 60), { mode: 'on', ...o });
    const f = joinFace(engine, low, high, 0.3, { middle: j!.centre }).face!, { depthMm, ...rest } = o, ask: JoinAsk = { kind: 'peg', lengthMm: depthMm, ...rest }, seen = joinShow(engine, f, ask, sizes, 0), above = (m: TriMesh) => solidOf(m).trimByPlane([0, 0, 1], 0.001), lies = (s: Manifold) => { const b = s.boundingBox(); return [...b.min, ...b.max]; };
    lies(above(seen.plug!)).forEach((v, i) => expect(v).toBeCloseTo(lies(above(parts[0]!))[i]!, 1));
    expect(solidOf(holeMeshes(engine, j!, sizes)[0]!.shape).volume()).toBeCloseTo(solidOf(seen.hole!).volume(), 0);
    const got = joinMade(j!, sizes);
    expect(got.ask).toMatchObject({ tiltDeg: 30, towardDeg: 120 });
    got.reach!.tip.forEach((v, k) => expect(v).toBeCloseTo(seen.reach!.tip[k]!, 1));
  });
  it('says when the slant costs support, and leaves joints of before alone', () => {
    const at = (tiltDeg: number, down: Vec3) => slantHangs(make(box(80, 60), { mode: 'pin', count: 1, widthMm: 6, tiltDeg, towardDeg: 0 }).joints[0]!, () => down, 50);
    expect(at(0, [0, 0, -1])).toBe(false);
    expect(at(45, [0, 0, -1])).toBe(false);
    expect(slantHangs(make(box(80, 60), { mode: 'on', widthMm: 8, turnDeg: 0, tiltDeg: 0 }).joints[0]!, () => [0, 0, -1], 50)).toBe(false);
    const plain = make(box(80, 60), { mode: 'on', widthMm: 8 });
    expect(make(box(80, 60), { mode: 'on', widthMm: 8, tiltDeg: 0, towardDeg: 90 }).joints).toEqual(plain.joints);
    expect(plain.joints[0]!.tilt).toBeUndefined();
  });
});
