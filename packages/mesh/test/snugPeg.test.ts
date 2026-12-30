import type { Manifold } from 'manifold-3d';
import { sectionOf } from '../src/snugPeg';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, loadEngine, pegParts, type Engine, type PegOptions, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

/** Peg layout 8: the largest peg on the end of a thin tail, and round pins that make way for a peg. */
const sizes = splitterDefaults.pegs, { small } = sizes.post;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => { const c = connect({ positions: m.positions, indices: m.indices }); return new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: c.positions, triVerts: c.indices })); };
const low = (m: TriMesh): number => m.positions.reduce((s, v, i) => (i % 3 === 2 ? Math.min(s, v) : s), Infinity);
const cutAt = (m: TriMesh | Local, z: number): Local[] => cutAtPlane(engine, m, { normal: [0, 0, 1], point: [0, 0, z] }).parts.map((p) => p.mesh as Local).sort((a, b) => low(a) - low(b));
const DOWN: PegOptions = { down: () => [0, 0, -1] };
const sound = (parts: readonly Local[]): void => parts.forEach((p) => expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 }));

describe('a peg on the end of a thin tail', () => {
  /** A tail 9 by 11 mm that ends in something that gets thicker at once, as a flame. */
  const neck = (): Local[] => cutAt(meshOf(engine.Manifold.cylinder(20, 5.5, 5.5, 64).scale([9 / 11, 1, 1]).translate([0, 0, -20]).add(engine.Manifold.cylinder(6, 5.5, 12, 64).scale([9 / 11, 1, 1])).add(engine.Manifold.cylinder(14, 10, 4, 64).translate([0, 0, 6]))), 0);
  const made = (o: PegOptions, given: typeof sizes = sizes) => { const parts = neck(), r = pegParts(engine, parts, given as never, [], { layout: 12, ...DOWN, ...o }); return { ...r, was: parts, post: r.joints[0]!.posts![0]! }; };

  it('is as wide as a wall round its hole allows, and wider than before', () => {
    const before = made({ layout: 7 }), now = made({});
    expect(now.post.on).toBe(0);
    expect(now.post.widthMm).toBeGreaterThan(before.post.widthMm);
    // Half the narrow way is 4.5 mm; the wall and the room take 1.35 on each side.
    expect(now.post.widthMm).toBeGreaterThanOrEqual(4.5);
    expect(now.post.widthMm).toBeLessThan(9 - 2 * (small.wallMm + sizes.gapMm) + 0.3);
    sound(now.parts);
    // The wall, measured past the wider mouth of the hole: from the hole to the skin.
    const hole = solidOf(now.was[1]!).subtract(solidOf(now.parts[1]!)).trimByPlane([0, 0, 1], sizes.mouthMm + 0.2), around = engine.Manifold.cube([60, 60, 60], true).subtract(solidOf(now.was[1]!).add(solidOf(now.was[0]!)));
    expect(hole.minGap(around, 3)).toBeGreaterThan(small.wallMm - 0.02);
    // It goes in and out along its way, with its room all round.
    const lifted = solidOf(now.parts[1]!).translate([0, 0, 2]);
    expect(lifted.intersect(solidOf(now.parts[0]!)).volume()).toBeLessThan(1e-3);
    expect(solidOf(now.parts[0]!).trimByPlane([0, 0, 1], 1).minGap(solidOf(now.parts[1]!), 2)).toBeCloseTo(sizes.gapMm, 1);
  }, 60_000);
  it('goes by the wall it is given, and says plainly when there is no room', () => {
    const thick = { ...sizes, post: { ...sizes.post, small: { ...small, wallMm: 1.8 } } } as unknown as typeof sizes, none = { ...sizes, wallMm: 3.5, post: { ...sizes.post, small: { ...small, wallMm: 3.5 } } } as unknown as typeof sizes;
    expect(made({}, thick).post.widthMm).toBeLessThan(made({}).post.widthMm);
    expect(pegParts(engine, neck(), none as never, [], { layout: 12, ...DOWN }).joints[0]).toMatchObject({ why: 'no-room', pegs: [] });
  }, 60_000);
  it('is no wider than chosen by hand, and is as it was where it is to lean', () => {
    const by = (o: object, layout = 8) => made({ layout, joints: () => o }).post;
    expect(by({ widthMm: 3.5 }).widthMm).toBe(3.5);
    expect(by({ mode: 'on', tiltDeg: 5 }).widthMm).toBe(by({ mode: 'on', tiltDeg: 5 }, 7).widthMm);
  }, 60_000);
});

describe('round pins beside a peg', () => {
  // A block, a plate on it that is held by pins, and a bar that stands on the plate just over one of them.
  const stack = (at: Vec3 | null): Local[] => {
    const whole = engine.Manifold.cube([60, 40, 30], true).translate([0, 0, -15]).add(engine.Manifold.cube([60, 40, 11], true).translate([0, 0, 5.5])), [block, rest] = cutAt(meshOf(at ? whole.add(engine.Manifold.cube([18, 18, 31], true).translate([at[0], at[1], 25.5])) : whole), 0) as [Local, Local];
    return at ? [block, ...cutAt(rest, 11)] : [block, rest];
  };
  const pinned = (o: PegOptions): PegOptions => ({ ...DOWN, ...o, joints: (a, b) => (Math.max(a, b) === 1 ? { mode: 'pin', on: 1 } : undefined) });
  it('make way for it: the peg has its full depth, and the pins are as many and as large', () => {
    const at = pegParts(engine, stack(null), sizes, [], pinned({})).joints[0]!.pins![0]!.at, parts = stack(at), of = (layout: number) => { const r = pegParts(engine, parts, sizes, [], pinned({ layout })), j = (b: number) => r.joints.find((q) => q.parts.includes(b === 2 ? 2 : 0))!; return { ...r, pins: j(0).pins!, post: j(2).posts?.[0] }; };
    const before = of(7), now = of(8), size = (p?: { widthMm: number; lengthMm: number }): number => (p ? p.widthMm ** 2 * p.lengthMm : 0);
    expect(size(now.post)).toBeGreaterThan(1.1 * size(before.post));
    expect(now.pins.map((p) => [p.widthMm, p.lengthMm])).toEqual(before.pins.map((p) => [p.widthMm, p.lengthMm]));
    sound(now.parts);
    // Nothing but what the pins and the peg are made of changed, and they do not meet.
    for (const [a, b] of [[0, 1], [1, 2]] as const) expect(solidOf(now.parts[a]!).intersect(solidOf(now.parts[b]!)).volume()).toBeLessThan(1e-3);
  }, 60_000);
  it('make way as well when other parts come out only once the pinned one is off', () => {
    // A foot on both sides of the block, each behind an apron of the plate: with the joint of the pins taken out for a moment, they would count as locked in.
    const box = (x0: number, x1: number, y: number, z0: number, z1: number): Manifold => engine.Manifold.cube([x1 - x0, 2 * y, z1 - z0]).translate([x0, -y, z0]);
    const cutFace = (s: Manifold): Local => { const m = meshOf(s); return { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => {
      const q = [0, 1, 2].map((k) => m.positions.subarray(3 * m.indices[3 * t + k]!, 3 * m.indices[3 * t + k]! + 3)), all = (axis: number, h: number): boolean => q.every((v) => Math.abs(Math.abs(v[axis]!) - h) < 1e-3);
      return all(2, 0) || all(2, 11) || all(0, 30) || all(0, 45) ? -1 : t;
    }) }; };
    const plate = box(-50, 50, 20, 0, 11).add(box(-50, -45, 20, -12, 0)).add(box(45, 50, 20, -12, 0)), three = [box(-30, 30, 20, -30, 0), plate, box(-45, -30, 7, -30, 0), box(30, 45, 7, -30, 0)].map(cutFace);
    const at = pegParts(engine, three, sizes, [], pinned({})).joints.find((j) => j.pins)!.pins![0]!.at, parts = [...three, cutFace(box(-9, 9, 9, 11, 41).translate([at[0], at[1], 0]))];
    const of = (layout: number) => pegParts(engine, parts, sizes, [], pinned({ layout })).joints, size = (l: number): number => { const p = of(l).find((j) => j.parts.includes(4))!.posts![0]!; return p.widthMm ** 2 * p.lengthMm; };
    for (const foot of [2, 3]) expect(of(8).find((j) => j.parts.includes(0) && j.parts.includes(foot))!.posts).toHaveLength(1);
    expect(size(8)).toBeGreaterThan(1.1 * size(7));
  }, 60_000);
  it('stay where they were when the peg is as large already', () => {
    const parts = stack([0, 0, 0]), a = pegParts(engine, parts, sizes, [], pinned({ layout: 7 })), b = pegParts(engine, parts, sizes, [], pinned({}));
    const pins = (r: typeof a) => r.joints.find((j) => j.pins)!.pins;
    if (JSON.stringify(a.joints.map((j) => j.posts)) === JSON.stringify(b.joints.map((j) => j.posts))) expect(pins(b)).toEqual(pins(a));
    expect(pins(b)).toHaveLength(pins(a)!.length);
  }, 60_000);
});

it('says of a point in a section whether it is inside as when every edge is looked at, also level with corners and at the very ends', () => {
  let seed = 7;
  const any = (): number => ((seed = (seed * 48271) % 2147483647) / 2147483647), round = (n: number, r: number, x: number, y: number): [number, number][] => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, l = r * (0.7 + 0.3 * any()); return [x + l * Math.cos(a), y + l * Math.sin(a)]; });
  const slow = (polys: [number, number][][], x: number, y: number): boolean => { let odd = false; for (const q of polys) for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i]!, b = q[j]!; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; } return odd; };
  const list: [number, number][][][] = [[round(900, 30, 0, 0), round(40, 8, 3, 2).reverse(), round(7, 5, 50, -4)], [[[0, 0], [10, 0], [10, 10], [0, 10]]], [], [[[0, 1], [5, 1], [9, 1]]]];
  let inside = 0;
  for (const polys of list) {
    const has = sectionOf(polys), corners = polys.flat(), tried = [...Array.from({ length: 4000 }, (): [number, number] => [120 * any() - 60, 80 * any() - 40]), ...corners, ...corners.map(([x, y]): [number, number] => [x - 1, y])];
    for (const [x, y] of tried) { const is = slow(polys, x, y); if (is) inside++; if (has(x, y) !== is) expect([x, y, has(x, y)]).toEqual([x, y, is]); }
  }
  expect(inside).toBeGreaterThan(500);
});
