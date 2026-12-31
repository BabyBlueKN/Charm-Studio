import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, cutFlatBack, howHeld, sizedBy, type PartSize, loadEngine, MeshError, pegParts, triangleArea, volume, wayOf, type Engine, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { movedIn, planeOf } from '../src/flatBack';
import { withoutVoids } from '../src/object';

const D = splitterDefaults, sizes = { ...D.flatBack, gapMm: D.pegs.gapMm };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
type Part = TriMesh & { source: Int32Array };
const partOf = (m: Manifold): Part => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** What of a model is skin of a thing on it: every triangle with its middle where `is` says. */
const on = (m: Part, is: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(is([0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]!, 0) / 3) as Vec3)));
const far = (c: Vec3): number => Math.hypot(...c);
const down = (way: Vec3): Vec3 => way.map((v) => -v) as Vec3;
/** Lifted along its way by so much, how much of the part lies in the rest, mm3. */
const meets = (part: TriMesh, rest: TriMesh, way: Vec3, by: number): number => solidOf(part).translate(way.map((v) => v * by) as Vec3).intersect(solidOf(rest)).volume();

const HEAD = 20;
/** A head with a flower on it, 9 mm wide, that stands a little off it: five round petals and a middle. It touches the head only in the middle. `step`: each petal is so much higher than the one before, mm. */
function flowerModel(step = 0): { model: Part; chosen: Uint8Array } {
  const petal = engine.Manifold.sphere(1.7, 24), petals = Array.from({ length: 5 }, (_, i) => { const a = (2 * Math.PI * i) / 5; return petal.translate([2.8 * Math.cos(a), 2.8 * Math.sin(a), HEAD + 1.4 + step * i]); });
  const model = partOf(engine.Manifold.union([engine.Manifold.sphere(HEAD, 96), ...petals, engine.Manifold.sphere(1.9, 24).translate([0, 0, HEAD + 1.4])]));
  return { model, chosen: on(model, (c) => far(c) > HEAD + 0.02) };
}
/** Everything a small part with a flat back has to be. `behind`: so much of its skin, a share, may stay on the pad behind it. */
function sound(model: Part, chosen: Uint8Array, how: Parameters<typeof cutFlatBack>[3] = sizes, behind = 0.05): ReturnType<typeof cutFlatBack> & { up: ReturnType<typeof wayOf> } {
  const cut = cutFlatBack(engine, model, chosen, how, D.heldBy), [part, rest] = cut.parts;
  expect(cut.parts).toHaveLength(2);
  expect(part!.chosen).toBe(true);
  expect(cut.gates.passed).toBe(true);
  for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
  // It lies in the rest nowhere, neither in its place nor on its way out.
  for (const by of [0, 0.3, 1, 3]) expect(meets(part!.mesh, rest!.mesh, cut.way, by)).toBeLessThan(0.02);
  // All of the skin that was chosen is on it, and none of it on the rest.
  const skin = (m: TriMesh & { source?: Int32Array }): number => m.source!.reduce((s, from, t) => s + (from >= 0 && chosen[from] ? triangleArea(m.positions, m.indices, t) : 0), 0);
  let all = 0;
  chosen.forEach((v, t) => { if (v) all += triangleArea(model.positions, model.indices, t); });
  expect(skin(rest!.mesh)).toBeLessThan(behind * all);
  // Its back is one plane: what lies on the plate is as large as said.
  const up = wayOf(part!.mesh, down(cut.way), D.wayUp);
  expect(up.contactMm2).toBeGreaterThan(0.85 * cut.backMm2);
  return { ...cut, up };
}

describe('the flat back of a small part', () => {
  it('lays a flower on a curved head flat: a back under its petals too, in a shallow seat, and nothing to support', () => {
    const { model, chosen } = flowerModel(), cut = sound(model, chosen);
    expect(cut.way[2]).toBeGreaterThan(0.999);
    // It touches the head in a spot of some 10 mm2; it lies on the plate with most of what it covers.
    expect(cut.backMm2).toBeGreaterThan(0.4 * cut.footMm2);
    expect(cut.up.supportMm3).toBeLessThan(D.flatEnough.littleMm3);
    expect(cut.seatMm).toBeGreaterThan(0);
    expect(cut.sits).toBeGreaterThan(D.flatEnough.sits);
    // Seen from in front nothing of the hole shows: the head keeps its skin all round the flower.
    const rest = cut.parts[1]!.mesh, covers = solidOf(model).trimByPlane([0, 0, 1], HEAD + 0.05).project(), hole = solidOf(model).subtract(solidOf(rest)).trimByPlane([0, 0, 1], 0).project();
    expect(hole.subtract(covers).area()).toBeLessThan(0.1);
  });

  it('lets the wall under the petals go in at 45 degrees as it goes down, and no flatter, so that it lies in their shadow', () => {
    const { model, chosen } = flowerModel(), cut = cutFlatBack(engine, model, chosen, sizes, D.heldBy), plain = cutFlatBack(engine, model, chosen, { ...sizes, slopes: [0] }, D.heldBy);
    expect([cut.slope, plain.slope]).toEqual([1, 0]);
    const part = solidOf(cut.parts[0]!.mesh), low = part.boundingBox().min[2], at = (h: number): ReturnType<typeof part.slice> => part.slice(low + h);
    // Narrow at the plate, and wider by no more than it goes up.
    expect(at(0.9).area()).toBeLessThan(0.8 * solidOf(plain.parts[0]!.mesh).slice(low + 0.9).area());
    for (let h = 0.4; h < 2; h += 0.2) expect(at(h + 0.2).subtract(at(h).offset(0.24, 'Round')).area()).toBeLessThan(0.6);
  });

  it('raised, it lies at half height with next to no filling behind the petals, on a pad of the rest that nobody sees; without room to raise it, it is as before', () => {
    const { model, chosen } = flowerModel(0.3), seat = sound(model, chosen), cut = sound(model, chosen, { ...sizes, raise: D.flatRaise }), whole = solidOf(model);
    const added = (c: typeof cut): number => solidOf(c.parts[0]!.mesh).subtract(whole).volume();
    expect(cut.seatMm).toBe(0);
    expect(cut.backMm2).toBeGreaterThan(seat.backMm2);
    expect(cut.up.supportMm3).toBeLessThan(D.flatEnough.littleMm3);
    expect(added(cut)).toBeLessThan(0.3 * added(seat));
    // The pad stands out of the head, a good way inside the outline of the flower.
    const above = (m: TriMesh): Manifold => solidOf(m).trimByPlane([0, 0, 1], HEAD + 0.05), pad = above(cut.parts[1]!.mesh), covers = above(model).project();
    expect(pad.volume()).toBeGreaterThan(0.1);
    expect(pad.project().subtract(covers.offset(-D.flatRaise.inMm / 2, 'Round')).area()).toBeLessThan(0.2);
    // Where it cannot be raised so far, the seats are tried.
    expect(cutFlatBack(engine, model, chosen, { ...sizes, leastMm2: 0.9 * seat.backMm2, raise: { to: 0.01, inMm: 0.6 } }, D.heldBy).backMm2).toBeGreaterThan(0);
  }, 60_000);

  it('raised with even walls, the wall goes straight down under the petals, nothing stands out in front of them, and the pad is one smooth patch', () => {
    const { model, chosen } = flowerModel(0.3), torn = sound(model, chosen, { ...sizes, raise: D.flatRaise }), cut = sound(model, chosen, { ...sizes, raise: D.flatEven }, 0.07), whole = solidOf(model), part = solidOf(cut.parts[0]!.mesh), low = part.boundingBox().min[2];
    expect(cut.backMm2).toBeGreaterThan(0.8 * torn.backMm2);
    expect(cut.up.supportMm3).toBeLessThan(D.flatEnough.littleMm3);
    // Straight down for as long as is asked, over the slanted edge; only where a petal swells out over it there is more. Above that it goes in at 45 degrees as it goes down.
    const { clean } = D.flatEven, high = solidOf(cutFlatBack(engine, model, chosen, { ...sizes, raise: { ...D.flatEven, clean: { ...clean, wallMm: 0.55 } } }, D.heldBy).parts[0]!.mesh), foot = high.boundingBox().min[2];
    expect(high.slice(foot + 0.3).subtract(high.slice(foot + 0.5)).area()).toBeLessThan(0.1);
    for (let h = 0.3; h < 1.5; h += 0.2) expect(part.slice(low + h + 0.2).subtract(part.slice(low + h).offset(0.28, 'Round')).subtract(whole.slice(low + h + 0.2)).area()).toBeLessThan(0.1);
    // Seen from in front there is nothing beside the petals.
    expect(part.project().subtract(whole.trimByPlane([0, 0, 1], HEAD + 0.05).project()).area()).toBeLessThan(0.1);
    // Its skin that stays on the head lies behind it, well inside its edge.
    const inner = whole.trimByPlane([0, 0, 1], HEAD + 0.05).project().offset(-D.flatEven.inMm / 2, 'Round'), left = ({ positions: p, indices: x, source }: Part): ReturnType<typeof part.slice> => engine.CrossSection.union(Array.from(source, (from, t) => (from >= 0 && chosen[from] ? t : -1)).filter((t) => t >= 0).map((t) => {
      const [a, b, c] = [0, 1, 2].map((k) => [p[3 * x[3 * t + k]!]!, p[3 * x[3 * t + k]! + 1]!]) as [[number, number], [number, number], [number, number]], turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      return new engine.CrossSection([turn > 0 ? [a, b, c] : [a, c, b]]);
    }));
    // Two clefts between the petals reach 0.15 mm2 further in, with torn walls as well.
    expect(left(cut.parts[1]!.mesh as Part).subtract(inner).area()).toBeLessThan(left(torn.parts[1]!.mesh as Part).subtract(inner).area() + 0.05);
    // What stands on the head behind it: patches large enough to print, none of them near the edge.
    const pads = solidOf(cut.parts[1]!.mesh).trimByPlane([0, 0, 1], HEAD + 0.05).project().decompose().filter((c) => c.area() > 0.05);
    expect(pads.length).toBeGreaterThan(0);
    for (const c of pads) expect(c.area()).toBeGreaterThan(clean.padLeastMm2 / 2);
  }, 60_000);

  it('is one solid: hollows closed off by filling and splinters left beside it go, and what is large enough to print stays', () => {
    const cube = (mm: number, at: number): Part => partOf(engine.Manifold.cube([mm, mm, mm], true).translate([at, 0, 0]));
    const of = (...list: Part[]): Part => { let n = 0; const all = { positions: [] as number[], indices: [] as number[] }; for (const m of list) { all.indices.push(...Array.from(m.indices, (v) => v + n)); all.positions.push(...m.positions); n += m.positions.length / 3; } return { positions: Float32Array.from(all.positions), indices: Uint32Array.from(all.indices), source: Int32Array.from({ length: all.indices.length / 3 }, (_, t) => t) }; };
    const main = cube(4, 0), hollow = cube(1, 0), splinter = cube(0.1, 3), piece = cube(0.5, 5);
    hollow.indices.reverse();
    expect(checkMesh(engine, of(main, hollow, splinter))).not.toMatchObject({ shells: 1 });
    const one = withoutVoids(of(main, hollow, splinter));
    expect(checkMesh(engine, one)).toMatchObject({ ready: true, shells: 1 });
    expect(volume(one)).toBeCloseTo(64, 4);
    expect(volume(withoutVoids(of(main, splinter, piece)))).toBeCloseTo(64.125, 4);
    // Alone the smallest of all stays as well.
    expect(volume(withoutVoids(splinter))).toBeCloseTo(0.001, 6);
  });
  it('finds the plane that a part lies in, and tells what is flat from what is not', () => {
    const lean = (12 * Math.PI) / 180, at = (m: Manifold): ReturnType<typeof planeOf> => planeOf(partOf(m.rotate([0, 12, 0]).translate([3, 4, 5])), [0, 0, 1]), disc = at(engine.Manifold.cylinder(1.2, 5, 5, 48));
    expect(disc.way[0]).toBeCloseTo(Math.sin(lean), 3);
    expect(disc.way[2]).toBeCloseTo(Math.cos(lean), 3);
    expect(disc.thin).toBeLessThan(D.flatBack.ownPlane.thin);
    expect(at(engine.Manifold.sphere(3, 32)).thin).toBeGreaterThan(D.flatBack.ownPlane.thin);
  });

  it('goes on one way only: turned by half a petal it does not go into its seat', () => {
    const { model, chosen } = flowerModel(), { parts: [part, rest] } = cutFlatBack(engine, model, chosen, sizes, D.heldBy);
    const meet = (deg: number, out = 0): number => solidOf(part!.mesh).rotate([0, 0, deg]).translate([0, 0, out]).intersect(solidOf(rest!.mesh)).volume();
    // Turned so it stands off by more than half the seat: that far out it still meets the rest.
    expect(meet(36, 0.4)).toBeGreaterThan(0.5);
    // By a fifth of a turn this one, with five petals nearly alike, fits again but for the corners of their triangles.
    expect(meet(72)).toBeLessThan(0.1 * meet(36));
  });

  it('lays a button on a skirt flat, square to the slope it sits on', () => {
    const skirt = engine.Manifold.cylinder(30, 25, 12, 96), at: Vec3 = [(25 + 12) / 2, 0, 15], slope = Math.atan2(13, 30), out: Vec3 = [Math.cos(slope), 0, Math.sin(slope)];
    const button = engine.Manifold.cylinder(3, 2.5, 2.5, 32, true).rotate([0, 90 - (slope * 180) / Math.PI, 0]).translate(at), model = partOf(skirt.add(button));
    const cut = sound(model, on(model, (c) => { const r = 25 - (13 / 30) * c[2]; return c[2] > 1 && c[2] < 29 && Math.hypot(c[0], c[1]) > r + 0.03; }));
    expect(cut.way[0] * out[0] + cut.way[2] * out[2]).toBeGreaterThan(0.99);
    expect(cut.backMm2).toBeGreaterThan(0.6 * Math.PI * 2.5 ** 2);
    expect(cut.up.supportMm3).toBeLessThan(D.flatEnough.littleMm3);
  });

  it('lays a thin leaf flat that touches what is under it only in the middle, and glues it on where no seat has room', () => {
    const leaf = engine.Manifold.sphere(1, 48).scale([6, 2.2, 0.6]).translate([0, 0, HEAD + 0.3]), model = partOf(engine.Manifold.sphere(HEAD, 96).add(leaf)), chosen = on(model, (c) => far(c) > HEAD + 0.02 && c[2] > HEAD - 1.5 && Math.abs(c[0]) < 6.1);
    const cut = sound(model, chosen);
    expect(cut.backMm2).toBeGreaterThan(0.5 * cut.footMm2);
    expect(cut.up.supportMm3).toBeLessThan(D.flatEnough.littleMm3);
    // On a wall of 1 mm there is no room for a seat: the back is flat on the flat wall.
    const wall = partOf(engine.Manifold.cube([60, 60, 1], true).add(engine.Manifold.cylinder(1.5, 3, 3, 48).translate([0, 0, 0.4]))), glued = sound(wall, on(wall, (c) => c[2] > 0.51));
    expect(glued.seatMm).toBe(0);
    // No hole: only what the seam itself took, which the tilt of the plane by a degree or two makes a tenth of a millimetre at the most.
    expect(volume(glued.parts[1]!.mesh)).toBeGreaterThan(3600 - 0.15 * Math.PI * 9);
  });

  it('fills under something small over an open gap, and puts no block there under a glove, which is wider than small', () => {
    // A bar over a groove 1.2 mm deep that is open at both ends.
    const over = (wide: number): { model: Part; chosen: Uint8Array; whole: Manifold } => {
      const whole = engine.Manifold.cube([60, 40, 40], true).translate([0, 0, -20]).subtract(engine.Manifold.cube([0.6 * wide, 50, 2.4], true)).add(engine.Manifold.cube([wide, 5, 3], true).translate([0, 0, 1.49]));
      const model = partOf(whole.refineToLength(1));
      return { model, whole, chosen: on(model, ([x, y, z]) => z > 0.001 || (z > -0.02 && Math.abs(x) < 0.3 * wide && Math.abs(y) < 2.6)) };
    };
    const { model, chosen, whole } = over(12), glove = over(20);
    expect(solidOf(cutFlatBack(engine, model, chosen, sizes, D.heldBy).parts[0]!.mesh).subtract(whole).volume()).toBeGreaterThan(10);
    expect(() => cutFlatBack(engine, glove.model, glove.chosen, sizes, D.heldBy)).toThrow('no small part');
  });

  it.each([16, 18, 20])('gives a band %d mm wide between hair and a bun no flat back on either side, where its cut faces would lie open all round', (wide) => {
    const r = wide / 2, whole = engine.Manifold.cube([80, 80, 40], true).translate([0, 0, -19.99]).add(engine.Manifold.cylinder(3, r - 0.4, r, 96)).add(engine.Manifold.sphere(r + 0.5, 96).scale([1, 1, 0.5]).translate([0, 0, 0.25 * wide + 1]));
    const model = partOf(whole.refineToLength(1.5)), above = (m: Part, h: number): Uint8Array => on(m, ([x, y, z]) => z > h && Math.hypot(x, y) < r + 0.7);
    expect(() => cutFlatBack(engine, model, above(model, 3.001), sizes, D.heldBy)).toThrow('no small part');
    // The band itself, once the bun is off.
    const left = partOf(whole.trimByPlane([0, 0, -1], -3).refineToLength(1.5));
    expect(() => cutFlatBack(engine, left, above(left, 0.02), sizes, D.heldBy)).toThrow('no small part');
  });

  it('takes no arm, no ring and nothing large for a small part', () => {
    const body = engine.Manifold.cube([30, 30, 40], true), arm = partOf(body.add(engine.Manifold.cylinder(18, 4, 4, 48).rotate([0, 90, 0]).translate([14, 0, 0])));
    const refused = (m: Part, is: (c: Vec3) => boolean): string => { try { cutFlatBack(engine, m, on(m, is), sizes, D.heldBy); } catch (e) { if (e instanceof MeshError) return e.code; } return 'cut'; };
    expect(refused(arm, (c) => c[0] > 15.01)).toBe('bad-pick');
    const band = partOf(engine.Manifold.cylinder(40, 4, 4, 64).add(engine.Manifold.cylinder(3, 5, 5, 64).translate([0, 0, 20])));
    expect(refused(band, (c) => c[2] > 19.99 && c[2] < 23.01 && Math.hypot(c[0], c[1]) > 4.02)).not.toBe('cut');
  });

  it('draws an outline further in and out with its points in order, and says so where nothing is left', () => {
    const square: [number, number][] = [[0, 0], [2, 0], [4, 0], [4, 2], [4, 4], [2, 4], [0, 4], [0, 2]], size = (r: [number, number][]): number => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
    const inner = movedIn(engine, square, 0.5)!;
    expect(inner).toHaveLength(8);
    expect(size(inner)).toBeCloseTo(9, 1);
    expect(size(movedIn(engine, square, -0.5)!)).toBeGreaterThan(20);
    expect(movedIn(engine, square, 2.1)).toBeNull();
  });
});

describe('flat or a connector, by the real size', () => {
  /** As measured on a real figure of 100 mm, on made-up numbers near it. */
  const flower: PartSize = { footMm2: 65, acrossMm: 10, highMm: 4, mm3: 175, share: 0.004 }, button: PartSize = { footMm2: 12, acrossMm: 4, highMm: 1.5, mm3: 14, share: 0.0003 }, leaf: PartSize = { footMm2: 30, acrossMm: 12, highMm: 1.2, mm3: 25, share: 0.001 };
  const arm: PartSize = { footMm2: 30, acrossMm: 7, highMm: 16.5, mm3: 400, share: 0.01 }, sleeve: PartSize = { footMm2: 95, acrossMm: 13, highMm: 9.5, mm3: 600, share: 0.015 }, head: PartSize = { footMm2: 466, acrossMm: 27, highMm: 24, mm3: 8000, share: 0.2 };
  const at = (p: PartSize, tallMm: number): ReturnType<typeof howHeld> => howHeld(sizedBy(p, tallMm / 100), D.heldBy);

  it('glues a flower on at 9, 10 and 15 cm and gives it a connector at 30 and 150 cm; a button that is still tiny at 30 cm stays glued', () => {
    expect([90, 100, 150, 300, 1500].map((t) => at(flower, t).flat)).toEqual([true, true, true, false, false]);
    expect([90, 100, 150, 300, 1500].map((t) => at(button, t).flat)).toEqual([true, true, true, true, false]);
    expect([at(flower, 100).why, at(flower, 160).why, at(flower, 260).why, at(flower, 1500).why]).toEqual(['small', 'light', 'heavy', 'large']);
  });
  it('keeps the connector of an arm, a sleeve and a head at every size', () => {
    for (const p of [arm, sleeve, head]) for (const t of [60, 90, 150, 300, 1500]) expect(at(p, t).flat).toBe(false);
  });
  it('changes once at most, however slowly the size goes up, for parts of any shape', () => {
    for (const across of [3, 8, 14, 20]) for (const slim of [0.2, 0.5, 0.9]) for (const high of [0.05, 0.3, 0.5, 0.54, 0.7, 1.5]) for (const face of [0.2, 0.5, undefined]) {
      const foot = slim * across ** 2, p: PartSize = { footMm2: foot, acrossMm: across, highMm: high * across, mm3: 0.5 * foot * high * across, share: 0.01, ...(face && { faceMm2: face * foot }) };
      let was = true, changes = 0;
      for (let k = 0.05; k < 60; k *= 1.02) { const { flat } = howHeld(sizedBy(p, k), D.heldBy); if (flat && !was) throw new Error(`back to flat at ${k}`); if (flat !== was) changes++; was = flat; }
      expect(changes).toBe(1);
    }
    expect(D.heldBy.lowShare).toBeLessThanOrEqual(D.heldBy.mostHighMm / D.heldBy.smallMm);
    for (const p of [flower, button, leaf]) expect(at(p, 100).flat).toBe(true);
  });
  it('cuts the same flower flat at one size and refuses to at three times that size', () => {
    const { model, chosen } = flowerModel(), large = { ...model, positions: model.positions.map((v) => 3 * v) };
    expect(cutFlatBack(engine, model, chosen, sizes, D.heldBy).seatMm).toBeGreaterThan(0);
    expect(() => cutFlatBack(engine, large, chosen, sizes, D.heldBy)).toThrow('This is no small part.');
  });
});

describe('the connector of a joint, by how both parts print', () => {
  const cutOff = (m: Manifold, z: number): Local[] => cutAtPlane(engine, partOf(m), { normal: [0, 0, 1], point: [0, 0, z] }).parts.map((p) => p.mesh as Local);
  /** Each part stands as it did, but the upper ones lie on their cut face. */
  const stand = (): Vec3 => [0, 0, -1];

  it('gives a button that a straight cut took off no peg by itself: it is glued on flat; one that is chosen is made', () => {
    const parts = cutOff(engine.Manifold.cube([40, 40, 20], true).add(engine.Manifold.cylinder(7, 5, 5, 48).translate([0, 0, 9])), 10.2), small = volume(parts[0]!) < volume(parts[1]!) ? 0 : 1;
    const joint = pegParts(engine, parts, D.pegs, [], { down: stand }).joints[0]!;
    expect(joint).toMatchObject({ why: 'small', prints: 'flat', pegs: [] });
    // A peg for all joints is what they get anyway, also where flat faces need it said (`PegOptions.loose`): a small part stays flat.
    expect(pegParts(engine, parts, D.pegs, [], { down: stand, kind: 'peg' }).joints[0]).toMatchObject({ why: 'small', pegs: [] });
    expect(joint.posts ?? joint.pins ?? joint.taper).toBeUndefined();
    const chosen = pegParts(engine, parts, D.pegs, [], { layout: 12, down: stand, joints: () => ({ mode: 'on' }) }).joints[0]!;
    expect(chosen).toMatchObject({ prints: 'up', size: { flat: true } });
    expect(chosen.posts?.[0]?.on).toBe(1 - small);
    // From layout 13 it is a loose one, printed by itself; both parts lie flat.
    const loose = pegParts(engine, parts, D.pegs, [], { down: stand, joints: () => ({ mode: 'on' }) }).joints[0]!;
    expect(loose).toMatchObject({ prints: 'loose', size: { flat: true } });
    expect(loose.pegs[0]!.filament).toBeUndefined();
    // Put on the small part by hand, it lifts it off the plate, and the list can say so.
    const lifted = pegParts(engine, parts, D.pegs, [], { down: stand, joints: () => ({ mode: 'pin', on: small }) }).joints[0]!;
    expect(lifted.pins?.length).toBeGreaterThan(0);
    expect(lifted.prints).toBe('lifts');
    // Pins for all joints are a choice too.
    expect(pegParts(engine, parts, D.pegs, [], { down: stand, kind: 'pin' }).joints[0]!.pins?.length).toBeGreaterThan(0);
  });

  it('gives the same button a connector on a model ten times as large, with a peg that grew with it', () => {
    const at = (k: number): ReturnType<typeof pegParts>['joints'][number] => pegParts(engine, cutOff(engine.Manifold.cube([40, 40, 20], true).add(engine.Manifold.cylinder(4, 4.5, 4.5, 48).translate([0, 0, 9])).scale(k), 10.2 * k), D.pegs, [], { down: stand }).joints[0]!;
    expect(at(1)).toMatchObject({ why: 'small', size: { flat: true, why: 'small' } });
    const wide = (j: ReturnType<typeof at>): number => Math.max(0, ...[...(j.posts ?? []), ...(j.pins ?? []), ...j.pegs].map((p) => p.widthMm));
    const [ten, thirty] = [at(10), at(30)];
    expect(ten.size).toMatchObject({ flat: false, why: 'large' });
    // The largest of the few sizes up to 100 mm wide, and in proportion past that (peg layout 13).
    expect(wide(ten)).toBe(D.pegs.loose.sizes[0]![0]);
    expect([ten.posts, ten.pegs.length]).toEqual([undefined, 1]);
    expect(wide(thirty)).toBeGreaterThan(1.5 * wide(ten));
  });

  it('leaves the peg of a limb and of a head, and a model kept with layout 8 as they were', () => {
    const neck = engine.Manifold.cylinder(30, 5, 5, 48), head = engine.Manifold.union([engine.Manifold.cube([40, 30, 30], true), neck, engine.Manifold.sphere(12, 64).translate([0, 0, 36])]), arm = engine.Manifold.cube([40, 40, 40], true).add(engine.Manifold.cylinder(18, 4, 4, 48).translate([0, 0, 19]));
    for (const parts of [cutOff(head, 22), cutOff(arm, 20.5)]) {
      const { joints: [now], parts: made } = pegParts(engine, parts, D.pegs, [], { down: stand, layout: 12 }), loose = pegParts(engine, parts, D.pegs, [], { down: stand }).joints[0]!, before = pegParts(engine, parts, D.pegs, [], { down: stand, layout: 8 });
      expect(now!.why).toBeNull();
      expect(now!.posts).toHaveLength(1);
      expect(now!.posts).toEqual(before.joints[0]!.posts);
      expect(now!.prints).toBeDefined();
      expect(before.joints[0]!.prints).toBeUndefined();
      // From layout 13 both parts have holes instead.
      expect(loose).toMatchObject({ why: null, prints: 'loose' });
      expect(loose.posts).toBeUndefined();
      expect(loose.pegs.length).toBeGreaterThan(0);
      expect(made.map((m) => volume(m))).toEqual(before.parts.map((m) => volume(m)));
    }
    const button = cutOff(engine.Manifold.cube([40, 40, 20], true).add(engine.Manifold.cylinder(7, 5, 5, 48).translate([0, 0, 9])), 10.2), kept = pegParts(engine, button, D.pegs, [], { down: stand, layout: 8 }).joints[0]!;
    expect(kept.why).toBeNull();
    expect(kept.posts).toHaveLength(1);
  });
});
