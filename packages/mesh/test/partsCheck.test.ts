import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { catchesAt, caughtAt, checkParts, comesOffWith, lockedIn, takenOff, connect, cutInlay, cutTaper, loadEngine, triangleArea, type CheckedJoint, type Engine, type PartsCheckSizes, type PartsFinding, type PullCut, type TriMesh, type Vec3 } from '../src';
import { box, invert, join, sphere } from './shapes';

const D = splitterDefaults, sizes: PartsCheckSizes = { ...D.partsCheck, thinMm: D.project.nozzleMm, thinReachMm: D.partsCheck.thinReachNozzles * D.project.nozzleMm };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };
/** A block between two corners. */
const block = (a: Vec3, b: Vec3): Manifold => engine.Manifold.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]]).translate(a);

type Given = TriMesh | { mesh: TriMesh; ways: Vec3[] };
/** All findings, and how often it gave up its turn. */
function run(list: Given[], joints: CheckedJoint[] = [], change: Partial<PartsCheckSizes> = {}): { found: PartsFinding[]; turns: number } {
  const g = checkParts(list.map((p) => ('mesh' in p ? p : { mesh: p, ways: [] })), joints, { ...sizes, ...change });
  for (let turns = 0; ; turns++) {
    const r = g.next();
    if (r.done) return { found: r.value, turns };
    expect(r.value.done).toBeGreaterThanOrEqual(0);
    expect(r.value.done).toBeLessThanOrEqual(r.value.of);
  }
}
const find = (...a: Parameters<typeof run>): PartsFinding[] => run(...a).found;
const areaOf = ({ face }: PartsFinding): number => { let sum = 0; for (let t = 0; t < face.indices.length / 3; t++) sum += triangleArea(face.positions, face.indices, t); return sum; };
/** Lowest and highest of what is marked, along one axis. */
const span = ({ face }: PartsFinding, k: number): [number, number] => { let lo = Infinity, hi = -Infinity; for (let i = k; i < face.positions.length; i += 3) { lo = Math.min(lo, face.positions[i]!); hi = Math.max(hi, face.positions[i]!); } return [lo, hi]; };
/** A long wedge that runs out to nothing at x = 0, `degrees` wide there, 20 mm long and 12 mm to its thick end. */
function wedge(degrees: number): TriMesh {
  const h = 12 * Math.tan((degrees * Math.PI) / 180);
  return meshOf(new engine.CrossSection([[[0, 0], [12, 0], [12, h]]]).extrude(20));
}

describe('check before printing: the wall left behind a joint that tapers in', () => {
  const { leanDeg, gapMm, deepMm, wallMm } = D.taperCut, own = { ...D.curveCut, ...D.taperCut, madeIsSkin: true };
  /** A post on a plate so thick, cut off at the plate with nothing looked at behind the joint, as before 2027-01-01. */
  const plateOf = (thickMm: number): TriMesh => {
    const M = engine.Manifold, model = meshOf(M.union([block([-30, -30, -thickMm], [30, 30, 0]), M.cylinder(20, 8, 8, 64)]).refineToLength(1.5));
    const line = Array.from({ length: 60 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 60; return [8 * Math.cos(a), 8 * Math.sin(a), 0]; });
    return cutTaper(engine, model, line, [0, 0, 1], 'part', { deepMm, leanDeg, gapMm }, { ...own, less: [1], wallMm: undefined }).parts[1].mesh;
  };
  const look = (thickMm: number, floors: Vec3[] = [[0, 0, 1]]): PartsFinding[] => { const g = checkParts([{ mesh: plateOf(thickMm), ways: [], floors }], [], { ...sizes, wallMm }); for (;;) { const r = g.next(); if (r.done) return r.value; } };
  it('tells of less than the 1.2 mm a new cut has to leave, and of no more', () => {
    const [f, ...more] = look(2.9);
    expect(more).toEqual([]);
    expect(f).toMatchObject({ kind: 'thin', part: 0, joint: true });
    expect(f!.mm).toBeCloseTo(2.9 - deepMm - D.taperCut.flatGapMm, 1);
    expect(f!.areaMm2).toBeGreaterThan(50);
    expect(look(3.4)).toEqual([]);
  });
  it('tells of a wall that the nozzle leaves out once, and not as a joint', () => {
    expect(look(2.3).map((q) => [q.kind, q.joint])).toEqual([['thin', undefined]]);
  });
  // The elbow of a figure: the skin leans in under the rim of the flat face, which is an edge (2027-01-01).
  it('takes a thin strip along the rim of a good joint for an edge', () => {
    const lean = Math.tan((35 * Math.PI) / 180), limb = meshOf(engine.Manifold.cylinder(40, 8, 8, 96, true).refineToLength(1.5).warp((q) => { q[0] = q[0]! + lean * q[2]!; }));
    const line = Array.from({ length: 96 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 96; return [8 * Math.cos(a), 8 * Math.sin(a), 0]; }), cut = cutTaper(engine, limb, line, [0, 0, 1], 'part', { deepMm, leanDeg, gapMm }, own);
    const g = checkParts([{ mesh: cut.parts[1].mesh, ways: [], floors: [[0, 0, 1]] }], [], { ...sizes, wallMm });
    let r = g.next();
    while (!r.done) r = g.next();
    expect(r.value.filter((f) => f.joint)).toEqual([]);
  });
  it('leaves parts alone whose joints were made with other walls', () => {
    expect(look(2.9, [])).toEqual([]);
    expect(look(2.9, [[0, 0, -1]])).toEqual([]);
  });
});

describe('check before printing: walls too thin for the nozzle', () => {
  it('finds a plate thinner than the nozzle, with how thin it is and where', () => {
    const [f, ...more] = find([box(20, 15, 0.3)]);
    expect(more).toEqual([]);
    expect(f).toMatchObject({ kind: 'thin', part: 0 });
    expect(f!.mm).toBeCloseTo(0.3, 2);
    // Its top and its bottom, 300 mm2 each.
    expect(areaOf(f!)).toBeGreaterThan(560);
    expect(f!.areaMm2).toBeGreaterThan(560);
    expect(f!.centre[0]).toBeCloseTo(10, 0);
    expect(f!.centre[1]).toBeCloseTo(7.5, 0);
  });
  it('finds a thin fin on a thick block, and marks the fin only', () => {
    const [f, ...more] = find([box(20, 20, 5, 50), meshOf(block([0, 0, 0], [30, 20, 5]).add(block([10, 5, 5], [10.35, 15, 11])))]);
    expect(more).toEqual([]);
    expect(f).toMatchObject({ kind: 'thin', part: 1 });
    expect(f!.mm).toBeCloseTo(0.35, 2);
    expect(span(f!, 0)[0]).toBeGreaterThan(9.9);
    expect(span(f!, 0)[1]).toBeLessThan(10.45);
    expect(span(f!, 2)[0]).toBeGreaterThan(4.5);
  });
  it('finds a hole that comes too near to the surface of a part', () => {
    const [f, ...more] = find([join(box(30, 30, 20), invert(box(10, 10, 10, 10, 10, 9.75)))]);
    expect(more).toEqual([]);
    expect(f!.mm).toBeCloseTo(0.25, 2);
    expect(span(f!, 0)[0]).toBeGreaterThan(9);
    expect(span(f!, 0)[1]).toBeLessThan(21);
    expect(span(f!, 2)[0]).toBeGreaterThan(19.7);
  });
  it('goes by the nozzle: a wall of 0.5 mm is no trouble for 0.4 mm, and too thin for 0.6 mm', () => {
    expect(find([box(20, 15, 0.5)])).toEqual([]);
    expect(find([box(20, 15, 0.5)], [], { thinMm: 0.6, thinReachMm: D.partsCheck.thinReachNozzles * 0.6 })).toHaveLength(1);
  });
  it('says nothing of edges that run out to nothing, however sharp, as tapered seams and claws do', () => {
    for (const degrees of [45, 30, 20, 12]) expect(find([wedge(degrees)]), `${degrees} degrees`).toEqual([]);
    const spike = engine.Manifold.cylinder(12, 2, 0, 48);
    expect(find([meshOf(spike)])).toEqual([]);
  });
  describe('flakes', () => {
    const flake = { flakeMm: D.partsCheck.flakeNozzles * D.project.nozzleMm, flakeReachMm: D.partsCheck.flakeReachNozzles * D.project.nozzleMm };
    /** A block with a fin on its top that leans over at 30 degrees: `wide` mm from foot to edge, `mm` thick, 12 mm long. */
    const finned = (wide: number, mm: number): TriMesh => meshOf(block([0, 0, 0], [20, 15, 6]).add(block([0, 0, 0], [wide + 0.2, 12, mm]).rotate([0, -30, 0]).translate([8, 1.5, 5.9])));
    it('names a flake 1.3 mm wide and 0.06 mm thick, which is too narrow to count as a thin wall', () => {
      expect(find([finned(1.3, 0.06)])).toEqual([]);
      const found = find([finned(1.3, 0.06)], [], flake);
      expect(found.map((f) => f.kind)).toEqual(['thin']);
      expect(found[0]!.mm).toBeLessThan(0.1);
      expect(found[0]!.flake).toBe(true);
      expect(found[0]!.areaMm2).toBeGreaterThan(8);
      expect(span(found[0]!, 2)[0]).toBeGreaterThan(5.5);
    });
    it('says nothing of the same fin when it is 0.2 mm thick, nor of one 0.3 mm wide', () => {
      expect(find([finned(1.3, 0.2)], [], flake)).toEqual([]);
      expect(find([finned(0.3, 0.06)], [], flake)).toEqual([]);
    });
    it('still says nothing of edges that run out to nothing, and names a thin wall once', () => {
      for (const degrees of [45, 30, 20, 12]) expect(find([wedge(degrees)], [], flake), `${degrees} degrees`).toEqual([]);
      expect(find([meshOf(engine.Manifold.cylinder(12, 2, 0, 48))], [], flake)).toEqual([]);
      expect(find([box(20, 15, 0.25)], [], flake).map((f) => f.flake)).toEqual([undefined]);
      expect(find([box(20, 15, 0.06)], [], flake)).toHaveLength(1);
    });
  });
  it('does say so of an edge as flat as paper, which would be missing for many millimeters', () => {
    expect(find([wedge(3)]).map((f) => f.kind)).toEqual(['thin']);
  });
  it('says from where a thin wall is seen, although it faces two ways: not through the part, nor through another one', () => {
    // A sail on the back of a block, and the same with a board to its left.
    const body = meshOf(block([0, 0, 0], [30, 30, 40]).add(block([15, 29, 10], [15.3, 41, 22]))), board = box(2, 20, 50, 6, 30.5, -5);
    const [f] = find([body]), [g] = find([body, board]);
    expect(Math.abs(f!.look[0])).toBeGreaterThan(0.6);
    expect(f!.look[1]).toBeGreaterThan(-0.4);
    expect(g!.look[0]).toBeGreaterThan(0.6);
  });
  it('says nothing of a small speck of thin wall', () => {
    // A crumb, thin but hardly there.
    expect(find([join(box(20, 20, 10), box(0.8, 0.8, 0.3, 30))])).toEqual([]);
    expect(find([join(box(30, 30, 20), invert(box(0.8, 0.8, 10, 10, 10, 9.7)))])).toEqual([]);
  });
});

describe('check before printing: parts that run into each other', () => {
  it('finds a part that lies in another, with both names and how deep', () => {
    const [f, ...more] = find([box(20, 20, 10), box(6, 6, 10, 7, 7, 9)]).filter((x) => x.kind === 'overlap');
    expect(more).toEqual([]);
    expect([f!.part, f!.other].sort()).toEqual([0, 1]);
    expect(f!.mm).toBeGreaterThan(0.7);
    expect(f!.mm).toBeLessThanOrEqual(1.001);
    expect(span(f!, 2)[0]).toBeGreaterThan(8.9);
    expect(span(f!, 2)[1]).toBeLessThan(10.7);
  });
  it('finds a part that is wholly inside another', () => {
    expect(find([box(40, 40, 40), box(6, 6, 6, 17, 17, 17)]).filter((x) => x.kind === 'overlap')).toMatchObject([{ part: 1, other: 0 }]);
  });
  it('says nothing of parts that touch, nor of the rounding between them', () => {
    expect(find([box(20, 20, 10), box(20, 20, 10, 0, 0, 10)])).toEqual([]);
    expect(find([box(20, 20, 10), box(20, 20, 10, 0, 0, 9.95)])).toEqual([]);
    // Two halves of a ball, cut along the same facets.
    const ball = engine.Manifold.sphere(15, 64), lower = block([-20, -20, -20], [20, 20, 1.3]);
    expect(find([meshOf(ball.intersect(lower)), meshOf(ball.subtract(lower))])).toEqual([]);
  });
});

describe('check before printing: parts that cannot be pushed into place', () => {
  /** A block with a hole in its top, 10 mm across and 8 mm deep, 0.15 mm wider than the plug. */
  const holed = (): Manifold => block([-15, -15, -20], [15, 15, 0]).subtract(engine.Manifold.cylinder(8.4, 5.15, 5.15, 48).translate([0, 0, -8]));
  const plug = (): Manifold => engine.Manifold.cylinder(7.6, 5, 5, 48).translate([0, 0, -7.6]);
  /** The plug with a rim below that is wider than the mouth of its hole. */
  const rimmed = (): [Manifold, Manifold] => [
    block([-15, -15, -20], [15, 15, 0]).subtract(engine.Manifold.cylinder(8.4, 5.15, 5.15, 48).translate([0, 0, -8]).add(engine.Manifold.cylinder(2.4, 7.15, 7.15, 48).translate([0, 0, -8]))),
    plug().add(engine.Manifold.cylinder(2, 7, 7, 48).translate([0, 0, -7.6])),
  ];

  it('lets a plug into its hole', () => {
    expect(find([meshOf(holed()), { mesh: meshOf(plug()), ways: [[0, 0, 1]] }])).toEqual([]);
  });
  it('finds a plug with a rim wider than its hole, and marks what is in the way', () => {
    const [body, wide] = rimmed(), [f, ...more] = find([meshOf(body), { mesh: meshOf(wide), ways: [[0, 0, 1]] }]);
    expect(more).toEqual([]);
    expect(f).toMatchObject({ kind: 'stuck', part: 1, other: 0 });
    // Nothing else is in the way.
    expect(f!.blocker).toBeUndefined();
    expect(f!.away).toBeUndefined();
    // The way in is down, and it is looked at from above.
    expect(f!.way![2]).toBeCloseTo(-1, 5);
    expect(f!.look[2]).toBeCloseTo(1, 5);
    // The rim, at its upper side, between 5 and 7 mm from the middle.
    expect(f!.areaMm2).toBeGreaterThan(40);
    expect(f!.centre[2]).toBeGreaterThan(-6.5);
    expect(f!.centre[2]).toBeLessThan(-5);
  });
  it('marks what holds it, and not its whole seat, where the planned way goes into the other part', () => {
    const body = meshOf(block([-15, -15, -20], [15, 15, 0]).subtract(block([-8, -8, -8], [8, 8, 1])).add(block([-9, -9, -1], [9, 9, 0]).subtract(block([-7.4, -7.4, -2], [7.4, 7.4, 1])))), plug = meshOf(block([-7.9, -7.9, -7.95], [7.9, 7.9, -1.1]).add(block([-7.3, -7.3, -1.2], [7.3, 7.3, 4])));
    const [f, ...more] = find([body, { mesh: plug, ways: [[0, 0, -1]] }]).filter((q) => q.kind === 'stuck');
    expect(more).toEqual([]);
    // The ring round its top, 7.9 mm against 7.4: 31 mm², and not its bottom of 250.
    expect(f!.areaMm2).toBeLessThan(40);
    expect(f!.look[2]).toBeGreaterThan(0.9);
  });
  it('lets a rim of 0.2 mm past, which gives way', () => {
    const lip = holed().add(engine.Manifold.cylinder(1, 6, 6, 48).subtract(engine.Manifold.cylinder(1, 4.8, 4.8, 48)).translate([0, 0, -1]));
    const groove = plug().subtract(engine.Manifold.cylinder(1.2, 6, 6, 48).subtract(engine.Manifold.cylinder(1.2, 4.6, 4.6, 48)).translate([0, 0, -1.1]));
    expect(find([meshOf(lip), { mesh: meshOf(groove), ways: [[0, 0, 1]] }]).filter((f) => f.kind === 'stuck')).toEqual([]);
  });
  it('finds a part shut in on all sides', () => {
    const shell = join(sphere(20, 48), invert(sphere(8.2, 32)));
    expect(find([shell, sphere(8, 32)])).toMatchObject([{ kind: 'stuck', part: 1, other: 0 }]);
  });
  it('tells whether one part can be taken off the others: not when it is shut in, and also where others go first', () => {
    const shell = join(sphere(20, 48), invert(sphere(8.2, 32))), free = (list: TriMesh[], one: number): boolean => !lockedIn(list.map((mesh) => ({ mesh, ways: [] })), one, sizes);
    expect(free([shell, sphere(8, 32)], 1)).toBe(false);
    // The lid goes first.
    expect(free([meshOf(holed()), meshOf(plug()), meshOf(block([-15, -15, 0], [15, 15, 5]))], 1)).toBe(true);
  });
  /**
   * A lid on a body, with a tapered plug that lets it lean by 10 degrees at most. A tail hangs from the lid beside the body, and its end comes
   * back under a nub there, by `under` mm. Turned, so that none of the ways tried all round happens to be the free one.
   */
  const tailed = (under: number): [TriMesh, TriMesh] => {
    const turned = (m: Manifold): TriMesh => meshOf(m.rotate([0, 0, -60])), wall = Math.tan((10 * Math.PI) / 180);
    const body = engine.Manifold.cylinder(20, 10, 10, 64).translate([0, 0, -20]).subtract(engine.Manifold.cylinder(8, 6 - 8 * wall, 6, 64).translate([0, 0, -8])).add(block([-11.2, -3, -9], [-9, 3, -7]));
    const lid = engine.Manifold.cylinder(3, 10, 10, 64).add(engine.Manifold.cylinder(8, 6 - 8 * wall, 6, 64).translate([0, 0, -8])).add(block([-13, -3, 0], [0, 3, 3])).add(block([-13, -3, -15], [-11.6, 3, 1])).add(block([-12, -3, -15], [-11.2 + under, 3, -13]));
    return [turned(body), turned(lid)];
  };
  const aside: PartsCheckSizes = { ...sizes, aside: D.asideWays }, given = (list: TriMesh[]): { mesh: TriMesh; ways: Vec3[] }[] => list.map((mesh, i) => ({ mesh, ways: i ? [[0, 0, 1]] : [] }));
  it('a tail that comes back beside the body: led a little aside, the part comes off, and it is told which way', () => {
    const both = given(tailed(1.05));
    expect(takenOff(both, 1, sizes)).toBeNull();
    const off = takenOff(both, 1, aside)!;
    expect(lockedIn(both, 1, aside)).toBe(false);
    expect(off.deg).toBeGreaterThan(2);
    expect(off.deg).toBeLessThan(15.1);
    // Away from the body, on the side of the tail.
    expect(off.way![0] * Math.cos((120 * Math.PI) / 180) + off.way![1] * Math.sin((120 * Math.PI) / 180)).toBeGreaterThan(0.03);
    // Asked of the other part it is the same way, turned round.
    expect(takenOff(both, 0, aside)!.way!.map((v) => -v)).toEqual(off.way);
    // The check of all parts knows it once it is told the way that was found.
    const stuck = (ways: Vec3[]): number => find([both[0]!, { ...both[1]!, ways }]).filter((f) => f.kind === 'stuck').length;
    expect([stuck([[0, 0, 1]]), stuck([[0, 0, 1], off.way!])]).toEqual([1, 0]);
  });
  it('the limits are the same aside of the way: a tail that reaches further under stays locked in, and one that is free goes straight', () => {
    expect(takenOff(given(tailed(2)), 1, aside)).toBeNull();
    expect(takenOff(given(tailed(-0.2)), 1, aside)).toMatchObject({ deg: 0 });
  });
  it('a cut asked whether it comes off with its parts as they are in the end is told the way it does so: beside the way of the cut, or none where it goes straight', () => {
    // As who weighs cuts against each other asks, after the seams of the parts were made even (`comesOffWith`): a way found before that is not kept,
    // since what is shown, and where loose pegs stand, goes by it (second reader, 2026-12-30: it was written into a copy and thrown away).
    const cutOf = (under: number, was?: Vec3): PullCut => { const [body, lid] = tailed(under); return { parts: [{ chosen: false, mesh: body }, { chosen: true, mesh: lid }], way: [0, 0, 1], pegs: [], ...(was && { aside: was }) } as unknown as PullCut; };
    const old: Vec3 = [0, 1, 0], free = takenOff(given(tailed(1.05)), 1, aside)!.way!;
    // Led aside: it is told that way, in place of an older one, and where it had none.
    for (const cut of [cutOf(1.05, old), cutOf(1.05)]) {
      expect(comesOffWith(cut, cut.parts, aside, 1)).toBe(true);
      expect(cut.aside).toEqual(free);
    }
    // It goes straight: the older way aside is taken away.
    const straight = cutOf(-0.2, old);
    expect(comesOffWith(straight, straight.parts, aside, 1)).toBe(true);
    expect(straight.aside).toBeUndefined();
    // It catches: nothing is told, and what it had stays.
    const caught = cutOf(2, old);
    expect(comesOffWith(caught, caught.parts, aside, 1)).toBe(false);
    expect(caught.aside).toEqual(old);
  });
  it('says where a part catches along a way: on the end of the tail under the nub and on the nub over it, and nowhere when the tail is clear of it', () => {
    // The nub of the body lies 9 to 11.2 mm from the axis and 7 to 9 mm under the lid; the end of the tail under it, 13 to 15 mm under the lid.
    const places = caughtAt(given(tailed(2)), 1, [0, 0, 1], sizes), from = (at: Vec3): number => Math.hypot(at[0], at[1]);
    expect(places.length).toBeGreaterThan(3);
    for (const at of places) {
      expect(from(at)).toBeGreaterThan(8.9);
      expect(from(at)).toBeLessThan(12.1);
      expect(at[2]).toBeGreaterThan(-15.1);
      expect(at[2]).toBeLessThan(-6.9);
    }
    // Both sides of it: what runs into the other part, and what is run over.
    expect(places.some((at) => at[2] < -12)).toBe(true);
    expect(places.some((at) => at[2] > -10)).toBe(true);
    expect(caughtAt(given(tailed(-0.2)), 1, [0, 0, 1], sizes)).toEqual([]);
    // Asked of a cut with these parts: along the way it is told to come off by, else along its own.
    const cutOf = (under: number, was?: Vec3): PullCut => { const [body, lid] = tailed(under); return { parts: [{ chosen: false, mesh: body }, { chosen: true, mesh: lid }], way: [0, 0, 1], pegs: [], ...(was && { aside: was }) } as unknown as PullCut; };
    const stuck = cutOf(2);
    expect(catchesAt(stuck, stuck.parts, aside, 1).length).toBe(places.length);
    // Led aside by the way that is free, the tail that comes back only a little catches nowhere; straight up it does.
    const led = cutOf(1.05), free = takenOff(given(tailed(1.05)), 1, aside)!.way!;
    expect(catchesAt(led, led.parts, aside, 1).length).toBeGreaterThan(0);
    expect(catchesAt({ ...led, aside: free }, led.parts, aside, 1).length).toBeLessThan(catchesAt(led, led.parts, aside, 1).length);
  });
  it('of the free ways the one that rubs clearly less is taken, and of those about the same the nearest', () => {
    // 9 degrees is free here, but still rubs over 0.67 mm2 of the nub; at 12 nothing does.
    const far = given(tailed(1.05)), only = (deg: number[]): PartsCheckSizes => ({ ...sizes, aside: { ...D.asideWays, deg } });
    expect(takenOff(far, 1, only([3, 6, 9]))!.deg).toBeCloseTo(9, 1);
    expect(takenOff(far, 1, aside)!.deg).toBeCloseTo(12, 1);
    // Where even the nearest free one hardly rubs (0.13 mm2 at 6 degrees), the free ones further out are no better.
    expect(takenOff(given(tailed(0.8)), 1, aside)!.deg).toBeCloseTo(6, 1);
  });
  /** A plug in the top of a block, with a roof 12 mm over it on `posts` at its four sides. */
  const roofed = (...posts: ('left' | 'right' | 'front' | 'rear')[]): TriMesh => {
    const at = { left: block([-15, -15, -1], [-13, 15, 13]), right: block([13, -15, -1], [15, 15, 13]), front: block([-15, -15, -1], [15, -13, 13]), rear: block([-15, 13, -1], [15, 15, 13]) };
    return meshOf(posts.reduce((m, p) => m.add(at[p]), holed().add(block([-15, -15, 12], [15, 15, 15]))));
  };
  const tall = (): { mesh: TriMesh; ways: Vec3[] } => ({ mesh: meshOf(plug()), ways: [[0, 0, 1]] }), short = (): { mesh: TriMesh; ways: Vec3[] } => ({ mesh: meshOf(plug().add(block([-4, -4, -1], [4, 4, 1]))), ways: [[0, 0, 1]] });
  it('finds a part that comes out of its joint and then gets no further: shut in under a roof', () => {
    const cage = roofed('left', 'right', 'front', 'rear'), [f, ...more] = find([cage, tall()]);
    expect(more).toEqual([]);
    expect(f).toMatchObject({ kind: 'stuck', part: 1, other: 0, away: true });
    expect(f!.pegs).toBeUndefined();
    expect(f!.areaMm2).toBeGreaterThan(20);
    // The cuts choose their ways without that: there it is off when its joint is clear.
    expect(find([cage, tall()], [], { leaves: undefined })).toEqual([]);
    expect(lockedIn([{ mesh: cage, ways: [] }, tall()], 1, { ...sizes, leaves: undefined })).toBe(false);
  });
  it('says nothing of a part under a roof that comes out of its joint and then off to one side', () => {
    for (const open of [['left'], ['left', 'front', 'rear'], ['left', 'right', 'rear']] as const) expect(find([roofed(...open), short()]).filter((f) => f.kind === 'stuck')).toEqual([]);
  });
  it('finds the way out between a deep rim and a thick roof, where there is only a little room to be lifted', () => {
    // A cap with a plug of 2 mm and a rim that hangs 6 mm down round the block; the roof, 40 mm thick, is 9 mm over it. Lifted 6 to 9 mm it slides out at the front.
    const under = (roofMm: number, ...walls: Manifold[]): TriMesh => meshOf(walls.reduce((m, w) => m.add(w), block([-10, -10, -22], [10, 10, 0]).subtract(block([-3.15, -3.15, -2.15], [3.15, 3.15, 1])).add(block([-17, -17, -24], [17, 17, -20])).add(block([-17, -17, 3 + roofMm], [17, 17, 43 + roofMm]))));
    const three = [block([-17, -17, -24], [-14, 17, 20]), block([14, -17, -24], [17, 17, 20]), block([-17, 14, -24], [17, 17, 20])], front = block([-17, -17, -24], [17, -14, 20]);
    const cap = { mesh: meshOf(block([-13, -13, 0.1], [13, 13, 3]).add(block([-3, -3, -2], [3, 3, 1])).add(block([-13, -13, -6], [13, 13, 1]).subtract(block([-11, -11, -7], [11, 11, 0.1])))), ways: [[0, 0, 1]] as Vec3[] };
    const told = (body: TriMesh): boolean => find([body, cap]).some((f) => f.kind === 'stuck');
    expect(told(under(9, ...three))).toBe(false);
    // Walls all round, or a roof too low to get the rim over the block: it stays in.
    expect(told(under(9, ...three, front))).toBe(true);
    expect(told(under(4, ...three))).toBe(true);
  });
  it('names the part that hangs over another one, and says nothing where that one comes off first', () => {
    const base = meshOf(holed()), hood = (held: boolean): TriMesh => meshOf(block([-17, -17, -10], [17, 17, 15]).subtract(block([-15.1, -15.1, -11], [15.1, 15.1, 12])).add(held ? block([-17, -17, -24], [17, 17, -20.1]).add(block([-17, -17, -24], [-15.1, 17, 0])).add(block([15.1, -17, -24], [17, 17, 0])).add(block([-17, -17, -24], [17, -15.1, 0])).add(block([-17, 15.1, -24], [17, 17, 0])) : block([0, 0, 0], [0.01, 0.01, 0.01]).translate([0, 0, 13])));
    expect(find([base, tall(), hood(false)]).filter((f) => f.kind === 'stuck')).toEqual([]);
    expect(find([base, tall(), hood(true)]).filter((f) => f.kind === 'stuck').find((f) => f.part === 1)).toMatchObject({ other: 0, blocker: 2 });
  });
  it('a part on pegs comes off along the pegs only', () => {
    const both = given(tailed(1.05)), way = takenOff(both, 1, aside)!.way!, stuck = (w: Vec3): number => find(both, [{ parts: [0, 1], pegs: [{ way: w, lengthMm: 6 }] }]).filter((f) => f.kind === 'stuck').length;
    expect(stuck([0, 0, 1])).toBe(1);
    expect(stuck(way)).toBe(0);
  });
  it('is content when the parts go together in some order: the plug first, then the lid on it', () => {
    const lid = block([-15, -15, 0], [15, 15, 5]);
    expect(find([meshOf(holed()), { mesh: meshOf(plug()), ways: [[0, 0, 1]] }, { mesh: meshOf(lid), ways: [[0, 0, 1]] }])).toEqual([]);
  });
  it('names the part that is in the way when that one cannot come off either', () => {
    // A bridge over the plug that is held in the block by a wide foot on each side.
    const foot = (x: number, by: number): Manifold => block([x - 1 - by, -4 - by, -3], [x + 1 + by, 4 + by, 0.5]).add(block([x - 2.5 - by, -4 - by, -6 - by], [x + 2.5 + by, 4 + by, -3 + by]));
    const hold = block([-15, -15, -20], [15, 15, 0]).subtract(engine.Manifold.cylinder(8.4, 5.15, 5.15, 48).translate([0, 0, -8])).subtract(foot(-11, 0.15)).subtract(foot(11, 0.15));
    const bridge = block([-14, -4, 0.3], [14, 4, 3]).add(foot(-11, 0)).add(foot(11, 0));
    const found = find([meshOf(hold), { mesh: meshOf(plug()), ways: [[0, 0, 1]] }, { mesh: meshOf(bridge), ways: [[0, 0, 1]] }]);
    expect(found.every((f) => f.kind === 'stuck')).toBe(true);
    expect(found.find((f) => f.part === 1)).toMatchObject({ other: 0, blocker: 2 });
    expect(found.find((f) => f.part === 2)).toMatchObject({ other: 0 });
  });
  it('takes several parts off together when none comes off alone', () => {
    // A tongue in a rail, which it leaves sideways only; both stand in a tray with walls on those two sides.
    const rail = block([-10, -6, 0], [10, 6, 12]).subtract(block([-11, -4.15, 3], [11, 4.15, 9.4])).subtract(block([-11, -2.15, 9], [11, 2.15, 13]));
    const tongue = block([-10, -4, 3.3], [10, 4, 9]).add(block([-10, -2, 8.5], [10, 2, 16]));
    const tray = block([-14, -10, -4], [14, 10, 9]).subtract(block([-10.15, -6.15, 0], [10.15, 6.15, 10]));
    expect(find([meshOf(rail), meshOf(tongue)])).toEqual([]);
    expect(find([meshOf(rail), meshOf(tongue), meshOf(tray)])).toEqual([]);
    // With a wall too close over the tongue the tray lets neither go.
    const shut = tray.add(block([-14, -10, 8.5], [14, 10, 20])).subtract(block([-10.15, -6.15, 0], [10.15, 6.15, 16.4]));
    expect(find([meshOf(rail), meshOf(tongue), meshOf(shut)]).some((f) => f.kind === 'stuck')).toBe(true);
  });
  it('parts two pairs from each other first, when each pair keeps the other from coming apart', () => {
    // A tongue slides out of its rail along x, but the lower rail has walls there; and the same upside down, turned by a quarter.
    const rail = (): Manifold => block([-10, -14, 0], [10, 14, 12]).add(block([-10, 10.15, -9], [10, 14, 0.5])).add(block([-10, -14, -9], [10, -10.15, 0.5])).subtract(block([-11, -4.15, 3], [11, 4.15, 9.4])).subtract(block([-11, -2.15, 9], [11, 2.15, 13]));
    const tongue = (): Manifold => block([-10, -4, 3.3], [10, 4, 9]).add(block([-10, -2, 8.5], [10, 2, 16]));
    const under = (m: Manifold): TriMesh => meshOf(m.rotate([180, 0, 90]).translate([0, 0, -0.1])), upper = [meshOf(rail()), meshOf(tongue())], lower = [under(rail()), under(tongue())];
    expect(find(upper)).toEqual([]);
    expect(find([...upper, ...lower])).toEqual([]);
  });
  it('goes only along the peg of a part that has one', () => {
    // A block in a corner: it comes out up, not to the side of the wall.
    const corner = meshOf(block([-15, -10, -20], [10, 10, 0]).add(block([-15, -10, 0], [-10, 10, 12]))), piece = { mesh: meshOf(block([-9.85, -10, 0], [10, 10, 10])), ways: [[0, 0, 1] as Vec3] };
    const peg = (way: Vec3): CheckedJoint[] => [{ parts: [0, 1], pegs: [{ way, lengthMm: 12 }] }];
    expect(find([corner, piece])).toEqual([]);
    expect(find([corner, piece], peg([0, 0, 1]))).toEqual([]);
    expect(find([corner, piece], peg([-Math.SQRT1_2, 0, Math.SQRT1_2]))).toMatchObject([{ kind: 'stuck', part: 1, other: 0 }]);
    // Free to go up and to the side, but it has a peg for each.
    const [f, ...more] = find([corner, piece], [{ parts: [0, 1], pegs: [{ way: [0, 0, 1], lengthMm: 12 }, { way: [1, 0, 0], lengthMm: 12 }] }]);
    expect(more).toEqual([]);
    expect(f).toMatchObject({ kind: 'stuck', part: 1, on: 1, other: 0, pegs: true });
    expect(f!.areaMm2).toBeGreaterThan(100);
  });
  it('sees how far the peg has to come out, not only the faces', () => {
    // A shelf 6 mm above the piece: free of its faces after a moment, but its peg is 16 mm long.
    const shelf = meshOf(block([0, -10, -5], [30, 10, 0]).add(block([25, -10, 0], [30, 10, 30])).add(block([0, -10, 16], [30, 10, 30]))), piece = { mesh: meshOf(block([5, -5, 0], [15, 5, 10])), ways: [[0, 0, 1] as Vec3] };
    expect(find([shelf, piece])).toEqual([]);
    expect(find([shelf, piece], [{ parts: [0, 1], pegs: [{ way: [0, 0, 1], lengthMm: 16 }] }])).toMatchObject([{ kind: 'stuck', part: 1, other: 0 }]);
  });
});

describe('check before printing: what the splitter makes itself', () => {
  it('has nothing to say of an eye with its plug, which touches the body only in a narrow strip at the surface', () => {
    const g = engine.Manifold.sphere(20, 96).refineToLength(1).getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), part = { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) };
    const chosen = Uint8Array.from(part.source, (t) => { const m = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, j) => s + part.positions[3 * part.indices[3 * t + j]! + k]!, 0) / 3); return Number(m[1]! > 0 && Math.hypot(m[0]!, m[2]!) < 7); });
    const cut = cutInlay(engine, part, chosen, { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm });
    expect(cut.parts).toHaveLength(2);
    expect(find(cut.parts.map((p) => ({ mesh: p.mesh, ways: p.chosen ? [cut.way] : [] })))).toEqual([]);
  });
  it('has nothing to say of a thin patch of color with slanted edges, set into the surface', () => {
    // 1.2 mm thick, its edges at 45 degrees; the room for it 0.15 mm wider and 0.4 mm deeper.
    const patch = (by: number, deep: number): Manifold => engine.CrossSection.square([16 - 2 * deep + 2 * by, 10 - 2 * deep + 2 * by], true).extrude(deep, 0, 0, [(16 + 2 * by) / (16 - 2 * deep + 2 * by), (10 + 2 * by) / (10 - 2 * deep + 2 * by)]).translate([0, 0, -deep]);
    const body = block([-20, -20, -20], [20, 20, 0]).subtract(patch(0.15, 1.6));
    expect(find([meshOf(body), { mesh: meshOf(patch(0, 1.2)), ways: [[0, 0, 1]] }])).toEqual([]);
  });
  it('has nothing to say of a flat cut that leaves the surface at a small angle', () => {
    // A ball cut close to its top: the edge of the cap is at 25 degrees.
    const ball = engine.Manifold.sphere(20, 128), above = block([-30, -30, 18.1], [30, 30, 30]);
    expect(find([meshOf(ball.subtract(above)), { mesh: meshOf(ball.intersect(above)), ways: [[0, 0, 1]] }])).toEqual([]);
  });
});

describe('check before printing: how it runs', () => {
  it('gives up its turn often, says what it is doing in order, and changes nothing', () => {
    const list = [sphere(20, 160), box(10, 10, 10, 30, 0, 0), box(10, 10, 10, 30, 0, 10)], before = list.map((m) => [m.positions.slice(), m.indices.slice()]);
    const g = checkParts(list.map((mesh) => ({ mesh, ways: [] })), [], sizes), said: string[] = [];
    let turns = 0;
    for (let r = g.next(); !r.done; r = g.next()) { turns++; if (said.at(-1) !== r.value.what) said.push(r.value.what); }
    expect(said).toEqual(['thin', 'ragged', 'overlap', 'stuck']);
    expect(turns).toBeGreaterThan(20);
    list.forEach((m, i) => { expect(m.positions).toEqual(before[i]![0]); expect(m.indices).toEqual(before[i]![1]); });
  });
  it('puts first what keeps the parts apart, then what runs into each other, then thin walls', () => {
    const shell = join(sphere(20, 48), invert(sphere(8.2, 32))), found = find([shell, sphere(8, 32), box(10, 10, 0.3, 40), box(20, 20, 10, 60), box(6, 6, 10, 67, 7, 9)]);
    expect([...new Set(found.map((f) => f.kind))]).toEqual(['stuck', 'overlap', 'thin']);
  });
  it('is content with a single part, and with none', () => {
    expect(find([sphere(10, 32)])).toEqual([]);
    expect(find([])).toEqual([]);
  });
});
