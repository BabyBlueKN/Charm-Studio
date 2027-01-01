import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { airStarts, bestWayUp, ceilings, hangsOver, wayChoices, layerAngle, connect, laid, layDown, loadEngine, volume, wayOf, type Engine, type TriMesh, type Vec3 } from '../src';
import { petalBowl } from '../../bambu3mf/test/petalBowl';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };
const sizes = { overhangDeg: 50, leastMm3: 50, leastShare: 0.1 }, DOWN: Vec3 = [0, 0, -1];

it('ranks layers along a force and filters support strictly below the threshold', () => {
  const box = meshOf(engine.Manifold.cube([10, 20, 30]));
  expect(layerAngle(DOWN, [0, 0, 2])).toBe(90);
  expect(layerAngle(DOWN, [0, 3, -3])).toBeCloseTo(45);
  const strong = wayChoices(box, sizes, { force: [0, 0, 3] });
  expect(strong.picks.map(p => p.angle)).toEqual([0, 0, 0]);
  expect(wayChoices(box, sizes, 'least').picks[0]!.down).toEqual(bestWayUp(box, sizes).best.down);
  const free = wayChoices(box, sizes, 'none');
  expect(free.picks).toHaveLength(3);
  expect(free.picks.every(p => p.supportMm3 < sizes.leastMm3)).toBe(true);
  const fallback = wayChoices(box, { ...sizes, leastMm3: 0 }, 'none');
  expect(fallback.unavailable).toBe(true);
  expect(fallback.picks).toHaveLength(1);
});

describe('support of a way to stand', () => {
  it('measures the space under a table top, and none under a block', () => {
    const block = meshOf(engine.Manifold.cube([20, 20, 20]));
    expect(wayOf(block, DOWN, sizes)).toMatchObject({ supportMm3: 0, touchedMm2: 0 });
    expect(wayOf(block, DOWN, sizes).contactMm2).toBeCloseTo(400, -2);
    // A top of 40 x 40 on a leg of 10 x 10, 30 high: 1500 mm2 hang 30 mm above the plate.
    const table = meshOf(engine.Manifold.cube([10, 10, 30.5]).translate([15, 15, 0]).add(engine.Manifold.cube([40, 40, 5]).translate([0, 0, 30])));
    const w = wayOf(table, DOWN, sizes);
    expect(w.supportMm3 / 45000).toBeGreaterThan(0.96);
    expect(w.supportMm3 / 45000).toBeLessThan(1.04);
    expect(w.heightMm).toBeCloseTo(35, 4);
    expect(wayOf(table, [0, 0, 1], sizes).supportMm3).toBe(0);
  });
  it('lets a slope hold itself until it leans over too much', () => {
    const cone = (r: number): TriMesh => meshOf(engine.Manifold.cylinder(20, 5, r, 96));
    expect(wayOf(cone(5 + 20 * Math.tan((45 * Math.PI) / 180)), DOWN, sizes).supportMm3).toBe(0);
    expect(wayOf(cone(5 + 20 * Math.tan((55 * Math.PI) / 180)), DOWN, sizes).supportMm3).toBeGreaterThan(5000);
  });
  it('counts support between two bodies of one part only as deep as the gap, and what is shut in on its own', () => {
    const steps = meshOf(engine.Manifold.cube([30, 10, 5]).add(engine.Manifold.cube([5, 10, 30])).add(engine.Manifold.cube([30, 10, 5]).translate([0, 0, 25])));
    expect(wayOf(steps, DOWN, sizes).supportMm3 / 5000).toBeCloseTo(1, 0);
    const hollow = meshOf(engine.Manifold.cube([30, 30, 30]).subtract(engine.Manifold.cube([20, 20, 20]).translate([5, 5, 5]))), w = wayOf(hollow, DOWN, sizes);
    expect(w.supportMm3).toBe(0);
    expect(w.shutInMm3 / 8000).toBeCloseTo(1, 0);
  });
});

describe('the best way up', () => {
  it('turns a table over, also when it stands askew', () => {
    const table = engine.Manifold.cube([10, 10, 30.5]).translate([15, 15, 0]).add(engine.Manifold.cube([40, 40, 5]).translate([0, 0, 30]));
    expect(bestWayUp(meshOf(table), sizes).best.down).toEqual([0, 0, 1].map((v) => expect.closeTo(v, 5)));
    const askew = bestWayUp(meshOf(table.rotate([25, 40, 10])), sizes).best;
    expect(askew.supportMm3).toBeLessThan(50);
    expect(askew.contactMm2).toBeGreaterThan(1400);
  });
  it('leaves a part as it is when turning it would not save much', () => {
    const r = bestWayUp(meshOf(engine.Manifold.cylinder(30, 10, 6, 64)), sizes);
    expect(r.best).toEqual(r.now);
    expect(r.best.down).toEqual(DOWN);
  });
});

describe('laying a part down', () => {
  it('stands on 0 in the middle, not mirrored, on as little of the plate as it can', () => {
    const box = meshOf(engine.Manifold.cube([40, 10, 20]).rotate([0, 0, 30]).translate([70, -5, 9])), L = layDown(box.positions, [Math.cos(Math.PI * 2 / 3), Math.sin(Math.PI * 2 / 3), 0]);
    expect(L.size.map((v) => Math.round(v * 10) / 10)).toEqual([40, 20, 10]);
    const p = laid(box.positions, L), all = (k: number): number[] => [...p].filter((_, i) => i % 3 === k);
    expect(Math.min(...all(2))).toBeCloseTo(0, 4);
    expect(Math.max(...all(0)) + Math.min(...all(0))).toBeCloseTo(0, 3);
    expect(volume({ positions: p, indices: box.indices })).toBeCloseTo(8000, -1);
  });
  it('does not turn what stands upright already', () => {
    const box = meshOf(engine.Manifold.cube([40, 10, 20]).rotate([0, 0, 30]));
    expect(layDown(box.positions, DOWN).turn).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((r) => r.map((v) => expect.closeTo(v, 9))));
  });
});

describe('the best way up for a part of a split, whose cut faces are hidden once it is glued', () => {
  // A plate standing on edge with a shelf out of its front, 30 mm above the plate: 20 x 40 of its underside hang in the air. Lying on its
  // back the shelf stands up straight, but the back (a cut face here) is not flat: a pad of 10 x 40 in the middle holds it 6 mm up.
  const part = (): { mesh: TriMesh; hidden: Uint8Array } => {
    const M = engine.Manifold, mesh = meshOf(M.union([M.cube([6, 40, 60]), M.cube([26, 40, 4]).translate([0, 0, 30]), M.cube([7, 40, 10]).translate([-6, 0, 25])])), { positions: p, indices: x } = mesh;
    return { mesh, hidden: Uint8Array.from({ length: x.length / 3 }, (_, t) => Number([0, 1, 2].every((k) => p[3 * x[3 * t + k]!]! < 0.01))) };
  };
  const layWay = { ...sizes, visibleTimes: 20, supportShare: 0.05, perMm: 100 };
  it('tells what shows from what is hidden, for a way that is given', () => {
    const { mesh, hidden } = part(), back = wayOf(mesh, [-1, 0, 0], layWay, 1, hidden), up = wayOf(mesh, DOWN, layWay, 1, hidden);
    expect(back.touchedMm2).toBeGreaterThan(1800);
    expect(back.skinTouchedMm2).toBe(0);
    expect(up.skinTouchedMm2).toBeGreaterThan(700);
    expect(wayOf(mesh, [-1, 0, 0], layWay).skinTouchedMm2).toBe(back.touchedMm2);
  });
  it('lies on the hidden side though it needs no less support there, and does not stand on end to save a small mark', () => {
    const { mesh, hidden } = part(), { best } = bestWayUp(mesh, layWay, 1, hidden);
    expect(best.skinTouchedMm2).toBeLessThan(25);
    expect(best.heightMm).toBeLessThan(41);
    // A bar with a shallow groove along each of its four sides: lying, 1.5 x 100 of it is marked; stood on end it is 100 high.
    const M = engine.Manifold, groove = M.cube([1.5, 102, 2], true).translate([0, 0, 6]), bar = meshOf(M.cube([12, 100, 12], true).subtract(M.union([0, 90, 180, 270].map((a) => groove.rotate([0, a, 0])))));
    const high = (perMm: number): number => bestWayUp(bar, { ...layWay, perMm }).best.heightMm;
    expect(high(0)).toBeCloseTo(100, 1);
    expect(high(100)).toBeLessThan(20);
  });
  it('leaves out what has the part itself close below, as in a groove, where support does not fit', () => {
    // A block of 20 with a slot 0.8 mm high and 6 deep in one side: 6 x 20 of its roof hang over the slot.
    const M = engine.Manifold, slot = meshOf(M.cube([20, 20, 20]).subtract(M.cube([12, 22, 0.8]).translate([14, -1, 10])));
    const touched = (roomMm?: number): number => wayOf(slot, DOWN, { ...layWay, ...(roomMm !== undefined && { roomMm }) }).touchedMm2;
    expect(touched()).toBeGreaterThan(100);
    expect(touched(1)).toBe(0);
    expect(touched(0.5)).toBe(touched());
  });
  it('looks closer around more ways than the best, and never ends with a worse one', () => {
    const M = engine.Manifold, odd = meshOf(M.union([M.cube([30, 12, 8]), M.cylinder(26, 5, 3, 24).rotate([35, 20, 0]).translate([8, 6, 4]), M.sphere(7, 24).translate([26, 8, 12])]));
    const cost = (closer?: number): number => bestWayUp(odd, { ...layWay, leastMm3: 0, leastShare: 0, ...(closer && { closer }) }).best.costMm3;
    expect(cost(6)).toBeLessThanOrEqual(cost());
    expect(cost(1)).toBe(cost());
  });
  it('stays with least support unless another way clearly marks less of what shows: a small win can be the error of the look', () => {
    // Two balls on a stick. Lying it needs least support; stood on the small one, over a quarter less of it is marked, for three times the support.
    const M = engine.Manifold, bell = meshOf(M.union([M.sphere(10, 32), M.sphere(14, 32).translate([0, 0, 40]), M.cylinder(40, 4, 4, 24)])), marks = { ...layWay, perMm: 30 };
    const least = bestWayUp(bell, sizes).best, fewest = bestWayUp(bell, marks).best, lying = wayOf(bell, least.down, marks);
    expect(fewest.supportMm3).toBeGreaterThan(2 * lying.supportMm3);
    expect(1 - fewest.skinTouchedMm2 / lying.skinTouchedMm2).toBeGreaterThan(0.26);
    expect(1 - fewest.skinTouchedMm2 / lying.skinTouchedMm2).toBeLessThan(0.32);
    const ways = (fewerShare?: number, fewerMm2?: number): ReturnType<typeof bestWayUp> => bestWayUp(bell, { ...marks, stays: sizes, ...(fewerShare !== undefined && { fewerShare }), ...(fewerMm2 !== undefined && { fewerMm2 }) });
    expect(ways(1 / 3).best).toEqual(lying);
    expect(ways(1 / 4).best).toEqual(fewest);
    expect(ways().best).toEqual(fewest);
    // Nor for less than so many mm2, whatever share they are; and what is told about the way it stands is counted the same each time.
    expect(ways(0, 200).best).toEqual(lying);
    expect(ways(0, 1000).best).toEqual(lying);
    for (const w of [ways(1 / 3), ways(1 / 4), ways(0, 1000)]) expect(w.now).toEqual(wayOf(bell, DOWN, marks));
  });
});

describe('what begins in the air, and wide ceilings', () => {
  const box = (x: number, y: number, z: number, at: [number, number, number]): Manifold => engine.Manifold.cube([x, y, z]).translate(at);
  it('finds the end of a lock that hangs down beside the foot, how far it grows alone and what is under it', () => {
    // A block with an arm at 20 mm, from which a tongue hangs down to 12 mm.
    const lock = meshOf(box(20, 20, 30, [0, 0, 0]).add(box(20, 6, 4, [18, 7, 20])).add(box(4, 6, 10, [34, 7, 12]))), at = airStarts(lock, 1)(DOWN);
    expect(at).toHaveLength(1);
    expect([at[0]!.atMm, at[0]!.aloneMm, at[0]!.roomMm].map((v) => Math.round(v * 10) / 10)).toEqual([12, 8, 12]);
    expect(at[0]!.point[2]).toBeCloseTo(12, 3);
    // Shorter than what is asked for: it is left out. Turned over, nothing begins in the air.
    expect(airStarts(lock, 9)(DOWN)).toEqual([]);
    // How wide each is when it meets the rest is told where that was asked: here its whole underside, and of a ball only what looks down by then.
    expect([airStarts(lock, 1, Infinity, 20)(DOWN)[0]!.mm2, airStarts(lock, 1)(DOWN)[0]!.mm2]).toEqual([expect.closeTo(24, 3), Infinity]);
    const ball = meshOf(box(20, 20, 30, [0, 0, 0]).add(box(20, 6, 4, [18, 7, 20])).add(engine.Manifold.sphere(2, 96).translate([35, 10, 20])));
    expect(airStarts(ball, 1, Infinity, 20)(DOWN)[0]!.mm2).toBeCloseTo(Math.PI * 4, 0);
    expect(airStarts(lock, 1)([0, 0, 1])).toEqual([]);
  });
  it('finds wide pieces that join the rest soon, such as the petals of a bowl, and leaves small ones', () => {
    const { positions, indices } = petalBowl({ dropMm: 0.7 }), bowl = connect({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) });
    expect(airStarts(bowl, 1)(DOWN)).toEqual([]);
    const at = airStarts(bowl, 1, 8)(DOWN);
    expect(at).toHaveLength(6);
    for (const a of at) { expect(a.atMm).toBeCloseTo(9.3, 1); expect(a.aloneMm).toBeCloseTo(0.7, 1); }
    // None of them is that wide.
    expect(airStarts(bowl, 1, 1000)(DOWN)).toEqual([]);
    const stub = meshOf(box(6, 6, 20, [0, 0, 0]).add(box(30, 6, 4, [0, 0, 20])).add(box(2, 2, 1, [26, 2, 19.3])));
    expect([airStarts(stub, 1, 8)(DOWN).length, airStarts(stub, 0.5, 8)(DOWN).length]).toEqual([0, 1]);
  });
  it('is not misled by a hole, a hollow inside or a shell that stands in another one', () => {
    const hole = box(20, 20, 20, [0, 0, 0]).subtract(box(4, 4, 10, [8, 8, 5])), drilled = box(20, 20, 20, [0, 0, 0]).subtract(box(4, 4, 15, [8, 8, 5]));
    for (const m of [hole, drilled]) expect(airStarts(meshOf(m), 1)(DOWN)).toEqual([]);
    const [a, b] = [meshOf(box(20, 20, 20, [0, 0, 0])), meshOf(box(4, 4, 10, [8, 8, 15]))], n = a.positions.length / 3;
    const both: TriMesh = { positions: Float32Array.from([...a.positions, ...b.positions]), indices: Uint32Array.from([...a.indices, ...Array.from(b.indices, (i) => i + n)]) };
    expect(airStarts(both, 1)(DOWN)).toEqual([]);
    // The same piece beside the block does begin in the air, and never meets it.
    const beside: TriMesh = { positions: Float32Array.from([...a.positions, ...Array.from(b.positions, (v, i) => (i % 3 ? v : v + 30))]), indices: both.indices };
    expect(airStarts(beside, 1)(DOWN)).toMatchObject([{ aloneMm: Infinity }]);
  });
  it('measures the largest joined ceiling, not what lies on the plate nor a steep slope', () => {
    const cup = meshOf(box(30, 30, 20, [0, 0, 0]).subtract(box(20, 20, 10, [5, 5, 0])));
    expect(hangsOver(cup, 70)(DOWN)).toBeCloseTo(400, 0);
    expect(hangsOver(cup, 70)([0, 0, 1])).toBe(0);
    // Two ceilings that do not touch are not one.
    const two = meshOf(box(30, 30, 20, [0, 0, 0]).subtract(box(8, 20, 10, [4, 5, 0])).subtract(box(8, 20, 10, [18, 5, 0])));
    expect(hangsOver(two, 70)(DOWN)).toBeCloseTo(160, 0);
    const cone = (leans: number): TriMesh => meshOf(engine.Manifold.cylinder(6, 5, 5 + 6 * Math.tan((leans * Math.PI) / 180), 64));
    expect(hangsOver(cone(60), 70)(DOWN)).toBe(0);
    expect(hangsOver(cone(75), 70)(DOWN)).toBeGreaterThan(400);
  });
  it('counts a narrow strip beside a wall by its way to that wall, not along its length', () => {
    // A strip 1 mm wide and 15 mm long under a ledge, 1 mm off the wall, and joined to the wall at one end only: the hem of a skirt over another one.
    const hem = box(40, 30, 30, [0, 0, 0]).add(box(40, 2, 10, [0, 30, 20])).add(box(15, 1, 1, [5, 31, 19])).add(box(1, 1, 1, [5, 30, 19])), sizes = { leastMm2: 2, mostMm2: 60, dropMm: 0.5, riseDeg: 5 };
    expect(ceilings(meshOf(hem), 70, sizes)(DOWN).outMm).toBeGreaterThan(10);
    expect(ceilings(meshOf(hem), 70, { ...sizes, farMm: 6, joinMm: 1.2 })(DOWN).outMm).toBeLessThan(3);
    // A shelf and a peg have no wall beside them.
    for (const far of [box(12, 4, 3, [20, 8, 10]), box(10, 3, 3, [20, 8, 2])]) expect(ceilings(meshOf(box(20, 20, 20, [0, 0, 0]).add(far)), 70, { ...sizes, farMm: 6, joinMm: 1.2 })(DOWN).outMm).toBeGreaterThan(9);
  });
  it('does not take a wall for a hold that a shelf never joins', () => {
    const sizes = { leastMm2: 2, mostMm2: 60, dropMm: 0.5, riseDeg: 5, farMm: 6, joinMm: 1.2 }, block = box(20, 20, 20, [0, 0, 0]).add(box(50, 20, 2, [0, 0, 0])), out = (m: Manifold): number => ceilings(meshOf(m), 70, sizes)(DOWN).outMm;
    // 14 mm long, free at its end, which is a little short of a wall.
    for (const gap of [0.3, 0.5, 1, 3, 5]) expect.soft(out(block.add(box(14, 3, 3, [20, 8, 10])).add(box(4, 20, 20, [34 + gap, 0, 0]))), `${gap} mm short`).toBeGreaterThan(6);
    // And along a wall, all the way beside it.
    for (const gap of [0.3, 0.5, 2]) expect.soft(out(block.add(box(14, 3, 3, [20, 8, 10])).add(box(20, 4, 20, [20, 11 + gap, 0]))), `${gap} mm beside`).toBeGreaterThan(6);
    // One with that wall soon above, it is no shelf; joined only further up, it is.
    const along = (up: number): number => out(block.add(box(14, 3, 5, [20, 8, 10])).add(box(20, 4, 20, [20, 12, 0])).add(box(14, 1, 5 - up, [20, 11, 10 + up])));
    expect.soft(along(0.6)).toBeLessThan(6);
    expect.soft(along(3)).toBeGreaterThan(6);
    // A strip whose outer edge leans in on its way up to that wall, as the scallops of a hem do, and a thin shelf that is gone before the wall is reached.
    const { Manifold: M } = engine, lip = M.hull([box(14, 3, 0.1, [20, 8, 10]), box(14, 2, 2, [20, 10, 11])]);
    expect.soft(out(block.add(lip).add(box(20, 4, 20, [20, 12, 0])))).toBeLessThan(6);
    expect.soft(out(block.add(box(14, 3, 0.3, [20, 8, 10])).add(box(4, 20, 20, [34.5, 0, 0])))).toBeGreaterThan(6);
  });
  it('measures how far a ceiling sticks out that is held on one side only', () => {
    const block = box(20, 20, 20, [0, 0, 0]), of = (m: Manifold) => ceilings(meshOf(m), 70, { leastMm2: 2, mostMm2: 60, dropMm: 0.5, riseDeg: 5 })(DOWN);
    // A shelf, and a round peg that lies level.
    expect(of(block.add(box(11, 4, 4, [19, 8, 10])))).toMatchObject({ mm2: expect.closeTo(40, 0), outMm: expect.closeTo(10, 1) });
    const peg = of(block.add(engine.Manifold.cylinder(11, 1.5, 1.5, 32).rotate([0, 90, 0]).translate([19, 10, 10])));
    expect(peg.mm2).toBeLessThan(15);
    expect(peg.outMm).toBeCloseTo(10, 0);
    // One that rises a little, however finely it is drawn: a wall beside it holds nothing.
    for (const fine of [99, 2, 0.5]) expect(of(block.add(box(13, 4, 4, [0, 8, 0]).rotate([0, -3, 0]).translate([19, 0, 9])).refineToLength(fine)).outMm, `${fine} mm`).toBeCloseTo(12, 0);
    // The lowest edge of a wheel rises bit by bit: each layer lies mostly on the one before.
    expect(of(engine.Manifold.cylinder(2, 43, 43, 200, true).rotate([90, 0, 0]).translate([0, 0, 43]))).toMatchObject({ mm2: expect.closeTo(20, -1), outMm: 0 });
    // A bead on its underside does not hold a shelf, a leg does.
    const shelf = block.add(box(13, 4, 4, [19, 8, 10]));
    expect(of(shelf.add(box(1, 2, 1, [28, 9, 9.9]))).outMm).toBeCloseTo(12, 0);
    expect(of(shelf.add(box(1, 4, 11, [31, 8, 0]))).outMm).toBe(0);
    // Nor where the underside leans to one side, and one comes further down along it from the bead.
    const leans = ceilings(meshOf(shelf.add(box(1.4, 3, 1, [28, 8.5, 9.9]))), 70, { leastMm2: 2, mostMm2: 500, dropMm: 0.5, riseDeg: 5 })([0, Math.sin(0.27), -Math.cos(0.27)]);
    expect(leans.outMm).toBeGreaterThan(11);
    // A slope made of little steps, as some files have, beside a wall: each step is held by the one below it all along, and not by the wall alone.
    const stairs = Array.from({ length: 9 }, (_, i) => 0.3 * (i + 1)).map((w, i) => box(20 + 2 * w, 20 + w, 0.3, [-w, -w, 5 + 0.3 * i])).reduce((a, b) => a.add(b), box(20, 20, 5, [0, 0, 0]).add(box(28, 3, 8, [-4, 20, 0])));
    expect(of(stairs).outMm).toBeLessThan(1);
    // In the corner of two walls it still sticks out.
    const corner = box(20, 20, 20, [0, 0, 0]).subtract(box(6, 6, 30, [14, 14, -5])).add(box(6, 6, 4, [14, 14, 10]));
    expect(of(corner).outMm).toBeCloseTo(6, 1);
  });
  it('takes a bridge for held, however long, and asks neither the smallest nor the largest how far they stick out', () => {
    const posts = box(6, 6, 20, [0, 0, 0]).add(box(6, 6, 20, [18, 0, 0])), bridge = meshOf(posts.add(box(24, 4, 4, [0, 1, 16]))), shelf = meshOf(box(20, 20, 20, [0, 0, 0]).add(box(11, 4, 4, [19, 8, 10])));
    expect(ceilings(bridge, 70, { leastMm2: 2, mostMm2: 60, dropMm: 0.5, riseDeg: 5 })(DOWN)).toMatchObject({ mm2: expect.closeTo(48, 0), outMm: 0 });
    for (const out of [{ leastMm2: 50, mostMm2: 60, dropMm: 0.5, riseDeg: 5 }, { leastMm2: 2, mostMm2: 30, dropMm: 0.5, riseDeg: 5 }, null]) expect(ceilings(shelf, 70, out)(DOWN)).toMatchObject({ mm2: expect.closeTo(40, 0), outMm: 0 });
  });
});
