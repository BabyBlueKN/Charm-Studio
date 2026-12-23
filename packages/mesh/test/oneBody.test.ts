import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { checkMesh, connect, cutStanding, endOf, loadEngine, neighboursOf, offSole, oneBody, planCuts, scoredAt, shadesOf, triangleArea, volume, type Engine, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, i) => i) }; };
type Part = ReturnType<typeof partOf>;
const mid = (m: Part, t: number): Vec3 => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
const where = (m: Part, f: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(f(mid(m, t))));
const lowest = (m: { positions: Float32Array }): number => m.positions.reduce((z, v, i) => (i % 3 === 2 ? Math.min(z, v) : z), Infinity);
const ORANGE = [215, 111, 51] as const, GREY = [174, 167, 158] as const, CREAM = [202, 201, 131] as const, RED = [231, 111, 83] as const;

/** A foot 24 wide, its front at y = 0, with three claws standing out of it; and which of its triangles are claw or sole. */
function foot(): { mesh: Part; grey: Uint8Array } {
  const M = engine.Manifold, claw = (x: number): Manifold => M.sphere(1, 48).scale([3, 9, 5]).translate([x, 0, 0]);
  let all = M.cube([24, 30, 9], false).translate([-12, 0, 0]);
  for (const x of [-8, 0, 8]) all = all.add(claw(x));
  const mesh = partOf(all.trimByPlane([0, 0, 1], 0).refineToLength(0.8));
  return { mesh, grey: where(mesh, ([, y, z]) => y < -1e-3 || z < 1e-3) };
}

describe('shades', () => {
  it('takes light and shade of the colour of the body as that colour, not a flame, a belly or grey', () => {
    expect(shadesOf([ORANGE, [187, 108, 64], RED, CREAM, GREY, [147, 101, 72]], 0, D.oneBody)).toEqual([true, true, false, false, false, true]);
  });
  it('gives a grey body no shades', () => {
    expect(shadesOf([GREY, [120, 118, 112], ORANGE], 0, D.oneBody)).toEqual([true, false, false]);
  });
});

describe('one body', () => {
  // A long block: its two ends are the limbs.
  const block = () => { const m = partOf(engine.Manifold.cube([60, 20, 20]).refine(12)); return { m, limbs: [{ triangles: where(m, (c) => c[0] < 15), tip: [0, 10, 10] as Vec3 }, { triangles: where(m, (c) => c[0] > 45), tip: [60, 10, 10] as Vec3 }] }; };
  it('keeps limbs of the colour of the body on, and lets one of another colour come off', () => {
    const { m, limbs } = block(), belly = where(m, (c) => c[2] < 1e-3 && c[0] > 20 && c[0] < 40), paint = Uint8Array.from(belly, (v, t) => (v ? 1 : mid(m, t)[0] > 45 ? 2 : 0));
    const one = oneBody(m, paint, [ORANGE, CREAM, GREY], limbs, D.oneBody);
    expect(one).toMatchObject({ body: 0, stays: [true, false] });
  });
  it('is not asked of a figure of one colour, nor of one whose limbs come out of another colour', () => {
    const { m, limbs } = block();
    expect(oneBody(m, new Uint8Array(m.indices.length / 3), [ORANGE], limbs, D.oneBody).stays).toEqual([false, false]);
    // Only shade: still one colour.
    expect(oneBody(m, where(m, (c) => c[2] < 1e-3), [ORANGE, [187, 108, 64]], limbs, D.oneBody).stays).toEqual([false, false]);
    expect(oneBody(m, where(m, (c) => c[0] > 15 && c[0] < 45), [CREAM, GREY], limbs, D.oneBody)).toMatchObject({ body: -1, stays: [false, false] });
    // A turtle: its shell and its belly leave less than half of the trunk to the colour of its limbs, which still is the most.
    const turtle = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => { const c = mid(m, t); return c[0] < 15 || c[0] > 45 ? 0 : c[2] < 1e-3 ? 1 : c[2] > 19.99 || (c[1] < 1e-3 && c[0] < 25) ? 2 : 0; });
    expect(oneBody(m, turtle, [GREY, CREAM, ORANGE], limbs, D.oneBody)).toMatchObject({ body: -1, stays: [false, false] });
  });
});

describe('claws in front of a foot', () => {
  it('takes each claw by itself, level and forward, and leaves the sole on the body', () => {
    const { mesh, grey } = foot(), found = offSole(mesh, grey, D.oneBody)!;
    expect(found.claws).toHaveLength(3);
    for (const c of found.claws) {
      expect(c.stand.way[1]).toBeLessThan(-0.95);
      expect(c.stand.way[2]).toBe(0);
      expect(c.stand.at).toBeCloseTo(D.oneBody.shelfMm, 6);
    }
    expect(found.claws.map((c) => Math.round(c.mid[0])).sort((a, b) => a - b)).toEqual([-8, 0, 8]);
    // The underside of the foot stays, and nothing is both.
    where(mesh, ([, y, z]) => y > 1 && z < 1e-3).forEach((v, t) => { if (v) expect(found.sole[t]).toBe(1); });
    expect(found.claws.some((c) => c.triangles.some((v, t) => v && found.sole[t]))).toBe(false);
  });
  it('takes a sole alone as all body, and a shoe or an area off the ground as no claw', () => {
    const { mesh } = foot();
    expect(offSole(mesh, where(mesh, ([, y, z]) => y > 1 && z < 1e-3), D.oneBody)?.claws).toEqual([]);
    expect(offSole(mesh, where(mesh, ([, , z]) => z < 6), D.oneBody)).toBeNull();
    expect(offSole(mesh, where(mesh, ([, y, z]) => y > 29.9 && z > 4), D.oneBody)).toBeNull();
  });
  it('cuts one off above a shelf that stays on the foot, and it stands on its flat back', () => {
    const { mesh, grey } = foot(), { claws } = offSole(mesh, grey, D.oneBody)!, S = D.oneBody.shelfMm;
    let body = mesh;
    for (const claw of claws) {
      const on = Uint8Array.from(body.source, (s) => (s >= 0 ? claw.triangles[s]! : 0));
      const cut = cutStanding(engine, body, on, { ...D.inlay, gapMm: 0.15, ledgeMm: D.clean.sizes.ledgeMm }, D.inlayPlug, claw.stand), [piece, rest] = [cut.parts[0]!, cut.parts[1]!];
      expect(cut.gates.passed).toBe(true);
      expect(cut.parts).toHaveLength(2);
      // Straight in to a flat back, with room behind it.
      expect(cut.depthMm).toBeGreaterThan(1);
      expect(cut.areaMm2).toBeGreaterThan(5);
      for (const p of cut.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
      // Nothing of it lies below the shelf, and its lower edge is straight there.
      expect(lowest(piece.mesh)).toBeCloseTo(S, 3);
      // Under where it was, the foot goes on, a shelf thick.
      const { way } = claw.stand, before = rest.mesh.positions.reduce((n, _, i, p) => (i % 3 === 0 && p[i]! * way[0] + p[i + 1]! * way[1] > 6 && Math.abs(p[i]! - claw.mid[0]) < 3 ? Math.max(n, p[i + 2]!) : n), -Infinity);
      expect(before).toBeGreaterThan(S - 0.01);
      expect(before).toBeLessThan(S + 0.01);
      body = { ...connect(rest.mesh), source: rest.mesh.source } as Part;
    }
  });
});

describe('a line scored round a model', () => {
  it('keeps it closed and the same, with every triangle on one side', () => {
    const { mesh } = foot(), { mesh: scored, from } = scoredAt(mesh, 0.8);
    expect(neighboursOf(scored.indices, scored.positions.length / 3).every((o) => o >= 0)).toBe(true);
    expect(volume(scored)).toBeCloseTo(volume(mesh), 2);
    const area = new Float64Array(mesh.indices.length / 3);
    from.forEach((t, k) => {
      const z = [0, 1, 2].map((i) => scored.positions[3 * scored.indices[3 * k + i]! + 2]!);
      expect(Math.max(...z) < 0.8001 || Math.min(...z) > 0.7999).toBe(true);
      area[t]! += triangleArea(scored.positions, scored.indices, k);
    });
    area.forEach((a, t) => expect(a).toBeCloseTo(triangleArea(mesh.positions, mesh.indices, t), 3));
  });
});

describe('what a limb ends in', () => {
  // A tail along x, 4 thick at its neck at x = 40, with a flame of 9 behind it.
  const tail = () => {
    const M = engine.Manifold, m = partOf(M.cylinder(40, 9, 4, 64).rotate([0, 90, 0]).add(M.sphere(9, 64).scale([1.6, 1, 1]).translate([52, 0, 0])).refineToLength(1.5));
    return { m, limb: { triangles: where(m, (c) => c[0] > 8), tip: [66.4, 0, 0] as Vec3 } };
  };
  it('finds a flame by its tip and its neck, also when only a part of it has the colour', () => {
    const { m, limb } = tail(), end = endOf(m, limb, where(m, (c) => c[0] > 54), D.oneBody)!;
    expect(end.plane.normal[0]).toBeGreaterThan(0.95);
    expect(Math.abs(end.plane.point[0] - 40)).toBeLessThan(2.5);
    expect(end.triangles.every((v, t) => !v || mid(m, t)[0] > 36)).toBe(true);
  });
  it('keeps a tail on whose flame has more skin than itself, and tells the flame apart', () => {
    const { m, limb } = tail(), paint = where(m, (c) => c[0] > 42), rest = { triangles: where(m, (c) => c[0] < 2), tip: [0, 0, 0] as Vec3 };
    const area = (on: (t: number) => boolean): number => m.source.reduce((a, _, t) => a + (on(t) ? triangleArea(m.positions, m.indices, t) : 0), 0);
    // Only from x = 25 on, so that most of this tail is flame.
    const short = { triangles: where(m, (c) => c[0] > 25), tip: limb.tip };
    expect(area((t) => !!short.triangles[t] && !!paint[t])).toBeGreaterThan(area((t) => !!short.triangles[t] && !paint[t]));
    const one = oneBody(m, paint, [ORANGE, CREAM], [short, rest], D.oneBody);
    expect(one).toMatchObject({ body: 0, stays: [true, true] });
    expect(one.ends[1]).toBeNull();
    expect(Math.abs(one.ends[0]!.plane.point[0] - 40)).toBeLessThan(2.5);
  });
  it('finds none in an eye, in a stripe, or without a neck', () => {
    const { m, limb } = tail();
    expect(endOf(m, limb, where(m, (c) => Math.hypot(c[0] - 52, c[1]) < 4 && c[2] > 0), D.oneBody)).toBeNull();
    expect(endOf(m, limb, where(m, (c) => c[0] > 20 && c[0] < 30), D.oneBody)).toBeNull();
    const rod = partOf(engine.Manifold.cylinder(60, 6, 6, 48).rotate([0, 90, 0]).refineToLength(1.5));
    expect(endOf(rod, { triangles: where(rod, (c) => c[0] > 8), tip: [60, 0, 0] }, where(rod, (c) => c[0] > 45), D.oneBody)).toBeNull();
  });
});

describe('the plan', () => {
  it('offers a limb that stays on, says why, and never takes it', () => {
    const b = partOf(engine.Manifold.cube([10, 10, 40], true).add(engine.Manifold.cube([60, 10, 8], true).translate([0, 0, 10])).refineToLength(3)), patch = where(b, (c) => c[2] < -8 && c[1] < -4.99);
    const sizes = { ...D.wayUp, ...D.autoSplit, ...D.partPlan }, arm = (s: number) => ({ kind: 'limb' as const, name: `arm ${s}`, triangles: where(b, (c) => s * c[0] > 5.01), plane: { normal: [s, 0, 0] as Vec3, point: [5 * s, 0, 10] as Vec3 }, pair: 'arms' });
    const paint = Uint8Array.from(patch), own = { kind: 'colour' as const, name: 'belly', triangles: patch, own: true }, plate = { widthMm: 256, depthMm: 256, heightMm: 256 };
    const stays = planCuts(engine, b, plate, sizes, paint, [own, { ...arm(1), stays: true }, { ...arm(-1), stays: true }]).ideas;
    expect(stays.map((i) => [i.name, i.why, i.chosen])).toEqual([['belly', 'natural', true], ['arm 1', 'same', false], ['arm -1', 'same', false]]);
    // The same arms are cut off when they do not stay.
    expect(planCuts(engine, b, plate, sizes, paint, [own, arm(1), arm(-1)]).ideas.filter((i) => i.chosen)).toHaveLength(3);
  });
});
