import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { joinFace, joinShow, joinStart, roundPinTest, checkMesh, connect, connectParts, cutAtPlane, drillAt, hurtJoints, keepJoints, keptNow, halfPin, inchBit, loadEngine, nextDrill, pegKinds, pegMesh, pegParts, pegsToPrint, withSpares, type Engine, type Peg, type PegOptions, type TriMesh, type Vec3 } from '../src';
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
  it('has a hole of the bit for each step, and two halves for it, each with the number of its hole', () => {
    const rooms = R.testStepsMm.map((s) => R.fit.roomMm + s), piece = roundPinTest(engine, [3, 4], rooms, sizes), all = solidOf(piece).decompose(), pins = all.filter((s) => s.boundingBox().max[2] < 5);
    expect(rooms.map((r) => Math.round(100 * r))).toEqual([5, 0, -5]);
    expect(all).toHaveLength(1 + 12);
    expect(pins).toHaveLength(12);
    // What is cut away at the numbers, in the four quarters round the middle of each: on the tag of a half its top points away from the pin.
    const block = all.find((s) => s.boundingBox().max[2] > 8)!, { min, max } = block.boundingBox(), apart = (max[0] - min[0]) / 3;
    const cutAt = (solid: Manifold, z: number, x: number, y: number, up: 'x' | 'y'): string => [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([right, high]) => {
      const [dx, dy] = up === 'y' ? [right! * 1, high! * 1.5] : [high! * 1.5, -right! * 1], [w, d] = up === 'y' ? [2, 3] : [3, 2], tile = engine.Manifold.cube([w!, d!, 0.1], true).translate([x + dx, y + dy, z]);
      return (10 * (tile.volume() - tile.intersect(solid).volume())).toFixed(1);
    }).join(' ');
    // Each number with how wide the half in front of it is: it shows which hole it was made for.
    const onPins = pins.map((s) => { const b = s.boundingBox(), pin = s.trimByPlane([-1, 0, 0], 9 - b.max[0]).boundingBox(); return `${cutAt(s, 1.3, b.max[0] - 3.7, (b.min[1] + b.max[1]) / 2, 'x')} ${(pin.max[1] - pin.min[1]).toFixed(1)}`; });
    let y = min[1];
    const onBlock = [3, 4].flatMap((d) => { const wide = nextDrill(d, R), at = y + 1.6 + wide + 3.6; y += 1.6 + wide + 7.2; return [0, 1, 2].map((i) => cutAt(block, max[2] - 0.3, min[0] + (i + 0.5) * apart, at, 'y')); });
    expect(new Set(onBlock).size).toBe(6);
    // Two halves for each hole, with its number.
    expect(onPins.sort()).toEqual(onBlock.flatMap((n, i) => { const at = `${n} ${([3, 4][Math.floor(i / 3)]! - 2 * rooms[i % 3]!).toFixed(1)}`; return [at, at]; }).sort());
    for (const s of pins) expect(s.boundingBox().min[2]).toBeCloseTo(0, 5);
    expect(checkMesh(engine, piece).ready).toBe(true);
  });
  it.each(R.drillsMm.map((d) => [d]))('keeps a thick edge round a hole of %s mm also after the next bit', (d) => {
    const block = solidOf(roundPinTest(engine, [d], [0.05, 0, -0.05], sizes)).decompose().find((s) => s.boundingBox().max[2] > 8)!, { min, max } = block.boundingBox(), next = nextDrill(d, R), apart = (max[0] - min[0]) / 3;
    for (let i = 0; i < 3; i++) {
      const at = (r: number): Manifold => engine.Manifold.cylinder(6, r, r, 128).translate([min[0] + (i + 0.5) * apart, min[1] + 1.6 + next / 2, 3]);
      expect(block.intersect(at(d / 2 - 0.01)).volume()).toBeLessThan(1e-6);
      // Nothing is missing within 1.5 mm of the wider hole.
      expect(block.intersect(at(next / 2 + 1.5)).volume()).toBeCloseTo(at(next / 2 + 1.5).volume() - at(d / 2).volume(), 0);
    }
  });
  it('can have a row for a pin that turns and one of pockets for magnets', () => {
    const magnet = { diameterMm: 5, thickMm: 2 }, piece = roundPinTest(engine, [3], [0.05, 0, -0.05], sizes, { pivot: { widthMm: 2, roomsMm: [0, -0.05] }, magnet: { magnet, roomsMm: [0.05, 0.1, 0.15], sizes: magnetDefaults } });
    const all = solidOf(piece).decompose(), block = all.find((s) => s.boundingBox().max[2] > 8)!, top = block.boundingBox().max[2];
    expect(checkMesh(engine, piece).ready).toBe(true);
    expect(all).toHaveLength(1 + 2 * 5);
    const holes = (z: number): number[] => block.slice(z).toPolygons().slice(1).map((p) => { const x = p.map((q) => q[0]!); return Math.round(100 * (Math.max(...x) - Math.min(...x))) / 100; }).filter((w) => w > 1.3).sort((a, b) => a - b);
    expect(holes(top - 1)).toEqual([2, 2, 3, 3, 3, 5.1, 5.2, 5.3]);
    // Under the pockets only the narrow hole to push a magnet out.
    expect(holes(top - 2.5)).toEqual([2, 2, 2, 2, 2, 3, 3, 3]);
  });
});

it('can be made wider than its hole, and the hole stays as wide as the bit', () => {
  const { parts, joint } = jointOf(block(40, 30), dowel({ widthMm: 3, count: 1, gapMm: -0.05 })), [p] = joint.pegs;
  expect(p).toMatchObject({ widthMm: 3, roomMm: -0.05 });
  const at = (r: number): Manifold => engine.Manifold.cylinder(4, r, r, 128, true).translate([p!.at[0], p!.at[1], 0]);
  expect(at(1.49).intersect(solidOf(parts[0]!)).volume()).toBeLessThan(1e-3);
  expect(at(1.6).intersect(solidOf(parts[0]!)).volume()).toBeGreaterThan(1);
  const wide = solidOf(pegsToPrint(engine, joint.pegs, sizes)).decompose().map((s) => { const b = s.boundingBox(); return b.max[1] - b.min[1]; });
  expect(Math.max(...wide)).toBeGreaterThan(3.04);
});

describe('one pin that a part turns on', () => {
  it('fits in arms that are too thin for one that is drilled wider, with two printed lines of wall', () => {
    for (const [arm, wide] of [[3.7, 2], [3.2, 1.5]] as const) {
      expect(jointOf(block(arm, arm), dowel()).joint.pegs.every((p) => p.widthMm < wide)).toBe(true);
      const { joint } = jointOf(block(arm, arm), dowel({ pivot: true })), [p] = joint.pegs;
      expect(joint).toMatchObject({ turns: true, pegs: [{ widthMm: wide, pivot: true, roomMm: R.pivot.roomMm, drill: { nextMm: wide } }] });
      expect(joint.pegs).toHaveLength(1);
      expect(arm / 2 - Math.abs(p!.at[0]) - p!.widthMm / 2).toBeGreaterThan(R.pivot.wallMm - 0.02);
    }
    expect(jointOf(block(3, 3), dowel({ pivot: true })).joint).toMatchObject({ pegs: [], why: 'no-room' });
  });
  it('is one also where there is room for more, and stays one that turns when its part is locked', () => {
    const [low, high] = block(40, 30), first = jointOf([low!, high!], dowel({ pivot: true, count: 3 })), kept = JSON.parse(JSON.stringify(keepJoints(first.joints, [], 0, sizes.gapMm))) as ReturnType<typeof keepJoints>;
    expect(first.joint.pegs).toMatchObject([{ widthMm: 4, pivot: true }]);
    expect(keptNow(engine, [low!, high!], sizes, [{ ...kept, part: 0 }]).joints[0]).toMatchObject({ turns: true, pegs: [{ pivot: true }] });
  });
});

describe('a locked part with round pins', () => {
  /** The upper part, less all that lies further than `x` to the right. */
  const less = (part: Local, x: number): Local => cutAtPlane(engine, part, { normal: [1, 0, 0], point: [x, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => Math.min(...a.positions.filter((_, i) => i % 3 === 0)) - Math.min(...b.positions.filter((_, i) => i % 3 === 0)))[0]!;
  it.each([[false, 1.2], [true, 0.84]])('refuses a cut that leaves less wall than its pin needs (it turns: %s)', (pivot, wall) => {
    const [low, high] = block(40, 30), { joints } = pegParts(engine, [low!, high!], sizes, [], dowel(pivot ? { pivot } : {})), kept = keepJoints(joints, [], 0, sizes.gapMm), pegs = joints[0]!.pegs, p = pegs.reduce((m, q) => (q.at[0] > m.at[0] ? q : m)), edge = p.at[0] + p.drill!.nextMm / 2;
    const hurt = (left: number): number => hurtJoints(engine, [high!], [less(high!, edge + left)], sizes, [kept]).length;
    expect(hurt(wall + 0.1)).toBe(0);
    expect(hurt(wall - 0.1)).toBe(1);
    // For one that may be drilled wider the wall is never less than that, not even by a little.
    if (!pivot) expect(hurt(wall - 0.02)).toBe(1);
  });
  it('keeps its wall also from a pocket for a magnet that is made beside it later, after the next bit too', () => {
    // The upper part is locked; the lower one is cut in two under it, and the new joint, upright, gets magnets.
    const all = engine.Manifold.cube([40, 16, 60], true), [low, high] = cutAtPlane(engine, meshOf(all), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => a.positions[2]! - b.positions[2]!) as [Local, Local];
    const magnet = { diameterMm: 5, thickMm: 2 }, ask = (a: number, b: number) => (a === 0 && b === 1 ? { magnet } : undefined);
    let made = 0;
    for (const x of [3.4, 4, 5, 6]) {
      const { joints } = pegParts(engine, [low, high], sizes, [], dowel({ count: 1, at: [x, 0] })), kept = keepJoints(joints, [], 1, sizes.gapMm), pin = joints[0]!.pegs[0]!;
      const halves = cutAtPlane(engine, low, { normal: [1, 0, 0], point: [0, 0, 0] }).parts.map((p) => { const m = p.mesh as Local; return { ...m, source: m.source.map((s) => (s < 0 ? -1 : low.source[s]!)) }; }), parts = [...halves, high];
      if (hurtJoints(engine, [low], halves, sizes, [kept]).length) continue;
      const now = keptNow(engine, parts, sizes, [{ ...kept, part: 2 }]), r = connectParts(engine, parts, sizes, magnetDefaults, ask, [], { kept: now.joints, closed: now.closed }, now.magnets);
      const wide = engine.Manifold.cylinder(40, pin.drill!.nextMm / 2, pin.drill!.nextMm / 2, 96).translate([pin.at[0], pin.at[1], -20]).intersect(engine.Manifold.cube([99, 99, pin.lengthMm + 2 * R.endMm], true));
      for (const q of r.magnets.flatMap((m) => m.pairs.flatMap((p) => p.pockets))) {
        made++;
        const at = q.at, room = engine.Manifold.cylinder(q.depthMm, q.diameterMm / 2, q.diameterMm / 2, 96).rotate([0, q.way[0] > 0 ? 90 : -90, 0]).translate([at[0], at[1], at[2]]);
        expect(wide.minGap(room, 5)).toBeGreaterThan(1.19);
      }
      for (const p of r.parts) expect(checkMesh(engine, p).ready).toBe(true);
    }
    expect(made).toBeGreaterThan(0);
  });
});

describe('the pins to print', () => {
  it('are not put together with others of their width that have other room, nor with one that turns', () => {
    const pin = (more: object): Peg => ({ ...jointOf(block(40, 30), dowel({ widthMm: 3, count: 1, ...more })).joint.pegs[0]! }), all = [pin({}), pin({ gapMm: 0.1 }), pin({}), pin({ pivot: true, depthMm: 6 }), pin({ gapMm: 0, depthMm: 6 })], kinds = pegKinds(all);
    expect(kinds.map(({ peg, needed, print }) => [Math.round(100 * peg.roomMm!), !!peg.pivot, needed, print]).sort()).toEqual([[0, false, 1, 2], [0, true, 1, 2], [10, false, 1, 2], [5, false, 2, 3]]);
    const wide = solidOf(pegsToPrint(engine, withSpares([all[0]!, all[1]!]), sizes)).decompose().map((s) => { const b = s.boundingBox(); return Math.round(100 * (b.max[1] - b.min[1])) / 100; });
    // Their cut edges are a little narrower than the pin.
    expect([...new Set(wide)].sort()).toEqual([2.76, 2.86]);
  });
  it('can stand beside a single magnet, and keep the parts from turning', () => {
    const magnet = { diameterMm: 5, thickMm: 2 }, r = connectParts(engine, block(24, 16), sizes, magnetDefaults, () => ({ magnet, hold: 'pin' }));
    expect(r.magnets).toMatchObject([{ hold: 'pin', pairs: [{}] }]);
    expect(r.joints[0]).toMatchObject({ pegs: [{ drill: {} }] });
    expect(r.joints[0]!.turns).toBeUndefined();
    for (const p of r.parts) expect(checkMesh(engine, p).ready).toBe(true);
  });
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
