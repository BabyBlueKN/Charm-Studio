import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutLoopPlug, hitOn, loadEngine, loopPlan, plugPreview, volume, type Engine, type LoopPlan, type LoopPlugCut, type LoopPlugFailed, type LoopPlugWhy, type PlugShape, type TriMesh, type Vec3 } from '../src';
import { TriTree } from '../src/tree';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const D = splitterDefaults.loopPlug, SIZES = { ...D, overhangDeg: splitterDefaults.wayUp.overhangDeg }, PLUG: PlugShape = { heightMm: D.heightMm, taperDeg: D.taperDeg, coverShare: D.coverShare, gapMm: D.gapMm };

const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };
const solid = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(m.positions), triVerts: m.indices }));
/** A loop on the skin round `centre`, in the plane across z, at height `up(angle)` over it: where a look outward from the middle meets the skin. */
function around(m: TriMesh, centre: Vec3, up: (angle: number) => number = () => 0, count = 60): Vec3[] {
  const tree = new TriTree(m.positions, m.indices);
  return Array.from({ length: count }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / count; return hitOn(tree, [centre[0], centre[1], centre[2] + up(a)], [Math.cos(a), Math.sin(a), 0])!; });
}
/** A body with a head on a neck: the two balls meet at height 17.64, in a circle of radius 9.4. */
const snowman = (): TriMesh => meshOf(engine.Manifold.union(engine.Manifold.sphere(20, 96), engine.Manifold.sphere(14, 96).translate([0, 0, 28])));
const NECK = 988 / 56;
const post = (r: number, long = 60): TriMesh => meshOf(engine.Manifold.cylinder(long, r, r, 96, true).refineToLength(2));

const planOf = (m: TriMesh, loop: readonly Vec3[], more?: { toward?: Vec3 }): LoopPlan => { const plan = loopPlan(m, loop, SIZES, more); if (!plan.ok) throw new Error(`${plan.why.code}: ${plan.why.message}`); return plan; };
const cutOf = (plan: LoopPlan, plug: PlugShape | null, on?: 'part' | 'body'): LoopPlugCut => { const cut = cutLoopPlug(engine, plan, plug, on); if (!cut.ok) throw new Error(`${cut.why.code}: ${cut.why.message}`); return cut; };
const whyOf = (r: { ok: true } | LoopPlugFailed): LoopPlugWhy => { if (r.ok) throw new Error('It should have been refused.'); return r.why; };

/** What has to hold for every cut, worked out again from what it handed back. */
function sound(model: TriMesh, cut: LoopPlugCut, gapMm = PLUG.gapMm): void {
  const [part, body] = cut.parts;
  expect(cut.gates.passed).toBe(true);
  for (const q of cut.parts) { expect(checkMesh(engine, q.mesh).ready).toBe(true); expect(q.volumeMm3).toBeCloseTo(volume(q.mesh), 6); }
  expect(part.volumeMm3 + body.volumeMm3 + cut.roomMm3).toBeCloseTo(volume(model), 0);
  if (cut.on) expect(cut.roomMm3).toBeGreaterThan(0);
  else expect(Math.abs(cut.roomMm3)).toBeLessThan(1e-3);
  // The part can be pulled off along its way, from where it sits to well clear of its plug.
  const a = solid(part.mesh), b = solid(body.mesh);
  for (const by of [0, 0.05, 0.5, 2, 5]) expect(a.translate(cut.way.map((q) => q * by) as Vec3).intersect(b).volume(), `moved ${by} mm`).toBeLessThan(0.02);
  // Plug and hole keep the gap, to within what the flat triangles of a wall over a face that is not level take off it, but at the foot, where the two faces touch.
  const { plug, hole } = cut.preview;
  if (!cut.on) { expect(plug).toBeNull(); expect(hole).toBeNull(); return; }
  const other = cut.on === 'part' ? body : part, tree = new TriTree(other.mesh.positions, other.mesh.indices), p = plug!.positions, n = p.length / 6;
  for (let i = 0; i < n; i++) for (const f of [0.1, 0.5, 1]) {
    const q = [0, 1, 2].map((k) => p[3 * i + k]! + f * (p[3 * (n + i) + k]! - p[3 * i + k]!)) as Vec3;
    expect(tree.nearest(q[0], q[1], q[2])).toBeGreaterThan(gapMm - 0.025);
  }
}
/** The face and the plug of the preview lie on the parts, corner for corner. */
function asShown(cut: LoopPlugCut): void {
  const [part, body] = cut.parts.map((q) => new TriTree(q.mesh.positions, q.mesh.indices)) as [TriTree, TriTree], { face, plug, hole } = cut.preview;
  const most = (tree: TriTree, m: TriMesh): number => { let far = 0; for (let i = 0; i < m.positions.length; i += 3) far = Math.max(far, tree.nearest(m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!)); return far; };
  // The hole takes a ring of its own width out of the face of the part it is in.
  expect(most(cut.on === 'body' ? body : part, face)).toBeLessThan(1e-3);
  if (!plug || !hole) { expect(most(body, face)).toBeLessThan(1e-3); return; }
  expect(most(cut.on === 'part' ? part : body, plug)).toBeLessThan(1e-3);
  expect(most(cut.on === 'part' ? body : part, hole)).toBeLessThan(2e-3);
}

describe('a part cut off along a loop, with a plug that has the outline of the cut', () => {
  it('takes a head off at the neck, with the plug on either side and without one', () => {
    const model = snowman(), plan = planOf(model, around(model, [0, 0, NECK]));
    expect(plan.flat).toBe(true);
    expect(plan.joined).toBe(false);
    // The smaller of the two comes off, upward.
    expect(plan.way[2]).toBeGreaterThan(0.999);
    for (const [plug, on] of [[null, undefined], [PLUG, 'part'], [PLUG, 'body']] as const) {
      const cut = cutOf(plan, plug, on);
      expect(cut.on).toBe(on ?? null);
      expect(cut.seamOffMm).toBeLessThan(0.3);
      sound(model, cut);
      asShown(cut);
      // Whichever has the plug is larger by it.
      if (on) expect(cut.preview.plugMm).toBeCloseTo(D.heightMm, 1);
    }
  });

  it('does not let a round neck turn', () => {
    const model = snowman(), cut = cutOf(planOf(model, around(model, [0, 0, NECK])), PLUG, 'body');
    for (const deg of [10, 45, 180]) expect(solid(cut.parts[0].mesh).rotate([0, 0, deg]).intersect(solid(cut.parts[1].mesh)).volume()).toBeGreaterThan(1);
  });

  it('puts the plug where the two need least support, and tells both', () => {
    const model = snowman(), { preview } = cutOf(planOf(model, around(model, [0, 0, NECK])), PLUG), { part, body, best } = preview.sides;
    expect(Number.isFinite(part.costMm3) && Number.isFinite(body.costMm3)).toBe(true);
    expect(best).toBe(body.costMm3 <= part.costMm3 ? 'body' : 'part');
    expect(preview.on).toBe(best);
    // With the plug on the body the head stands flat on its face.
    expect(body.part!.down[2]).toBeCloseTo(-1, 3);
  });

  it('follows a loop that leans', () => {
    const model = post(12), lean = Math.tan((25 * Math.PI) / 180), plan = planOf(model, around(model, [0, 0, 8], (a) => 12 * lean * Math.cos(a)));
    expect(plan.flat).toBe(true);
    expect((Math.acos(Math.abs(plan.plane.normal[2])) * 180) / Math.PI).toBeCloseTo(25, 0);
    for (const on of ['part', 'body'] as const) { const cut = cutOf(plan, PLUG, on); sound(model, cut); asShown(cut); }
  });

  it('follows a loop that goes up and down like a collar', () => {
    const model = post(12), plan = planOf(model, around(model, [0, 0, 6], (a) => 3 * Math.cos(2 * a), 90));
    expect(plan.flat).toBe(false);
    expect(plan.unevenMm).toBeGreaterThan(2.5);
    // The most even face between those heights is known for a circle: it leans to no side, and the middle is level with the mean of the loop.
    const shown = plugPreview(plan, null);
    if (!shown.ok) throw new Error(shown.why.message);
    // The support is told from the angle of the slicer when that is given; which side has the plug is chosen as before.
    const [as, told] = [plugPreview(plan, PLUG), plugPreview(plan, PLUG, undefined, 80)];
    if (!as.ok || !told.ok) throw new Error('no plug');
    expect([told.on, told.sides.best, told.sides.part.costMm3]).toEqual([as.on, as.sides.best, as.sides.part.costMm3]);
    expect(told.sides.part.part!.supportMm3).toBeLessThanOrEqual(as.sides.part.part!.supportMm3);
    const p = shown.face.positions;
    let off = 0;
    for (let i = 0; i < p.length; i += 3) off = Math.max(off, Math.abs(p[i + 2]! - 6 - 3 * (Math.hypot(p[i]!, p[i + 1]!) / 12) ** 2 * Math.cos(2 * Math.atan2(p[i + 1]!, p[i]!))));
    expect(off).toBeLessThan(0.25);
    for (const [plug, on] of [[null, undefined], [PLUG, 'part'], [PLUG, 'body']] as const) {
      const cut = cutOf(plan, plug, on);
      expect(cut.seamOffMm).toBeLessThan(0.3);
      sound(model, cut);
      asShown(cut);
    }
  });

  it('takes a loop with a sharp corner in it', () => {
    // One dot 3 mm further out than those beside it, on level skin: round it the loop turns back on itself.
    const model = meshOf(engine.Manifold.cube([60, 60, 20], true).refineToLength(3)), loop = Array.from({ length: 80 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 80, r = i === 13 ? 15 : 12; return [r * Math.cos(a + (i === 13 ? 0.05 : 0)), r * Math.sin(a + (i === 13 ? 0.05 : 0)), 10]; }), plan = loopPlan(model, loop, SIZES);
    // On level skin the face is held under the skin, so a thin lid comes off.
    if (!plan.ok) throw new Error(plan.why.message);
    const lid = cutOf(plan, null);
    sound(model, lid);
    expect(lid.parts[0].volumeMm3).toBeLessThan(SIZES.insideMm * plan.areaMm2);
    const rod = post(12), spiked = around(rod, [0, 0, 6], (a) => 3 * Math.cos(2 * a) + (Math.abs(a - 2 * Math.PI * (20 / 90)) < 1e-6 ? 2.5 : 0), 90), cut = cutOf(planOf(rod, spiked), PLUG);
    sound(rod, cut);
  });

  it('takes a loop that turns back on itself where the skin is steep, as at an armpit', () => {
    // Up the side of a ball and back by a hair: seen along the way, the two stretches lie almost on each other.
    const ball = meshOf(engine.Manifold.sphere(20, 96)), tree = new TriTree(ball.positions, ball.indices), on = (a: number, z: number): Vec3 => hitOn(tree, [0, 0, z], [Math.cos(a), Math.sin(a), 0])!;
    const up = (a: number): number => 6 + 4 * Math.cos(2 * a), loop = Array.from({ length: 80 }, (_, i): Vec3[] => { const a = (2 * Math.PI * i) / 80; return i === 13 ? [on(a, up(a)), on(a - 0.016, up(a) + 0.32), on(a - 0.02, up(a) + 0.4)] : [on(a, up(a))]; }).flat();
    const plan = planOf(ball, loop, { toward: [0, 0, 1] });
    expect(plan.flat).toBe(false);
    for (const plug of [null, PLUG]) sound(ball, cutOf(plan, plug));
  });
  it('gives a long thin cut a long thin plug', () => {
    const model = meshOf(engine.Manifold.cube([44, 9, 40], true).refineToLength(3)), cut = cutOf(planOf(model, around(model, [0, 0, 5.3], undefined, 180)), PLUG);
    sound(model, cut);
    const p = cut.preview.plug!.positions, x = [...p].filter((_, i) => i % 3 === 0), y = [...p].filter((_, i) => i % 3 === 1);
    expect(Math.max(...x) - Math.min(...x)).toBeGreaterThan(5 * (Math.max(...y) - Math.min(...y)));
  });

  it('takes a bump off along the groove round it', () => {
    const M = engine.Manifold, ground = M.cube([50, 50, 24], true).translate([0, 0, -12]), groove = M.cylinder(1.5, 11, 12, 96).subtract(M.cylinder(1.5, 9, 9, 96)).translate([0, 0, -1.5]);
    const model = meshOf(M.union(ground.subtract(groove), M.sphere(9.4, 96).translate([0, 0, 1])).refineToLength(2)), cut = cutOf(planOf(model, around(model, [0, 0, -1])), PLUG);
    expect(cut.way[2]).toBeGreaterThan(0.99);
    sound(model, cut);
  });

  it('keeps to one of two walls that stand close together', () => {
    const M = engine.Manifold, base = M.cube([40, 21, 10], true), wall = M.cube([40, 10, 30], true);
    const model = meshOf(M.union([base, wall.translate([0, -5.5, 15]), wall.translate([0, 5.5, 15])]).refineToLength(3)), cut = cutOf(planOf(model, around(model, [0, -5.5, 14.3], undefined, 180)), PLUG);
    sound(model, cut);
    // What came off is the upper end of that wall, and nothing of its neighbour.
    expect(Math.max(...cut.parts[0].mesh.positions.filter((_, i) => i % 3 === 1))).toBeLessThan(-0.4);
    // Round both, the face would go through the air between them: all but the seam lies in the part, so it is refused, not cut in three.
    const corners: Vec3[] = [[-20, -10.5, 14.3], [20, -10.5, 14.3], [20, 10.5, 14.3], [-20, 10.5, 14.3]], both = corners.flatMap((q, i) => { const to = corners[(i + 1) % 4]!; return Array.from({ length: 30 }, (_, k): Vec3 => [q[0] + (k / 30) * (to[0] - q[0]), q[1] + (k / 30) * (to[1] - q[1]), q[2]]); }), plan = loopPlan(model, both, SIZES);
    const why = plan.ok ? whyOf(cutLoopPlug(engine, plan, null)) : plan.why;
    expect(why.code).toBe('leaves-part');
  });

  it('gives the same parts for the same loop', () => {
    const model = post(12), go = (): LoopPlugCut => cutOf(planOf({ ...model }, around(model, [0, 0, 6], (a) => 3 * Math.cos(2 * a), 90)), PLUG), a = go(), b = go();
    for (const k of [0, 1] as const) { expect(b.parts[k].mesh.positions).toEqual(a.parts[k].mesh.positions); expect(b.parts[k].mesh.indices).toEqual(a.parts[k].mesh.indices); }
  });

  it('has the gaps of the pegs', () => {
    expect([D.gapMm, D.endGapMm]).toEqual([splitterDefaults.pegs.gapMm, splitterDefaults.pegs.endGapMm]);
  });
});

describe('why a loop cannot be cut', () => {
  it('says so for a loop that is not one yet, or goes round next to nothing', () => {
    const model = post(12), loop = around(model, [0, 0, 6]);
    expect(whyOf(loopPlan(model, loop.slice(0, 2), SIZES)).code).toBe('few-points');
    expect(whyOf(loopPlan(model, [], SIZES)).code).toBe('few-points');
    const tiny = Array.from({ length: 12 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 12; return [12, 0.8 * Math.cos(a), 0.8 * Math.sin(a)]; });
    expect(whyOf(loopPlan(model, tiny, SIZES)).code).toBe('nothing-inside');
  });

  it('names the dots where a loop crosses itself', () => {
    const model = meshOf(engine.Manifold.cube([60, 60, 20], true).refineToLength(3));
    // An eight, one ring of it larger than the other, or as large.
    for (const less of [0.6, 1]) {
      const eight = Array.from({ length: 80 }, (_, i): Vec3 => { const a = (2 * Math.PI * (i + 0.5)) / 80, x = 20 * Math.cos(a); return [x < 0 ? less * x : x, 10 * Math.sin(2 * a), 10]; }), why = whyOf(loopPlan(model, eight, SIZES));
      expect(why.code).toBe('crosses-itself');
      // It crosses in the middle, a quarter of the way round and three quarters.
      const { from, to } = why.stretch!;
      expect([from, to].sort((p, q) => p - q).map((q) => Math.round(q / 20))).toEqual([1, 3]);
    }
  });

  it('takes out a small ring where two dots lie almost on each other, and cuts the rest as drawn', () => {
    const model = post(12), at = (angle: number, z: number): Vec3 => [12 * Math.cos(angle), 12 * Math.sin(angle), z];
    // Not flat, and at one place the line runs back a little before it goes on.
    const wave = (a: number): number => 2.5 * Math.sin(2 * a), loop: Vec3[] = [];
    for (let i = 0; i < 90; i++) {
      const a = (2 * Math.PI * i) / 90;
      loop.push(at(a, wave(a)));
      if (i === 30) loop.push(at(a + 0.12, wave(a) + 0.5), at(a + 0.02, wave(a) + 1));
    }
    const plan = planOf(model, loop);
    expect(plan.flat).toBe(false);
    expect(plan.areaMm2).toBeCloseTo(Math.PI * 144, -1);
    sound(model, cutOf(plan, null));
  });

  it('takes out no more rings than are small together, and none for a cut kept from before', () => {
    const model = meshOf(engine.Manifold.cube([200, 200, 20], true).refineToLength(6)), ring = (lobes: number): Vec3[] => Array.from({ length: 240 }, (_, i): Vec3[] => {
      const a = (2 * Math.PI * i) / 240, at = (r: number): Vec3 => [r * Math.cos(a), r * Math.sin(a), 10];
      // Out of the way and back over it: a ring of about 8 mm in a line of 300.
      if (i % 60 || i / 60 >= lobes) return [at(48)];
      return Array.from({ length: 12 }, (_, k): Vec3 => { const b = a + Math.PI + (2 * Math.PI * k) / 12, m = 49.3; return [m * Math.cos(a) + 1.3 * Math.cos(b), m * Math.sin(a) + 1.3 * Math.sin(b), 10]; }).concat([at(48)]);
    }).flat();
    expect(planOf(model, ring(1)).ok).toBe(true);
    expect(whyOf(loopPlan(model, ring(4), SIZES)).code).toBe('crosses-itself');
    const { tidyMm: _, tidyShare: _1, untangleDeg: _2, ...before } = SIZES;
    expect(whyOf(loopPlan(model, ring(1), before)).code).toBe('crosses-itself');
  });

  it('marks where it crosses whichever way round the line runs', () => {
    const model = meshOf(engine.Manifold.cube([60, 60, 20], true).refineToLength(3)), eight = Array.from({ length: 80 }, (_, i): Vec3 => { const a = (2 * Math.PI * (i + 0.5)) / 80, x = 20 * Math.cos(a); return [x < 0 ? 0.6 * x + 6 : x + 6, 10 * Math.sin(2 * a), 10]; });
    for (const line of [eight, [...eight].reverse()]) {
      const { from, to } = whyOf(loopPlan(model, line, SIZES)).stretch!;
      for (const k of [from, to]) expect(Math.hypot(line[k % 80]![0] - 6, line[k % 80]![1])).toBeLessThan(4);
    }
  });

  it('finds a slanted way off for a line that winds round an edge and crosses itself seen straight on', () => {
    const model = post(12, 90), R = 12, path: [number, number][] = [];
    // Round the post, up while it runs back 3 mm of its way: straight on, that lies over what is already drawn.
    const round = 2 * Math.PI * R, turns: [number, number][] = [[0, -5], [4, -2], [1, 2], [5, 5], [round / 2, 0], [round, -5]];
    for (let k = 0; k + 1 < turns.length; k++) { const [s0, h0] = turns[k]!, [s1, h1] = turns[k + 1]!, n = Math.ceil(Math.hypot(s1 - s0, h1 - h0) / 0.8); for (let i = 0; i < n; i++) path.push([s0 + ((s1 - s0) * i) / n, h0 + ((h1 - h0) * i) / n]); }
    const plan = planOf(model, path.map(([s, h]): Vec3 => [R * Math.cos(s / R), R * Math.sin(s / R), h]));
    expect(plan.flat).toBe(false);
    expect(Math.abs(plan.way[2])).toBeLessThan(0.98);
    sound(model, cutOf(plan, null));
  });

  it('says how large a plug may be where the wall would be too thin', () => {
    const model = meshOf(engine.Manifold.cube([40, 6.5, 40], true).refineToLength(3)), plan = planOf(model, around(model, [0, 0, 5.3], undefined, 180)), wide = { ...PLUG, coverShare: 0.8 }, why = whyOf(plugPreview(plan, wide));
    expect(why.code).toBe('thin-wall');
    expect(why.fits!.coverShare).toBeLessThan(0.8);
    sound(model, cutOf(plan, { ...wide, ...why.fits! }));
    // Too thin for any plug: it is still cut without one.
    const sheet = meshOf(engine.Manifold.cube([40, 3, 40], true).refineToLength(3)), thin = planOf(sheet, around(sheet, [0, 0, 5.3], undefined, 180));
    expect(whyOf(cutLoopPlug(engine, thin, PLUG))).toMatchObject({ code: 'thin-wall', fits: null });
    sound(sheet, cutOf(thin, null));
  });

  it('gives no plug to a part that cannot be put on, and cuts it without', () => {
    // A post between a floor and a ceiling 2 mm over it.
    const M = engine.Manifold, model = meshOf(M.union([M.cube([50, 50, 12], true).translate([0, 0, -6]), M.cylinder(20, 8, 8, 64), M.cube([50, 50, 6], true).translate([0, 0, 25]), M.cube([6, 50, 40], true).translate([-25, 0, 8])]).refineToLength(3)), plan = planOf(model, around(model, [0, 0, 6.3]));
    expect(whyOf(cutLoopPlug(engine, plan, PLUG)).code).toBe('no-clear-way');
    expect(cutOf(plan, null).gates.passed).toBe(true);
  });

  it('refuses a line that does not go all the way round a thin wall: only a layer of it would come off', () => {
    // A wall 2 mm thin on a block; the line rises and falls by 1.5 mm.
    const M = engine.Manifold, model = meshOf(M.union([M.cube([40, 30, 10], true), M.cube([30, 2, 20], true).translate([0, 0, 15])]).refineToLength(1.5)), z = (x: number): number => 10 + 1.5 * Math.sin(x / 3);
    const sides = (): Vec3[][] => [Array.from({ length: 30 }, (_, i): Vec3 => [i - 15, 1, z(i - 15)]), Array.from({ length: 30 }, (_, i): Vec3 => [15 - i, -1, z(15 - i)])];
    // Across the four upright edges of the wall, a millimetre inside each: there the wall stays joined to what is over the line, and
    // nowhere is that further from the line than the engine looks for it.
    const [front, back] = sides(), short = [...front!, [15, 0, z(15)] as Vec3, ...back!, [-15, 0, z(-15)] as Vec3];
    expect(whyOf(cutLoopPlug(engine, planOf(model, short), null)).code).toBe('still-joined');
    // All the way round, edges included, the wall comes off whole.
    const round = [...front!, [15, 1, z(15)] as Vec3, [15, -1, z(15)] as Vec3, ...back!.slice(1), [-15, -1, z(-15)] as Vec3];
    const plan = planOf(model, round), cut = cutOf(plan, null), high = (15 * 30 * 2) - 2 * (1.5 * 3 * (Math.cos(-5) - Math.cos(5)));
    sound(model, cut);
    expect(cut.parts[0].volumeMm3).toBeGreaterThan(0.95 * high);
    expect(cut.parts[0].volumeMm3).toBeLessThan(1.05 * high);
  });

  it('says that a ring cut once is still joined', () => {
    const M = engine.Manifold, model = meshOf(M.cube([50, 16, 60], true).subtract(M.cube([26, 30, 36], true)).refineToLength(3)), plan = planOf(model, around(model, [19, 0, 4.3], undefined, 120));
    expect(plan.joined).toBe(true);
    for (const plug of [null, PLUG]) expect(whyOf(cutLoopPlug(engine, plan, plug)).code).toBe('still-joined');
  });
});

/**
 * The gap between the plug and its hole as it was cut, measured square to each face of the plug's wall and of its end, to the other
 * part: [least, most] for the wall and for the end, and how much of the wall was measured. A look that meets something else than the
 * hole, as right at the foot where the two faces touch, is left out.
 */
function gapsOf(cut: LoopPlugCut): { wall: [number, number]; end: [number, number]; share: number } {
  const mine = cut.on === 'part' ? 0 : 1, { mesh } = cut.parts[mine]!, other = cut.parts[1 - mine]!.mesh, s = mine === 0 ? -1 : 1, d = cut.way;
  const tree = new TriTree(other.positions, other.indices), plug = new TriTree(cut.preview.plug!.positions, cut.preview.plug!.indices), hole = new TriTree(cut.preview.hole!.positions, cut.preview.hole!.indices);
  const corner = (m: TriMesh, t: number, k: number): Vec3 => { const e = 3 * m.indices[3 * t + k]!; return [m.positions[e]!, m.positions[e + 1]!, m.positions[e + 2]!]; };
  const seen = (m: TriMesh, t: number): { at: Vec3; n: Vec3; size: number } => {
    const [a, b, c] = [corner(m, t, 0), corner(m, t, 1), corner(m, t, 2)], x = [b[1] - a[1], b[2] - a[2], b[0] - a[0]], y = [c[1] - a[1], c[2] - a[2], c[0] - a[0]];
    const n: Vec3 = [x[0]! * y[1]! - x[1]! * y[0]!, x[1]! * y[2]! - x[2]! * y[1]!, x[2]! * y[0]! - x[0]! * y[2]!], l = Math.hypot(...n) || 1;
    return { at: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], n: [n[0] / l, n[1] / l, n[2] / l], size: l / 2 };
  };
  const wall: number[] = [], end: number[] = [];
  let all = 0, measured = 0;
  for (let t = 0; t < mesh.indices.length / 3; t++) {
    if (mesh.source[t]! >= 0) continue;
    const f = seen(mesh, t), along = s * (f.n[0] * d[0] + f.n[1] * d[1] + f.n[2] * d[2]);
    if (f.size < 1e-4 || plug.nearest(f.at[0], f.at[1], f.at[2]) > 1e-4) continue;
    if (Math.abs(along) < 0.5) all += f.size;
    let hit = -1, near = Infinity;
    tree.ray([f.at[0] + 1e-5 * f.n[0], f.at[1] + 1e-5 * f.n[1], f.at[2] + 1e-5 * f.n[2]], f.n, (triangle, far) => { if (far < near) [near, hit] = [far, triangle]; }, 3);
    if (hit < 0) continue;
    const met = seen(other, hit);
    if (hole.nearest(met.at[0], met.at[1], met.at[2]) > 1e-4 || met.n[0] * f.n[0] + met.n[1] * f.n[1] + met.n[2] * f.n[2] > -0.999) continue;
    if (Math.abs(along) < 0.5) { wall.push(near); measured += f.size; } else if (along > 0.9) end.push(near);
  }
  return { wall: [Math.min(...wall), Math.max(...wall)], end: [Math.min(...end), Math.max(...end)], share: measured / all };
}

describe('a cut along a loop is exact in size', () => {
  it('keeps the gap that was asked for all round the plug and at its end, on a level face, a slanted one and one that rises and falls', () => {
    const rod = post(12), level = planOf(rod, around(rod, [0, 0, 8])), collar = planOf(rod, around(rod, [0, 0, 6], (a) => 3 * Math.cos(2 * a), 90));
    // A flat cut that leans by 27 degrees: 12 mm from one side of the rod to the other.
    const slant = planOf(rod, around(rod, [0, 0, 6], (a) => 6 * Math.cos(a), 90));
    expect([slant.flat, Math.round((Math.acos(Math.abs(slant.plane.normal[2])) * 180) / Math.PI)]).toEqual([true, 27]);
    expect(level.flat).toBe(true);
    expect(collar.flat).toBe(false);
    for (const plan of [level, slant, collar]) for (const on of ['part', 'body'] as const) for (const plug of [PLUG, { ...PLUG, taperDeg: 0, gapMm: 0.3 }, { ...PLUG, taperDeg: 15, gapMm: 0.05, heightMm: 6 }]) {
      const cut = cutLoopPlug(engine, plan, plug, on);
      // On the body the hole of a high plug would come too near the skin of this rod: that is refused, not made thinner.
      if (!cut.ok) { expect(cut.why.code, `${plan.flat} ${on} ${plug.taperDeg}`).toBe('thin-wall'); continue; }
      const gaps = gapsOf(cut), about = `flat ${plan.flat}${plan === slant ? ', slanted' : ''}, on the ${on}, ${plug.taperDeg} degrees, gap ${plug.gapMm}`;
      // Before the wall of the hole was made to stand everywhere as far from the wall of the plug, a face that rises and falls by 3 mm had
      // 0.129 to 0.24 mm here where 0.15 was asked, and 0.022 to 0.075 where 0.05 was.
      expect(gaps.share, about).toBeGreaterThan(0.9);
      expect(gaps.wall[0], about).toBeGreaterThan(plug.gapMm - 0.002);
      expect(gaps.wall[1], about).toBeLessThan(plug.gapMm + 0.002);
      // The end of the plug stays clear of the floor of its hole by the end gap, and no less anywhere than the gap of its wall.
      expect(gaps.end[1], about).toBeLessThan(Math.max(SIZES.endGapMm, plug.gapMm) + 0.002);
      expect(gaps.end[0], about).toBeGreaterThan(plug.gapMm - 0.002);
      // What was shown is what was cut.
      asShown(cut);
      // Nothing is lost and nothing made: the two parts and the room round the plug are the model.
      expect(Math.abs(volume(rod) - cut.parts[0].volumeMm3 - cut.parts[1].volumeMm3 - cut.roomMm3)).toBeLessThan(1e-3);
    }
  });

  it('cuts a flat loop along the skin itself, however fine the skin turns there', () => {
    // A slit of 0.012 mm along a post with 200 sides: the outline of the cut turns back on itself in less than the edge of a tool is
    // wide. A tool with an edge that small left slivers of the skin between its side and the skin, which held the two together, and
    // the cut was refused as still joined (the head of a figure with 394,000 triangles was).
    const slit = meshOf(engine.Manifold.cylinder(60, 12, 12, 200, true).subtract(engine.Manifold.cube([4, 0.012, 80], true).translate([11.5, 0, 0])));
    const loop = Array.from({ length: 90 }, (_, i): Vec3 => { const a = (2 * Math.PI * (i + 0.5)) / 90; return [12 * Math.cos(a), 12 * Math.sin(a), 5]; }), plan = planOf(slit, loop);
    expect(plan.flat).toBe(true);
    const cut = cutOf(plan, null);
    sound(slit, cut);
    // The seam is the outline of the skin at that height, to the hundredth of a millimetre it is thinned to; the face is level.
    expect(cut.seamOffMm).toBeLessThan(0.0125);
    expect(cut.rimMm).toBeNull();
    expect(cut.stepMm2).toBe(0);
    const whole = volume(slit);
    expect(cut.parts[0].volumeMm3).toBeCloseTo((whole * 25) / 60, 2);
    expect(cut.parts[1].volumeMm3).toBeCloseTo((whole * 35) / 60, 2);
    // Every corner the cut made lies at the height of the cut.
    for (const { mesh } of cut.parts) for (let t = 0; t < mesh.source.length; t++) if (mesh.source[t]! < 0) for (let k = 0; k < 3; k++) expect(Math.abs(mesh.positions[3 * mesh.indices[3 * t + k]! + 2]! - 5)).toBeLessThan(1e-4);
  });

  it('says how much of a cut is a step beside the face, where the skin of the rest is level right beside the line', () => {
    // An arm out of the side of a post, as thick as the post nearly: the line where they meet is no plane, and above and below the arm
    // the skin of the post goes on level beside it. The tool reaches 0.1 mm beyond the line and as far under it, so there the part
    // takes a lip of the post that wide. It is told with the cut; it is no more than that.
    const model = meshOf(engine.Manifold.cylinder(60, 14, 14, 128, true).add(engine.Manifold.cylinder(30, 12, 12, 128).rotate([0, 90, 0])));
    const loop = Array.from({ length: 120 }, (_, i): Vec3 => { const t = (2 * Math.PI * (i + 0.5)) / 120, y = 12 * Math.cos(t); return [Math.sqrt(196 - y * y), y, 12 * Math.sin(t)]; }), plan = planOf(model, loop, { toward: [1, 0, 0] });
    expect(plan.flat).toBe(false);
    const cut = cutOf(plan, null);
    sound(model, cut);
    expect(cut.rimMm).toBe(0.1);
    expect(cut.stepMm2).toBeGreaterThan(0);
    expect(cut.stepMm).toBeLessThan(0.15);
    let far = 0;
    const p = cut.parts[0].mesh.positions;
    for (let i = 0; i < p.length; i += 3) far = Math.max(far, Math.hypot(p[i + 1]!, p[i + 2]!));
    expect(far).toBeLessThan(12 + cut.rimMm! + 1e-3);
    // In a groove, as at a neck that is no plane, there is no step.
    const rod = post(12), collar = cutOf(planOf(rod, around(rod, [0, 0, 6], (a) => 3 * Math.cos(2 * a), 90)), null);
    expect(collar.stepMm2).toBeLessThan(0.05);
  });
});
